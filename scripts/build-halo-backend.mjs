import { spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uiDir = path.join(appRoot, 'ui');
const uiDistDir = path.join(uiDir, 'build', 'dist', 'ui');
const uiConsoleIndex = path.join(uiDistDir, 'console.html');
const uiUcIndex = path.join(uiDistDir, 'uc.html');
const outputJarPath = path.join(appRoot, 'dist-electron', 'bin', 'halo.jar');
const forceRebuild = process.argv.includes('--force');

export const HALO_MIN_JAVA_MAJOR = 21;

function javaExeName(platform = process.platform) {
  return platform === 'win32' ? 'java.exe' : 'java';
}

function javacExeName(platform = process.platform) {
  return platform === 'win32' ? 'javac.exe' : 'javac';
}

export function parseJavaMajorVersion(versionOutput) {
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

export function probeJavaMajorVersion(javaBin) {
  const result = spawnSync(javaBin, ['-version'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 5000,
  });
  if (result.error || result.status !== 0) {
    return null;
  }
  return parseJavaMajorVersion(`${result.stderr || ''}\n${result.stdout || ''}`);
}

export function collectStandardJdkCandidates(options = {}) {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const existsCheck = options.existsSyncImpl ?? existsSync;
  const readdirCheck = options.readdirSyncImpl ?? readdirSync;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const exe = javaExeName(platform);

  const candidates = [];
  const seen = new Set();
  const addJavaBin = (rawJavaBin) => {
    const trimmed = rawJavaBin?.trim();
    if (!trimmed) return;
    const key = platform === 'win32' ? trimmed.toLowerCase() : trimmed;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(trimmed);
  };

  addJavaBin(options.explicitPath);
  addJavaBin(env.HALO_JAVA_BIN);

  if (env.JAVA_HOME?.trim()) {
    addJavaBin(pathApi.join(env.JAVA_HOME.trim(), 'bin', exe));
  }

  const pathEnv = env.PATH || env.Path || '';
  const pathDelimiter = platform === 'win32' ? ';' : ':';
  for (const dir of pathEnv.split(pathDelimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    addJavaBin(pathApi.join(trimmed, exe));
  }

  if (platform === 'win32') {
    const programFiles = env.ProgramFiles?.trim() || 'C:\\Program Files';
    const roots = [
      pathApi.join(programFiles, 'Eclipse Adoptium'),
      pathApi.join(programFiles, 'Java'),
      pathApi.join(programFiles, 'Microsoft'),
      pathApi.join(programFiles, 'Amazon Corretto'),
      pathApi.join(programFiles, 'Zulu'),
      pathApi.join(programFiles, 'BellSoft'),
    ];
    for (const root of roots) {
      if (!existsCheck(root)) continue;
      try {
        const dirs = readdirCheck(root, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(root, entry.name))
          .sort((a, b) => b.localeCompare(a));
        for (const dir of dirs) {
          addJavaBin(pathApi.join(dir, 'bin', exe));
        }
      } catch {
        // Ignore unreadable standard system Java directories.
      }
    }
  } else if (platform === 'darwin') {
    const jvmRoot = '/Library/Java/JavaVirtualMachines';
    if (existsCheck(jvmRoot)) {
      try {
        const dirs = readdirCheck(jvmRoot, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(jvmRoot, entry.name, 'Contents', 'Home', 'bin', exe))
          .sort((a, b) => b.localeCompare(a));
        for (const candidate of dirs) {
          addJavaBin(candidate);
        }
      } catch {
        // Ignore unreadable JVM root.
      }
    }
    for (const candidate of [
      '/opt/homebrew/opt/openjdk@21/bin/java',
      '/opt/homebrew/opt/openjdk/bin/java',
      '/usr/local/opt/openjdk@21/bin/java',
      '/usr/local/opt/openjdk/bin/java',
    ]) {
      addJavaBin(candidate);
    }
  } else {
    for (const jvmRoot of ['/usr/lib/jvm', '/usr/lib64/jvm']) {
      if (!existsCheck(jvmRoot)) continue;
      try {
        const dirs = readdirCheck(jvmRoot, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => pathApi.join(jvmRoot, entry.name, 'bin', exe))
          .sort((a, b) => b.localeCompare(a));
        for (const candidate of dirs) {
          addJavaBin(candidate);
        }
      } catch {
        // Ignore unreadable JVM root.
      }
    }
    for (const candidate of [
      '/usr/lib/jvm/java-21-openjdk-amd64/bin/java',
      '/usr/lib/jvm/java-21-openjdk/bin/java',
      '/usr/lib/jvm/temurin-21-jdk/bin/java',
    ]) {
      addJavaBin(candidate);
    }
  }

  return candidates;
}

export function resolveJdk21(options = {}) {
  const platform = options.platform ?? process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const existsCheck = options.existsSyncImpl ?? existsSync;
  const probeVersion = options.probeVersionImpl ?? probeJavaMajorVersion;
  const javacName = javacExeName(platform);

  const candidates = collectStandardJdkCandidates(options);
  let fallbackJava21 = null;
  let incompatible = null;

  for (const javaBin of candidates) {
    if (!existsCheck(javaBin)) continue;
    const major = probeVersion(javaBin);
    if (major !== null && major >= HALO_MIN_JAVA_MAJOR) {
      const binDir = pathApi.dirname(javaBin);
      const javaHome = pathApi.dirname(binDir);
      if (existsCheck(pathApi.join(binDir, javacName))) {
        return { javaHome, javaBin, majorVersion: major };
      }
      if (!fallbackJava21) {
        fallbackJava21 = { javaHome, javaBin, majorVersion: major };
      }
    } else if (major !== null && !incompatible) {
      incompatible = { javaBin, major };
    }
  }

  if (fallbackJava21) {
    return fallbackJava21;
  }

  const foundNote = incompatible ? ` (found Java ${incompatible.major})` : '';
  throw new Error(
    `Unable to locate Java 21 or newer (JDK 21)${foundNote}. Install Eclipse Temurin / OpenJDK 21 JDK from https://adoptium.net/, set JAVA_HOME or add JDK 21 to PATH (or set HALO_JAVA_BIN), and re-run the build.`,
  );
}

function runCommand(command, args, options) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    windowsHide: true,
    ...options,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`);
  }
}

export function withNormalizedDesignTokenLineEndings(uiRoot, fn) {
  const designTokenGeneratedFiles = [
    path.join(uiRoot, 'packages', 'design-tokens', 'src', 'themes', 'generated.css'),
    path.join(uiRoot, 'packages', 'design-tokens', 'src', 'derived', 'generated.css'),
    path.join(uiRoot, 'packages', 'design-tokens', 'src', 'tailwind', 'generated.css'),
    path.join(uiRoot, 'console-src', 'modules', 'system', 'settings', 'ui-theme-token-keys.generated.ts'),
  ];
  // On Windows git checkouts with core.autocrlf=true, upstream's design-tokens --check
  // compares LF strings against CRLF files. Temporarily normalize to LF for the UI build
  // and restore exact original bytes in finally so tracked source stays clean.
  const originals = [];
  try {
    for (const file of designTokenGeneratedFiles) {
      if (!existsSync(file)) continue;
      const originalBytes = readFileSync(file);
      const raw = originalBytes.toString('utf8');
      if (raw.includes('\r\n')) {
        originals.push({ file, originalBytes });
        writeFileSync(file, raw.replace(/\r\n/gu, '\n'), 'utf8');
      }
    }
    return fn();
  } finally {
    for (const { file, originalBytes } of originals) {
      writeFileSync(file, originalBytes);
    }
  }
}

function buildUiIfNeeded() {
  if (!forceRebuild && existsSync(uiConsoleIndex) && existsSync(uiUcIndex)) {
    process.stdout.write(`[halo-build] Reusing built upstream Halo UI at ${uiDistDir}\n`);
    return;
  }

  const corepackCmd = process.platform === 'win32' ? 'corepack.cmd' : 'corepack';
  const envBase = {
    ...process.env,
    HOME: process.env.HOME || os.homedir(),
    USERPROFILE: process.env.USERPROFILE || os.homedir(),
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
    HUSKY: '0',
    CI: 'true',
  };

  const vpBin = path.join(uiDir, 'node_modules', '.bin', process.platform === 'win32' ? 'vp.cmd' : 'vp');
  if (!existsSync(vpBin)) {
    process.stdout.write('[halo-build] Installing upstream Halo Vue 3 UI dependencies (ui/)...\n');
    runCommand(corepackCmd, ['pnpm', 'install', '--frozen-lockfile'], {
      cwd: uiDir,
      env: envBase,
      shell: process.platform === 'win32',
    });
  }

  const buildNodeOptions = [process.env.NODE_OPTIONS || '', '--max-old-space-size=4096']
    .filter(Boolean)
    .join(' ');
  process.stdout.write('[halo-build] Building upstream Halo Vue 3 Console & UC UI (ui/build/dist/ui)...\n');
  withNormalizedDesignTokenLineEndings(uiDir, () => {
    runCommand(corepackCmd, ['pnpm', 'run', 'build'], {
      cwd: uiDir,
      env: { ...envBase, NODE_OPTIONS: buildNodeOptions },
      shell: process.platform === 'win32',
    });
  });

  if (!existsSync(uiConsoleIndex) || !existsSync(uiUcIndex)) {
    throw new Error(`Halo UI build did not produce ${uiConsoleIndex} and ${uiUcIndex}`);
  }
}

async function resolveHaloVersion() {
  const gradleProps = await readFile(path.join(appRoot, 'gradle.properties'), 'utf8');
  const match = gradleProps.match(/^version=(.+)$/mu);
  if (!match?.[1]) {
    throw new Error('Could not read Halo version from gradle.properties');
  }
  return match[1].trim();
}

function findBuiltBootJar(version) {
  const libsDir = path.join(appRoot, 'application', 'build', 'libs');
  const exact = path.join(libsDir, `halo-${version}.jar`);
  if (existsSync(exact)) {
    return exact;
  }
  if (existsSync(libsDir)) {
    const candidates = readdirSync(libsDir)
      .filter((name) => name.startsWith('halo-') && name.endsWith('.jar') && !name.endsWith('-plain.jar'))
      .map((name) => path.join(libsDir, name))
      .sort((a, b) => statSync(b).size - statSync(a).size);
    if (candidates[0]) {
      return candidates[0];
    }
  }
  return null;
}

function detectWindowsSystemProxy() {
  if (process.platform !== 'win32') return null;
  const envProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (envProxy) {
    try {
      const parsed = new URL(envProxy.includes('://') ? envProxy : `http://${envProxy}`);
      if (parsed.hostname && parsed.port) {
        return { host: parsed.hostname, port: parsed.port };
      }
    } catch {
      // Ignore malformed env proxy.
    }
  }
  const regResult = spawnSync(
    'reg',
    ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyEnable'],
    { encoding: 'utf8', windowsHide: true },
  );
  if (regResult.status !== 0 || !/0x1\b/iu.test(regResult.stdout || '')) {
    return null;
  }
  const serverResult = spawnSync(
    'reg',
    ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyServer'],
    { encoding: 'utf8', windowsHide: true },
  );
  const match = (serverResult.stdout || '').match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/iu);
  const raw = match?.[1]?.trim();
  if (!raw) return null;
  const pair = raw.includes('=')
    ? raw.split(';').find((part) => part.toLowerCase().startsWith('https='))?.slice(6) || raw.split(';')[0]?.split('=')[1]
    : raw;
  if (!pair) return null;
  const [host, port] = pair.split(':');
  return host && port ? { host: host.trim(), port: port.trim() } : null;
}

