export type HaloPublishPhaseView = 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED' | 'FAILED';

export interface HaloCategoryView {
  readonly name: string;
  readonly displayName: string;
  readonly slug: string;
  readonly postCount: number;
}

export interface HaloTagView {
  readonly name: string;
  readonly displayName: string;
  readonly slug: string;
  readonly postCount: number;
}

export interface HaloPostView {
  readonly name: string;
  readonly title: string;
  readonly slug: string;
  readonly publishPhase: HaloPublishPhaseView;
  readonly published: boolean;
  readonly visible: string;
  readonly pinned: boolean;
  readonly excerpt: string;
  readonly categories: readonly string[];
  readonly tags: readonly string[];
  readonly categoryNames: readonly string[];
  readonly tagNames: readonly string[];
  readonly permalink: string;
  readonly publishTime: string | null;
  readonly creationTimestamp: string | null;
}

export interface HaloSiteSummaryView {
  readonly isSetup: boolean;
  readonly authenticated: boolean;
  readonly siteTitle: string;
  readonly locale: string;
  readonly postCounts: {
    readonly total: number;
    readonly published: number;
    readonly draft: number;
    readonly scheduled: number;
  };
  readonly stats: {
    readonly posts: number;
    readonly categories: number;
    readonly tags: number;
    readonly visits: number;
    readonly comments: number;
    readonly upvotes: number;
  };
  readonly categories: readonly HaloCategoryView[];
  readonly tags: readonly HaloTagView[];
}

export interface HaloRuntimeInfoResponse {
  readonly ok: boolean;
  readonly appUrl?: string;
  readonly siteUrl?: string;
  readonly origin?: string;
  readonly port?: number;
  readonly workDir?: string;
  readonly isSetup?: boolean;
  readonly error?: string;
  readonly errorCode?: string;
  readonly fatal?: boolean;
}

export interface HaloSiteSnapshotResponse {
  readonly ok: boolean;
  readonly isSetup?: boolean;
  readonly authenticated?: boolean;
  readonly authenticatedScope?: 'console' | 'public';
  readonly workDir?: string;
  readonly siteSummary?: HaloSiteSummaryView;
  readonly posts?: readonly HaloPostView[];
  readonly categories?: readonly HaloCategoryView[];
  readonly tags?: readonly HaloTagView[];
  readonly error?: string;
}

export interface HaloPostContentResponse {
  readonly ok: boolean;
  readonly name?: string;
  readonly raw?: string;
  readonly content?: string;
  readonly rawType?: string;
  readonly error?: string;
}

export async function fetchHaloRuntimeInfo(
  fetchImpl: typeof fetch = fetch,
): Promise<HaloRuntimeInfoResponse> {
  const response = await fetchImpl('/api/nimi-halo/runtime-info', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return (await response.json()) as HaloRuntimeInfoResponse;
}

export async function fetchHaloSiteSnapshot(
  fetchImpl: typeof fetch = fetch,
): Promise<HaloSiteSnapshotResponse> {
  const response = await fetchImpl('/api/nimi-halo/site-snapshot', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return (await response.json()) as HaloSiteSnapshotResponse;
}

export async function fetchHaloPostContent(
  postName: string,
  fetchImpl: typeof fetch = fetch,
): Promise<HaloPostContentResponse> {
  const response = await fetchImpl(
    `/api/nimi-halo/post-content?name=${encodeURIComponent(postName)}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    },
  );
  return (await response.json()) as HaloPostContentResponse;
}

export async function openHaloWorkDir(
  fetchImpl: typeof fetch = fetch,
): Promise<{ readonly ok: boolean; readonly error?: string }> {
  const response = await fetchImpl('/api/nimi-halo/open-work-dir', {
    method: 'POST',
    headers: { Accept: 'application/json' },
  });
  return (await response.json()) as { readonly ok: boolean; readonly error?: string };
}
