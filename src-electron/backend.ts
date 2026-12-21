import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const NIMI_HALO_API_PREFIX = '/api/nimi-halo/';

export function isNimiHaloApiPath(pathname: string): boolean {
  return pathname === '/api/nimi-halo' || pathname.startsWith(NIMI_HALO_API_PREFIX);
}

export type HaloPublishPhase = 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED' | 'FAILED';

export interface HaloCategorySummary {
  readonly name: string;
  readonly displayName: string;
  readonly slug: string;
  readonly postCount: number;
}

export interface HaloTagSummary {
  readonly name: string;
  readonly displayName: string;
  readonly slug: string;
  readonly postCount: number;
}

export interface HaloPostSummary {
  readonly name: string;
  readonly title: string;
  readonly slug: string;
  readonly publishPhase: HaloPublishPhase;
  readonly published: boolean;
  readonly visible: string;
  readonly pinned: boolean;
  readonly excerpt: string;
  readonly categories: readonly string[];
  readonly tags: readonly string[];
  readonly categoryNames: readonly string[];
  readonly tagNames: readonly string[];
  readonly permalink: string;
  readonly publishTime: string | null;
  readonly creationTimestamp: string | null;
}

export interface HaloPostContent {
  readonly name: string;
  readonly raw: string;
  readonly content: string;
  readonly rawType: string;
}

export interface HaloListPostsOptions {
  readonly publishPhase?: HaloPublishPhase;
  readonly search?: string;
  readonly category?: string;
  readonly tag?: string;
  readonly limit?: number;
}

export interface HaloListPostsResult {
  readonly isSetup: boolean;
  readonly authenticatedScope: 'console' | 'public';
  readonly total: number;
  readonly posts: readonly HaloPostSummary[];
}

export interface HaloSiteSummary {
  readonly isSetup: boolean;
  readonly authenticated: boolean;
  readonly siteTitle: string;
  readonly locale: string;
  readonly postCounts: {
    readonly total: number;
    readonly published: number;
    readonly draft: number;
    readonly scheduled: number;
  };
  readonly stats: {
    readonly posts: number;
    readonly categories: number;
    readonly tags: number;
    readonly visits: number;
    readonly comments: number;
    readonly upvotes: number;
  };
  readonly categories: readonly HaloCategorySummary[];
  readonly tags: readonly HaloTagSummary[];
}

export interface HaloBackendOptions {
  readonly appRoot: string;
  readonly userDataDir: string;
  readonly packaged?: boolean;
  readonly javaPath?: string;
  readonly jarPath?: string;
  readonly startupTimeoutMs?: number;
  readonly maxHeapMb?: number;
  readonly cookieHeaderProvider?: () => string;
}

export interface HaloReadyInfo {
  readonly port: number;
  readonly host: string;
  readonly origin: string;
  readonly appUrl: string;
  readonly siteUrl: string;
  readonly workDir: string;
  readonly dbDir: string;
  readonly dbFilePath: string;
  readonly javaPath: string;
  readonly jarPath: string;
  readonly isSetup: boolean;
  readonly pid: number;
}

export const HALO_MIN_JAVA_MAJOR = 21;

export class HaloJavaRuntimeError extends Error {
  readonly code = 'JAVA_21_REQUIRED' as const;
  readonly detectedMajorVersion: number | null;
  readonly detectedPath: string | null;

  constructor(
    message: string,
    options: {
      readonly detectedMajorVersion?: number | null;
      readonly detectedPath?: string | null;
    } = {},
  ) {
    super(message);
    this.name = 'HaloJavaRuntimeError';
    this.detectedMajorVersion = options.detectedMajorVersion ?? null;
    this.detectedPath = options.detectedPath ?? null;
  }
}

export interface ResolveJavaBinaryOptions {
  readonly packaged?: boolean;
  readonly explicitPath?: string;
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  readonly resourcesPath?: string | null;
  readonly existsSyncImpl?: typeof existsSync;
  readonly readdirSyncImpl?: typeof readdirSync;
  readonly probeVersionImpl?: (javaPath: string) => number | null;
}

function javaExecutableName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'java.exe' : 'java';
}

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/gu, '/');
}

function getElectronResourcesPath(): string | null {
  const value = (process as NodeJS.Process & { readonly resourcesPath?: unknown }).resourcesPath;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function parseJavaMajorVersion(versionOutput: string): number | null {
  const quoted = versionOutput.match(/version\s+"([^"]+)"/iu)?.[1]?.trim();
  if (quoted) {
    const legacyMatch = quoted.match(/^1\.(\d+)/u);
    if (legacyMatch?.[1]) {
      const major = Number.parseInt(legacyMatch[1], 10);
      return Number.isSafeInteger(major) ? major : null;
    }
    const modernMatch = quoted.match(/^(\d+)/u);
    if (modernMatch?.[1]) {
      const major = Number.parseInt(modernMatch[1], 10);
      return Number.isSafeInteger(major) ? major : null;
    }
  }
  const unquoted = versionOutput.match(/\b(?:openjdk|java)\s+(?:1\.)?(\d+)(?:\.\d+)?/iu)?.[1];
  if (unquoted) {
    const major = Number.parseInt(unquoted, 10);
    return Number.isSafeInteger(major) ? major : null;
  }
  return null;
}

