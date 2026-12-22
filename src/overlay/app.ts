import {
  fetchHaloPostContent,
  fetchHaloRuntimeInfo,
  fetchHaloSiteSnapshot,
  openHaloWorkDir,
  type HaloCategoryView,
  type HaloPostView,
  type HaloSiteSummaryView,
  type HaloTagView,
} from '../nimi/halo-api.js';
import {
  runCopilotStream,
  type CopilotTaskMode,
} from '../nimi/copilot.js';
import { attachHaloScopeLifecycle } from '../nimi/shell-bootstrap.js';

const SPARK_ICON_SVG = `<svg class="halo-ai-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>
  <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>
</svg>`;

const COPILOT_MODES: readonly {
  readonly mode: CopilotTaskMode;
  readonly label: string;
  readonly ctaLabel: string;
  readonly prompt: string;
}[] = [
  {
    mode: 'outline-draft',
    label: 'Outline & Draft',
    ctaLabel: 'Generate Draft',
    prompt: 'Draft a structured blog post outline and opening Markdown grounded in my Halo site taxonomy and existing articles.',
  },
  {
    mode: 'seo-metadata',
    label: 'SEO & Tags',
    ctaLabel: 'Generate SEO & Tags',
    prompt: 'Suggest SEO title options, a clean URL slug, a meta excerpt, and matching Halo categories and tags.',
  },
  {
    mode: 'editorial-review',
    label: 'Editorial Review',
    ctaLabel: 'Review Post',
    prompt: 'Review this post for structure, clarity, flow, and readability, and provide actionable revision suggestions.',
  },
];

export interface HaloOverlayController {
  readonly openDrawer: () => void;
  readonly closeDrawer: () => void;
  readonly getMode: () => CopilotTaskMode;
  readonly getOutputText: () => string;
  readonly destroy: () => void;
}

function renderSafeMarkdownInto(container: HTMLElement, text: string, emptyHint: string): void {
  container.replaceChildren();
  const trimmed = text.trim();
  if (!trimmed) {
    const p = document.createElement('p');
    p.className = 'halo-ai-output-empty';
    p.textContent = emptyHint;
    container.appendChild(p);
    return;
  }

  const lines = trimmed.split(/\r?\n/u);
  let activeList: HTMLUListElement | null = null;
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      activeList = null;
      if (inCodeBlock) {
        const pre = document.createElement('pre');
        pre.textContent = codeLines.join('\n');
        container.appendChild(pre);
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const line = rawLine.trim();
    if (!line) {
      activeList = null;
      continue;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/u);
    if (headingMatch?.[1]) {
      activeList = null;
      const h = document.createElement('h4');
      h.textContent = headingMatch[1].replace(/\*\*/gu, '');
      container.appendChild(h);
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/u);
    if (bulletMatch?.[1]) {
      if (!activeList) {
        activeList = document.createElement('ul');
        container.appendChild(activeList);
      }
      const li = document.createElement('li');
      li.textContent = bulletMatch[1].replace(/\*\*/gu, '');
      activeList.appendChild(li);
      continue;
    }

    activeList = null;
    const p = document.createElement('p');
    p.textContent = line.replace(/\*\*/gu, '');
    container.appendChild(p);
  }

  if (inCodeBlock && codeLines.length > 0) {
    const pre = document.createElement('pre');
    pre.textContent = codeLines.join('\n');
    container.appendChild(pre);
  }
}

