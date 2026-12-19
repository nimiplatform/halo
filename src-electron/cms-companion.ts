import type { NimiElectronAppBusinessServices } from '@nimiplatform/kit/shell/electron/main';
import type { NimiIntegrationProviderCall } from '@nimiplatform/sdk/app';
import type {
  HaloListPostsOptions,
  HaloListPostsResult,
  HaloPublishPhase,
  HaloSiteSummary,
} from './backend.js';

export type CmsIntegrationClient = Pick<
  NimiElectronAppBusinessServices['integration'],
  'registerProvider' | 'pollProvider' | 'completeProvider' | 'unregisterProvider'
>;

export interface HaloCmsProviderBackend {
  listPosts(options?: HaloListPostsOptions, signal?: AbortSignal): Promise<HaloListPostsResult>;
  getSiteSummary(signal?: AbortSignal): Promise<HaloSiteSummary>;
}

export const HALO_CMS_INTEGRATION_ID = 'io.github.nimiplatform.halo.cms.v1';

const VALID_PUBLISH_PHASES = new Set<HaloPublishPhase>([
  'DRAFT',
  'PENDING_APPROVAL',
  'PUBLISHED',
  'FAILED',
]);

export const HALO_CMS_OPERATIONS = [
  {
    name: 'cms.list_posts',
    description: 'List blog posts (metadata, publish phase, excerpts, categories, and tags) from the live local Halo CMS instance',
    effect: 'read' as const,
    supportsCancel: false,
    retryPolicy: 'none' as const,
    inputSchemaJson: JSON.stringify({
      type: 'object',
      properties: {
        publish_phase: { type: 'string', enum: ['DRAFT', 'PENDING_APPROVAL', 'PUBLISHED', 'FAILED'] },
        search: { type: 'string', minLength: 1, maxLength: 200 },
        category: { type: 'string', minLength: 1, maxLength: 128 },
        tag: { type: 'string', minLength: 1, maxLength: 128 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      required: [],
      additionalProperties: false,
    }),
    outputSchemaJson: JSON.stringify({ type: 'object' }),
  },
  {
    name: 'cms.get_site_summary',
    description: 'Read live local Halo site title, setup status, post/category/tag counts, and taxonomy overview without exposing credentials',
    effect: 'read' as const,
    supportsCancel: false,
    retryPolicy: 'none' as const,
    inputSchemaJson: JSON.stringify({
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    }),
    outputSchemaJson: JSON.stringify({ type: 'object' }),
  },
] as const;

type CmsOperationName = (typeof HALO_CMS_OPERATIONS)[number]['name'];
const OPERATION_NAMES = new Set<string>(HALO_CMS_OPERATIONS.map((op) => op.name));

function parseJsonObjectInput(rawInputJson: string): Record<string, unknown> {
  const trimmed = rawInputJson.trim();
  if (!trimmed) {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error('CMS_INVALID_INPUT');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('CMS_INVALID_INPUT');
  }
  return parsed as Record<string, unknown>;
}

function assertOnlyAllowedKeys(input: Record<string, unknown>, allowed: readonly string[]): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(input)) {
    if (!allowedSet.has(key)) {
      throw new Error('CMS_INVALID_INPUT');
    }
  }
}

export class HaloCmsCompanion {
  private readonly lifetime = new AbortController();
  private target?: string;
  private readonly active = new Map<string, AbortController>();

  constructor(
    private readonly integration: CmsIntegrationClient,
    private readonly backend: HaloCmsProviderBackend,
  ) {}

  getTargetRef(): string | undefined {
    return this.target;
  }

  async serve(): Promise<void> {
    const registration = await this.integration.registerProvider({
      integrationId: HALO_CMS_INTEGRATION_ID,
      displayName: 'Halo publishing & blog CMS on this PC',
      operations: [...HALO_CMS_OPERATIONS],
      skill: 'Read live local Halo blog posts, publish phases, excerpts, categories, tags, and site summary statistics from the embedded Halo server. All operations are strictly read-only and never expose credentials or auto-publish; Home authorizes each operation individually.',
    });
    this.target = registration.targetRef;

    try {
      while (!this.lifetime.signal.aborted) {
        const batch = await this.integration.pollProvider({ waitMs: 25_000 });
        if (this.lifetime.signal.aborted) {
          break;
        }
        for (const canceledCallId of batch.canceledCallIds) {
          this.active.get(canceledCallId)?.abort();
        }
        for (const call of batch.calls) {
          void this.handleCall(call).catch(() => {
            // Invalidated sessions cannot deliver completions.
          });
        }
      }
    } finally {
      this.stop();
      if (this.target) {
        try {
          await this.integration.unregisterProvider({ targetRef: this.target });
        } catch {
          // Ignore unregister failure after session invalidation or shutdown.
        }
      }
    }
  }

