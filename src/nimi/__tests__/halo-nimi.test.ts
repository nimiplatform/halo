import { describe, expect, it, vi } from 'vitest';
import type { NimiAppScope, NimiRequireRuntimeOptions } from '@nimiplatform/app-shell';
import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { createSeedWorkspace } from '@/halo/seed';
import {
  buildDraftPostForIntegration,
  dispatchHaloArticlesOperation,
  HALO_ARTICLES_CREATE_DRAFT_OP,
  HALO_ARTICLES_INTEGRATION_ID,
  HALO_ARTICLES_LIST_OP,
  HALO_ARTICLES_OPERATIONS,
  requestHaloIntegrationRuntime,
  resolveIntegrationProviderFromScope,
  serveHaloArticlesIntegrationScope,
} from '@/nimi/articles-provider';
import {
  HALO_AI_MAX_TOKENS,
  SLOT_CONTENT_STUDIO,
  streamContentStudioTurn,
} from '@/nimi/runtime';
import {
  buildDraftPostMessages,
  buildExpandMomentMessages,
  createPostFromGeneratedDraft,
  extractFencedJson,
  parseGeneratedArticle,
} from '@/nimi/studio';

describe('Halo AI Content Studio Prompting & Parsing', () => {
  it('uses generous maxTokens=2800 and builds structured messages for Draft Post and Expand Moment', () => {
    expect(HALO_AI_MAX_TOKENS).toBe(2800);
    const seed = createSeedWorkspace();
    const draftMsgs = buildDraftPostMessages('Local-first publishing with Halo', seed);
    expect(draftMsgs).toHaveLength(2);
    expect(draftMsgs[0]?.role).toBe('system');
    expect(draftMsgs[1]?.text).toContain('Local-first publishing with Halo');

    const expandMsgs = buildExpandMomentMessages(seed.moments[0]!, 'Add architecture tips', seed);
    expect(expandMsgs).toHaveLength(2);
    expect(expandMsgs[1]?.text).toContain(seed.moments[0]!.content);
    expect(expandMsgs[1]?.text).toContain('Add architecture tips');
  });

  it('extracts and validates fenced JSON articles, including prose wrappers and raw newlines', () => {
    const seed = createSeedWorkspace();
    const raw = [
      'Here is your drafted Halo blog post:',
      '```json',
      JSON.stringify({
        title: 'Local-First Digital Gardens in 2026',
        slug: 'local-first-digital-gardens-2026',
        excerpt: 'Why durable Markdown and static exports outlast hosted platforms.',
        categories: ['Digital Garden'],
        tags: ['Halo', '#Markdown', 'LocalFirst'],
        coverTone: 'forest-garden',
        seoKeywords: ['halo', 'digital garden'],
        summary: 'Drafted a complete evergreen post.',
        content: '## Why Own Your Words\n\nPlain Markdown scales for decades.',
      }),
      '```',
    ].join('\n');

    expect(extractFencedJson(raw)).toContain('local-first-digital-gardens-2026');
    const parsed = parseGeneratedArticle(raw, seed);
    expect(parsed.valid).toBe(true);
    expect(parsed.draft?.title).toBe('Local-First Digital Gardens in 2026');
    expect(parsed.draft?.slug).toBe('local-first-digital-gardens-2026');
    expect(parsed.draft?.categoryIds).toEqual(['cat-garden']);
    expect(parsed.draft?.tags).toEqual(['Halo', 'Markdown', 'LocalFirst']);

    // Unescaped literal newline inside JSON string value should still recover
    const rawWithLiteralNewline = '```json\n{"title":"Recovered Draft","slug":"recovered","content":"## Heading\nLine two"}\n```';
    const recovered = parseGeneratedArticle(rawWithLiteralNewline, seed);
    expect(recovered.valid).toBe(true);
    expect(recovered.draft?.content).toContain('Line two');

    // Invalid output fails cleanly
    expect(parseGeneratedArticle('Not JSON at all', seed).valid).toBe(false);
    expect(parseGeneratedArticle('{"title":"Missing body"}', seed).valid).toBe(false);

    // Creates unique slug when colliding with existing post
    const post = createPostFromGeneratedDraft(
      { ...parsed.draft!, slug: seed.posts[0]!.slug },
      seed,
    );
    expect(post.slug).toBe(`${seed.posts[0]!.slug}-2`);
    expect(post.status).toBe('draft');
  });

  it('calls requireNimiRuntime with feature & slotId and passes maxTokens: 2800 to streamTurn', async () => {
    const streamTurn = vi.fn(async () => {
      async function* gen() {
        yield { type: 'delta', text: '{"title":"Streamed",', sequence: '1', itemIndex: 0 };
        yield { type: 'delta', text: '"content":"## Body"}', sequence: '2', itemIndex: 0 };
        yield { type: 'completed', sequence: '3' };
      }
      return Object.assign(gen(), { cancel: vi.fn(async () => {}) });
    });

    const controller = new AbortController();
    const requireMock = vi.fn(async () => ({
      ok: true as const,
      scope: {
        signal: controller.signal,
        client: { ai: { text: { streamTurn } } },
      } as unknown as NimiAppScope,
    }));

    const deltas: string[] = [];
    const res = await streamContentStudioTurn({
      feature: 'AI Content Studio',
      messages: [{ role: 'user', text: 'Draft post' }],
      onDelta: (chunk) => deltas.push(chunk),
      requireRuntimeFn: requireMock,
    });

    expect(requireMock).toHaveBeenCalledWith({
      feature: 'AI Content Studio',
      slotId: SLOT_CONTENT_STUDIO,
    });
    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        selection: { slotId: SLOT_CONTENT_STUDIO },
        maxTokens: 2800,
      }),
    );
    expect(res).toEqual({
      status: 'completed',
      text: '{"title":"Streamed","content":"## Body"}',
    });
    expect(deltas).toHaveLength(2);
  });
});

