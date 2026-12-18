import type { HaloCategory, HaloPost, PostStatus, ReadingMetrics } from './types';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (/^(https?:\/\/|mailto:|#|\/)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

export function slugify(input: string, fallback = 'untitled-post'): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return fallback;
  const ascii = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  if (!ascii) return fallback;
  // Prefer clean ASCII slug when available, otherwise encode stable kebab form
  const latinOnly = ascii
    .replace(/[\u4e00-\u9fff]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (latinOnly.length >= 3) {
    return latinOnly;
  }
  return ascii;
}

export function computeReadingMetrics(markdown: string): ReadingMetrics {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~\-|]/g, ' ');

  const cjkMatches = plain.match(/[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const withoutCjk = plain.replace(
    /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\uac00-\ud7af]/g,
    ' ',
  );
  const latinMatches = withoutCjk.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g);
  const latinWordCount = latinMatches ? latinMatches.length : 0;

  const wordCount = cjkCount + latinWordCount;
  // Reading speed: ~320 CJK chars/min, ~220 English words/min
  const rawMinutes = cjkCount / 320 + latinWordCount / 220;
  const readingMinutes = wordCount === 0 ? 1 : Math.max(1, Math.ceil(rawMinutes));

  return {
    wordCount,
    cjkCount,
    latinWordCount,
    readingMinutes,
  };
}

function renderInline(raw: string): string {
  const codeTokens: string[] = [];
  let text = raw.replace(/`([^`]+)`/g, (_m, code: string) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  text = escapeHtml(text);

  // Images
  text = text.replace(
    /!\[([^\]]*)\]\(([^)\s]+)\)/g,
    (_m, alt: string, src: string) =>
      `<img src="${sanitizeHref(src)}" alt="${alt}" loading="lazy" style="max-width:100%;border-radius:0.5rem;margin:0.5rem 0;" />`,
  );

  // Links
  text = text.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_m, label: string, href: string) =>
      `<a href="${sanitizeHref(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`,
  );

  // Bold, italic, strikethrough
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Restore inline code tokens
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => {
    return codeTokens[Number.parseInt(idx, 10)] ?? '';
  });

  return text;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * Fast, XSS-safe Markdown-to-HTML renderer for Halo posts, pages, and static exports.
 */
export function renderMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code blocks
    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const lang = fenceMatch[1] ?? '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test((lines[i] ?? '').trim())) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
      out.push(`<pre${langAttr}><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      out.push(`<h${level}>${renderInline(headingMatch[2]!)}</h${level}>`);
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote><p>${quoteLines.map(renderInline).join('<br />')}</p></blockquote>`);
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test((lines[i + 1] ?? '').trim())
    ) {
      const headers = parseTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().includes('|')) {
        rows.push(parseTableRow(lines[i] ?? ''));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Unordered or task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test((lines[i] ?? '').trim())) {
        const rawItem = (lines[i] ?? '').trim().replace(/^[-*+]\s+/, '');
        const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(rawItem);
        if (taskMatch) {
          const checked = taskMatch[1]!.toLowerCase() === 'x';
          items.push(
            `<li class="halo-task-item"><span class="halo-task-box${checked ? ' checked' : ''}">${checked ? '✓' : ''}</span><span>${renderInline(taskMatch[2]!)}</span></li>`,
          );
        } else {
          items.push(`<li>${renderInline(rawItem)}</li>`);
        }
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        const rawItem = (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '');
        items.push(`<li>${renderInline(rawItem)}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        /^```/.test(cur) ||
        /^#{1,4}\s+/.test(cur) ||
        cur.startsWith('>') ||
        /^[-*+]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        /^(?:---+|\*\*\*+|___+)$/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    out.push(`<p>${paraLines.map(renderInline).join(' ')}</p>`);
  }

  return out.join('\n');
}

export function formatFrontmatterMarkdown(
  post: HaloPost,
  categories: readonly HaloCategory[],
): string {
  const categoryNames = post.categoryIds
    .map((id) => categories.find((c) => c.id === id)?.name ?? id)
    .filter(Boolean);

  const yamlLines = [
    '---',
    `title: ${JSON.stringify(post.title)}`,
    `slug: ${JSON.stringify(post.slug)}`,
    `status: ${post.status}`,
    `pinned: ${post.pinned}`,
    `author: ${JSON.stringify(post.author)}`,
    `date: ${JSON.stringify(post.publishedAt ?? post.createdAt)}`,
    `updated: ${JSON.stringify(post.updatedAt)}`,
    `excerpt: ${JSON.stringify(post.excerpt)}`,
    `categories: [${categoryNames.map((c) => JSON.stringify(c)).join(', ')}]`,
    `tags: [${post.tags.map((t) => JSON.stringify(t)).join(', ')}]`,
    '---',
    '',
    post.content.trim(),
    '',
  ];
  return yamlLines.join('\n');
}

export interface ParsedMarkdownPost {
  readonly title: string;
  readonly slug: string;
  readonly status: PostStatus;
  readonly pinned: boolean;
  readonly excerpt: string;
  readonly tags: readonly string[];
  readonly categories: readonly string[];
  readonly content: string;
}

function parseInlineYamlList(raw: string): string[] {
  const cleaned = raw.trim().replace(/^\[/, '').replace(/\]$/, '');
  if (!cleaned) return [];
  return cleaned
    .split(',')
    .map((item) => item.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

export function parseMarkdownWithFrontmatter(
  rawMarkdown: string,
  fallbackTitle = 'Imported Halo Article',
): ParsedMarkdownPost {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n');
  let title = '';
  let slug = '';
  let status: PostStatus = 'draft';
  let pinned = false;
  let excerpt = '';
  let tags: string[] = [];
  let categories: string[] = [];
  let body = normalized.trim();

  const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized.trimStart());
  if (fmMatch) {
    const fmBlock = fmMatch[1] ?? '';
    body = (fmMatch[2] ?? '').trim();

    for (const line of fmBlock.split('\n')) {
      const pair = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line.trim());
      if (!pair) continue;
      const key = pair[1]!.toLowerCase();
      const val = pair[2]!.trim().replace(/^["']|["']$/g, '');
      if (key === 'title') title = val;
      else if (key === 'slug') slug = val;
      else if (key === 'excerpt' || key === 'description') excerpt = val;
      else if (key === 'pinned') pinned = val === 'true';
      else if (key === 'status' && (val === 'draft' || val === 'published' || val === 'archived')) {
        status = val;
      } else if (key === 'tags') {
        tags = parseInlineYamlList(pair[2]!);
      } else if (key === 'categories') {
        categories = parseInlineYamlList(pair[2]!);
      }
    }
  }

  if (!title) {
    const h1 = /^#\s+(.+)$/m.exec(body);
    title = h1?.[1]?.trim() || fallbackTitle;
  }

  if (!excerpt) {
    const firstPara = body
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('#') && !s.startsWith('```'));
    excerpt = (firstPara ?? title).replace(/[*_`[\]()]/g, '').slice(0, 180);
  }

  return {
    title,
    slug: slug || slugify(title),
    status,
    pinned,
    excerpt,
    tags,
    categories,
    content: body || `# ${title}\n\n`,
  };
}