  stop(): void {
    this.lifetime.abort();
    for (const controller of this.active.values()) {
      controller.abort();
    }
  }

  async executeOperation(
    operation: CmsOperationName,
    rawInputJson: string,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const input = parseJsonObjectInput(rawInputJson);
    signal.throwIfAborted();

    switch (operation) {
      case 'cms.list_posts': {
        assertOnlyAllowedKeys(input, ['publish_phase', 'search', 'category', 'tag', 'limit']);

        let publishPhase: HaloPublishPhase | undefined;
        if (input.publish_phase !== undefined) {
          if (typeof input.publish_phase !== 'string' || !VALID_PUBLISH_PHASES.has(input.publish_phase as HaloPublishPhase)) {
            throw new Error('CMS_INVALID_INPUT');
          }
          publishPhase = input.publish_phase as HaloPublishPhase;
        }

        let search: string | undefined;
        if (input.search !== undefined) {
          if (typeof input.search !== 'string' || !input.search.trim() || input.search.length > 200) {
            throw new Error('CMS_INVALID_INPUT');
          }
          search = input.search.trim();
        }

        let category: string | undefined;
        if (input.category !== undefined) {
          if (typeof input.category !== 'string' || !input.category.trim() || input.category.length > 128) {
            throw new Error('CMS_INVALID_INPUT');
          }
          category = input.category.trim();
        }

        let tag: string | undefined;
        if (input.tag !== undefined) {
          if (typeof input.tag !== 'string' || !input.tag.trim() || input.tag.length > 128) {
            throw new Error('CMS_INVALID_INPUT');
          }
          tag = input.tag.trim();
        }

        let limit: number | undefined;
        if (input.limit !== undefined) {
          if (
            typeof input.limit !== 'number'
            || !Number.isSafeInteger(input.limit)
            || input.limit < 1
            || input.limit > 100
          ) {
            throw new Error('CMS_INVALID_INPUT');
          }
          limit = input.limit;
        }

        const result = await this.backend.listPosts(
          { publishPhase, search, category, tag, limit },
          signal,
        );

        return {
          is_setup: result.isSetup,
          authenticated_scope: result.authenticatedScope,
          total: result.total,
          count: result.posts.length,
          posts: result.posts.map((post) => ({
            name: post.name,
            title: post.title,
            slug: post.slug,
            publish_phase: post.publishPhase,
            published: post.published,
            visible: post.visible,
            pinned: post.pinned,
            excerpt: post.excerpt,
            categories: post.categoryNames,
            tags: post.tagNames,
            permalink: post.permalink,
            publish_time: post.publishTime,
            creation_timestamp: post.creationTimestamp,
          })),
        };
      }

      case 'cms.get_site_summary': {
        assertOnlyAllowedKeys(input, []);

        const summary = await this.backend.getSiteSummary(signal);
        return {
          is_setup: summary.isSetup,
          authenticated: summary.authenticated,
          site_title: summary.siteTitle,
          locale: summary.locale,
          post_counts: {
            total: summary.postCounts.total,
            published: summary.postCounts.published,
            draft: summary.postCounts.draft,
            scheduled: summary.postCounts.scheduled,
          },
          stats: {
            posts: summary.stats.posts,
            categories: summary.stats.categories,
            tags: summary.stats.tags,
            visits: summary.stats.visits,
            comments: summary.stats.comments,
            upvotes: summary.stats.upvotes,
          },
          categories: summary.categories.map((c) => ({
            name: c.name,
            display_name: c.displayName,
            slug: c.slug,
            post_count: c.postCount,
          })),
          tags: summary.tags.map((t) => ({
            name: t.name,
            display_name: t.displayName,
            slug: t.slug,
            post_count: t.postCount,
          })),
        };
      }
    }
  }

  private async dispatch(call: NimiIntegrationProviderCall, signal: AbortSignal): Promise<Record<string, unknown>> {
    if (call.targetRef !== this.target || !call.consumerRef || !OPERATION_NAMES.has(call.operation)) {
      throw new Error('CMS_OPERATION_UNAVAILABLE');
    }
    return this.executeOperation(call.operation as CmsOperationName, call.inputJson, signal);
  }

  private async handleCall(call: NimiIntegrationProviderCall): Promise<void> {
    const controller = new AbortController();
    this.active.set(call.callId, controller);
    try {
      let resultJson = '';
      let errorCode = '';
      try {
        resultJson = JSON.stringify(await this.dispatch(call, controller.signal));
      } catch (error) {
        errorCode = error instanceof Error && /^CMS_[A-Z0-9_]+$/u.test(error.message)
          ? error.message
          : 'CMS_REQUEST_FAILED';
      }
      if (controller.signal.aborted || this.lifetime.signal.aborted) {
        return;
      }
      await this.integration.completeProvider({
        callId: call.callId,
        resultJson,
        errorCode,
      });
    } finally {
      this.active.delete(call.callId);
    }
  }
}
