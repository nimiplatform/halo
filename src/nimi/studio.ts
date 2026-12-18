import type { NimiLocalAppTextMessage } from '@nimiplatform/sdk/app';
import { slugify } from '@/halo/markdown';
import {
  COVER_GRADIENTS,
  type AppLocale,
  type HaloMoment,
  type HaloPost,
  type HaloWorkspace,
} from '@/halo/types';
import { HALO_AI_MAX_TOKENS } from './runtime';

export { HALO_AI_MAX_TOKENS };

export type HaloStudioMode = 'draft-post' | 'expand-moment';

export const SAMPLE_DRAFT_PROMPTS: Record<AppLocale, string> = {
  zh: '写一篇深度技术博客：为什么独立开发者应该用本地优先的 Markdown 数字花园来沉淀十年知识库，包含目录结构建议、静态导出方案对比以及 SEO 元数据最佳实践。',
  en: 'Write an editorial technical blog post on building a durable local-first digital garden with Markdown, Moments micro-notes, static HTML exports, and clean SEO metadata.',
};

export const SAMPLE_EXPAND_PROMPTS: Record<AppLocale, string> = {
  zh: '保留原始瞬间的真实语气，扩写为包含背景故事、架构要点、代码示例与实践清单的完整博客长文。',
  en: 'Keep the authentic voice of the original Moment and expand it into a structured article with context, architecture takeaways, a concise code example, and an actionable checklist.',
};

export interface GeneratedArticleDraft {
  readonly title: string;
  readonly slug: string;
  readonly excerpt: string;
  readonly content: string;
  readonly categoryIds: readonly string[];
  readonly tags: readonly string[];
  readonly coverGradient: string;
  readonly seoKeywords: readonly string[];
  readonly summary: string;
}

export interface ParsedArticleResult {
  readonly valid: boolean;
  readonly draft: GeneratedArticleDraft | null;
  readonly errorSummary: string | null;
}

/**
 * Extracts a JSON object string from fenced ```json blocks or mixed prose responses.
 */
