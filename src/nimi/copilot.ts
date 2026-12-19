import {
  isNimiConnectionRequiredResult,
  requireNimiRuntime,
  type NimiRequireRuntimeBlockedResult,
} from '@nimiplatform/app-shell';
import type { NimiLocalAppTextMessage } from '@nimiplatform/sdk';
import type {
  HaloCategoryView,
  HaloPostView,
  HaloSiteSummaryView,
  HaloTagView,
} from './halo-api.js';

export const COPILOT_SLOT_ID = 'editor';

export type CopilotTaskMode = 'outline-draft' | 'seo-metadata' | 'editorial-review';

export type CopilotRunResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required'; readonly blocked: NimiRequireRuntimeBlockedResult }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style[\s\S]*?<\/style>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function buildCopilotMessages(options: {
  readonly mode: CopilotTaskMode;
  readonly siteSummary: HaloSiteSummaryView | null;
  readonly selectedPost: HaloPostView | null;
  readonly selectedPostBody?: string;
  readonly recentPosts?: readonly HaloPostView[];
  readonly categories?: readonly HaloCategoryView[];
  readonly tags?: readonly HaloTagView[];
  readonly userPrompt?: string;
}): NimiLocalAppTextMessage[] {
  const { mode, siteSummary, selectedPost } = options;
  const categories = options.categories ?? siteSummary?.categories ?? [];
  const tags = options.tags ?? siteSummary?.tags ?? [];
  const recentPosts = (options.recentPosts ?? []).slice(0, 15);

  const siteTitle = siteSummary?.siteTitle || 'Halo Blog';
  const locale = siteSummary?.locale || 'en';
  const taxonomyLines = [
    `Site Title: ${siteTitle}`,
    `Site Locale: ${locale}`,
    siteSummary
      ? `Live Catalog: ${siteSummary.postCounts.total} posts (${siteSummary.postCounts.published} published, ${siteSummary.postCounts.draft} drafts), ${categories.length} categories, ${tags.length} tags`
      : null,
    categories.length > 0
      ? `Existing Categories: ${categories.map((c) => `${c.displayName} (${c.slug})`).join(', ')}`
      : 'Existing Categories: (none yet)',
    tags.length > 0
      ? `Existing Tags: ${tags.map((t) => `${t.displayName} (${t.slug})`).join(', ')}`
      : 'Existing Tags: (none yet)',
  ].filter((line): line is string => Boolean(line));

  const recentCatalogLines = recentPosts.length > 0
    ? recentPosts.map((post) => {
      const cats = post.categoryNames.length > 0 ? ` | categories: ${post.categoryNames.join(', ')}` : '';
      const tagStr = post.tagNames.length > 0 ? ` | tags: ${post.tagNames.join(', ')}` : '';
      return `- "${post.title}" [${post.publishPhase}, slug: ${post.slug || post.name}]${cats}${tagStr}`;
    })
    : ['(No posts indexed in Halo yet.)'];

  const selectedPostBodyPlain = options.selectedPostBody?.trim()
    ? stripHtmlTags(options.selectedPostBody).slice(0, 6000)
    : '';

  const selectedPostBlock = selectedPost
    ? [
      'Selected Live Halo Post:',
      `- Title: ${selectedPost.title}`,
      `- Slug: ${selectedPost.slug || selectedPost.name}`,
      `- Status: ${selectedPost.publishPhase} (${selectedPost.visible})`,
      selectedPost.categoryNames.length > 0 ? `- Categories: ${selectedPost.categoryNames.join(', ')}` : '- Categories: (none)',
      selectedPost.tagNames.length > 0 ? `- Tags: ${selectedPost.tagNames.join(', ')}` : '- Tags: (none)',
      selectedPost.excerpt ? `- Current Excerpt: ${selectedPost.excerpt.slice(0, 500)}` : '- Current Excerpt: (empty)',
      selectedPostBodyPlain ? `\nPost Content Excerpt:\n${selectedPostBodyPlain}` : '',
    ].filter(Boolean)
    : [];

  const systemLines: string[] = [
    'You are the Halo Publishing Copilot.',
    'Ground every suggestion in the live local Halo CMS site metadata, taxonomy, and posts provided below.',
    'STRICT EDITORIAL GUARDRAIL: You only produce advisory outlines, Markdown drafts, SEO metadata, and editorial reviews for the human author to inspect and paste into Halo Console. Never claim to publish or auto-publish anything publicly.',
    '',
    'Live Halo Site Context:',
    ...taxonomyLines,
    '',
    'Recent Halo Posts:',
    ...recentCatalogLines,
  ];

  if (mode === 'outline-draft') {
    systemLines.push(
      '',
      'TASK: Produce a well-structured blog post outline and opening Markdown draft tailored to this Halo site.',
      '- Reuse fitting existing categories and tags where relevant, and only propose new ones when genuinely needed.',
      '- Avoid duplicating angles already covered in the recent posts listed above.',
      '- Provide a suggested title, URL slug, concise excerpt, recommended categories/tags, section outline, and draft Markdown.',
      ...(selectedPostBlock.length > 0 ? ['', ...selectedPostBlock] : []),
    );
  } else if (mode === 'seo-metadata') {
    systemLines.push(
      '',
      'TASK: Generate practical SEO metadata for the selected Halo post (or requested topic):',
      '- 3 crisp title options (aiming for 50–65 characters)',
      '- A clean lowercase URL slug',
      '- A compelling 140–160 character meta excerpt',
      '- Recommended Categories and Tags grounded in the site\'s live Halo taxonomy above',
      '- Brief internal-linking opportunities referencing relevant existing posts from the catalog when applicable.',
      ...(selectedPostBlock.length > 0 ? ['', ...selectedPostBlock] : []),
    );
  } else {
    systemLines.push(
      '',
      'TASK: Perform a constructive editorial review of the selected Halo post (or draft excerpt).',
      '- Evaluate hook/opening, narrative structure, clarity, technical or factual gaps to verify, and readability.',
      '- List concrete, prioritized revision suggestions and a tightened alternative introduction.',
      '- Do not rewrite the author\'s voice unnecessarily; preserve their intent and keep all feedback advisory.',
      ...(selectedPostBlock.length > 0 ? ['', ...selectedPostBlock] : []),
    );
  }

  const defaultPromptByMode: Record<CopilotTaskMode, string> = {
    'outline-draft': selectedPost
      ? `Draft a structured outline and expanded Markdown section building on "${selectedPost.title}" using my site's existing categories and tags.`
      : 'Create a structured blog post outline and Markdown draft that fits my Halo site and complements my existing posts.',
    'seo-metadata': selectedPost
      ? `Suggest SEO titles, a clean URL slug, a meta excerpt, and Halo categories/tags for "${selectedPost.title}".`
      : 'Suggest SEO title options, URL slug, meta excerpt, and categories/tags for my next Halo post.',
    'editorial-review': selectedPost
      ? `Review "${selectedPost.title}" for clarity, structure, flow, and readability, and give concrete revision suggestions.`
      : 'Review the draft I share below for clarity, structure, and readability.',
  };

  return [
    { role: 'system', text: systemLines.join('\n') },
    { role: 'user', text: options.userPrompt?.trim() || defaultPromptByMode[mode] },
  ];
}

