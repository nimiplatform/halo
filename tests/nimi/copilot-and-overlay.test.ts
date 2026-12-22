import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCopilotMessages,
  COPILOT_SLOT_ID,
} from '../../src/nimi/copilot.js';
import type { HaloPostView, HaloSiteSummaryView } from '../../src/nimi/halo-api.js';
import { attachHaloScopeLifecycle } from '../../src/nimi/shell-bootstrap.js';
import { mountHaloOverlayApp } from '../../src/overlay/app.js';

function makeSampleSiteSummary(): HaloSiteSummaryView {
  return {
    isSetup: true,
    authenticated: true,
    siteTitle: 'Field Notes Journal',
    locale: 'en',
    postCounts: {
      total: 2,
      published: 1,
      draft: 1,
      scheduled: 0,
    },
    stats: {
      posts: 2,
      categories: 2,
      tags: 3,
      visits: 42,
      comments: 3,
      upvotes: 7,
    },
    categories: [
      { name: 'cat-engineering', displayName: 'Engineering', slug: 'engineering', postCount: 1 },
      { name: 'cat-essays', displayName: 'Essays', slug: 'essays', postCount: 1 },
    ],
    tags: [
      { name: 'tag-local-first', displayName: 'Local-First', slug: 'local-first', postCount: 1 },
      { name: 'tag-java', displayName: 'Java 21', slug: 'java-21', postCount: 1 },
      { name: 'tag-writing', displayName: 'Writing', slug: 'writing', postCount: 1 },
    ],
  };
}

function makeSamplePosts(): HaloPostView[] {
  return [
    {
      name: 'post-draft-architecture',
      title: 'Designing Embedded Local-First Publishing Workflows',
      slug: 'designing-embedded-local-first-publishing-workflows',
      publishPhase: 'DRAFT',
      published: false,
      visible: 'PUBLIC',
      pinned: false,
      excerpt: 'Notes on combining Spring WebFlux and embedded H2 on desktop.',
      categories: ['cat-engineering'],
      tags: ['tag-local-first', 'tag-java'],
      categoryNames: ['Engineering'],
      tagNames: ['Local-First', 'Java 21'],
      permalink: '/archives/designing-embedded-local-first-publishing-workflows',
      publishTime: null,
      creationTimestamp: '2026-12-19T12:00:00Z',
    },
    {
      name: 'post-welcome',
      title: 'Hello Halo',
      slug: 'hello-halo',
      publishPhase: 'PUBLISHED',
      published: true,
      visible: 'PUBLIC',
      pinned: true,
      excerpt: 'Welcome to Field Notes Journal.',
      categories: ['cat-essays'],
      tags: ['tag-writing'],
      categoryNames: ['Essays'],
      tagNames: ['Writing'],
      permalink: '/archives/hello-halo',
      publishTime: '2026-12-18T08:00:00Z',
      creationTimestamp: '2026-12-18T08:00:00Z',
    },
  ];
}

