import {
  computeReadingMetrics,
  escapeHtml,
  formatFrontmatterMarkdown,
  renderMarkdownToHtml,
  slugify,
} from './markdown';
import { createSeedWorkspace } from './seed';
import {
  COVER_GRADIENTS,
  type HaloCategory,
  type HaloMenuItem,
  type HaloMoment,
  type HaloPage,
  type HaloPost,
  type HaloTag,
  type HaloWorkspace,
  type SiteThemeId,
} from './types';

function themeCss(theme: SiteThemeId): string {
  if (theme === 'sakura-editorial') {
    return `
      :root {
        --bg: #fff8f9; --surface: #ffffff; --border: #fbcfe8;
        --text: #3b1d2a; --muted: #834b63; --accent: #db2777;
        --hero-bg: linear-gradient(135deg, #fdf2f8 0%, #fce7f3 50%, #fff1f2 100%);
        --font-body: 'Georgia', 'Songti SC', 'Noto Serif SC', serif;
      }
    `;
  }
  if (theme === 'terminal-mono') {
    return `
      :root {
        --bg: #090d16; --surface: #111827; --border: #1f2937;
        --text: #e2e8f0; --muted: #94a3b8; --accent: #10b981;
        --hero-bg: linear-gradient(135deg, #0b1120 0%, #111827 60%, #064e3b 100%);
        --font-body: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      }
    `;
  }
  return `
    :root {
      --bg: #f8fafc; --surface: #ffffff; --border: #e2e8f0;
      --text: #0f172a; --muted: #64748b; --accent: #0050b5;
      --hero-bg: linear-gradient(135deg, #eff6ff 0%, #f8fafc 60%, #eef2ff 100%);
      --font-body: 'Inter', -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
    }
  `;
}

/**
 * Generates a standalone, portable single-file Static HTML site bundle styled with
 * the workspace's active visual theme (Earth Classic, Sakura Editorial, or Terminal Mono).
 */
