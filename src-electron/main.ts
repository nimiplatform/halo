import path from 'node:path';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session, shell, webContents } from 'electron';
import { configureNimiElectronAppHostProfile } from '@nimiplatform/kit/shell/electron/host-profile';
import { HaloBackend, HaloJavaRuntimeError, isNimiHaloApiPath } from './backend.js';
import { HaloCmsCompanion } from './cms-companion.js';

declare const __NIMI_ELECTRON_PRODUCTION__: boolean;

// Bind user data, session data, and temp to the Nimi-assigned Host profile before
// any session, window, or embedded Halo Spring WebFlux server initializes.
try {
  configureNimiElectronAppHostProfile(app);
} catch (error) {
  process.stderr.write(`[nimi-app-host-profile] ${error instanceof Error ? error.message : String(error)}\n`);
  app.exit(78);
  throw error;
}

const {
  createNimiElectronAppChromeHost,
  isAllowedElectronRendererUrl,
  NIMI_ELECTRON_APP_ASSET_PROTOCOL_REGISTRATION,
  registerNimiElectronAppBridge,
} = await import('@nimiplatform/kit/shell/electron/main');

const APP_ID = 'io.github.nimiplatform.halo';
const NATIVE_BUNDLE_IDENTIFIER = 'ai.nimi.apps.io.github.nimiplatform.halo';
const IS_PRODUCTION_BUNDLE = typeof __NIMI_ELECTRON_PRODUCTION__ !== 'undefined'
  && __NIMI_ELECTRON_PRODUCTION__;
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(currentDir, '..');
const appIconPath = path.join(
  currentDir,
  process.platform === 'win32'
    ? 'app-icon.ico'
    : process.platform === 'darwin'
      ? 'app-icon-macos.png'
      : 'app-icon.png',
);
if (IS_PRODUCTION_BUNDLE && !existsSync(appIconPath)) {
  throw new Error('Packaged App icon is missing.');
}
const windowIcon = existsSync(appIconPath) ? appIconPath : undefined;
const preloadPath = path.join(currentDir, 'preload.cjs');
const productionRendererUrl = 'https://halo.invalid/';
const developmentRendererUrl = readDevelopmentRendererUrl();
const rendererUrl = developmentRendererUrl || productionRendererUrl;
const allowedRendererUrls = [rendererUrl];

const HALO_COOKIE_STORE_URL = 'http://127.0.0.1/';

let resettingRenderer = false;
let quitting = false;
let shutdownCompleted = false;
let backend: HaloBackend | undefined;
let cmsCompanion: HaloCmsCompanion | undefined;
const allowedWindowWebContentsIds = new Set<number>();
const haloSessionCookies = new Map<string, string>();

app.setName('Halo');
if (process.platform === 'win32') {
  app.setAppUserModelId(IS_PRODUCTION_BUNDLE ? NATIVE_BUNDLE_IDENTIFIER : `ai.nimi.dev.apps.${APP_ID}`);
}

const chromeHost = createNimiElectronAppChromeHost({
  metadata: { name: 'Halo', version: '2.28.0' },
  allowedRendererUrls,
  app,
  titleBarStyle: 'native',
  menu: {
    buildFromTemplate: (template) => Menu.buildFromTemplate(template as Electron.MenuItemConstructorOptions[]),
    setApplicationMenu: (menu) => Menu.setApplicationMenu(menu as Electron.Menu | null),
  },
});

protocol.registerSchemesAsPrivileged([
  NIMI_ELECTRON_APP_ASSET_PROTOCOL_REGISTRATION,
]);

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function safeParseUrl(rawUrl: string): URL | null {
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

function jsonApiResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "sandbox; default-src 'none'",
      'x-content-type-options': 'nosniff',
    },
  });
}

function getHeaderCaseInsensitive(headers: Record<string, string>, targetName: string): { key: string; value: string } | null {
  const lower = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return { key, value };
    }
  }
  return null;
}