describe('Halo Publishing Copilot & floating overlay', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('grounds outline-draft, seo-metadata, and editorial-review prompts in live Halo taxonomy and enforces no-auto-publish guardrail', () => {
    const summary = makeSampleSiteSummary();
    const posts = makeSamplePosts();
    const draftPost = posts[0]!;

    const draftMessages = buildCopilotMessages({
      mode: 'outline-draft',
      siteSummary: summary,
      selectedPost: null,
      recentPosts: posts,
      categories: summary.categories,
      tags: summary.tags,
      userPrompt: 'Write an outline about migrating a blog to local-first publishing.',
    });
    const draftSystem = draftMessages[0]?.text ?? '';
    expect(draftSystem).toContain('Field Notes Journal');
    expect(draftSystem).toContain('Engineering (engineering)');
    expect(draftSystem).toContain('Local-First (local-first)');
    expect(draftSystem).toContain('Designing Embedded Local-First Publishing Workflows');
    expect(draftSystem).toContain('Never claim to publish or auto-publish anything publicly');

    const seoMessages = buildCopilotMessages({
      mode: 'seo-metadata',
      siteSummary: summary,
      selectedPost: draftPost,
      selectedPostBody: '<p>Spring WebFlux and H2 R2DBC keep drafts responsive on desktop.</p>',
      recentPosts: posts,
    });
    const seoSystem = seoMessages[0]?.text ?? '';
    expect(seoSystem).toContain('Designing Embedded Local-First Publishing Workflows');
    expect(seoSystem).toContain('Spring WebFlux and H2 R2DBC keep drafts responsive on desktop.');
    expect(seoSystem).toContain('SEO metadata');

    const reviewMessages = buildCopilotMessages({
      mode: 'editorial-review',
      siteSummary: summary,
      selectedPost: draftPost,
      selectedPostBody: '# Intro\nEmbedded databases remove external server friction.',
      recentPosts: posts,
    });
    expect(reviewMessages[0]?.text).toContain('editorial review');
    expect(reviewMessages[0]?.text).toContain('Embedded databases remove external server friction.');
  });

  it('mounts non-intrusive floating drawer (Alt+H), streams copilot output grounded in live Halo posts, and respects passive nimi-shell lifecycle', async () => {
    const mount = document.createElement('div');
    mount.id = 'app';
    const shell = document.createElement('nimi-shell');
    shell.setAttribute('app-id', 'io.github.nimiplatform.halo');
    document.body.append(mount, shell);

    const summary = makeSampleSiteSummary();
    const posts = makeSamplePosts();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/nimi-halo/site-snapshot')) {
        return new Response(
          JSON.stringify({
            ok: true,
            isSetup: true,
            authenticated: true,
            authenticatedScope: 'console',
            workDir: '/tmp/halo-work',
            siteSummary: summary,
            posts,
            categories: summary.categories,
            tags: summary.tags,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/nimi-halo/post-content')) {
        return new Response(
          JSON.stringify({
            ok: true,
            name: 'post-draft-architecture',
            raw: '# Embedded Halo\nDraft content stored in H2.',
            content: '<h1>Embedded Halo</h1><p>Draft content stored in H2.</p>',
            rawType: 'markdown',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const streamDeltas = [
      '## Suggested Outline\n',
      '- Category: Engineering · Tags: Local-First, Java 21\n',
      '- Draft section ready to copy into Halo Console.',
    ];
    const requireRuntimeMock = vi.fn(async (args: { slotId?: string }) => {
      expect(args.slotId).toBe(COPILOT_SLOT_ID);
      const scopeController = new AbortController();
      return {
        ok: true as const,
        scope: {
          signal: scopeController.signal,
          client: {
            ai: {
              text: {
                streamTurn: async () => ({
                  cancel: async () => undefined,
                  async *[Symbol.asyncIterator]() {
                    for (const text of streamDeltas) {
                      yield { type: 'delta' as const, text };
                    }
                    yield { type: 'completed' as const };
                  },
                }),
              },
            },
          },
        },
      };
    });

    const controller = mountHaloOverlayApp(mount, {
      skipIframeBoot: true,
      fetchImpl: fetchMock,
      requireRuntime: requireRuntimeMock as unknown as NonNullable<Parameters<typeof mountHaloOverlayApp>[1]>['requireRuntime'],
    });

    // Empty <nimi-shell> sibling must remain untouched outside #app.
    expect(shell.childElementCount).toBe(0);

    // Open via Alt+H keyboard shortcut.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', altKey: true }));
    await vi.waitFor(() => {
      const drawer = mount.querySelector('[data-testid="nimi-halo-copilot-drawer"]');
      expect(drawer?.classList.contains('is-open')).toBe(true);
    });
    await vi.waitFor(() => {
      const ctx = mount.querySelector('[data-testid="nimi-halo-site-context"]')?.textContent ?? '';
      expect(ctx).toContain('Field Notes Journal');
      expect(ctx).toContain('2 posts (1 drafts)');
    });

    // Select the live draft post and switch to SEO & Tags mode.
    const postSelect = mount.querySelector<HTMLSelectElement>('[data-testid="nimi-halo-post-select"]');
    expect(postSelect).toBeTruthy();
    if (postSelect) {
      postSelect.value = 'post-draft-architecture';
      postSelect.dispatchEvent(new Event('change'));
    }

    const seoChip = mount.querySelector<HTMLButtonElement>('[data-testid="nimi-halo-mode-seo-metadata"]');
    seoChip?.click();
    expect(controller.getMode()).toBe('seo-metadata');

    // Run Publishing Copilot and confirm streamed output appears in scrollable output box.
    const runBtn = mount.querySelector<HTMLButtonElement>('[data-testid="nimi-halo-run-btn"]');
    runBtn?.click();

    await vi.waitFor(() => {
      expect(controller.getOutputText()).toContain('Suggested Outline');
    });
    const outputEl = mount.querySelector('[data-testid="nimi-halo-output"]');
    expect(outputEl?.textContent).toContain('Engineering');

    // Explicit revocation clears transient AI prose.
    shell.dispatchEvent(new CustomEvent('nimi:revoked'));
    expect(controller.getOutputText()).toBe('');

    // Close via Escape.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(mount.querySelector('[data-testid="nimi-halo-copilot-drawer"]')?.classList.contains('is-open')).toBe(false);

    controller.destroy();
  });

  it('displays clear actionable Java 21 setup guidance and stops polling when Java 21 is missing', async () => {
    const mount = document.createElement('div');
    mount.id = 'app';
    document.body.append(mount);

    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({
        ok: false,
        errorCode: 'JAVA_21_REQUIRED',
        fatal: true,
        error: 'Java 21 or newer is required to run Halo, but no compatible Java runtime was found. Install Eclipse Temurin / OpenJDK 21 (JRE or JDK) from https://adoptium.net/, ensure Java 21 is available in JAVA_HOME or PATH (or set HALO_JAVA_BIN), and reopen Halo.',
      }),
      { status: 503, headers: { 'content-type': 'application/json' } },
    )) as unknown as typeof fetch;

    const controller = mountHaloOverlayApp(mount, {
      skipIframeBoot: false,
      fetchImpl: fetchMock,
    });

    await vi.waitFor(() => {
      const errorCard = mount.querySelector('[data-testid="halo-boot-error"]');
      expect(errorCard).not.toBeNull();
    });

    const errorCard = mount.querySelector('[data-testid="halo-boot-error"]');
    expect(errorCard?.textContent).toContain('Java 21 Runtime Required');
    expect(errorCard?.textContent).toContain('JAVA_HOME');
    expect(errorCard?.textContent).toContain('HALO_JAVA_BIN');
    expect(errorCard?.textContent).toContain('reopen Halo');
    expect(errorCard?.textContent).not.toMatch(/D:\\tools|jdk-21\.0\.12\.1\+1/iu);

    const downloadLink = errorCard?.querySelector<HTMLAnchorElement>('a[href^="https://adoptium.net/"]');
    expect(downloadLink).not.toBeNull();
    expect(downloadLink?.target).toBe('_blank');

    // Spinner is removed and floating Publishing Copilot trigger is hidden during fatal startup error.
    expect(mount.querySelector('.halo-boot-spinner')).toBeNull();
    expect(mount.querySelector('[data-testid="nimi-halo-copilot-btn"]')?.classList.contains('is-hidden')).toBe(true);

    // Polling stopped immediately after fatal JAVA_21_REQUIRED response (no endless loop / hang).
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    controller.destroy();
  });

  it('enforces App Shell 0.28.0 revocation, guest view=null, session-changed, and direct viewKey switch semantics', () => {
    // 1. Late mount when snapshot.revoked === true immediately invokes onAccountRevoked
    const revokedShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: true, view: null },
    });
    const onRevokedLate = vi.fn();
    const detachRevoked = attachHaloScopeLifecycle(revokedShell, {
      onAccountRevoked: onRevokedLate,
    });
    expect(onRevokedLate).toHaveBeenCalledTimes(1);
    expect(onRevokedLate).toHaveBeenCalledWith(expect.objectContaining({ reason: 'revoked', retained: false }));
    detachRevoked();

    // 2. Guest mode (snapshot.view === null, revoked === false) is NEVER treated as revoked
    const guestShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: false, view: null },
    });
    const onGuestRevoked = vi.fn();
    const detachGuest = attachHaloScopeLifecycle(guestShell, {
      onAccountRevoked: onGuestRevoked,
    });
    expect(onGuestRevoked).not.toHaveBeenCalled();
    detachGuest();

    // 3. Tracks stable viewKey from snapshot/detail (never ephemeral scope.viewKey),
    //    preserves same-view transient disconnect, and detects direct viewKey switch + session-changed
    const activeShell = Object.assign(new EventTarget(), {
      snapshot: { revoked: false, view: { viewKey: 'view-a' } },
    });
    const events: string[] = [];
    const detachActive = attachHaloScopeLifecycle(activeShell, {
      onConnected: (detail) => events.push(`connected:${detail.viewKey ?? 'none'}`),
      onTransientDisconnect: () => events.push('transient-disconnect'),
      onAccountRevoked: (detail) => events.push(`revoked:${detail.reason ?? 'unknown'}`),
    });

    activeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, viewKey: 'view-a', retained: true, reason: 'transient-disconnect' },
      }),
    );
    activeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: { viewKey: 'ephemeral-2' }, viewKey: 'view-a', retained: true, reason: 'connected' },
      }),
    );
    activeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: {}, viewKey: 'view-b', retained: false, reason: 'connected' },
      }),
    );
    activeShell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, viewKey: null, retained: false, reason: 'session-changed' },
      }),
    );

    expect(events).toEqual([
      'transient-disconnect',
      'connected:view-a',
      'revoked:session-changed',
      'connected:view-b',
      'revoked:session-changed',
    ]);
    detachActive();
  });

  it('blocks stale in-flight copilot stream write-back after mid-stream account switch or revocation', async () => {
    const mount = document.createElement('div');
    mount.id = 'app';
    const shell = document.createElement('nimi-shell');
    shell.setAttribute('app-id', 'io.github.nimiplatform.halo');
    Object.defineProperty(shell, 'snapshot', {
      configurable: true,
      value: { revoked: false, view: { viewKey: 'view-a' } },
    });
    document.body.append(mount, shell);

    const summary = makeSampleSiteSummary();
    const posts = makeSamplePosts();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/nimi-halo/site-snapshot')) {
        return new Response(
          JSON.stringify({
            ok: true,
            isSetup: true,
            authenticated: true,
            authenticatedScope: 'console',
            workDir: '/tmp/halo-work',
            siteSummary: summary,
            posts,
            categories: summary.categories,
            tags: summary.tags,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    let releaseSecondChunk: () => void = () => undefined;
    const secondChunkGate = new Promise<void>((resolve) => {
      releaseSecondChunk = resolve;
    });

    const requireRuntimeMock = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: new AbortController().signal,
        client: {
          ai: {
            text: {
              streamTurn: async () => ({
                cancel: async () => undefined,
                async *[Symbol.asyncIterator]() {
                  yield { type: 'delta' as const, text: 'Account A private blog outline' };
                  await secondChunkGate;
                  yield { type: 'delta' as const, text: ' stale trailing token' };
                  yield { type: 'completed' as const };
                },
              }),
            },
          },
        },
      },
    }));

    const controller = mountHaloOverlayApp(mount, {
      skipIframeBoot: true,
      fetchImpl: fetchMock,
      requireRuntime: requireRuntimeMock as unknown as NonNullable<Parameters<typeof mountHaloOverlayApp>[1]>['requireRuntime'],
    });

    controller.openDrawer();
    const promptInput = mount.querySelector<HTMLTextAreaElement>('[data-testid="nimi-halo-prompt"]')!;
    promptInput.value = 'User authored draft prompt';
    const runBtn = mount.querySelector<HTMLButtonElement>('[data-testid="nimi-halo-run-btn"]')!;
    runBtn.click();

    await vi.waitFor(() => {
      expect(controller.getOutputText()).toBe('Account A private blog outline');
    });

    // Direct viewKey switch mid-stream aborts and wipes Account A's prose
    shell.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: {}, viewKey: 'view-b', retained: false, reason: 'connected' },
      }),
    );
    expect(controller.getOutputText()).toBe('');

    // Release aborted stream -> canceled result MUST NOT write Account A text back
    releaseSecondChunk();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(controller.getOutputText()).toBe('');
    expect(mount.querySelector('[data-testid="nimi-halo-output"]')?.textContent).not.toContain(
      'Account A private blog outline',
    );
    expect(mount.querySelector('[data-testid="nimi-halo-status"]')?.textContent).toBe('');
    // User's local prompt draft stays intact
    expect(promptInput.value).toBe('User authored draft prompt');

    controller.destroy();
  });
});