export async function runCopilotStream(options: {
  readonly mode: CopilotTaskMode;
  readonly siteSummary: HaloSiteSummaryView | null;
  readonly selectedPost: HaloPostView | null;
  readonly selectedPostBody?: string;
  readonly recentPosts?: readonly HaloPostView[];
  readonly categories?: readonly HaloCategoryView[];
  readonly tags?: readonly HaloTagView[];
  readonly userPrompt?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (accumulatedText: string) => void;
  readonly requireRuntime?: typeof requireNimiRuntime;
}): Promise<CopilotRunResult> {
  const requireRuntime = options.requireRuntime ?? requireNimiRuntime;
  const featureName = options.mode === 'outline-draft'
    ? 'Blog Outline & Draft'
    : options.mode === 'seo-metadata'
      ? 'SEO Title, Excerpt & Tags'
      : 'Editorial Review';

  const runtimeResult = await requireRuntime({
    feature: featureName,
    action: 'ai',
    slotId: COPILOT_SLOT_ID,
  });

  if (isNimiConnectionRequiredResult(runtimeResult)) {
    return { status: 'connection-required', blocked: runtimeResult };
  }
  if (!runtimeResult.ok) {
    return { status: 'failed', message: 'Nimi Runtime is currently unavailable.', text: '' };
  }

  const { scope } = runtimeResult;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'canceled', text: '' };
  }

  const messages = buildCopilotMessages({
    mode: options.mode,
    siteSummary: options.siteSummary,
    selectedPost: options.selectedPost,
    selectedPostBody: options.selectedPostBody,
    recentPosts: options.recentPosts,
    categories: options.categories,
    tags: options.tags,
    userPrompt: options.userPrompt,
  });

  const stream = await scope.client.ai.text.streamTurn({
    selection: { slotId: COPILOT_SLOT_ID },
    messages,
    temperature: 0.4,
    maxTokens: 1600,
  });

  let accumulated = '';
  let canceled = false;

  const cancelStream = (): void => {
    if (canceled) return;
    canceled = true;
    void Promise.resolve(stream.cancel()).catch(() => undefined);
  };

  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    for await (const event of stream) {
      if (canceled || options.signal?.aborted || scope.signal.aborted) {
        cancelStream();
        return { status: 'canceled', text: accumulated };
      }
      if (event.type === 'delta') {
        accumulated += event.text;
        options.onDelta?.(accumulated);
      } else if (event.type === 'failed') {
        return {
          status: 'failed',
          message: event.actionHint || event.reasonCode || 'AI generation failed.',
          text: accumulated,
        };
      } else if (event.type === 'completed') {
        break;
      }
    }
    if (canceled || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: accumulated };
    }
    return { status: 'completed', text: accumulated };
  } catch (error) {
    if (canceled || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: accumulated };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'AI generation failed.',
      text: accumulated,
    };
  } finally {
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal?.removeEventListener('abort', cancelStream);
  }
}