describe('Halo Cross-App Integration Provider (io.github.nimiplatform.halo.articles.v1)', () => {
  it('declares strict non-retried, non-cancelable operations for articles.list and articles.create_draft', () => {
    expect(HALO_ARTICLES_INTEGRATION_ID).toBe('io.github.nimiplatform.halo.articles.v1');
    expect(HALO_ARTICLES_OPERATIONS.map((op) => op.name)).toEqual([
      HALO_ARTICLES_LIST_OP,
      HALO_ARTICLES_CREATE_DRAFT_OP,
    ]);
    for (const op of HALO_ARTICLES_OPERATIONS) {
      expect(op.retryPolicy).toBe('none');
      expect(op.supportsCancel).toBe(false);
    }
  });

  it('omits `action` when calling requireNimiRuntime for integration', async () => {
    let capturedOptions: NimiRequireRuntimeOptions | undefined;
    const requireMock = vi.fn(async (opts?: NimiRequireRuntimeOptions) => {
      capturedOptions = opts;
      return {
        ok: false as const,
        reason: 'disconnected' as const,
        reasonCode: 'NIMI_CONNECTION_REQUIRED' as const,
        prompted: false,
      };
    });

    await requestHaloIntegrationRuntime({
      feature: 'Halo Articles Integration',
      silent: true,
      requireRuntimeFn: requireMock,
    });

    expect(capturedOptions).toEqual({
      feature: 'Halo Articles Integration',
      silent: true,
    });
    expect('action' in (capturedOptions ?? {})).toBe(false);
  });

  it('dispatches articles.list and articles.create_draft and runs full provider loop', async () => {
    let workspace = createSeedWorkspace();
    const store = {
      readWorkspace: () => workspace,
      createDraft: (input: Parameters<typeof buildDraftPostForIntegration>[1]) => {
        const created = buildDraftPostForIntegration(workspace, input);
        workspace = created.workspace;
        return created;
      },
    };

    const listed = dispatchHaloArticlesOperation(
      store,
      HALO_ARTICLES_LIST_OP,
      JSON.stringify({ status: 'published' }),
    ) as { totalPosts: number; publishedCount: number; articles: { slug: string }[] };
    expect(listed.totalPosts).toBe(4);
    expect(listed.publishedCount).toBe(3);
    expect(listed.articles).toHaveLength(3);

    const created = dispatchHaloArticlesOperation(
      store,
      HALO_ARTICLES_CREATE_DRAFT_OP,
      JSON.stringify({
        title: 'Cross-App Draft From Nimi',
        tags: ['Integration', 'Halo'],
        content: '## Created via halo.articles.v1\n\nHello!',
      }),
    ) as { created: boolean; totalPosts: number; article: { title: string; status: string } };
    expect(created.created).toBe(true);
    expect(created.totalPosts).toBe(5);
    expect(created.article.title).toBe('Cross-App Draft From Nimi');
    expect(created.article.status).toBe('draft');

    // Full scope lifecycle test using direct scope.client.integration
    const controller = new AbortController();
    const completedCalls: { callId: string; resultJson: string; errorCode: string }[] = [];
    let pollCount = 0;

    const mockProvider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(async () => ({
        targetRef: 'target-halo-1',
        integrationId: HALO_ARTICLES_INTEGRATION_ID,
        displayName: 'Halo',
      })) as unknown as NimiAppIntegrationProvider['registerProvider'],
      unregisterProvider: vi.fn(async () => ({})) as unknown as NimiAppIntegrationProvider['unregisterProvider'],
      pollProvider: vi.fn(async () => {
        pollCount += 1;
        if (pollCount === 1) {
          return {
            calls: [
              {
                callId: 'call-1',
                targetRef: 'target-halo-1',
                operation: HALO_ARTICLES_LIST_OP,
                inputJson: '{"limit":2}',
              },
            ],
          };
        }
        controller.abort();
        return { calls: [] };
      }) as unknown as NimiAppIntegrationProvider['pollProvider'],
      completeProvider: vi.fn(async (input) => {
        completedCalls.push(input);
        return {};
      }) as unknown as NimiAppIntegrationProvider['completeProvider'],
    };

    const scope = {
      signal: controller.signal,
      client: { integration: mockProvider },
    } as unknown as NimiAppScope;

    expect(resolveIntegrationProviderFromScope(scope)).toBe(mockProvider);

    await serveHaloArticlesIntegrationScope(mockProvider, store, controller.signal);

    expect(mockProvider.registerProvider).toHaveBeenCalledTimes(1);
    expect(completedCalls).toHaveLength(1);
    expect(completedCalls[0]?.errorCode).toBe('');
    expect(JSON.parse(completedCalls[0]!.resultJson).articles).toHaveLength(2);
    expect(mockProvider.unregisterProvider).toHaveBeenCalledWith({
      targetRef: 'target-halo-1',
    });
  });
});
