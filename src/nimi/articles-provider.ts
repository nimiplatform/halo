import {
  getNimiShell,
  requireNimiRuntime,
  waitForNimiShell,
  type NimiAppScope,
  type NimiRequireRuntimeOptions,
  type NimiRequireRuntimeResult,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { computeReadingMetrics, slugify } from '@/halo/markdown';
import { loadHaloWorkspace, saveHaloWorkspace } from '@/halo/storage';
import { COVER_GRADIENTS, type HaloPost, type HaloWorkspace, type PostStatus } from '@/halo/types';

export const HALO_ARTICLES_INTEGRATION_ID = 'io.github.nimiplatform.halo.articles.v1';
export const HALO_ARTICLES_DISPLAY_NAME = 'Halo · Digital Garden & Blog Articles';
export const HALO_ARTICLES_LIST_OP = 'articles.list';
export const HALO_ARTICLES_CREATE_DRAFT_OP = 'articles.create_draft';

export interface ArticlesListInput {
  readonly status?: PostStatus;
  readonly tag?: string;
  readonly category?: string;
  readonly query?: string;
  readonly pinnedOnly?: boolean;
  readonly limit?: number;
}

export interface ArticleSummaryRecord {
  readonly id: string;
  readonly title: string;
  readonly slug: string;
  readonly excerpt: string;
  readonly status: PostStatus;
  readonly pinned: boolean;
  readonly categories: readonly string[];
  readonly tags: readonly string[];
  readonly wordCount: number;
  readonly readingMinutes: number;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}

export interface ArticlesListOutput {
  readonly siteTitle: string;
  readonly activeTheme: string;
  readonly totalPosts: number;
  readonly publishedCount: number;
  readonly draftCount: number;
  readonly momentCount: number;
  readonly articles: readonly ArticleSummaryRecord[];
}

export interface ArticlesCreateDraftInput {
  readonly title: string;
  readonly slug?: string;
  readonly excerpt?: string;
  readonly content?: string;
  readonly tags?: readonly string[];
  readonly categoryIds?: readonly string[];
  readonly pinned?: boolean;
}

export interface ArticlesCreateDraftOutput {
  readonly created: boolean;
  readonly article: ArticleSummaryRecord;
  readonly totalPosts: number;
}

export interface HaloArticlesStoreBridge {
  readonly readWorkspace: () => HaloWorkspace;
  readonly createDraft: (input: ArticlesCreateDraftInput) => {
    readonly post: HaloPost;
    readonly workspace: HaloWorkspace;
  };
}

const ARTICLES_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['draft', 'published', 'archived'] },
    tag: { type: 'string', maxLength: 64 },
    category: { type: 'string', maxLength: 64 },
    query: { type: 'string', maxLength: 160 },
    pinnedOnly: { type: 'boolean' },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
});

const ARTICLE_RECORD_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    slug: { type: 'string' },
    excerpt: { type: 'string' },
    status: { type: 'string', enum: ['draft', 'published', 'archived'] },
    pinned: { type: 'boolean' },
    categories: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
    wordCount: { type: 'integer' },
    readingMinutes: { type: 'integer' },
    updatedAt: { type: 'string' },
    publishedAt: { type: ['string', 'null'] },
  },
  required: [
    'id',
    'title',
    'slug',
    'excerpt',
    'status',
    'pinned',
    'categories',
    'tags',
    'wordCount',
    'readingMinutes',
    'updatedAt',
    'publishedAt',
  ],
};

const ARTICLES_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    siteTitle: { type: 'string' },
    activeTheme: { type: 'string' },
    totalPosts: { type: 'integer' },
    publishedCount: { type: 'integer' },
    draftCount: { type: 'integer' },
    momentCount: { type: 'integer' },
    articles: { type: 'array', items: ARTICLE_RECORD_SCHEMA },
  },
  required: [
    'siteTitle',
    'activeTheme',
    'totalPosts',
    'publishedCount',
    'draftCount',
    'momentCount',
    'articles',
  ],
});

const ARTICLES_CREATE_DRAFT_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 200 },
    slug: { type: 'string', maxLength: 120 },
    excerpt: { type: 'string', maxLength: 400 },
    content: { type: 'string', maxLength: 60000 },
    tags: { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 12 },
    categoryIds: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 6 },
    pinned: { type: 'boolean' },
  },
  required: ['title'],
});

const ARTICLES_CREATE_DRAFT_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    created: { type: 'boolean' },
    article: ARTICLE_RECORD_SCHEMA,
    totalPosts: { type: 'integer' },
  },
  required: ['created', 'article', 'totalPosts'],
});