function setHeaderCaseInsensitive(headers: Record<string, string>, name: string, value: string): void {
  const existing = getHeaderCaseInsensitive(headers, name);
  if (existing && existing.key !== name) {
    delete headers[existing.key];
  }
  headers[name] = value;
}

function serializeCookieMap(stored: ReadonlyMap<string, string>): string {
  return Array.from(stored.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function mergeCookieHeader(existingCookie: string | undefined, stored: ReadonlyMap<string, string>): string {
  const pairs = new Map<string, string>();
  if (existingCookie) {
    for (const part of existingCookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const name = part.slice(0, idx).trim();
        const value = part.slice(idx + 1).trim();
        if (name) {
          pairs.set(name, value);
        }
      }
    }
  }
  for (const [name, value] of stored.entries()) {
    pairs.set(name, value);
  }
  return serializeCookieMap(pairs);
}

function ingestHaloSetCookies(rawSetCookies: readonly string[]): void {
  for (const raw of rawSetCookies) {
    const parts = raw.split(';').map((p) => p.trim()).filter(Boolean);
    const first = parts.shift();
    if (!first) continue;
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!name) continue;

    let cookiePath = '/';
    let httpOnly = false;
    let expirationDate: number | undefined;
    let remove = !value || value === 'deleted';

    for (const attr of parts) {
      const [rawKey, ...rest] = attr.split('=');
      const key = (rawKey ?? '').trim().toLowerCase();
      const val = rest.join('=').trim();
      if (key === 'path' && val) cookiePath = val;
      else if (key === 'httponly') httpOnly = true;
      else if (key === 'max-age') {
        const secs = Number.parseInt(val, 10);
        if (Number.isFinite(secs)) {
          if (secs <= 0) remove = true;
          else expirationDate = Math.floor(Date.now() / 1000) + secs;
        }
      } else if (key === 'expires') {
        const ms = Date.parse(val);
        if (Number.isFinite(ms)) {
          if (ms <= Date.now()) remove = true;
          else expirationDate = Math.floor(ms / 1000);
        }
      }
    }

    if (remove) {
      haloSessionCookies.delete(name);
      void session.defaultSession.cookies.remove(HALO_COOKIE_STORE_URL, name).catch(() => {});
    } else {
      haloSessionCookies.set(name, value);
      void session.defaultSession.cookies.set({
        url: HALO_COOKIE_STORE_URL,
        name,
        value,
        path: cookiePath,
        httpOnly,
        secure: false,
        sameSite: 'lax',
        ...(expirationDate !== undefined ? { expirationDate } : {}),
      }).catch(() => {});
    }
  }
}