export function buildStaticSiteHtml(workspace: HaloWorkspace): string {
  const { settings } = workspace;
  const visiblePosts = workspace.posts.filter((p) => p.status === 'published');
  const exportPosts = visiblePosts.length > 0 ? visiblePosts : workspace.posts;
  const sortedMenus = [...workspace.menus].sort((a, b) => a.order - b.order);

  const navHtml = sortedMenus
    .map((m) => {
      const anchor =
        m.href === '/'
          ? '#posts'
          : m.href === '/moments'
            ? '#moments'
            : m.pageSlug
              ? `#page-${escapeHtml(m.pageSlug)}`
              : escapeHtml(m.href);
      const label = settings.locale === 'zh' ? m.labelZh || m.label : m.label;
      return `<a href="${anchor}">${escapeHtml(label)}</a>`;
    })
    .join('');

  const postsHtml = exportPosts
    .map((post) => {
      const metrics = computeReadingMetrics(post.content);
      const tagsHtml = post.tags
        .map((tag) => `<span class="chip">#${escapeHtml(tag)}</span>`)
        .join('');
      const coverStyle = post.coverImageUrl
        ? `background-image:url('${escapeHtml(post.coverImageUrl)}');background-size:cover;background-position:center;`
        : `background:${escapeHtml(post.coverGradient)};`;
      return `
        <article class="card post-card" id="post-${escapeHtml(post.slug)}">
          <div class="cover" style="${coverStyle}"></div>
          <div class="card-body">
            <div class="meta">
              <span>${escapeHtml((post.publishedAt ?? post.updatedAt).slice(0, 10))}</span>
              <span>· ${metrics.wordCount} words · ${metrics.readingMinutes} min read</span>
              ${post.pinned ? '<span class="pin">Pinned</span>' : ''}
            </div>
            <h2>${escapeHtml(post.title)}</h2>
            <p class="excerpt">${escapeHtml(post.excerpt)}</p>
            <div class="chips">${tagsHtml}</div>
            <div class="prose">${renderMarkdownToHtml(post.content)}</div>
          </div>
        </article>
      `;
    })
    .join('\n');

  const momentsHtml = workspace.moments
    .map(
      (moment) => `
        <div class="card moment-card">
          <div class="meta">
            <span>${escapeHtml(moment.createdAt.slice(0, 10))}</span>
            <span>· ${escapeHtml(moment.mood)}</span>
            <span>· ♥ ${moment.likes}</span>
          </div>
          <p>${escapeHtml(moment.content)}</p>
          <div class="chips">${moment.tags.map((t) => `<span class="chip">#${escapeHtml(t)}</span>`).join('')}</div>
        </div>
      `,
    )
    .join('\n');

  const pagesHtml = workspace.pages
    .filter((p) => p.status === 'published')
    .map(
      (page) => `
        <section class="card page-card" id="page-${escapeHtml(page.slug)}">
          <div class="card-body">
            <h2>${escapeHtml(page.title)}</h2>
            <div class="prose">${renderMarkdownToHtml(page.content)}</div>
          </div>
        </section>
      `,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${settings.locale === 'zh' ? 'zh-CN' : 'en'}" data-halo-theme="${escapeHtml(settings.activeTheme)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(settings.siteTitle)}</title>
  <style>
    ${themeCss(settings.activeTheme)}
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-body); line-height: 1.75; }
    header { background: var(--hero-bg); border-bottom: 1px solid var(--border); padding: 2rem 1.5rem; }
    .container { max-width: 860px; margin: 0 auto; padding: 0 1rem; }
    nav { display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.5rem; font-size: 0.9rem; }
    nav a { color: var(--accent); text-decoration: none; font-weight: 600; }
    h1 { margin: 0 0 0.4rem; font-size: 2rem; }
    .subtitle { margin: 0; color: var(--muted); }
    main { padding: 2rem 0 4rem; display: flex; flex-direction: column; gap: 2rem; }
    .section-title { font-size: 1.15rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; margin: 0 0 0.75rem; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; overflow: hidden; margin-bottom: 1.25rem; }
    .cover { height: 140px; width: 100%; }
    .card-body { padding: 1.5rem; }
    .moment-card { padding: 1.1rem 1.3rem; }
    .meta { display: flex; flex-wrap: wrap; gap: 0.6rem; font-size: 0.82rem; color: var(--muted); margin-bottom: 0.5rem; }
    .pin { color: var(--accent); font-weight: 700; }
    .excerpt { color: var(--muted); margin-top: 0.25rem; }
    .chips { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.75rem 0 1rem; }
    .chip { font-size: 0.78rem; padding: 0.15rem 0.55rem; border-radius: 999px; border: 1px solid var(--border); color: var(--accent); }
    .prose pre { background: #0f172a; color: #e2e8f0; padding: 1rem; border-radius: 8px; overflow-x: auto; }
    .prose blockquote { border-left: 3px solid var(--accent); margin: 1rem 0; padding: 0.5rem 1rem; opacity: 0.9; }
    .prose table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    .prose th, .prose td { border: 1px solid var(--border); padding: 0.45rem 0.65rem; text-align: left; }
    footer { border-top: 1px solid var(--border); padding: 1.5rem; text-align: center; color: var(--muted); font-size: 0.85rem; }
  </style>
</head>
<body>
  <header>
    <div class="container">
      <nav>${navHtml}</nav>
      <h1>${escapeHtml(settings.siteTitle)}</h1>
      <p class="subtitle">${escapeHtml(settings.siteSubtitle)}</p>
    </div>
  </header>
  <main class="container">
    <section id="posts">
      <h2 class="section-title">Posts (${exportPosts.length})</h2>
      ${postsHtml}
    </section>
    <section id="moments">
      <h2 class="section-title">Moments (${workspace.moments.length})</h2>
      ${momentsHtml}
    </section>
    <section id="pages">
      <h2 class="section-title">Pages</h2>
      ${pagesHtml}
    </section>
  </main>
  <footer>
    <p>${escapeHtml(settings.authorName)} · Exported from Halo Digital Garden (${escapeHtml(settings.activeTheme)})</p>
  </footer>
</body>
</html>`;
}

/**
 * Generates a single portable Markdown archive containing YAML frontmatter for all
 * posts, pages, and moments.
 */
export function buildMarkdownBundle(workspace: HaloWorkspace): string {
  const parts: string[] = [
    `# ${workspace.settings.siteTitle}`,
    '',
    `> ${workspace.settings.siteSubtitle}`,
    '',
    `<!-- Halo Markdown Export · Theme: ${workspace.settings.activeTheme} · Posts: ${workspace.posts.length} · Moments: ${workspace.moments.length} · Pages: ${workspace.pages.length} -->`,
    '',
  ];

  parts.push('<!-- ================= POSTS ================= -->', '');
  for (const post of workspace.posts) {
    parts.push(formatFrontmatterMarkdown(post, workspace.categories));
    parts.push('<!-- halo:document-break -->', '');
  }

  parts.push('<!-- ================= MOMENTS ================= -->', '');
  for (const moment of workspace.moments) {
    parts.push(
      `### ${moment.createdAt.slice(0, 10)} · ${moment.mood}${moment.pinned ? ' · Pinned' : ''}`,
      '',
      moment.content,
      '',
      moment.tags.length > 0 ? `Tags: ${moment.tags.map((t) => `#${t}`).join(' ')}` : '',
      '',
    );
  }

  parts.push('<!-- ================= PAGES ================= -->', '');
  for (const page of workspace.pages) {
    parts.push(
      '---',
      `type: page`,
      `title: ${JSON.stringify(page.title)}`,
      `slug: ${JSON.stringify(page.slug)}`,
      `template: ${page.template}`,
      `status: ${page.status}`,
      '---',
      '',
      page.content.trim(),
      '',
      '<!-- halo:document-break -->',
      '',
    );
  }

  return parts.join('\n');
}

export function exportHaloWorkspaceJson(workspace: HaloWorkspace): string {
  return JSON.stringify(
    {
      format: 'halo-nimi-workspace',
      exportedAt: new Date().toISOString(),
      workspace,
    },
    null,
    2,
  );
}

export interface ImportWorkspaceResult {
  readonly ok: boolean;
  readonly workspace?: HaloWorkspace;
  readonly error?: string;
}

function normalizePosts(rawPosts: unknown, fallbackAuthor: string): HaloPost[] {
  if (!Array.isArray(rawPosts)) return [];
  const now = new Date().toISOString();
  const out: HaloPost[] = [];
  for (const [idx, item] of rawPosts.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : `Post ${idx + 1}`;
    const rawStatus = rec.status;
    const status =
      rawStatus === 'draft' || rawStatus === 'published' || rawStatus === 'archived'
        ? rawStatus
        : 'draft';
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `post-import-${idx + 1}`,
      title,
      slug: typeof rec.slug === 'string' && rec.slug.trim() ? rec.slug.trim() : slugify(title),
      excerpt: typeof rec.excerpt === 'string' ? rec.excerpt : '',
      content: typeof rec.content === 'string' ? rec.content : '',
      coverGradient:
        typeof rec.coverGradient === 'string' && rec.coverGradient.trim()
          ? rec.coverGradient
          : COVER_GRADIENTS[idx % COVER_GRADIENTS.length]!.value,
      coverImageUrl: typeof rec.coverImageUrl === 'string' ? rec.coverImageUrl : '',
      categoryIds: Array.isArray(rec.categoryIds)
        ? rec.categoryIds.filter((c): c is string => typeof c === 'string')
        : [],
      tags: Array.isArray(rec.tags)
        ? rec.tags.filter((t): t is string => typeof t === 'string')
        : [],
      pinned: Boolean(rec.pinned),
      status,
      author: typeof rec.author === 'string' && rec.author.trim() ? rec.author : fallbackAuthor,
      createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : now,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
      publishedAt: typeof rec.publishedAt === 'string' ? rec.publishedAt : null,
    });
  }
  return out;
}