export function mountHaloOverlayApp(
  mountPoint: HTMLElement,
  options: {
    readonly skipIframeBoot?: boolean;
    readonly requireRuntime?: Parameters<typeof runCopilotStream>[0]['requireRuntime'];
    readonly fetchImpl?: typeof fetch;
  } = {},
): HaloOverlayController {
  mountPoint.replaceChildren();
  const fetchImpl = options.fetchImpl ?? fetch;

  const root = document.createElement('div');
  root.className = 'halo-shell-root';

  const iframe = document.createElement('iframe');
  iframe.className = 'halo-viewport';
  iframe.dataset.testid = 'halo-viewport';
  iframe.title = 'Halo';
  iframe.allow = 'clipboard-read; clipboard-write; fullscreen';

  const bootOverlay = document.createElement('div');
  bootOverlay.className = 'halo-boot-overlay';
  if (options.skipIframeBoot) {
    bootOverlay.classList.add('is-hidden');
  }
  const spinner = document.createElement('div');
  spinner.className = 'halo-boot-spinner';
  const bootText = document.createElement('span');
  bootText.textContent = 'Starting Halo CMS server…';
  bootOverlay.append(spinner, bootText);

  // Single unobtrusive floating trigger — zero permanent Nimi status bar or fake model pills.
  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = 'halo-ai-trigger';
  triggerBtn.dataset.testid = 'nimi-halo-copilot-btn';
  triggerBtn.setAttribute('aria-label', 'Open Publishing Copilot');
  triggerBtn.setAttribute('aria-expanded', 'false');
  triggerBtn.title = 'Publishing Copilot (Alt+H)';
  triggerBtn.innerHTML = `${SPARK_ICON_SVG}<span>Publishing Copilot</span>`;

  const backdrop = document.createElement('div');
  backdrop.className = 'halo-ai-backdrop';

  const drawer = document.createElement('aside');
  drawer.className = 'halo-ai-drawer';
  drawer.dataset.testid = 'nimi-halo-copilot-drawer';
  drawer.setAttribute('aria-label', 'Publishing Copilot');
  drawer.setAttribute('aria-hidden', 'true');

  // Header
  const header = document.createElement('div');
  header.className = 'halo-ai-header';
  const headerLeft = document.createElement('div');
  headerLeft.className = 'halo-ai-header-left';
  const titleEl = document.createElement('h2');
  titleEl.className = 'halo-ai-title';
  titleEl.textContent = 'Publishing Copilot';
  const subtitleEl = document.createElement('p');
  subtitleEl.className = 'halo-ai-subtitle';
  subtitleEl.textContent = 'Grounded in your live Halo posts, categories, and tags.';
  headerLeft.append(titleEl, subtitleEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'halo-ai-close';
  closeBtn.dataset.testid = 'nimi-halo-copilot-close';
  closeBtn.setAttribute('aria-label', 'Close Publishing Copilot');
  closeBtn.textContent = '×';
  header.append(headerLeft, closeBtn);

  // Body
  const body = document.createElement('div');
  body.className = 'halo-ai-body';

  const siteBar = document.createElement('div');
  siteBar.className = 'halo-site-bar';
  const postLabel = document.createElement('label');
  postLabel.className = 'halo-field-label';
  postLabel.htmlFor = 'nimi-halo-post-select';
  postLabel.textContent = 'Live Halo Post Context';

  const selectRow = document.createElement('div');
  selectRow.className = 'halo-select-row';
  const postSelect = document.createElement('select');
  postSelect.id = 'nimi-halo-post-select';
  postSelect.className = 'halo-select';
  postSelect.dataset.testid = 'nimi-halo-post-select';

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'halo-btn halo-btn-ghost';
  refreshBtn.dataset.testid = 'nimi-halo-refresh-btn';
  refreshBtn.textContent = 'Refresh';
  selectRow.append(postSelect, refreshBtn);

  const siteContextCard = document.createElement('div');
  siteContextCard.className = 'halo-context-card';
  siteContextCard.dataset.testid = 'nimi-halo-site-context';

  siteBar.append(postLabel, selectRow, siteContextCard);

  const panelSection = document.createElement('div');
  panelSection.className = 'halo-panel-section';

  const modesRow = document.createElement('div');
  modesRow.className = 'halo-ai-chips';

  const promptTextarea = document.createElement('textarea');
  promptTextarea.className = 'halo-ai-textarea';
  promptTextarea.dataset.testid = 'nimi-halo-prompt';
  promptTextarea.rows = 3;
  promptTextarea.placeholder = 'Enter a topic for a blog outline/draft, or ask for SEO metadata or an editorial review of the selected post…';

  const actionsRow = document.createElement('div');
  actionsRow.className = 'halo-ai-actions';
  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.className = 'halo-btn halo-btn-primary';
  runBtn.dataset.testid = 'nimi-halo-run-btn';
  runBtn.textContent = 'Generate Draft';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'halo-btn is-hidden';
  cancelBtn.dataset.testid = 'nimi-halo-cancel-btn';
  cancelBtn.textContent = 'Cancel';

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'halo-btn halo-btn-ghost is-hidden';
  copyBtn.dataset.testid = 'nimi-halo-copy-btn';
  copyBtn.textContent = 'Copy';

  actionsRow.append(runBtn, cancelBtn, copyBtn);

  const statusLine = document.createElement('div');
  statusLine.className = 'halo-status-line';
  statusLine.dataset.testid = 'nimi-halo-status';

  const outputBox = document.createElement('div');
  outputBox.className = 'halo-ai-output';
  outputBox.dataset.testid = 'nimi-halo-output';
  outputBox.setAttribute('aria-live', 'polite');

  panelSection.append(modesRow, promptTextarea, actionsRow, statusLine, outputBox);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'halo-ai-footer';
  const aiNotice = document.createElement('span');
  aiNotice.className = 'halo-ai-notice';
  aiNotice.textContent = 'AI outlines, SEO suggestions, and editorial reviews are assistive drafts—nothing is auto-published.';
  const openDirBtn = document.createElement('button');
  openDirBtn.type = 'button';
  openDirBtn.className = 'halo-btn halo-btn-ghost';
  openDirBtn.dataset.testid = 'nimi-halo-open-dir-btn';
  openDirBtn.textContent = 'Data folder';
  footer.append(aiNotice, openDirBtn);

  body.append(siteBar, panelSection);
  drawer.append(header, body, footer);
  root.append(iframe, bootOverlay, triggerBtn, backdrop, drawer);
  mountPoint.appendChild(root);

  // State
  let drawerOpen = false;
  let activeMode: CopilotTaskMode = 'outline-draft';
  let siteIsSetup = false;
  let siteSummary: HaloSiteSummaryView | null = null;
  let postsList: readonly HaloPostView[] = [];
  let categories: readonly HaloCategoryView[] = [];
  let tags: readonly HaloTagView[] = [];
  let selectedPostName = '';
  let outputText = '';
  let activeAbort: AbortController | null = null;
  let accountEpoch = 0;
  let bootPollTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  const isStaleRun = (runEpoch: number): boolean => destroyed || runEpoch !== accountEpoch;

  const chipButtons = new Map<CopilotTaskMode, HTMLButtonElement>();

  const getSelectedPost = (): HaloPostView | null =>
    selectedPostName ? postsList.find((entry) => entry.name === selectedPostName) ?? null : null;

  const setStatus = (message: string, tone: 'neutral' | 'error' | 'success' = 'neutral'): void => {
    statusLine.textContent = message;
    statusLine.className = `halo-status-line${tone === 'error' ? ' is-error' : tone === 'success' ? ' is-success' : ''}`;
  };

  const setMode = (nextMode: CopilotTaskMode, fillDefaultPrompt = false): void => {
    activeMode = nextMode;
    const descriptor = COPILOT_MODES.find((m) => m.mode === nextMode) ?? COPILOT_MODES[0]!;
    for (const [modeKey, btn] of chipButtons.entries()) {
      btn.classList.toggle('is-active', modeKey === activeMode);
    }
    if (!activeAbort) {
      runBtn.textContent = descriptor.ctaLabel;
    }
    if (fillDefaultPrompt) {
      promptTextarea.value = descriptor.prompt;
    }
  };

  const renderSiteContext = (): void => {
    siteContextCard.replaceChildren();
    const selected = getSelectedPost();
    const siteTitle = siteSummary?.siteTitle || 'Halo';

    if (!siteIsSetup && postsList.length === 0) {
      const emptyMsg = document.createElement('p');
      emptyMsg.className = 'halo-context-empty';
      emptyMsg.textContent = 'Complete Halo initial setup in the main window to ground suggestions in your live posts, categories, and tags. You can still draft new outlines anytime.';
      siteContextCard.appendChild(emptyMsg);
      return;
    }

    const headline = document.createElement('div');
    headline.className = 'halo-context-title';
    headline.textContent = selected
      ? `${selected.title} [${selected.publishPhase}]`
      : `${siteTitle} · New Article Topic`;

    const meta = document.createElement('div');
    meta.className = 'halo-context-meta';
    const postCount = siteSummary?.postCounts.total ?? postsList.length;
    const draftCount = siteSummary?.postCounts.draft ?? 0;
    const extraScope = siteSummary?.authenticated
      ? `${postCount} posts (${draftCount} drafts)`
      : `${postCount} published posts`;
    meta.textContent = `${extraScope} · ${categories.length} categories · ${tags.length} tags`;

    siteContextCard.append(headline, meta);
  };

  const renderPostOptions = (): void => {
    postSelect.replaceChildren();
    const topicOpt = document.createElement('option');
    topicOpt.value = '';
    topicOpt.textContent = '(New article topic — whole-site taxonomy)';
    postSelect.appendChild(topicOpt);

    if (selectedPostName && !postsList.some((entry) => entry.name === selectedPostName)) {
      selectedPostName = '';
    }

    for (const post of postsList) {
      const opt = document.createElement('option');
      opt.value = post.name;
      opt.textContent = `[${post.publishPhase}] ${post.title}`;
      if (post.name === selectedPostName) opt.selected = true;
      postSelect.appendChild(opt);
    }

    renderSiteContext();
  };

  const renderOutput = (): void => {
    renderSafeMarkdownInto(
      outputBox,
      outputText,
      'Choose Outline & Draft, SEO & Tags, or Editorial Review above. Drafts stay here until you copy them into Halo Console.',
    );
    copyBtn.classList.toggle('is-hidden', !outputText.trim());
  };

  const refreshSiteSnapshot = async (): Promise<void> => {
    try {
      const snapshot = await fetchHaloSiteSnapshot(fetchImpl);
      if (destroyed) return;
      if (snapshot.ok) {
        siteIsSetup = Boolean(snapshot.isSetup);
        siteSummary = snapshot.siteSummary ?? null;
        postsList = Array.isArray(snapshot.posts) ? snapshot.posts : [];
        categories = Array.isArray(snapshot.categories) ? snapshot.categories : [];
        tags = Array.isArray(snapshot.tags) ? snapshot.tags : [];
        renderPostOptions();
      } else if (snapshot.error) {
        setStatus(snapshot.error, 'error');
      }
    } catch {
      // Halo server may still be starting up; keep existing UI intact.
    }
  };

  const openDrawer = (): void => {
    drawerOpen = true;
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    backdrop.classList.add('is-open');
    triggerBtn.setAttribute('aria-expanded', 'true');
    void refreshSiteSnapshot();
  };

  const closeDrawer = (): void => {
    drawerOpen = false;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    backdrop.classList.remove('is-open');
    triggerBtn.setAttribute('aria-expanded', 'false');
  };

  for (const descriptor of COPILOT_MODES) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `halo-ai-chip${descriptor.mode === activeMode ? ' is-active' : ''}`;
    chip.dataset.testid = `nimi-halo-mode-${descriptor.mode}`;
    chip.textContent = descriptor.label;
    chip.addEventListener('click', () => {
      setMode(descriptor.mode, true);
      promptTextarea.focus();
    });
    chipButtons.set(descriptor.mode, chip);
    modesRow.appendChild(chip);
  }

  const handleIframeLoad = (): void => {
    if (iframe.src && iframe.src !== 'about:blank') {
      bootOverlay.classList.add('is-hidden');
    }
  };
  iframe.addEventListener('load', handleIframeLoad);

  const renderFatalBootError = (message: string, errorCode?: string): void => {
    if (bootPollTimer) {
      clearTimeout(bootPollTimer);
      bootPollTimer = null;
    }
    bootOverlay.replaceChildren();
    bootOverlay.classList.remove('is-hidden');
    triggerBtn.classList.add('is-hidden');

    const card = document.createElement('div');
    card.className = 'halo-boot-error-card';
    card.dataset.testid = 'halo-boot-error';
    card.setAttribute('role', 'alert');

    const heading = document.createElement('h1');
    heading.className = 'halo-boot-error-title';
    heading.textContent = errorCode === 'JAVA_21_REQUIRED'
      ? 'Java 21 Runtime Required'
      : 'Halo Server Could Not Start';

    const detail = document.createElement('p');
    detail.className = 'halo-boot-error-message';
    detail.textContent = message;

    card.append(heading, detail);

    if (errorCode === 'JAVA_21_REQUIRED') {
      const steps = document.createElement('ol');
      steps.className = 'halo-boot-error-steps';
      for (const stepText of [
        'Install Java 21 (LTS) — such as Eclipse Temurin 21 (JRE or JDK).',
        'Ensure Java 21 is available via JAVA_HOME or your system PATH (or set HALO_JAVA_BIN).',
        'Close and reopen Halo to start your local publishing server.',
      ]) {
        const li = document.createElement('li');
        li.textContent = stepText;
        steps.appendChild(li);
      }

      const actions = document.createElement('div');
      actions.className = 'halo-boot-error-actions';
      const downloadLink = document.createElement('a');
      downloadLink.className = 'halo-btn halo-btn-primary halo-boot-error-link';
      downloadLink.href = 'https://adoptium.net/temurin/releases/?version=21';
      downloadLink.target = '_blank';
      downloadLink.rel = 'noopener noreferrer';
      downloadLink.textContent = 'Download Eclipse Temurin 21';
      actions.appendChild(downloadLink);

      card.append(steps, actions);
    }

    bootOverlay.appendChild(card);
  };

  const bootEmbeddedServer = async (attempt = 0): Promise<void> => {
    if (options.skipIframeBoot || destroyed) return;
    try {
      const info = await fetchHaloRuntimeInfo(fetchImpl);
      if (info.ok && typeof info.appUrl === 'string' && info.appUrl) {
        iframe.src = info.appUrl;
        return;
      }
      if (info.fatal || info.errorCode === 'JAVA_21_REQUIRED') {
        renderFatalBootError(
          info.error || 'The embedded Halo server could not start.',
          info.errorCode,
        );
        return;
      }
      if (info.error) {
        bootText.textContent = info.error;
      }
    } catch {
      // Spring WebFlux + H2 still warming up; retry cleanly.
    }
    if (attempt < 300 && !destroyed) {
      bootPollTimer = setTimeout(() => {
        void bootEmbeddedServer(attempt + 1);
      }, 400);
    }
  };

  if (!options.skipIframeBoot) {
    void bootEmbeddedServer(0);
  }

  const setRunning = (running: boolean): void => {
    const descriptor = COPILOT_MODES.find((m) => m.mode === activeMode) ?? COPILOT_MODES[0]!;
    runBtn.disabled = running;
    cancelBtn.classList.toggle('is-hidden', !running);
    runBtn.textContent = running ? 'Generating…' : descriptor.ctaLabel;
  };

  const runCopilot = async (): Promise<void> => {
    if (activeAbort) return;
    const selected = getSelectedPost();

    const runEpoch = accountEpoch;
    const controller = new AbortController();
    activeAbort = controller;
    setRunning(true);
    setStatus('');
    outputText = '';
    renderOutput();

    try {
      let selectedPostBody = '';
      if (selected) {
        try {
          const contentRes = await fetchHaloPostContent(selected.name, fetchImpl);
          if (contentRes.ok) {
            selectedPostBody = contentRes.raw || contentRes.content || '';
          }
        } catch {
          // Proceed with metadata & excerpt if full body is unavailable.
        }
      }

      if (isStaleRun(runEpoch) || controller.signal.aborted) {
        return;
      }

      const result = await runCopilotStream({
        mode: activeMode,
        siteSummary,
        selectedPost: selected,
        selectedPostBody,
        recentPosts: postsList,
        categories,
        tags,
        userPrompt: promptTextarea.value,
        signal: controller.signal,
        requireRuntime: options.requireRuntime,
        onDelta: (acc) => {
          if (isStaleRun(runEpoch)) return;
          outputText = acc;
          renderOutput();
        },
      });

      if (isStaleRun(runEpoch)) {
        return;
      }

      if (result.status === 'connection-required') {
        setStatus('Connect and choose a text model in Nimi Center to run Publishing Copilot.', 'neutral');
        return;
      }
      if (result.status === 'canceled') {
        outputText = result.text;
        setStatus('Generation canceled.', 'neutral');
        renderOutput();
        return;
      }
      if (result.status === 'failed') {
        outputText = result.text;
        setStatus(result.message, 'error');
        renderOutput();
        return;
      }
      outputText = result.text;
      setStatus('Draft ready. Review and copy into Halo Console—nothing was auto-published.', 'success');
      renderOutput();
    } finally {
      if (activeAbort === controller) {
        activeAbort = null;
        if (!destroyed) {
          setRunning(false);
        }
      }
    }
  };

  triggerBtn.addEventListener('click', () => {
    if (drawerOpen) closeDrawer();
    else openDrawer();
  });
  closeBtn.addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  postSelect.addEventListener('change', () => {
    selectedPostName = postSelect.value;
    renderSiteContext();
  });
  refreshBtn.addEventListener('click', () => void refreshSiteSnapshot());
  runBtn.addEventListener('click', () => void runCopilot());
  cancelBtn.addEventListener('click', () => activeAbort?.abort());

  copyBtn.addEventListener('click', async () => {
    if (!outputText.trim()) return;
    try {
      await navigator.clipboard.writeText(outputText);
      copyBtn.textContent = 'Copied';
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1400);
    } catch {
      // Clipboard unavailable in headless test environments.
    }
  });

  openDirBtn.addEventListener('click', async () => {
    try {
      const result = await openHaloWorkDir(fetchImpl);
      if (result.ok) {
        setStatus('Opened local Halo workspace directory.', 'neutral');
      } else if (result.error) {
        setStatus(result.error, 'error');
      }
    } catch {
      setStatus('Unable to open Halo workspace directory.', 'error');
    }
  });

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      if (drawerOpen) closeDrawer();
      else openDrawer();
      return;
    }
    if (event.key === 'Escape' && drawerOpen) {
      event.preventDefault();
      closeDrawer();
    }
  };
  window.addEventListener('keydown', handleKeyDown);

  const shellEl = document.querySelector('nimi-shell');
  const detachScopeLifecycle = attachHaloScopeLifecycle(shellEl, {
    onTransientDisconnect: () => {
      activeAbort?.abort();
    },
    onAccountRevoked: () => {
      accountEpoch += 1;
      const pending = activeAbort;
      activeAbort = null;
      pending?.abort();
      outputText = '';
      setStatus('');
      setRunning(false);
      renderOutput();
    },
  });

  renderPostOptions();
  renderOutput();

  return {
    openDrawer,
    closeDrawer,
    getMode: () => activeMode,
    getOutputText: () => outputText,
    destroy: () => {
      accountEpoch += 1;
      destroyed = true;
      if (bootPollTimer) {
        clearTimeout(bootPollTimer);
        bootPollTimer = null;
      }
      const pending = activeAbort;
      activeAbort = null;
      pending?.abort();
      iframe.removeEventListener('load', handleIframeLoad);
      window.removeEventListener('keydown', handleKeyDown);
      detachScopeLifecycle();
      mountPoint.replaceChildren();
    },
  };
}