async function handleNimiHaloApi(url: URL, request: Request): Promise<Response> {
  if (!backend) {
    return jsonApiResponse({ ok: false, error: 'Embedded Halo server is not running.' }, 503);
  }

  const pathname = url.pathname;
  try {
    if (pathname === '/api/nimi-halo/runtime-info' && request.method === 'GET') {
      const info = await backend.waitForReady();
      const setup = await backend.getSetupStatus(request.signal).catch(() => ({
        isSetup: info.isSetup,
      }));
      return jsonApiResponse({
        ok: true,
        appUrl: info.appUrl,
        siteUrl: info.siteUrl,
        origin: info.origin,
        port: info.port,
        workDir: info.workDir,
        isSetup: setup.isSetup,
      });
    }

    if (pathname === '/api/nimi-halo/site-snapshot' && request.method === 'GET') {
      const [info, siteSummary, postsResult] = await Promise.all([
        backend.waitForReady(),
        backend.getSiteSummary(request.signal),
        backend.listPosts({ limit: 80 }, request.signal),
      ]);
      return jsonApiResponse({
        ok: true,
        isSetup: siteSummary.isSetup,
        authenticated: siteSummary.authenticated,
        authenticatedScope: postsResult.authenticatedScope,
        workDir: info.workDir,
        siteSummary,
        posts: postsResult.posts,
        categories: siteSummary.categories,
        tags: siteSummary.tags,
      });
    }

    if (pathname === '/api/nimi-halo/post-content' && request.method === 'GET') {
      const postName = url.searchParams.get('name')?.trim() ?? '';
      if (!postName || postName.length > 128 || !/^[A-Za-z0-9._-]+$/u.test(postName)) {
        return jsonApiResponse({ ok: false, error: 'Invalid post identifier.' }, 400);
      }
      const content = await backend.getPostContent(postName, request.signal);
      if (!content) {
        return jsonApiResponse({ ok: false, error: 'Post content is unavailable.' }, 404);
      }
      return jsonApiResponse({
        ok: true,
        name: content.name,
        raw: content.raw,
        content: content.content,
        rawType: content.rawType,
      });
    }

    if (pathname === '/api/nimi-halo/open-work-dir' && request.method === 'POST') {
      await shell.openPath(backend.getWorkDir());
      return jsonApiResponse({ ok: true, workDir: backend.getWorkDir() });
    }

    return jsonApiResponse({ ok: false, error: 'Unknown Halo host API endpoint.' }, 404);
  } catch (error) {
    const errorCode = error instanceof HaloJavaRuntimeError ? error.code : undefined;
    const isFatalBootError = error instanceof HaloJavaRuntimeError || pathname === '/api/nimi-halo/runtime-info';
    return jsonApiResponse(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Halo host API request failed.',
        ...(errorCode ? { errorCode } : {}),
        ...(isFatalBootError ? { fatal: true } : {}),
      },
      isFatalBootError ? 503 : 400,
    );
  }
}