export function extractFencedJson(rawText: string): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fencedMatches = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (const match of fencedMatches) {
    const inner = match[1]?.trim();
    if (inner && inner.startsWith('{') && inner.endsWith('}')) {
      return inner;
    }
  }
  for (const match of fencedMatches) {
    const inner = match[1]?.trim();
    if (inner) {
      const first = inner.indexOf('{');
      const last = inner.lastIndexOf('}');
      if (first !== -1 && last > first) {
        return inner.slice(first, last + 1);
      }
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return null;
}

/**
 * Repairs unescaped literal control characters inside JSON string literals when
 * a language model emits raw newlines inside the `content` Markdown field.
 */
function repairControlCharsInJsonStrings(jsonText: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < jsonText.length; i += 1) {
    const ch = jsonText[i]!;
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

function parseJsonObjectLenient(rawText: string): Record<string, unknown> | null {
  const candidates: string[] = [];
  const extracted = extractFencedJson(rawText);
  if (extracted) {
    candidates.push(extracted);
    candidates.push(repairControlCharsInJsonStrings(extracted));
  }
  const trimmed = rawText.trim();
  if (trimmed && trimmed !== extracted) {
    candidates.push(trimmed);
    candidates.push(repairControlCharsInJsonStrings(trimmed));
  }

  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function buildDraftPostMessages(
  userBrief: string,
  workspace: HaloWorkspace,
): readonly NimiLocalAppTextMessage[] {
  const categoryList = workspace.categories.map((c) => ({
    id: c.id,
    name: c.name,
    nameZh: c.nameZh,
    slug: c.slug,
  }));
  const existingTags = workspace.tags.map((t) => t.name);
  const recentTitles = workspace.posts.slice(0, 6).map((p) => p.title);

  const systemPrompt = [
    'You are the Halo AI Writing & SEO Studio editor for a bilingual Chinese/English digital garden and headless blog CMS.',
    'Write an authentic, publication-grade blog post matching the user brief language (Chinese, English, or bilingual as requested).',
    'Return ONLY a strict ```json``` fenced block with this exact JSON object schema:',
    '{',
    '  "title": "Compelling blog post title",',
    '  "slug": "clean-ascii-kebab-case-seo-slug",',
    '  "excerpt": "Concise 1-2 sentence SEO meta description (under 180 chars)",',
    '  "categories": ["cat-garden"],',
    '  "tags": ["Halo", "Digital Garden", "Markdown"],',
    '  "seoKeywords": ["digital garden", "local-first blog"],',
    '  "coverTone": "halo-cobalt" | "slate-indigo" | "sakura-dawn" | "forest-garden" | "amber-paper" | "terminal-noir",',
    '  "summary": "1 concise sentence describing the generated draft for the studio preview.",',
    '  "content": "## Section 1\\n\\nRich structured Markdown with headings, a blockquote, a bullet checklist or table, and a concise code block where appropriate."',
    '}',
    '',
    'Rules:',
    '- Escape newlines inside JSON strings as \\n so the JSON parses strictly.',
    '- Use category IDs from the provided site categories list when relevant.',
    '- Make `content` thorough, readable, and immediately useful (at least 3 sections).',
  ].join('\n');

  const userPrompt = [
    `Article Brief:\n${userBrief.trim()}`,
    '',
    `Site Context:\n${JSON.stringify(
      {
        siteTitle: workspace.settings.siteTitle,
        authorName: workspace.settings.authorName,
        preferredLocale: workspace.settings.locale,
        categories: categoryList,
        existingTags,
        recentPostTitles: recentTitles,
      },
      null,
      2,
    )}`,
  ].join('\n');

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userPrompt },
  ];
}

export function buildExpandMomentMessages(
  moment: HaloMoment,
  extraGuidance: string,
  workspace: HaloWorkspace,
): readonly NimiLocalAppTextMessage[] {
  const categoryList = workspace.categories.map((c) => ({
    id: c.id,
    name: c.name,
    nameZh: c.nameZh,
    slug: c.slug,
  }));

  const systemPrompt = [
    'You are the Halo AI Writing & SEO Studio editor.',
    'Your task is to expand a short Halo Moment (microblog update) into a full, structured longform blog post while staying faithful to the original insight.',
    'Return ONLY a strict ```json``` fenced block with this exact JSON object schema:',
    '{',
    '  "title": "Compelling blog post title",',
    '  "slug": "clean-ascii-kebab-case-seo-slug",',
    '  "excerpt": "Concise 1-2 sentence SEO summary",',
    '  "categories": ["cat-garden"],',
    '  "tags": ["Halo", "Digital Garden"],',
    '  "seoKeywords": ["keyword-1", "keyword-2"],',
    '  "coverTone": "halo-cobalt" | "slate-indigo" | "sakura-dawn" | "forest-garden" | "amber-paper" | "terminal-noir",',
    '  "summary": "1 concise sentence explaining how the Moment was expanded.",',
    '  "content": "## Origin Spark\\n\\nStructured Markdown expanding the Moment into a full evergreen article..."',
    '}',
    'Escape newlines inside JSON strings as \\n so the JSON parses strictly.',
  ].join('\n');

  const userPrompt = [
    `Original Halo Moment:\n${JSON.stringify(
      {
        createdAt: moment.createdAt,
        mood: moment.mood,
        tags: moment.tags,
        content: moment.content,
        media: moment.media,
      },
      null,
      2,
    )}`,
    '',
    `Additional Author Instructions:\n${extraGuidance.trim() || 'Expand faithfully into a clear, well-structured blog post with practical takeaways.'}`,
    '',
    `Available Categories:\n${JSON.stringify(categoryList, null, 2)}`,
  ].join('\n');

  return [
    { role: 'system', text: systemPrompt },
    { role: 'user', text: userPrompt },
  ];
}

function resolveCategoryIds(raw: unknown, workspace: HaloWorkspace): string[] {
  if (!Array.isArray(raw)) {
    return workspace.categories[0] ? [workspace.categories[0].id] : [];
  }
  const byKey = new Map<string, string>();
  for (const cat of workspace.categories) {
    byKey.set(cat.id.toLowerCase(), cat.id);
    byKey.set(cat.slug.toLowerCase(), cat.id);
    byKey.set(cat.name.toLowerCase(), cat.id);
    byKey.set(cat.nameZh.toLowerCase(), cat.id);
  }
  const resolved: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const match = byKey.get(item.trim().toLowerCase());
    if (match && !resolved.includes(match)) {
      resolved.push(match);
    }
  }
  if (resolved.length === 0 && workspace.categories[0]) {
    resolved.push(workspace.categories[0].id);
  }
  return resolved;
}

