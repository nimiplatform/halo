import { describe, expect, it, beforeEach } from 'vitest';
import {
  buildMarkdownBundle,
  buildStaticSiteHtml,
  exportHaloWorkspaceJson,
  importHaloWorkspaceJson,
} from '@/halo/export';
import {
  computeReadingMetrics,
  formatFrontmatterMarkdown,
  parseMarkdownWithFrontmatter,
  renderMarkdownToHtml,
  slugify,
} from '@/halo/markdown';
import { createSeedWorkspace } from '@/halo/seed';
import {
  HALO_STORAGE_KEY,
  loadHaloWorkspace,
  resetHaloWorkspace,
  saveHaloWorkspace,
} from '@/halo/storage';

describe('Halo Markdown & Frontmatter Engine', () => {
  it('renders headings, code fences, tables, task lists, blockquotes, and sanitizes unsafe links', () => {
    const md = [
      '## Digital Garden',
      '',
      '> Keep **evergreen** notes in `Markdown`.',
      '',
      '- [x] Done task',
      '- [ ] Pending task',
      '',
      '| Engine | Mode |',
      '| --- | --- |',
      '| Halo | Local-First |',
      '',
      '```ts',
      'const site = "<halo>";',
      '```',
      '',
      '[Safe](https://www.halo.run) and [Bad](javascript:alert(1))',
    ].join('\n');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('<h2>Digital Garden</h2>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<strong>evergreen</strong>');
    expect(html).toContain('<code>Markdown</code>');
    expect(html).toContain('halo-task-box checked');
    expect(html).toContain('<table><thead><tr><th>Engine</th><th>Mode</th></tr></thead>');
    expect(html).toContain('data-lang="ts"');
    expect(html).toContain('&lt;halo&gt;');
    expect(html).toContain('href="https://www.halo.run"');
    expect(html).not.toContain('javascript:alert');
  });

  it('computes accurate bilingual CJK + Latin word count and reading time', () => {
    const metrics = computeReadingMetrics('使用 Halo 构建数字花园 with TypeScript and Markdown.');
    expect(metrics.cjkCount).toBe(8);
    expect(metrics.latinWordCount).toBe(5);
    expect(metrics.wordCount).toBe(13);
    expect(metrics.readingMinutes).toBe(1);

    const longPost = '测试字数'.repeat(180);
    expect(computeReadingMetrics(longPost).readingMinutes).toBeGreaterThanOrEqual(3);
  });

  it('slugifies English and Chinese headings cleanly', () => {
    expect(slugify('Hello World: Halo 2.0!')).toBe('hello-world-halo-2-0');
    expect(slugify('晴岚数字花园')).toBe('晴岚数字花园');
    expect(slugify('   ', 'fallback-slug')).toBe('fallback-slug');
  });

  it('round-trips YAML frontmatter Markdown export and import', () => {
    const seed = createSeedWorkspace();
    const firstPost = seed.posts[0]!;
    const md = formatFrontmatterMarkdown(firstPost, seed.categories);
    expect(md).toContain('---');
    expect(md).toContain(`slug: "${firstPost.slug}"`);
    expect(md).toContain('status: published');

    const parsed = parseMarkdownWithFrontmatter(md);
    expect(parsed.title).toBe(firstPost.title);
    expect(parsed.slug).toBe(firstPost.slug);
    expect(parsed.status).toBe('published');
    expect(parsed.pinned).toBe(true);
    expect(parsed.tags).toEqual(firstPost.tags);
    expect(parsed.content).toContain('为什么需要一座「数字花园」');
  });
});

describe('Halo Static HTML, Markdown Bundle, JSON Export/Import & Storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('seeds 4 posts, 4 moments, 3 pages, 6 tags, and 3 categories', () => {
    const seed = createSeedWorkspace();
    expect(seed.posts).toHaveLength(4);
    expect(seed.moments).toHaveLength(4);
    expect(seed.pages).toHaveLength(3);
    expect(seed.tags).toHaveLength(6);
    expect(seed.categories).toHaveLength(3);
    expect(seed.pages.map((p) => p.slug)).toEqual(['about', 'links', 'now']);
  });

  it('exports standalone Static HTML reflecting each of the 3 site themes', () => {
    const base = createSeedWorkspace();
    for (const theme of ['earth-classic', 'sakura-editorial', 'terminal-mono'] as const) {
      const html = buildStaticSiteHtml({
        ...base,
        settings: { ...base.settings, activeTheme: theme },
      });
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain(`data-halo-theme="${theme}"`);
      expect(html).toContain(base.settings.siteTitle);
      expect(html).toContain(base.posts[0]!.title);
      expect(html).toContain(base.moments[0]!.content);
    }
  });

  it('exports Markdown bundle with posts, moments, and pages', () => {
    const seed = createSeedWorkspace();
    const bundle = buildMarkdownBundle(seed);
    expect(bundle).toContain('POSTS');
    expect(bundle).toContain('MOMENTS');
    expect(bundle).toContain('PAGES');
    expect(bundle).toContain(seed.posts[1]!.slug);
    expect(bundle).toContain('slug: "links"');
  });

  it('round-trips Halo JSON export/import and rejects malformed backups', () => {
    const seed = createSeedWorkspace();
    const modified = {
      ...seed,
      settings: { ...seed.settings, siteTitle: 'Custom Halo Archive', activeTheme: 'terminal-mono' as const },
    };
    const json = exportHaloWorkspaceJson(modified);
    const imported = importHaloWorkspaceJson(json);

    expect(imported.ok).toBe(true);
    expect(imported.workspace?.settings.siteTitle).toBe('Custom Halo Archive');
    expect(imported.workspace?.settings.activeTheme).toBe('terminal-mono');
    expect(imported.workspace?.posts).toHaveLength(seed.posts.length);

    expect(importHaloWorkspaceJson('{bad json').ok).toBe(false);
    expect(importHaloWorkspaceJson('{"hello":"world"}').ok).toBe(false);
  });

  it('persists and recovers cleanly from corrupted localStorage', () => {
    const initial = loadHaloWorkspace();
    expect(initial.posts).toHaveLength(4);

    const updated = {
      ...initial,
      settings: { ...initial.settings, siteTitle: 'Persisted Garden' },
    };
    saveHaloWorkspace(updated);
    expect(loadHaloWorkspace().settings.siteTitle).toBe('Persisted Garden');

    window.localStorage.setItem(HALO_STORAGE_KEY, 'not-valid-json');
    expect(loadHaloWorkspace().posts).toHaveLength(4);

    const reset = resetHaloWorkspace();
    expect(reset.settings.siteTitle).toBe(createSeedWorkspace().settings.siteTitle);
  });
});