/**
 * Validates and imports a Halo JSON backup (either wrapped `{ format, workspace }` or direct `HaloWorkspace`).
 */
export function importHaloWorkspaceJson(rawJson: string): ImportWorkspaceResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please check the Halo backup file.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'JSON root must be an object containing Halo workspace data.' };
  }
  const root = parsed as Record<string, unknown>;
  const candidate =
    root.workspace && typeof root.workspace === 'object' && !Array.isArray(root.workspace)
      ? (root.workspace as Record<string, unknown>)
      : root;

  if (!Array.isArray(candidate.posts)) {
    return { ok: false, error: 'Halo backup JSON must include a `posts` array.' };
  }

  const seed = createSeedWorkspace();
  const rawSettings =
    candidate.settings && typeof candidate.settings === 'object'
      ? (candidate.settings as Record<string, unknown>)
      : {};

  const activeTheme: SiteThemeId =
    rawSettings.activeTheme === 'earth-classic' ||
    rawSettings.activeTheme === 'sakura-editorial' ||
    rawSettings.activeTheme === 'terminal-mono'
      ? rawSettings.activeTheme
      : seed.settings.activeTheme;

  const settings = {
    ...seed.settings,
    siteTitle:
      typeof rawSettings.siteTitle === 'string' && rawSettings.siteTitle.trim()
        ? rawSettings.siteTitle.trim()
        : seed.settings.siteTitle,
    siteSubtitle:
      typeof rawSettings.siteSubtitle === 'string'
        ? rawSettings.siteSubtitle
        : seed.settings.siteSubtitle,
    siteUrl:
      typeof rawSettings.siteUrl === 'string' && rawSettings.siteUrl.trim()
        ? rawSettings.siteUrl.trim()
        : seed.settings.siteUrl,
    authorName:
      typeof rawSettings.authorName === 'string' && rawSettings.authorName.trim()
        ? rawSettings.authorName.trim()
        : seed.settings.authorName,
    authorBio:
      typeof rawSettings.authorBio === 'string'
        ? rawSettings.authorBio
        : seed.settings.authorBio,
    activeTheme,
    locale: rawSettings.locale === 'en' ? ('en' as const) : ('zh' as const),
    surfaceTheme: rawSettings.surfaceTheme === 'dark' ? ('dark' as const) : ('light' as const),
    followSystemTheme:
      typeof rawSettings.followSystemTheme === 'boolean'
        ? rawSettings.followSystemTheme
        : seed.settings.followSystemTheme,
  };

  const posts = normalizePosts(candidate.posts, settings.authorName);
  const moments = Array.isArray(candidate.moments)
    ? (candidate.moments as HaloMoment[])
    : seed.moments;
  const pages = Array.isArray(candidate.pages) ? (candidate.pages as HaloPage[]) : seed.pages;
  const menus = Array.isArray(candidate.menus) ? (candidate.menus as HaloMenuItem[]) : seed.menus;
  const categories = Array.isArray(candidate.categories)
    ? (candidate.categories as HaloCategory[])
    : seed.categories;
  const tags = Array.isArray(candidate.tags) ? (candidate.tags as HaloTag[]) : seed.tags;

  return {
    ok: true,
    workspace: {
      version: 1,
      settings,
      posts,
      moments,
      pages,
      menus,
      categories,
      tags,
    },
  };
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