async function prepareGradleMirrorInitScriptIfNeeded() {
  let needsMirror = process.env.HALO_USE_MAVEN_MIRROR === '1';
  if (!needsMirror) {
    try {
      const probe = await fetch(
        'https://repo.maven.apache.org/maven2/org/springframework/boot/spring-boot-starter-parent/4.2.0/spring-boot-starter-parent-4.2.0.pom',
        { method: 'HEAD', signal: AbortSignal.timeout(4000) },
      );
      if (probe.status === 403 || probe.status >= 500) {
        needsMirror = true;
      }
    } catch {
      needsMirror = true;
    }
  }
  if (!needsMirror) {
    return null;
  }

  const initScriptDir = path.join(appRoot, '.nimi', 'local', 'gradle');
  await mkdir(initScriptDir, { recursive: true });
  const initScriptPath = path.join(initScriptDir, 'maven-mirror.init.gradle');
  const scriptContent = `
System.setProperty('http.nonProxyHosts', 'localhost|127.*|*.aliyun.com|*.tencent.com')

def configureMirrors = { RepositoryHandler repos, boolean includePluginMirrors ->
    repos.all { ArtifactRepository repo ->
        if (repo instanceof MavenArtifactRepository) {
            def urlStr = repo.url.toString()
            if (urlStr.startsWith('https://repo.maven.apache.org/maven2') || urlStr.startsWith('https://repo1.maven.org/maven2')) {
                repo.setUrl('https://maven.aliyun.com/repository/public')
            } else if (urlStr.startsWith('https://plugins.gradle.org/m2')) {
                repo.setUrl('https://maven.aliyun.com/repository/gradle-plugin')
            }
        }
    }
    if (includePluginMirrors) {
        repos.maven { url = 'https://maven.aliyun.com/repository/gradle-plugin' }
    }
    repos.maven { url = 'https://maven.aliyun.com/repository/public' }
    repos.maven { url = 'https://maven.aliyun.com/repository/central' }
    repos.maven { url = 'https://mirrors.cloud.tencent.com/nexus/repository/maven-public/' }
}

beforeSettings { settings ->
    configureMirrors(settings.buildscript.repositories, true)
    configureMirrors(settings.pluginManagement.repositories, true)
}

allprojects {
    buildscript {
        configureMirrors(repositories, true)
    }
    configureMirrors(repositories, false)
}
`.trim() + '\n';
  await writeFile(initScriptPath, scriptContent, 'utf8');
  process.stdout.write(`[halo-build] Maven Central returned 403/unreachable; using Gradle mirror init script: ${initScriptPath}\n`);
  return initScriptPath;
}