export function probeJavaMajorVersion(javaPath: string): number | null {
  const result = spawnSync(javaPath, ['-version'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  });
  if (result.error || result.status !== 0) {
    return null;
  }
  return parseJavaMajorVersion(`${result.stderr || ''}\n${result.stdout || ''}`);
}

export function collectStandardJavaCandidates(options: {
  readonly packaged?: boolean;
  readonly explicitPath?: string;
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  readonly resourcesPath?: string | null;
  readonly existsSyncImpl?: typeof existsSync;
  readonly readdirSyncImpl?: typeof readdirSync;
} = {}): string[] {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const existsCheck = options.existsSyncImpl ?? existsSync;
  const readdirCheck = options.readdirSyncImpl ?? readdirSync;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const exeName = javaExecutableName(platform);

  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (rawPath: string | undefined): void => {
    const trimmed = rawPath?.trim();
    if (!trimmed) return;
    const key = platform === 'win32' ? trimmed.toLowerCase() : trimmed;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(trimmed);
  };

  addCandidate(options.explicitPath);
  addCandidate(env.HALO_JAVA_BIN);

  const resourcesPath = options.resourcesPath !== undefined
    ? options.resourcesPath
    : getElectronResourcesPath();
  if (options.packaged && resourcesPath) {
    addCandidate(pathApi.join(resourcesPath, 'halo-runtime', 'jre', 'bin', exeName));
  }

  const envJavaHome = env.JAVA_HOME?.trim();
  if (envJavaHome) {
    addCandidate(pathApi.join(envJavaHome, 'bin', exeName));
  }

  const pathEnv = env.PATH || env.Path || '';
  const pathDelimiter = platform === 'win32' ? ';' : ':';
  for (const dir of pathEnv.split(pathDelimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    addCandidate(pathApi.join(trimmed, exeName));
  }

  if (platform === 'win32') {
    const programFiles = env.ProgramFiles?.trim() || 'C:\\Program Files';
    const vendorRoots = [
      pathApi.join(programFiles, 'Eclipse Adoptium'),
      pathApi.join(programFiles, 'Java'),
      pathApi.join(programFiles, 'Microsoft'),
      pathApi.join(programFiles, 'Amazon Corretto'),
      pathApi.join(programFiles, 'Zulu'),
      pathApi.join(programFiles, 'BellSoft'),
    ];
    for (const root of vendorRoots) {
      if (!existsCheck(root)) continue;
      try {
        const dirs = readdirCheck(root, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(root, entry.name))
          .sort((a, b) => b.localeCompare(a));
        for (const dir of dirs) {
          addCandidate(pathApi.join(dir, 'bin', exeName));
        }
      } catch {
        // Ignore unreadable standard system Java directory.
      }
    }
  } else if (platform === 'darwin') {
    const jvmRoot = '/Library/Java/JavaVirtualMachines';
    if (existsCheck(jvmRoot)) {
      try {
        const dirs = readdirCheck(jvmRoot, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(jvmRoot, entry.name, 'Contents', 'Home', 'bin', exeName))
          .sort((a, b) => b.localeCompare(a));
        for (const candidate of dirs) {
          addCandidate(candidate);
        }
      } catch {
        // Ignore unreadable JVM directory.
      }
    }
    for (const candidate of [
      '/opt/homebrew/opt/openjdk@21/bin/java',
      '/opt/homebrew/opt/openjdk/bin/java',
      '/usr/local/opt/openjdk@21/bin/java',
      '/usr/local/opt/openjdk/bin/java',
    ]) {
      addCandidate(candidate);
    }
  } else {
    for (const jvmRoot of ['/usr/lib/jvm', '/usr/lib64/jvm']) {
      if (!existsCheck(jvmRoot)) continue;
      try {
        const dirs = readdirCheck(jvmRoot, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(jvmRoot, entry.name, 'bin', exeName))
          .sort((a, b) => b.localeCompare(a));
        for (const candidate of dirs) {
          addCandidate(candidate);
        }
      } catch {
        // Ignore unreadable JVM directory.
      }
    }
    for (const candidate of [
      '/usr/lib/jvm/java-21-openjdk-amd64/bin/java',
      '/usr/lib/jvm/java-21-openjdk/bin/java',
      '/usr/lib/jvm/temurin-21-jdk/bin/java',
    ]) {
      addCandidate(candidate);
    }
  }

  return candidates;
}

export function resolveJavaBinaryPath(options: ResolveJavaBinaryOptions = {}): string {
  const existsCheck = options.existsSyncImpl ?? existsSync;
  const probeVersion = options.probeVersionImpl ?? probeJavaMajorVersion;
  const candidates = collectStandardJavaCandidates(options);

  let incompatible: { readonly path: string; readonly major: number } | null = null;
  for (const candidate of candidates) {
    if (!existsCheck(candidate)) {
      continue;
    }
    const major = probeVersion(candidate);
    if (major !== null && major >= HALO_MIN_JAVA_MAJOR) {
      return candidate;
    }
    if (major !== null && !incompatible) {
      incompatible = { path: candidate, major };
    }
  }

  if (incompatible) {
    throw new HaloJavaRuntimeError(
      `Java 21 or newer is required to run Halo (found Java ${incompatible.major}). Install Eclipse Temurin / OpenJDK 21 (JRE or JDK) from https://adoptium.net/, ensure Java 21 is available in JAVA_HOME or PATH (or set HALO_JAVA_BIN), and reopen Halo.`,
      {
        detectedMajorVersion: incompatible.major,
        detectedPath: incompatible.path,
      },
    );
  }

  throw new HaloJavaRuntimeError(
    'Java 21 or newer is required to run Halo, but no compatible Java runtime was found. Install Eclipse Temurin / OpenJDK 21 (JRE or JDK) from https://adoptium.net/, ensure Java 21 is available in JAVA_HOME or PATH (or set HALO_JAVA_BIN), and reopen Halo.',
  );
}

export function resolveHaloJarPath(
  appRoot: string,
  packaged: boolean,
  explicitJarPath?: string,
): string {
  if (explicitJarPath?.trim() && existsSync(explicitJarPath.trim())) {
    return explicitJarPath.trim();
  }

  const resourcesPath = getElectronResourcesPath();
  if (packaged && resourcesPath) {
    const packagedJar = path.join(resourcesPath, 'halo-runtime', 'halo.jar');
    if (existsSync(packagedJar)) {
      return packagedJar;
    }
  }

  const localJar = path.join(appRoot, 'dist-electron', 'bin', 'halo.jar');
  if (existsSync(localJar)) {
    return localJar;
  }

  throw new Error(
    `Compiled Halo Boot JAR not found at ${localJar}. Run "pnpm run build:backend" to compile upstream Halo.`,
  );
}

function selectEphemeralLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port: 0, exclusive: true }, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => {
        if (!boundPort) {
          reject(new Error('Unable to allocate an ephemeral loopback port for Halo.'));
          return;
        }
        resolve(boundPort);
      });
    });
  });
}