function resolveCoverGradient(rawTone: unknown): string {
  if (typeof rawTone === 'string') {
    const found = COVER_GRADIENTS.find(
      (g) =>
        g.id.toLowerCase() === rawTone.trim().toLowerCase() ||
        g.label.toLowerCase() === rawTone.trim().toLowerCase(),
    );
    if (found) return found.value;
    if (rawTone.trim().startsWith('linear-gradient(')) {
      return rawTone.trim();
    }
  }
  return COVER_GRADIENTS[0]!.value;
}

/**
 * Parses and validates an AI-generated blog post JSON payload from Halo Content Studio.
 */
export function parseGeneratedArticle(
  rawText: string,
  workspace: HaloWorkspace,
): ParsedArticleResult {
  const obj = parseJsonObjectLenient(rawText);
  if (!obj) {
    return {
      valid: false,
      draft: null,
      errorSummary:
        'Could not locate a valid structured JSON article draft in the AI response. Please retry.',
    };
  }

  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const content =
    typeof obj.content === 'string'
      ? obj.content.trim()
      : typeof obj.markdown === 'string'
        ? obj.markdown.trim()
        : typeof obj.body === 'string'
          ? obj.body.trim()
          : '';

  if (!title || !content) {
    return {
      valid: false,
      draft: null,
      errorSummary:
        'The generated JSON must include both a non-empty `title` and Markdown `content`.',
    };
  }

  const rawSlug = typeof obj.slug === 'string' ? obj.slug.trim() : '';
  const slug = slugify(rawSlug || title, 'ai-article-draft');

  const rawExcerpt =
    typeof obj.excerpt === 'string'
      ? obj.excerpt.trim()
      : typeof obj.description === 'string'
        ? obj.description.trim()
        : '';
  const excerpt =
    rawExcerpt ||
    content
      .replace(/^#+\s+/gm, '')
      .replace(/[*_`[\]()>]/g, '')
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .find(Boolean)
      ?.slice(0, 180) ||
    title;

  const rawTags = Array.isArray(obj.tags) ? obj.tags : [];
  const tags = Array.from(
    new Set(
      rawTags
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter((t) => t.length > 0 && t.length <= 32),
    ),
  ).slice(0, 8);

  const rawKeywords = Array.isArray(obj.seoKeywords ?? obj.seo_keywords)
    ? ((obj.seoKeywords ?? obj.seo_keywords) as unknown[])
    : [];
  const seoKeywords = rawKeywords
    .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
    .map((k) => k.trim())
    .slice(0, 6);

  const categoryIds = resolveCategoryIds(
    obj.categories ?? obj.categoryIds ?? obj.category_ids,
    workspace,
  );
  const coverGradient = resolveCoverGradient(obj.coverTone ?? obj.coverGradient);
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : excerpt;

  return {
    valid: true,
    draft: {
      title,
      slug,
      excerpt,
      content,
      categoryIds,
      tags: tags.length > 0 ? tags : ['Halo'],
      coverGradient,
      seoKeywords,
      summary,
    },
    errorSummary: null,
  };
}

export function createPostFromGeneratedDraft(
  draft: GeneratedArticleDraft,
  workspace: HaloWorkspace,
): HaloPost {
  const now = new Date().toISOString();
  const existingSlugs = new Set(workspace.posts.map((p) => p.slug));
  let uniqueSlug = draft.slug;
  let suffix = 2;
  while (existingSlugs.has(uniqueSlug)) {
    uniqueSlug = `${draft.slug}-${suffix}`;
    suffix += 1;
  }

  return {
    id: `post-ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: draft.title,
    slug: uniqueSlug,
    excerpt: draft.excerpt,
    content: draft.content,
    coverGradient: draft.coverGradient,
    coverImageUrl: '',
    categoryIds: [...draft.categoryIds],
    tags: [...draft.tags],
    pinned: false,
    status: 'draft',
    author: workspace.settings.authorName,
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
  };
}