void app.whenReady().then(async () => {
  if (process.platform === 'darwin' && !IS_PRODUCTION_BUNDLE && windowIcon) {
    app.dock?.setIcon(windowIcon);
  }

  // Restore any persisted Halo session / remember-me cookies from Electron session storage.
  try {
    const persisted = await session.defaultSession.cookies.get({ url: HALO_COOKIE_STORE_URL });
    for (const cookie of persisted) {
      if (cookie.name && cookie.value) {
        haloSessionCookies.set(cookie.name, cookie.value);
      }
    }
  } catch {
    // Proceed with empty cookie jar if session store is unavailable.
  }

  const renderer = new URL(rendererUrl);
  backend = new HaloBackend({
    appRoot,
    userDataDir: app.getPath('userData'),
    packaged: IS_PRODUCTION_BUNDLE,
    cookieHeaderProvider: () => serializeCookieMap(haloSessionCookies),
  });
  void backend.waitForReady().then(
    (info) => {
      process.stdout.write(
        `[halo-backend] Ready on ${info.origin} (pid=${info.pid}, workDir=${info.workDir}, isSetup=${String(info.isSetup)})\n`,
      );
    },
    (error: unknown) => {
      process.stderr.write(`[halo-backend] ${error instanceof Error ? error.message : String(error)}\n`);
    },
  );

  // Persist Halo Spring Session (SESSION) & CSRF (XSRF-TOKEN) cookies across Electron's
  // https://halo.invalid/ -> http://127.0.0.1:<port>/ iframe boundary where Chromium treats
  // SameSite=Lax loopback cookies as cross-site, and ensure /console, /login, and REST APIs
  // share the active session seamlessly without leaking cookies to untrusted origins.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://127.0.0.1:*/*'] },
    (details, callback) => {
      const haloHost = backend?.getHost();
      const parsed = safeParseUrl(details.url);
      if (
        !haloHost
        || !parsed
        || parsed.host !== haloHost
        || typeof details.webContentsId !== 'number'
        || !allowedWindowWebContentsIds.has(details.webContentsId)
        || haloSessionCookies.size === 0
      ) {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }

      const headers: Record<string, string> = { ...details.requestHeaders };
      const existingCookie = getHeaderCaseInsensitive(headers, 'cookie')?.value;
      const merged = mergeCookieHeader(existingCookie, haloSessionCookies);
      if (merged) {
        setHeaderCaseInsensitive(headers, 'Cookie', merged);
      }
      callback({ requestHeaders: headers });
    },
  );

  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['http://127.0.0.1:*/*'] },
    (details, callback) => {
      const haloHost = backend?.getHost();
      const parsed = safeParseUrl(details.url);
      if (
        !haloHost
        || !parsed
        || parsed.host !== haloHost
        || typeof details.webContentsId !== 'number'
        || !allowedWindowWebContentsIds.has(details.webContentsId)
      ) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }

      const responseHeaders: Record<string, string[]> = { ...(details.responseHeaders ?? {}) };
      for (const [key, values] of Object.entries(responseHeaders)) {
        const lower = key.toLowerCase();
        if (lower === 'set-cookie' && Array.isArray(values)) {
          ingestHaloSetCookies(values);
        }
        // Allow our controlled BrowserWindow shell to frame the local loopback Halo Console cleanly.
        if (lower === 'x-frame-options') {
          delete responseHeaders[key];
        }
      }

      callback({ responseHeaders });
    },
  );

  registerNimiElectronAppBridge({
    chromeHost,
    appId: APP_ID,
    allowedRendererUrls,
    assetMediaPlatform: { protocol, webRequest: session.defaultSession.webRequest, webContents },
    ipcMain,
    onSessionReady: (services) => {
      cmsCompanion?.stop();
      if (!backend) {
        return;
      }
      const nextCompanion = new HaloCmsCompanion(services.integration, backend);
      cmsCompanion = nextCompanion;
      void nextCompanion.serve().catch((error: unknown) => {
        process.stderr.write(
          `[halo-cms-companion] ${error instanceof Error ? error.message : 'Unavailable'}\n`,
        );
      });
    },
    onSessionInvalidated: () => {
      cmsCompanion?.stop();
      cmsCompanion = undefined;
      resetAccountScopedRenderer();
    },
  });

  protocol.handle(renderer.protocol.slice(0, -1), async (request) => {
    const url = new URL(request.url);

    // In dev mode (http://), pass requests for the embedded Halo loopback server directly through.
    if (developmentRendererUrl && backend?.getHost() && url.host === backend.getHost()) {
      return net.fetch(request, { bypassCustomProtocolHandlers: true });
    }

    if (url.host !== renderer.host) {
      return new Response(null, { status: 403 });
    }

    const origin = request.headers.get('origin');
    const isCrossSite = (origin && origin !== renderer.origin)
      || request.headers.get('sec-fetch-site') === 'cross-site';

    if (isNimiHaloApiPath(url.pathname)) {
      if (isCrossSite) {
        return new Response(null, { status: 403 });
      }
      return handleNimiHaloApi(url, request);
    }

    if (developmentRendererUrl) {
      return net.fetch(request, { bypassCustomProtocolHandlers: true });
    }

    const baseDir = path.join(appRoot, 'dist', 'renderer');
    const requestedPath = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const resolvedFile = path.resolve(baseDir, `.${requestedPath}`);
    const normalizedBase = path.resolve(baseDir);
    const within = process.platform === 'win32'
      ? resolvedFile.toLowerCase().startsWith(`${normalizedBase.toLowerCase()}${path.sep}`)
      : resolvedFile.startsWith(`${normalizedBase}${path.sep}`);
    if (within && existsSync(resolvedFile) && statSync(resolvedFile).isFile()) {
      return net.fetch(pathToFileURL(resolvedFile).href);
    }
    return new Response(null, { status: 404 });
  });

  await createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !resettingRenderer && BrowserWindow.getAllWindows().length === 0) {
    app.quit();
  }
});

app.on('before-quit', (event) => {
  quitting = true;
  cmsCompanion?.stop();
  cmsCompanion = undefined;
  const activeBackend = backend;
  if (!activeBackend || shutdownCompleted) {
    return;
  }
  event.preventDefault();
  backend = undefined;
  void activeBackend.stop().finally(() => {
    shutdownCompleted = true;
    app.exit(0);
  });
});