async function resolveGradleExecutable(preferMirror) {
  const defaultWrapper = process.platform === 'win32'
    ? path.join(appRoot, 'gradlew.bat')
    : path.join(appRoot, 'gradlew');

  const wrapperProps = await readFile(path.join(appRoot, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8');
  const distMatch = wrapperProps.match(/distributionUrl=.*\/(gradle-[0-9.]+-(?:bin|all))\.zip/u);
  const distName = distMatch?.[1];
  const gradleVersion = distName?.replace(/^gradle-|-bin$|-all$/gu, '');
  if (!distName || !gradleVersion) {
    return defaultWrapper;
  }

  // If Gradle Wrapper already cached this version in ~/.gradle/wrapper/dists, use gradlew directly.
  const gradleUserHome = process.env.GRADLE_USER_HOME || path.join(os.homedir(), '.gradle');
  const wrapperDistDir = path.join(gradleUserHome, 'wrapper', 'dists', distName);
  if (existsSync(wrapperDistDir)) {
    try {
      for (const hashDir of readdirSync(wrapperDistDir)) {
        const candidateBin = path.join(
          wrapperDistDir,
          hashDir,
          `gradle-${gradleVersion}`,
          'bin',
          process.platform === 'win32' ? 'gradle.bat' : 'gradle',
        );
        if (existsSync(candidateBin)) {
          return defaultWrapper;
        }
      }
    } catch {
      // Ignore unreadable wrapper cache.
    }
  }

  // Reuse local mirror-downloaded Gradle if already unpacked under .nimi/local/gradle.
  const localGradleDir = path.join(appRoot, '.nimi', 'local', 'gradle');
  const localGradleBin = path.join(
    localGradleDir,
    `gradle-${gradleVersion}`,
    'bin',
    process.platform === 'win32' ? 'gradle.bat' : 'gradle',
  );
  if (existsSync(localGradleBin)) {
    process.stdout.write(`[halo-build] Reusing local Gradle ${gradleVersion}: ${localGradleBin}\n`);
    return localGradleBin;
  }

  // When Maven Central is reachable directly, probe services.gradle.org and let gradlew download normally.
  if (!preferMirror) {
    try {
      const probe = await fetch(`https://services.gradle.org/distributions/${distName}.zip`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(4000),
      });
      if (probe.ok) {
        return defaultWrapper;
      }
    } catch {
      // Fall through to mirror download.
    }
  }

  const mirrorUrl = `https://mirrors.cloud.tencent.com/gradle/${distName}.zip`;
  const zipPath = path.join(localGradleDir, `${distName}.zip`);
  await mkdir(localGradleDir, { recursive: true });
  if (!existsSync(zipPath) || statSync(zipPath).size < 50 * 1024 * 1024) {
    process.stdout.write(`[halo-build] Downloading ${distName}.zip from fast mirror (${mirrorUrl})...\n`);
    const resp = await fetch(mirrorUrl, { signal: AbortSignal.timeout(180_000) });
    if (!resp.ok || !resp.body) {
      throw new Error(`Failed to download ${mirrorUrl} (HTTP ${resp.status})`);
    }
    await pipeline(Readable.fromWeb(resp.body), createWriteStream(zipPath));
  }

  process.stdout.write(`[halo-build] Extracting ${distName}.zip...\n`);
  if (process.platform === 'win32') {
    runCommand('tar.exe', ['-xf', zipPath, '-C', localGradleDir], { cwd: appRoot });
  } else {
    runCommand('unzip', ['-qo', zipPath, '-d', localGradleDir], { cwd: appRoot });
  }

  if (!existsSync(localGradleBin)) {
    throw new Error(`Expected extracted Gradle executable at ${localGradleBin}`);
  }
  return localGradleBin;
}

async function main() {
  const haloVersion = await resolveHaloVersion();
  const existingBootJar = findBuiltBootJar(haloVersion);
  if (!forceRebuild && existingBootJar && statSync(existingBootJar).size > 10 * 1024 * 1024) {
    const builtMtime = statSync(existingBootJar).mtimeMs;
    const hasUi = existsSync(uiConsoleIndex) && existsSync(uiUcIndex);
    const uiFresh = hasUi && builtMtime >= statSync(uiConsoleIndex).mtimeMs;
    if (uiFresh && existsSync(outputJarPath) && statSync(outputJarPath).size > 10 * 1024 * 1024) {
      const stagedMtime = statSync(outputJarPath).mtimeMs;
      if (stagedMtime >= builtMtime) {
        process.stdout.write(`[halo-build] Reusing staged Halo Boot JAR: ${outputJarPath}\n`);
        return;
      }
    }
    if (uiFresh) {
      await mkdir(path.dirname(outputJarPath), { recursive: true });
      await copyFile(existingBootJar, outputJarPath);
      const jarSizeMb = (statSync(outputJarPath).size / (1024 * 1024)).toFixed(1);
      process.stdout.write(`[halo-build] Reusing prebuilt Halo Boot JAR (${jarSizeMb} MB): ${outputJarPath}\n`);
      return;
    }
  }

  const { javaHome, javaBin } = resolveJdk21();
  process.stdout.write(`[halo-build] Using JDK: ${javaHome} (${javaBin}) for Halo ${haloVersion}\n`);

  buildUiIfNeeded();

  const mirrorInitScript = await prepareGradleMirrorInitScriptIfNeeded();
  const gradleExecutable = await resolveGradleExecutable(Boolean(mirrorInitScript));
  const proxy = detectWindowsSystemProxy();
  const proxyArgs = proxy
    ? [
      `-Dhttp.proxyHost=${proxy.host}`,
      `-Dhttp.proxyPort=${proxy.port}`,
      `-Dhttps.proxyHost=${proxy.host}`,
      `-Dhttps.proxyPort=${proxy.port}`,
    ]
    : [];

  const currentGradleOpts = process.env.GRADLE_OPTS || '';
  const extraGradleOpts = [
    currentGradleOpts.includes('useSystemProxies') ? '' : '-Djava.net.useSystemProxies=true',
    ...(proxy && !currentGradleOpts.includes('proxyHost') ? proxyArgs : []),
  ].filter(Boolean);
  const gradleOpts = [currentGradleOpts, ...extraGradleOpts].filter(Boolean).join(' ').trim();

  const gradleEnv = {
    ...process.env,
    JAVA_HOME: javaHome,
    PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH || process.env.Path || ''}`,
    GRADLE_OPTS: gradleOpts,
    HOME: process.env.HOME || os.homedir(),
    USERPROFILE: process.env.USERPROFILE || os.homedir(),
  };

  const gradleArgs = [
    ...(mirrorInitScript ? ['--init-script', mirrorInitScript] : []),
    ...proxyArgs,
    ':application:bootJar',
    '-x',
    'test',
    '-x',
    'spotlessCheck',
    '--no-daemon',
    '-Djava.net.useSystemProxies=true',
  ];

  process.stdout.write('[halo-build] Running Gradle :application:bootJar -x test -x spotlessCheck --no-daemon...\n');
  runCommand(
    gradleExecutable,
    gradleArgs,
    {
      cwd: appRoot,
      env: gradleEnv,
      shell: process.platform === 'win32',
    },
  );

  const builtJar = findBuiltBootJar(haloVersion);
  if (!builtJar) {
    throw new Error(`Expected Halo Spring Boot JAR in application/build/libs/halo-${haloVersion}.jar`);
  }

  await mkdir(path.dirname(outputJarPath), { recursive: true });
  await copyFile(builtJar, outputJarPath);
  const jarSizeMb = (statSync(outputJarPath).size / (1024 * 1024)).toFixed(1);
  process.stdout.write(`[halo-build] Staged Halo Boot JAR (${jarSizeMb} MB): ${outputJarPath}\n`);
}

const isMainModule = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);
if (isMainModule) {
  await main();
}