export const HALO_ARTICLES_OPERATIONS: readonly NimiIntegrationProviderOperation[] = Object.freeze([
  {
    name: HALO_ARTICLES_LIST_OP,
    displayName: 'List Halo blog articles and workspace counts',
    description:
      'List articles from the local Halo digital garden with optional filters by status, tag, category, pinned flag, or keyword query.',
    inputSchemaJson: ARTICLES_LIST_INPUT_SCHEMA,
    outputSchemaJson: ARTICLES_LIST_OUTPUT_SCHEMA,
    effect: 'read',
    supportsCancel: false,
    retryPolicy: 'none',
  },
  {
    name: HALO_ARTICLES_CREATE_DRAFT_OP,
    displayName: 'Create a new draft article in Halo',
    description:
      'Create and persist a new Markdown draft article inside the local Halo Posts Studio with optional slug, excerpt, tags, categories, and body.',
    inputSchemaJson: ARTICLES_CREATE_DRAFT_INPUT_SCHEMA,
    outputSchemaJson: ARTICLES_CREATE_DRAFT_OUTPUT_SCHEMA,
    effect: 'write',
    supportsCancel: false,
    retryPolicy: 'none',
  },
]);

function toArticleSummary(post: HaloPost, workspace: HaloWorkspace): ArticleSummaryRecord {
  const metrics = computeReadingMetrics(post.content);
  const categoryNames = post.categoryIds.map(
    (id) => workspace.categories.find((c) => c.id === id)?.name ?? id,
  );
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    status: post.status,
    pinned: post.pinned,
    categories: categoryNames,
    tags: [...post.tags],
    wordCount: metrics.wordCount,
    readingMinutes: metrics.readingMinutes,
    updatedAt: post.updatedAt,
    publishedAt: post.publishedAt,
  };
}