function buildJavaChildEnv(javaPath: string, workDir: string, tmpDir: string): Record<string, string | undefined> {
  const baseEnv = process.env;
  const javaHome = path.dirname(path.dirname(javaPath));
  const localAppData = baseEnv.LOCALAPPDATA
    || (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Local') : undefined);
  const appData = baseEnv.APPDATA
    || (process.platform === 'win32' ? path.join(os.homedir(), 'AppData', 'Roaming') : undefined);
  return {
    ...baseEnv,
    JAVA_HOME: javaHome,
    HOME: workDir,
    USERPROFILE: baseEnv.USERPROFILE || os.homedir(),
    LOCALAPPDATA: localAppData,
    APPDATA: appData,
    TEMP: tmpDir,
    TMP: tmpDir,
    TMPDIR: tmpDir,
    PATH: `${path.dirname(javaPath)}${path.delimiter}${baseEnv.PATH || baseEnv.Path || ''}`,
  };
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function normalizePublishPhase(rawPhase: unknown, published: boolean): HaloPublishPhase {
  if (typeof rawPhase === 'string') {
    const upper = rawPhase.trim().toUpperCase();
    if (upper === 'DRAFT' || upper === 'PENDING_APPROVAL' || upper === 'PUBLISHED' || upper === 'FAILED') {
      return upper;
    }
  }
  return published ? 'PUBLISHED' : 'DRAFT';
}

interface RawCategoryOrTag {
  readonly metadata?: { readonly name?: unknown };
  readonly spec?: { readonly displayName?: unknown; readonly slug?: unknown };
  readonly status?: { readonly postCount?: unknown; readonly visiblePostCount?: unknown };
}

interface RawPostLike {
  readonly metadata?: {
    readonly name?: unknown;
    readonly creationTimestamp?: unknown;
    readonly labels?: Record<string, unknown>;
  };
  readonly spec?: {
    readonly title?: unknown;
    readonly slug?: unknown;
    readonly publish?: unknown;
    readonly publishTime?: unknown;
    readonly pinned?: unknown;
    readonly visible?: unknown;
    readonly excerpt?: { readonly raw?: unknown };
    readonly categories?: unknown;
    readonly tags?: unknown;
  };
  readonly status?: {
    readonly phase?: unknown;
    readonly permalink?: unknown;
    readonly excerpt?: unknown;
  };
}

function mapCategorySummary(item: RawCategoryOrTag): HaloCategorySummary | null {
  const name = typeof item.metadata?.name === 'string' ? item.metadata.name.trim() : '';
  if (!name) return null;
  const displayName = typeof item.spec?.displayName === 'string' && item.spec.displayName.trim()
    ? item.spec.displayName.trim()
    : name;
  const slug = typeof item.spec?.slug === 'string' ? item.spec.slug.trim() : name;
  const postCountRaw = item.status?.postCount ?? item.status?.visiblePostCount ?? 0;
  const postCount = typeof postCountRaw === 'number' && Number.isFinite(postCountRaw) ? postCountRaw : 0;
  return { name, displayName, slug, postCount };
}

function mapTagSummary(item: RawCategoryOrTag): HaloTagSummary | null {
  const name = typeof item.metadata?.name === 'string' ? item.metadata.name.trim() : '';
  if (!name) return null;
  const displayName = typeof item.spec?.displayName === 'string' && item.spec.displayName.trim()
    ? item.spec.displayName.trim()
    : name;
  const slug = typeof item.spec?.slug === 'string' ? item.spec.slug.trim() : name;
  const postCountRaw = item.status?.postCount ?? item.status?.visiblePostCount ?? 0;
  const postCount = typeof postCountRaw === 'number' && Number.isFinite(postCountRaw) ? postCountRaw : 0;
  return { name, displayName, slug, postCount };
}

function mapPostLike(
  rawPost: RawPostLike,
  resolvedCategories: readonly RawCategoryOrTag[] | undefined,
  resolvedTags: readonly RawCategoryOrTag[] | undefined,
): HaloPostSummary | null {
  const name = typeof rawPost.metadata?.name === 'string' ? rawPost.metadata.name.trim() : '';
  if (!name) return null;
  const spec = rawPost.spec ?? {};
  const status = rawPost.status ?? {};
  const labels = rawPost.metadata?.labels ?? {};
  const publishedLabel = labels['content.halo.run/published'];
  const published = publishedLabel === 'true'
    || spec.publish === true
    || (typeof status.phase === 'string' && status.phase.toUpperCase() === 'PUBLISHED');
  const publishPhase = normalizePublishPhase(status.phase, published);

  const categoryIds = Array.isArray(spec.categories)
    ? spec.categories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];
  const tagIds = Array.isArray(spec.tags)
    ? spec.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const categoryNames = Array.isArray(resolvedCategories)
    ? resolvedCategories
      .map((c) => (typeof c.spec?.displayName === 'string' && c.spec.displayName.trim()
        ? c.spec.displayName.trim()
        : typeof c.metadata?.name === 'string' ? c.metadata.name.trim() : ''))
      .filter(Boolean)
    : categoryIds;

  const tagNames = Array.isArray(resolvedTags)
    ? resolvedTags
      .map((t) => (typeof t.spec?.displayName === 'string' && t.spec.displayName.trim()
        ? t.spec.displayName.trim()
        : typeof t.metadata?.name === 'string' ? t.metadata.name.trim() : ''))
      .filter(Boolean)
    : tagIds;

  const excerptRaw = typeof status.excerpt === 'string' && status.excerpt.trim()
    ? status.excerpt.trim()
    : typeof spec.excerpt?.raw === 'string' ? spec.excerpt.raw.trim() : '';

  return {
    name,
    title: typeof spec.title === 'string' && spec.title.trim() ? spec.title.trim() : '(Untitled)',
    slug: typeof spec.slug === 'string' ? spec.slug.trim() : '',
    publishPhase,
    published,
    visible: typeof spec.visible === 'string' ? spec.visible : 'PUBLIC',
    pinned: Boolean(spec.pinned),
    excerpt: excerptRaw,
    categories: categoryIds,
    tags: tagIds,
    categoryNames,
    tagNames,
    permalink: typeof status.permalink === 'string' ? status.permalink : '',
    publishTime: typeof spec.publishTime === 'string' ? spec.publishTime : null,
    creationTimestamp: typeof rawPost.metadata?.creationTimestamp === 'string' ? rawPost.metadata.creationTimestamp : null,
  };
}

export class HaloBackend {
  private readonly workDir: string;
  private readonly dbDir: string;
  private readonly dbFilePath: string;
  private readonly logsDir: string;
  private readonly tmpDir: string;
  private readonly readyPromise: Promise<HaloReadyInfo>;

  private cookieHeaderProvider?: () => string;
  private child: ChildProcessWithoutNullStreams | null = null;
  private readyInfo: HaloReadyInfo | null = null;
  private stopped = false;
  private stopPromise: Promise<void> | null = null;
  private readonly recentLogs: string[] = [];

  constructor(private readonly options: HaloBackendOptions) {
    this.workDir = path.join(options.userDataDir, 'halo-work');
    this.dbDir = path.join(this.workDir, 'db');
    this.dbFilePath = path.join(this.dbDir, 'halo-next.mv.db');
    this.logsDir = path.join(this.workDir, 'logs');
    this.tmpDir = path.join(this.workDir, 'tmp');
    this.cookieHeaderProvider = options.cookieHeaderProvider;
    this.readyPromise = this.start();
  }

  setCookieHeaderProvider(provider: (() => string) | undefined): void {
    this.cookieHeaderProvider = provider;
  }

  getWorkDir(): string {
    return this.workDir;
  }

  getDbFilePath(): string {
    return this.dbFilePath;
  }

  getOrigin(): string | null {
    return this.readyInfo?.origin ?? null;
  }

  getHost(): string | null {
    return this.readyInfo?.host ?? null;
  }

  getChildPid(): number | null {
    return this.child?.pid ?? this.readyInfo?.pid ?? null;
  }

  waitForReady(): Promise<HaloReadyInfo> {
    return this.readyPromise;
  }

  private getAuthHeaders(accept = 'application/json'): Record<string, string> {
    const headers: Record<string, string> = { Accept: accept };
    const cookieHeader = this.cookieHeaderProvider?.().trim();
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }
    return headers;
  }

  async getReadiness(signal?: AbortSignal): Promise<{ readonly status: string }> {
    const info = await this.waitForReady();
    const response = await fetch(`${info.origin}/actuator/health/readiness`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) {
      throw new Error(`Halo readiness endpoint returned HTTP ${response.status}`);
    }
    const payload = (await response.json()) as { status?: unknown };
    return { status: typeof payload.status === 'string' ? payload.status : 'UNKNOWN' };
  }

  async getSetupStatus(signal?: AbortSignal): Promise<{ readonly isSetup: boolean }> {
    const info = await this.waitForReady();
    return this.probeSetupStatus(info.origin, signal);
  }

  private async probeSetupStatus(origin: string, signal?: AbortSignal): Promise<{ readonly isSetup: boolean }> {
    const response = await fetch(`${origin}/system/setup`, {
      method: 'GET',
      headers: { Accept: 'text/html' },
      redirect: 'manual',
      signal,
    });
    // SystemSetupEndpoint redirects (302 -> /console) once setup is complete, and renders 200 setup form before setup.
    return { isSetup: response.status >= 300 && response.status < 400 };
  }

  async getGlobalInfo(signal?: AbortSignal): Promise<{
    readonly siteTitle: string;
    readonly locale: string;
    readonly timeZone: string;
  }> {
    const info = await this.waitForReady();
    const response = await fetch(`${info.origin}/actuator/globalinfo`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) {
      return { siteTitle: 'Halo', locale: 'en', timeZone: 'UTC' };
    }
    const payload = (await response.json()) as {
      siteTitle?: unknown;
      locale?: unknown;
      timeZone?: unknown;
    };
    return {
      siteTitle: typeof payload.siteTitle === 'string' && payload.siteTitle.trim() ? payload.siteTitle.trim() : 'Halo',
      locale: typeof payload.locale === 'string' && payload.locale.trim() ? payload.locale.trim() : 'en',
      timeZone: typeof payload.timeZone === 'string' && payload.timeZone.trim() ? payload.timeZone.trim() : 'UTC',
    };
  }

  async listCategories(signal?: AbortSignal): Promise<HaloCategorySummary[]> {
    const info = await this.waitForReady();
    const authHeaders = this.getAuthHeaders();

    if (authHeaders.Cookie) {
      try {
        const res = await fetch(`${info.origin}/apis/content.halo.run/v1alpha1/categories?page=1&size=100`, {
          method: 'GET',
          headers: authHeaders,
          signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { items?: RawCategoryOrTag[] };
          return (data.items ?? [])
            .map(mapCategorySummary)
            .filter((item): item is HaloCategorySummary => item !== null);
        }
      } catch {
        // Fall through to public API.
      }
    }

    try {
      const res = await fetch(`${info.origin}/apis/api.content.halo.run/v1alpha1/categories?page=1&size=100`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: RawCategoryOrTag[] };
      return (data.items ?? [])
        .map(mapCategorySummary)
        .filter((item): item is HaloCategorySummary => item !== null);
    } catch {
      return [];
    }
  }

  async listTags(signal?: AbortSignal): Promise<HaloTagSummary[]> {
    const info = await this.waitForReady();
    const authHeaders = this.getAuthHeaders();

    if (authHeaders.Cookie) {
      try {
        const res = await fetch(`${info.origin}/apis/content.halo.run/v1alpha1/tags?page=1&size=100`, {
          method: 'GET',
          headers: authHeaders,
          signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { items?: RawCategoryOrTag[] };
          return (data.items ?? [])
            .map(mapTagSummary)
            .filter((item): item is HaloTagSummary => item !== null);
        }
      } catch {
        // Fall through to public API.
      }
    }

    try {
      const res = await fetch(`${info.origin}/apis/api.content.halo.run/v1alpha1/tags?page=1&size=100`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { items?: RawCategoryOrTag[] };
      return (data.items ?? [])
        .map(mapTagSummary)
        .filter((item): item is HaloTagSummary => item !== null);
    } catch {
      return [];
    }
  }

  async listPosts(options: HaloListPostsOptions = {}, signal?: AbortSignal): Promise<HaloListPostsResult> {
    const info = await this.waitForReady();
    const { isSetup } = await this.probeSetupStatus(info.origin, signal);
    const limit = Math.max(1, Math.min(100, options.limit ?? 50));
    const authHeaders = this.getAuthHeaders();

    if (authHeaders.Cookie) {
      const params = new URLSearchParams();
      params.set('page', '1');
      params.set('size', String(options.tag ? 100 : limit));
      if (options.publishPhase) {
        params.set('publishPhase', options.publishPhase);
      }
      if (options.search) {
        params.set('keyword', options.search);
      }
      if (options.category) {
        params.set('categoryWithChildren', options.category);
      }

      const res = await fetch(`${info.origin}/apis/api.console.halo.run/v1alpha1/posts?${params.toString()}`, {
        method: 'GET',
        headers: authHeaders,
        signal,
      });

      if (res.ok) {
        const payload = (await res.json()) as {
          total?: unknown;
          items?: Array<{
            post?: RawPostLike;
            categories?: RawCategoryOrTag[];
            tags?: RawCategoryOrTag[];
          }>;
        };
        let mapped = (payload.items ?? [])
          .map((entry) => (entry.post ? mapPostLike(entry.post, entry.categories, entry.tags) : null))
          .filter((item): item is HaloPostSummary => item !== null);

        if (options.tag) {
          const needle = options.tag.toLowerCase();
          mapped = mapped.filter(
            (post) => post.tags.some((t) => t.toLowerCase() === needle)
              || post.tagNames.some((t) => t.toLowerCase() === needle),
          );
        }

        const total = options.tag
          ? mapped.length
          : (typeof payload.total === 'number' && Number.isFinite(payload.total) ? payload.total : mapped.length);

        return {
          isSetup,
          authenticatedScope: 'console',
          total,
          posts: mapped.slice(0, limit),
        };
      }
    }

    // Fallback to public content API (returns published PUBLIC posts with zero credentials).
    if (options.publishPhase && options.publishPhase !== 'PUBLISHED') {
      return {
        isSetup,
        authenticatedScope: 'public',
        total: 0,
        posts: [],
      };
    }

    const publicUrl = `${info.origin}/apis/api.content.halo.run/v1alpha1/posts?page=1&size=100`;
    const publicRes = await fetch(publicUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!publicRes.ok) {
      return {
        isSetup,
        authenticatedScope: 'public',
        total: 0,
        posts: [],
      };
    }

    const publicPayload = (await publicRes.json()) as {
      total?: unknown;
      items?: Array<RawPostLike & { categories?: RawCategoryOrTag[]; tags?: RawCategoryOrTag[] }>;
    };

    let posts = (publicPayload.items ?? [])
      .map((entry) => mapPostLike(entry, entry.categories, entry.tags))
      .filter((item): item is HaloPostSummary => item !== null);

    if (options.search) {
      const needle = options.search.toLowerCase();
      posts = posts.filter(
        (post) => post.title.toLowerCase().includes(needle)
          || post.slug.toLowerCase().includes(needle)
          || post.excerpt.toLowerCase().includes(needle),
      );
    }
    if (options.category) {
      const needle = options.category.toLowerCase();
      posts = posts.filter(
        (post) => post.categories.some((c) => c.toLowerCase() === needle)
          || post.categoryNames.some((c) => c.toLowerCase() === needle),
      );
    }
    if (options.tag) {
      const needle = options.tag.toLowerCase();
      posts = posts.filter(
        (post) => post.tags.some((t) => t.toLowerCase() === needle)
          || post.tagNames.some((t) => t.toLowerCase() === needle),
      );
    }

    return {
      isSetup,
      authenticatedScope: 'public',
      total: posts.length,
      posts: posts.slice(0, limit),
    };
  }

  async getPostContent(postName: string, signal?: AbortSignal): Promise<HaloPostContent | null> {
    const trimmed = postName.trim();
    if (!trimmed || trimmed.length > 128 || !/^[A-Za-z0-9._-]+$/u.test(trimmed)) {
      return null;
    }

    const info = await this.waitForReady();
    const authHeaders = this.getAuthHeaders();

    if (authHeaders.Cookie) {
      try {
        const res = await fetch(
          `${info.origin}/apis/api.console.halo.run/v1alpha1/posts/${encodeURIComponent(trimmed)}/head-content`,
          { method: 'GET', headers: authHeaders, signal },
        );
        if (res.ok) {
          const payload = (await res.json()) as {
            raw?: unknown;
            content?: unknown;
            rawType?: unknown;
          };
          return {
            name: trimmed,
            raw: typeof payload.raw === 'string' ? payload.raw : '',
            content: typeof payload.content === 'string' ? payload.content : '',
            rawType: typeof payload.rawType === 'string' ? payload.rawType : 'HTML',
          };
        }
      } catch {
        // Fall through to public post API.
      }
    }

    try {
      const res = await fetch(
        `${info.origin}/apis/api.content.halo.run/v1alpha1/posts/${encodeURIComponent(trimmed)}`,
        { method: 'GET', headers: { Accept: 'application/json' }, signal },
      );
      if (!res.ok) return null;
      const payload = (await res.json()) as {
        content?: { raw?: unknown; content?: unknown; rawType?: unknown };
        spec?: { excerpt?: { raw?: unknown } };
      };
      const raw = typeof payload.content?.raw === 'string'
        ? payload.content.raw
        : typeof payload.spec?.excerpt?.raw === 'string' ? payload.spec.excerpt.raw : '';
      const content = typeof payload.content?.content === 'string' ? payload.content.content : raw;
      const rawType = typeof payload.content?.rawType === 'string' ? payload.content.rawType : 'HTML';
      return { name: trimmed, raw, content, rawType };
    } catch {
      return null;
    }
  }

  async getSiteSummary(signal?: AbortSignal): Promise<HaloSiteSummary> {
    const info = await this.waitForReady();
    const [setup, globalInfo, categories, tags] = await Promise.all([
      this.probeSetupStatus(info.origin, signal),
      this.getGlobalInfo(signal),
      this.listCategories(signal),
      this.listTags(signal),
    ]);

    let publicStats = { visit: 0, upvote: 0, comment: 0, post: 0, category: categories.length };
    try {
      const res = await fetch(`${info.origin}/apis/api.halo.run/v1alpha1/stats/-`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (res.ok) {
        const data = (await res.json()) as Partial<typeof publicStats>;
        publicStats = {
          visit: typeof data.visit === 'number' ? data.visit : 0,
          upvote: typeof data.upvote === 'number' ? data.upvote : 0,
          comment: typeof data.comment === 'number' ? data.comment : 0,
          post: typeof data.post === 'number' ? data.post : 0,
          category: typeof data.category === 'number' ? data.category : categories.length,
        };
      }
    } catch {
      // Keep zero defaults if site is not initialized yet.
    }

    let authenticated = false;
    let postCounts = {
      total: publicStats.post,
      published: publicStats.post,
      draft: 0,
      scheduled: 0,
    };

    const authHeaders = this.getAuthHeaders();
    if (authHeaders.Cookie) {
      try {
        const countsRes = await fetch(`${info.origin}/apis/api.console.halo.run/v1alpha1/posts/stats`, {
          method: 'GET',
          headers: authHeaders,
          signal,
        });
        if (countsRes.ok) {
          authenticated = true;
          const counts = (await countsRes.json()) as {
            all?: unknown;
            published?: unknown;
            draft?: unknown;
            scheduled?: unknown;
          };
          postCounts = {
            total: typeof counts.all === 'number' ? counts.all : publicStats.post,
            published: typeof counts.published === 'number' ? counts.published : publicStats.post,
            draft: typeof counts.draft === 'number' ? counts.draft : 0,
            scheduled: typeof counts.scheduled === 'number' ? counts.scheduled : 0,
          };
        }
      } catch {
        // Stay on public counts.
      }

      if (authenticated) {
        try {
          const dashRes = await fetch(`${info.origin}/apis/api.console.halo.run/v1alpha1/stats`, {
            method: 'GET',
            headers: authHeaders,
            signal,
          });
          if (dashRes.ok) {
            const dash = (await dashRes.json()) as {
              posts?: unknown;
              visits?: unknown;
              comments?: unknown;
              upvotes?: unknown;
            };
            if (typeof dash.posts === 'number') publicStats.post = dash.posts;
            if (typeof dash.visits === 'number') publicStats.visit = dash.visits;
            if (typeof dash.comments === 'number') publicStats.comment = dash.comments;
            if (typeof dash.upvotes === 'number') publicStats.upvote = dash.upvotes;
          }
        } catch {
          // Ignore optional dashboard stats error.
        }
      }
    }

    return {
      isSetup: setup.isSetup,
      authenticated,
      siteTitle: globalInfo.siteTitle,
      locale: globalInfo.locale,
      postCounts,
      stats: {
        posts: Math.max(postCounts.total, publicStats.post),
        categories: Math.max(categories.length, publicStats.category),
        tags: tags.length,
        visits: publicStats.visit,
        comments: publicStats.comment,
        upvotes: publicStats.upvote,
      },
      categories,
      tags,
    };
  }

  private pushLogLine(chunk: string): void {
    for (const line of chunk.split(/\r?\n/u)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      this.recentLogs.push(trimmed);
      if (this.recentLogs.length > 80) {
        this.recentLogs.shift();
      }
    }
  }

  private async start(): Promise<HaloReadyInfo> {
    const javaPath = resolveJavaBinaryPath({
      packaged: this.options.packaged,
      explicitPath: this.options.javaPath,
    });
    const jarPath = resolveHaloJarPath(
      this.options.appRoot,
      Boolean(this.options.packaged),
      this.options.jarPath,
    );

    await Promise.all([
      mkdir(this.workDir, { recursive: true }),
      mkdir(this.dbDir, { recursive: true }),
      mkdir(this.logsDir, { recursive: true }),
      mkdir(this.tmpDir, { recursive: true }),
    ]);

    const port = await selectEphemeralLoopbackPort();
    const host = `127.0.0.1:${port}`;
    const origin = `http://${host}`;
    const maxHeapMb = Math.max(256, Math.min(2048, this.options.maxHeapMb ?? 512));

    const normalizedWorkDir = toPosixPath(this.workDir);
    const r2dbcUrl = `r2dbc:h2:file:///${normalizedWorkDir}/db/halo-next?MODE=MySQL&DB_CLOSE_ON_EXIT=FALSE&WRITE_DELAY=0`;
    const logFilePath = toPosixPath(path.join(this.logsDir, 'halo.log'));

    const args = [
      `-Xmx${maxHeapMb}m`,
      '-Djava.awt.headless=true',
      `-Duser.home=${this.workDir}`,
      `-Djava.io.tmpdir=${this.tmpDir}`,
      '-jar',
      jarPath,
      '--server.address=127.0.0.1',
      `--server.port=${port}`,
      `--halo.work-dir=${normalizedWorkDir}`,
      `--halo.external-url=${origin}`,
      `--spring.r2dbc.url=${r2dbcUrl}`,
      '--spring.sql.init.platform=h2',
      '--halo.security.frame-options.disabled=true',
      `--logging.file.name=${logFilePath}`,
    ];

    const child = spawn(javaPath, args, {
      cwd: this.workDir,
      env: buildJavaChildEnv(javaPath, this.workDir, this.tmpDir),
      stdio: 'pipe',
      windowsHide: true,
    });
    this.child = child;

    let earlyExitError: Error | null = null;
    child.stdout.on('data', (chunk: Buffer) => {
      this.pushLogLine(chunk.toString('utf8'));
    });
    child.stderr.on('data', (chunk: Buffer) => {
      this.pushLogLine(chunk.toString('utf8'));
    });
    child.once('error', (error) => {
      earlyExitError = error;
    });
    child.once('exit', (code, signal) => {
      if (!this.stopped && !this.readyInfo) {
        const tail = this.recentLogs.slice(-16).join('\n');
        earlyExitError = new Error(
          `Halo JVM exited before ready (code=${String(code)}, signal=${String(signal)}).${tail ? `\n${tail}` : ''}`,
        );
      }
    });

    const timeoutMs = this.options.startupTimeoutMs ?? 120_000;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      if (this.stopped) {
        throw new Error('Halo backend stopped before becoming ready.');
      }
      if (earlyExitError) {
        throw earlyExitError;
      }

      try {
        const response = await fetch(`${origin}/actuator/health/readiness`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) {
          const payload = (await response.json()) as { status?: unknown };
          if (payload.status === 'UP') {
            const setup = await this.probeSetupStatus(origin).catch(() => ({ isSetup: false }));
            const info: HaloReadyInfo = {
              port,
              host,
              origin,
              appUrl: `${origin}/console`,
              siteUrl: `${origin}/`,
              workDir: this.workDir,
              dbDir: this.dbDir,
              dbFilePath: this.dbFilePath,
              javaPath,
              jarPath,
              isSetup: setup.isSetup,
              pid: child.pid ?? 0,
            };
            this.readyInfo = info;
            return info;
          }
        }
      } catch {
        // Spring WebFlux + R2DBC H2 still initializing.
      }

      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    await this.stop();
    const tail = this.recentLogs.slice(-20).join('\n');
    throw new Error(
      `Timed out waiting ${timeoutMs}ms for Halo server on ${origin}.${tail ? `\n${tail}` : ''}`,
    );
  }

  stop(): Promise<void> {
    if (this.stopPromise) {
      return this.stopPromise;
    }
    this.stopped = true;
    this.stopPromise = this.performStop();
    return this.stopPromise;
  }

  private async performStop(): Promise<void> {
    const child = this.child;
    if (!child) {
      return;
    }
    const pid = child.pid;
    if (child.exitCode !== null || child.signalCode !== null) {
      this.child = null;
      return;
    }

    const exitPromise = new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
    });

    // Attempt graceful Spring Boot actuator shutdown first (flushes H2 MVStore cleanly on Windows,
    // where child.kill('SIGTERM') invokes TerminateProcess immediately).
    if (this.readyInfo?.origin) {
      try {
        await fetch(`${this.readyInfo.origin}/actuator/shutdown`, {
          method: 'POST',
          headers: this.getAuthHeaders('application/json'),
          signal: AbortSignal.timeout(1500),
        });
        const actuatorWinner = await Promise.race([
          exitPromise.then(() => 'exited' as const),
          new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 4000)),
        ]);
        if (actuatorWinner === 'exited') {
          this.child = null;
          return;
        }
      } catch {
        // Fall through to process signal termination.
      }
    }

    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore if process already exited.
    }

    const gracefulWinner = await Promise.race([
      exitPromise.then(() => 'exited' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 4000)),
    ]);

    if (gracefulWinner === 'timeout' && pid && isPidAlive(pid)) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        });
      } else {
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore already dead process.
        }
      }
      await Promise.race([
        exitPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    }

    this.child = null;
  }
}