function resetAccountScopedRenderer(): void {
  const windows = BrowserWindow.getAllWindows();
  if (quitting || windows.length === 0) {
    return;
  }
  resettingRenderer = true;
  try {
    for (const win of windows) {
      win.destroy();
    }
    void createMainWindow().catch((error: unknown) => {
      process.stderr.write(`[nimi-app-session-reset] ${error instanceof Error ? error.message : String(error)}\n`);
    });
  } finally {
    resettingRenderer = false;
  }
}

async function createMainWindow(): Promise<void> {
  const renderer = new URL(rendererUrl);
  const win = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 680,
    minHeight: 560,
    title: 'Halo',
    icon: windowIcon,
    autoHideMenuBar: true,
    backgroundColor: '#111827',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const wcId = win.webContents.id;
  allowedWindowWebContentsIds.add(wcId);
  win.on('closed', () => {
    allowedWindowWebContentsIds.delete(wcId);
  });

  chromeHost.bindWindow(win);

  win.webContents.setWindowOpenHandler(({ url }) => {
    const parsed = safeParseUrl(url);
    const backendOrigin = backend?.getOrigin();
    if (
      parsed
      && parsed.origin !== renderer.origin
      && (!backendOrigin || parsed.origin !== backendOrigin)
      && isSafeExternalUrl(url)
    ) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    const parsed = safeParseUrl(url);
    if (
      !parsed
      || !isAllowedElectronRendererUrl(url, allowedRendererUrls)
      || isNimiHaloApiPath(parsed.pathname)
    ) {
      event.preventDefault();
      if (parsed && parsed.origin !== renderer.origin && isSafeExternalUrl(url)) {
        void shell.openExternal(url);
      }
    }
  });

  win.webContents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame || event.url === 'about:blank' || event.url.startsWith('blob:')) {
      return;
    }
    const parsed = safeParseUrl(event.url);
    if (!parsed) {
      event.preventDefault();
      return;
    }
    const backendOrigin = backend?.getOrigin();
    const isEmbeddedHalo = Boolean(backendOrigin && parsed.origin === backendOrigin);
    if (!isEmbeddedHalo) {
      event.preventDefault();
      if (parsed.origin !== renderer.origin && isSafeExternalUrl(event.url)) {
        void shell.openExternal(event.url);
      }
    }
  });

  try {
    await win.loadURL(rendererUrl);
  } catch (error) {
    if (!win.isDestroyed()) {
      throw error;
    }
  }
}

function readDevelopmentRendererUrl(): string {
  const flag = '--nimi-dev-renderer-url';
  const prefix = '--nimi-dev-renderer-url=';
  const hasDevelopmentRendererArgument = process.argv.some((value) => value === flag || value.startsWith(prefix));
  if (IS_PRODUCTION_BUNDLE && hasDevelopmentRendererArgument) {
    throw new Error('The production Electron bundle rejects --nimi-dev-renderer-url.');
  }
  if (process.argv.includes(flag)) {
    throw new Error('Nimi development renderer URL is missing.');
  }
  const values = process.argv.filter((value) => value.startsWith(prefix));
  if (values.length === 0) {
    return '';
  }
  if (values.length !== 1) {
    throw new Error('Nimi development renderer URL must be singular.');
  }
  const selected = values[0];
  if (!selected) {
    throw new Error('Nimi development renderer URL is missing.');
  }
  const raw = selected.slice(prefix.length);
  const parsed = new URL(raw);
  if (
    parsed.protocol !== 'http:'
    || !['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname.toLowerCase())
    || !parsed.port
    || parsed.username
    || parsed.password
    || (parsed.pathname !== '/' && parsed.pathname !== '')
    || parsed.search
    || parsed.hash
  ) {
    throw new Error('Nimi development renderer URL must be exact loopback.');
  }
  return parsed.origin;
}
