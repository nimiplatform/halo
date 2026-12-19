// @vitest-environment node
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { HaloBackend, resolveHaloJarPath, resolveJavaBinaryPath } from '../../src-electron/backend.js';
import {
  HALO_CMS_INTEGRATION_ID,
  HaloCmsCompanion,
  type CmsIntegrationClient,
} from '../../src-electron/cms-companion.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function collectSetCookies(response: Response): Map<string, string> {
  const cookies = new Map<string, string>();
  const rawList = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie')!] : []);
  for (const raw of rawList) {
    const first = raw.split(';')[0]?.trim() ?? '';
    const eq = first.indexOf('=');
    if (eq > 0) {
      const name = first.slice(0, eq).trim();
      const value = first.slice(eq + 1).trim();
      if (name && value) {
        cookies.set(name, value);
      }
    }
  }
  return cookies;
}

function formatCookieHeader(jar: ReadonlyMap<string, string>): string {
  return Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function mergeCookies(target: Map<string, string>, incoming: ReadonlyMap<string, string>): void {
  for (const [k, v] of incoming.entries()) {
    target.set(k, v);
  }
}

/**
 * Performs Halo's real RSA-encrypted form login (`/login` + `/login/public-key` + `POST /login`)
 * and returns the live authenticated cookie jar (`SESSION`, `XSRF-TOKEN`).
 */
async function loginToHalo(
  origin: string,
  username: string,
  password: string,
): Promise<Map<string, string>> {
  const jar = new Map<string, string>();

  const loginPageResp = await fetch(`${origin}/login`, {
    method: 'GET',
    headers: { Accept: 'text/html' },
    redirect: 'manual',
  });
  expect(loginPageResp.status).toBe(200);
  mergeCookies(jar, collectSetCookies(loginPageResp));
  const loginHtml = await loginPageResp.text();

  const csrfMatch = loginHtml.match(/name="_csrf"[^>]*value="([^"]+)"/iu)
    ?? loginHtml.match(/value="([^"]+)"[^>]*name="_csrf"/iu);
  const csrfToken = csrfMatch?.[1] ?? jar.get('XSRF-TOKEN') ?? '';
  expect(csrfToken).toBeTruthy();

  const pubKeyMatch = loginHtml.match(/const\s+publicKey\s*=\s*"([^"]+)"/u);
  const publicKeyBase64 = pubKeyMatch?.[1] ?? '';
  expect(publicKeyBase64).toBeTruthy();

  const der = Buffer.from(publicKeyBase64, 'base64');
  const publicKey = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  const encryptedPassword = crypto.publicEncrypt(
    { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(password, 'utf8'),
  ).toString('base64');

  const form = new URLSearchParams();
  form.set('username', username);
  form.set('password', encryptedPassword);
  form.set('_csrf', csrfToken);

  const loginPostResp = await fetch(`${origin}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Cookie: formatCookieHeader(jar),
    },
    body: form.toString(),
    redirect: 'manual',
  });
  expect(loginPostResp.status).toBeGreaterThanOrEqual(200);
  expect(loginPostResp.status).toBeLessThan(400);
  mergeCookies(jar, collectSetCookies(loginPostResp));
  expect(jar.get('SESSION')).toBeTruthy();

  return jar;
}

describe('Real upstream Halo Java 21 Spring WebFlux + embedded H2 R2DBC + Vue 3 Console engine', () => {
  const cleanupDirs: string[] = [];
  const activeBackends: HaloBackend[] = [];

  afterEach(async () => {
    while (activeBackends.length > 0) {
      const b = activeBackends.pop();
      if (b) {
        await b.stop();
      }
    }
    while (cleanupDirs.length > 0) {
      const dir = cleanupDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  });

  it('resolves JDK 21 and compiled upstream halo.jar cleanly', () => {
    const javaPath = resolveJavaBinaryPath();
    const jarPath = resolveHaloJarPath(REPO_ROOT, false);
    expect(existsSync(javaPath)).toBe(true);
    expect(existsSync(jarPath)).toBe(true);
  });

  it('boots real halo.jar, verifies readiness & /console HTML, runs /system/setup, creates a real draft post in H2, persists across full JVM restart, serves integration.provide with fail-closed validation, and exits with zero orphan java.exe', async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'nimi-halo-e2e-'));
    cleanupDirs.push(tempRoot);
    const userDataDir = path.join(tempRoot, 'userData');

    // 1. Spawn real java -jar dist-electron/bin/halo.jar against isolated temp userData
    const backend1 = new HaloBackend({
      appRoot: REPO_ROOT,
      userDataDir,
      startupTimeoutMs: 120_000,
    });
    activeBackends.push(backend1);
    const ready1 = await backend1.waitForReady();
    const pid1 = ready1.pid;

    expect(ready1.port).toBeGreaterThan(0);
    expect(pid1).toBeGreaterThan(0);
    expect(ready1.isSetup).toBe(false);
    expect(ready1.workDir).toBe(path.join(userDataDir, 'halo-work'));

    // Verify embedded H2 database file was created inside userData/halo-work/db/
    const dbFiles = await readdir(ready1.dbDir);
    expect(dbFiles.some((f) => f.startsWith('halo-next') && f.endsWith('.mv.db'))).toBe(true);

    // 2. Verify /actuator/health/readiness (200 OK)
    const readinessResp = await fetch(`${ready1.origin}/actuator/health/readiness`);
    expect(readinessResp.status).toBe(200);
    const readinessJson = (await readinessResp.json()) as { status?: string };
    expect(readinessJson.status).toBe('UP');

    // Verify /system/setup renders 200 before initialization
    const setupPageResp = await fetch(`${ready1.origin}/system/setup`, {
      headers: { Accept: 'text/html' },
      redirect: 'manual',
    });
    expect(setupPageResp.status).toBe(200);

    // 3. Initialize Halo site & super-admin via Halo's real POST /system/setup endpoint
    const adminUsername = 'admin';
    const adminPassword = 'HaloTest2026!@#';
    const adminEmail = 'admin@halo.local';
    const siteTitle = 'Nimi Halo E2E Press';

    const setupForm = new URLSearchParams();
    setupForm.set('username', adminUsername);
    setupForm.set('password', adminPassword);
    setupForm.set('email', adminEmail);
    setupForm.set('siteTitle', siteTitle);
    setupForm.set('language', 'en');
    setupForm.set('externalUrl', ready1.origin);

    const setupPostResp = await fetch(`${ready1.origin}/system/setup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: setupForm.toString(),
      redirect: 'manual',
    });
    expect(setupPostResp.status).toBe(204);

    // Verify /system/setup now reports completed (302 -> /console)
    const postSetupStatus = await backend1.getSetupStatus();
    expect(postSetupStatus.isSetup).toBe(true);

    // 4. Authenticate via Halo's real RSA-encrypted /login endpoint
    const sessionJar1 = await loginToHalo(ready1.origin, adminUsername, adminPassword);
    backend1.setCookieHeaderProvider(() => formatCookieHeader(sessionJar1));

    // Verify real Halo Vue 3 Console HTML (/console -> 200 OK)
    const consoleResp = await fetch(`${ready1.origin}/console`, {
      method: 'GET',
      headers: {
        Accept: 'text/html',
        Cookie: formatCookieHeader(sessionJar1),
      },
      redirect: 'manual',
    });
    expect(consoleResp.status).toBe(200);
    const consoleHtml = await consoleResp.text();
    expect(consoleHtml).toContain('__HALO_UI_THEME__');
    expect(consoleHtml).toContain('/ui-assets/');
    // Verify frame-options disabled cleanly for Electron iframe embedding
    expect(consoleResp.headers.get('x-frame-options')).toBeNull();

    // 5. Create a real draft post via Halo's real console REST API (/apis/api.console.halo.run/v1alpha1/posts)
    const draftPostName = 'nimi-e2e-draft-post-01';
    const draftPostTitle = 'Local-First Publishing with Real Upstream Halo';
    const draftPostSlug = 'local-first-publishing-real-halo';
    const draftBodyMarkdown = '# Local-First Halo\n\nThis draft post is persisted inside embedded H2 R2DBC.';

    const createDraftResp = await fetch(`${ready1.origin}/apis/api.console.halo.run/v1alpha1/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Cookie: formatCookieHeader(sessionJar1),
      },
      body: JSON.stringify({
        post: {
          apiVersion: 'content.halo.run/v1alpha1',
          kind: 'Post',
          metadata: {
            name: draftPostName,
            annotations: {},
          },
          spec: {
            title: draftPostTitle,
            slug: draftPostSlug,
            deleted: false,
            publish: false,
            pinned: false,
            allowComment: true,
            visible: 'PUBLIC',
            priority: 0,
            excerpt: {
              autoGenerate: false,
              raw: 'Embedded H2 R2DBC persistence proof for Nimi Halo.',
            },
            categories: [],
            tags: [],
            htmlMetas: [],
          },
        },
        content: {
          raw: draftBodyMarkdown,
          content: '<h1>Local-First Halo</h1><p>This draft post is persisted inside embedded H2 R2DBC.</p>',
          rawType: 'markdown',
        },
      }),
    });
    expect(createDraftResp.status).toBe(200);
    const createdPost = (await createDraftResp.json()) as {
      metadata?: { name?: string };
      spec?: { title?: string; slug?: string; publish?: boolean };
    };
    expect(createdPost.metadata?.name).toBe(draftPostName);
    expect(createdPost.spec?.title).toBe(draftPostTitle);
    expect(createdPost.spec?.publish).toBe(false);

    // Wait briefly for Halo's reactive post reconciler to flush index/status to H2
    let foundBeforeRestart = false;
    const preRestartDeadline = Date.now() + 15_000;
    while (Date.now() < preRestartDeadline) {
      const listed = await backend1.listPosts({ publishPhase: 'DRAFT', limit: 20 });
      if (listed.posts.some((p) => p.name === draftPostName && p.title === draftPostTitle)) {
        foundBeforeRestart = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    expect(foundBeforeRestart).toBe(true);

    // 6. Stop java.exe and confirm PID actually exited (zero orphan java.exe)
    await backend1.stop();
    activeBackends.pop();
    expect(isProcessAlive(pid1)).toBe(false);

    // 7. Restart a brand-new java -jar halo.jar against the SAME userData/halo-work/
    const backend2 = new HaloBackend({
      appRoot: REPO_ROOT,
      userDataDir,
      startupTimeoutMs: 120_000,
    });
    activeBackends.push(backend2);
    const ready2 = await backend2.waitForReady();
    const pid2 = ready2.pid;

    expect(pid2).toBeGreaterThan(0);
    expect(pid2).not.toBe(pid1);
    expect(ready2.isSetup).toBe(true);

    // Verify site setup persisted in H2 on disk (/actuator/globalinfo still has siteTitle)
    const globalInfoAfterRestart = await backend2.getGlobalInfo();
    expect(globalInfoAfterRestart.siteTitle).toBe(siteTitle);

    // Log in again with the persisted super-admin credentials from H2
    const sessionJar2 = await loginToHalo(ready2.origin, adminUsername, adminPassword);
    backend2.setCookieHeaderProvider(() => formatCookieHeader(sessionJar2));

    // Confirm the draft post & its head-content persisted across full JVM restart
    const persistedContent = await backend2.getPostContent(draftPostName);
    expect(persistedContent?.raw).toContain('persisted inside embedded H2 R2DBC');

    // 8. Exercise integration.provide (io.github.nimiplatform.halo.cms.v1) against live restarted Halo
    const registered: Array<{ integrationId: string; operations: readonly { name: string }[] }> = [];
    const completions: Array<{ callId: string; resultJson: string; errorCode: string }> = [];
    let pollCount = 0;

    let resolveAllCompleted: (() => void) | null = null;
    const allCompleted = new Promise<void>((resolve) => {
      resolveAllCompleted = resolve;
    });

    const fakeIntegrationClient = {
      registerProvider: async (req: { integrationId: string; operations: readonly { name: string }[] }) => {
        registered.push({ integrationId: req.integrationId, operations: req.operations });
        return { targetRef: 'target-halo-1' };
      },
      pollProvider: async () => {
        pollCount += 1;
        if (pollCount === 1) {
          return {
            canceledCallIds: [],
            calls: [
              {
                callId: 'call-list-posts',
                targetRef: 'target-halo-1',
                consumerRef: 'consumer-reader',
                consumerDisplayName: 'Nimi Reader',
                operation: 'cms.list_posts',
                inputJson: JSON.stringify({ publish_phase: 'DRAFT', search: 'Local-First', limit: 10 }),
                inputAssets: [],
              },
              {
                callId: 'call-site-summary',
                targetRef: 'target-halo-1',
                consumerRef: 'consumer-reader',
                consumerDisplayName: 'Nimi Reader',
                operation: 'cms.get_site_summary',
                inputJson: JSON.stringify({}),
                inputAssets: [],
              },
              {
                callId: 'call-invalid-key',
                targetRef: 'target-halo-1',
                consumerRef: 'consumer-reader',
                consumerDisplayName: 'Nimi Reader',
                operation: 'cms.list_posts',
                inputJson: JSON.stringify({ unknown_key: true }),
                inputAssets: [],
              },
              {
                callId: 'call-invalid-json',
                targetRef: 'target-halo-1',
                consumerRef: 'consumer-reader',
                consumerDisplayName: 'Nimi Reader',
                operation: 'cms.get_site_summary',
                inputJson: '{malformed json',
                inputAssets: [],
              },
            ],
          };
        }
        await allCompleted;
        companion.stop();
        return { canceledCallIds: [], calls: [] };
      },
      completeProvider: async (req: { callId: string; resultJson: string; errorCode: string }) => {
        completions.push(req);
        if (completions.length >= 4) {
          resolveAllCompleted?.();
        }
        return {};
      },
      unregisterProvider: async () => ({}),
    } as unknown as CmsIntegrationClient;

    const companion = new HaloCmsCompanion(fakeIntegrationClient, backend2);
    await companion.serve();

    expect(registered).toHaveLength(1);
    expect(registered[0]?.integrationId).toBe(HALO_CMS_INTEGRATION_ID);
    expect(registered[0]?.operations.map((o) => o.name)).toEqual([
      'cms.list_posts',
      'cms.get_site_summary',
    ]);

    const byId = new Map(completions.map((c) => [c.callId, c]));

    const listResult = byId.get('call-list-posts');
    expect(listResult?.errorCode).toBe('');
    const listJson = listResult?.resultJson ?? '';
    // Ensure zero credentials/cookies/emails leaked
    expect(listJson).not.toContain(adminPassword);
    expect(listJson).not.toContain(adminEmail);
    expect(listJson).not.toContain(sessionJar2.get('SESSION')!);

    const parsedPosts = JSON.parse(listJson) as {
      is_setup: boolean;
      authenticated_scope: string;
      count: number;
      posts: Array<{ name: string; title: string; slug: string; publish_phase: string; published: boolean }>;
    };
    expect(parsedPosts.is_setup).toBe(true);
    expect(parsedPosts.authenticated_scope).toBe('console');
    expect(parsedPosts.count).toBeGreaterThanOrEqual(1);
    const matchedPost = parsedPosts.posts.find((p) => p.name === draftPostName);
    expect(matchedPost?.title).toBe(draftPostTitle);
    expect(matchedPost?.slug).toBe(draftPostSlug);
    expect(matchedPost?.publish_phase).toBe('DRAFT');
    expect(matchedPost?.published).toBe(false);

    const summaryResult = byId.get('call-site-summary');
    expect(summaryResult?.errorCode).toBe('');
    const summaryJson = summaryResult?.resultJson ?? '';
    expect(summaryJson).not.toContain(adminPassword);
    expect(summaryJson).not.toContain(adminEmail);
    expect(summaryJson).not.toContain(sessionJar2.get('SESSION')!);

    const parsedSummary = JSON.parse(summaryJson) as {
      is_setup: boolean;
      site_title: string;
      post_counts: { total: number; draft: number; published: number };
    };
    expect(parsedSummary.is_setup).toBe(true);
    expect(parsedSummary.site_title).toBe(siteTitle);
    expect(parsedSummary.post_counts.total).toBeGreaterThanOrEqual(1);
    expect(parsedSummary.post_counts.draft).toBeGreaterThanOrEqual(1);

    // Fail-closed invalid inputs
    expect(byId.get('call-invalid-key')?.errorCode).toBe('CMS_INVALID_INPUT');
    expect(byId.get('call-invalid-json')?.errorCode).toBe('CMS_INVALID_INPUT');

    // Direct fail-closed boundary checks
    await expect(
      companion.executeOperation('cms.list_posts', JSON.stringify({ publish_phase: 'BOGUS' }), new AbortController().signal),
    ).rejects.toThrow('CMS_INVALID_INPUT');
    await expect(
      companion.executeOperation('cms.list_posts', JSON.stringify({ limit: 500 }), new AbortController().signal),
    ).rejects.toThrow('CMS_INVALID_INPUT');
    await expect(
      companion.executeOperation('cms.get_site_summary', JSON.stringify({ unexpected: 1 }), new AbortController().signal),
    ).rejects.toThrow('CMS_INVALID_INPUT');

    // 9. Stop backend2 and verify PID exited cleanly (0 orphan java.exe)
    await backend2.stop();
    activeBackends.pop();
    expect(isProcessAlive(pid2)).toBe(false);
  });
});