export function selectArticlesListSnapshot(
  workspace: HaloWorkspace,
  input: ArticlesListInput = {},
): ArticlesListOutput {
  const tagNeedle = input.tag?.trim().toLowerCase() ?? '';
  const catNeedle = input.category?.trim().toLowerCase() ?? '';
  const queryNeedle = input.query?.trim().toLowerCase() ?? '';
  const limit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.max(1, Math.min(100, Math.floor(input.limit)))
      : 50;

  const filtered = workspace.posts
    .filter((post) => {
      if (input.status && post.status !== input.status) return false;
      if (input.pinnedOnly && !post.pinned) return false;
      if (tagNeedle && !post.tags.some((t) => t.toLowerCase() === tagNeedle)) return false;
      if (catNeedle) {
        const matchedCat = post.categoryIds.some((cid) => {
          const cat = workspace.categories.find((c) => c.id === cid);
          return (
            cid.toLowerCase() === catNeedle ||
            cat?.slug.toLowerCase() === catNeedle ||
            cat?.name.toLowerCase() === catNeedle ||
            cat?.nameZh.toLowerCase() === catNeedle
          );
        });
        if (!matchedCat) return false;
      }
      if (queryNeedle) {
        const haystack = [post.title, post.slug, post.excerpt, post.tags.join(' '), post.content]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(queryNeedle)) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  return {
    siteTitle: workspace.settings.siteTitle,
    activeTheme: workspace.settings.activeTheme,
    totalPosts: workspace.posts.length,
    publishedCount: workspace.posts.filter((p) => p.status === 'published').length,
    draftCount: workspace.posts.filter((p) => p.status === 'draft').length,
    momentCount: workspace.moments.length,
    articles: filtered.slice(0, limit).map((post) => toArticleSummary(post, workspace)),
  };
}

export function buildDraftPostForIntegration(
  workspace: HaloWorkspace,
  input: ArticlesCreateDraftInput,
): { readonly post: HaloPost; readonly workspace: HaloWorkspace } {
  const title = input.title.trim();
  const baseSlug = slugify(input.slug?.trim() || title, 'halo-draft');
  const existingSlugs = new Set(workspace.posts.map((p) => p.slug));
  let uniqueSlug = baseSlug;
  let n = 2;
  while (existingSlugs.has(uniqueSlug)) {
    uniqueSlug = `${baseSlug}-${n}`;
    n += 1;
  }

  const now = new Date().toISOString();
  const content = input.content?.trim() || `## ${title}\n\n`;
  const excerpt =
    input.excerpt?.trim() ||
    content
      .replace(/^#+\s+/gm, '')
      .replace(/[*_`[\]()>]/g, '')
      .slice(0, 160);

  const validCategoryIds = (input.categoryIds ?? []).filter((id) =>
    workspace.categories.some((c) => c.id === id),
  );
  const categoryIds =
    validCategoryIds.length > 0
      ? validCategoryIds
      : workspace.categories[0]
        ? [workspace.categories[0].id]
        : [];

  const tags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter((t) => t.length > 0 && t.length <= 32),
    ),
  );

  const post: HaloPost = {
    id: `post-int-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    slug: uniqueSlug,
    excerpt,
    content,
    coverGradient:
      COVER_GRADIENTS[workspace.posts.length % COVER_GRADIENTS.length]!.value,
    coverImageUrl: '',
    categoryIds,
    tags: tags.length > 0 ? tags : ['Halo'],
    pinned: Boolean(input.pinned),
    status: 'draft',
    author: workspace.settings.authorName,
    createdAt: now,
    updatedAt: now,
    publishedAt: null,
  };

  const nextWorkspace: HaloWorkspace = {
    ...workspace,
    posts: [post, ...workspace.posts],
  };

  return { post, workspace: nextWorkspace };
}

export function createDefaultHaloArticlesStore(): HaloArticlesStoreBridge {
  return {
    readWorkspace: () => loadHaloWorkspace(),
    createDraft: (input) => {
      const current = loadHaloWorkspace();
      const created = buildDraftPostForIntegration(current, input);
      saveHaloWorkspace(created.workspace);
      return created;
    },
  };
}

export function dispatchHaloArticlesOperation(
  store: HaloArticlesStoreBridge,
  operation: string,
  inputJson: string,
): unknown {
  let parsed: unknown = {};
  if (inputJson && inputJson.trim()) {
    try {
      parsed = JSON.parse(inputJson);
    } catch {
      throw new Error('HALO_INVALID_INPUT');
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('HALO_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === HALO_ARTICLES_LIST_OP) {
    const rawStatus = obj.status;
    const status =
      rawStatus === 'draft' || rawStatus === 'published' || rawStatus === 'archived'
        ? rawStatus
        : undefined;
    return selectArticlesListSnapshot(store.readWorkspace(), {
      status,
      tag: typeof obj.tag === 'string' ? obj.tag : undefined,
      category: typeof obj.category === 'string' ? obj.category : undefined,
      query: typeof obj.query === 'string' ? obj.query : undefined,
      pinnedOnly: typeof obj.pinnedOnly === 'boolean' ? obj.pinnedOnly : undefined,
      limit: typeof obj.limit === 'number' ? obj.limit : undefined,
    });
  }

  if (operation === HALO_ARTICLES_CREATE_DRAFT_OP) {
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!title) {
      throw new Error('HALO_TITLE_REQUIRED');
    }
    const created = store.createDraft({
      title,
      slug: typeof obj.slug === 'string' ? obj.slug : undefined,
      excerpt: typeof obj.excerpt === 'string' ? obj.excerpt : undefined,
      content: typeof obj.content === 'string' ? obj.content : undefined,
      tags: Array.isArray(obj.tags)
        ? obj.tags.filter((t): t is string => typeof t === 'string')
        : undefined,
      categoryIds: Array.isArray(obj.categoryIds)
        ? obj.categoryIds.filter((c): c is string => typeof c === 'string')
        : undefined,
      pinned: typeof obj.pinned === 'boolean' ? obj.pinned : undefined,
    });
    const output: ArticlesCreateDraftOutput = {
      created: true,
      article: toArticleSummary(created.post, created.workspace),
      totalPosts: created.workspace.posts.length,
    };
    return output;
  }

  throw new Error('HALO_UNSUPPORTED_OPERATION');
}

export async function serveHaloArticlesIntegrationScope(
  provider: NimiAppIntegrationProvider,
  store: HaloArticlesStoreBridge,
  signal: AbortSignal,
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: HALO_ARTICLES_INTEGRATION_ID,
    displayName: HALO_ARTICLES_DISPLAY_NAME,
    skill:
      'List articles from the local Halo digital garden by status, tag, category, or query, and create new Markdown draft articles.',
    operations: [...HALO_ARTICLES_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('HALO_TARGET_MISMATCH');
          }
          const payload = dispatchHaloArticlesOperation(
            store,
            call.operation,
            call.inputJson,
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^HALO_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'HALO_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Resolves the integration provider directly from `scope.client.integration`
 * without importing runtime code from `@nimiplatform/sdk/app`.
 */
export function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * On-demand runtime helper for integration operations.
 * Intentionally omits `action` when calling `requireNimiRuntime` per Nimi integration contract.
 */
export async function requestHaloIntegrationRuntime(
  options: {
    readonly feature?: string;
    readonly silent?: boolean;
    readonly signal?: AbortSignal;
    readonly requireRuntimeFn?: (
      opts?: NimiRequireRuntimeOptions,
    ) => Promise<NimiRequireRuntimeResult>;
  } = {},
): Promise<NimiRequireRuntimeResult> {
  const requireFn = options.requireRuntimeFn ?? requireNimiRuntime;
  return requireFn({
    feature: options.feature ?? 'Halo Articles Integration',
    ...(options.silent !== undefined ? { silent: options.silent } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

/**
 * Passively attaches to `<nimi-shell>` and serves `io.github.nimiplatform.halo.articles.v1`
 * whenever a connected Runtime scope exposes `scope.client.integration`.
 */
export function attachHaloArticlesIntegrationProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly store?: HaloArticlesStoreBridge;
  } = {},
): () => void {
  const store = options.store ?? createDefaultHaloArticlesStore();

  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveHaloArticlesIntegrationScope(provider, store, controller.signal)
      .catch(() => undefined)
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
