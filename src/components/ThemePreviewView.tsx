import {
  ArrowLeft,
  Check,
  Download,
  Monitor,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildStaticSiteHtml, triggerTextDownload } from '@/halo/export';
import { HALO_I18N } from '@/halo/i18n';
import { computeReadingMetrics, renderMarkdownToHtml } from '@/halo/markdown';
import type { AppLocale, HaloWorkspace, SiteThemeId } from '@/halo/types';

export interface ThemePreviewViewProps {
  readonly workspace: HaloWorkspace;
  readonly locale: AppLocale;
  readonly onSelectTheme: (theme: SiteThemeId) => void;
  readonly onUpdateSiteMeta: (patch: { siteTitle?: string; siteSubtitle?: string }) => void;
}

type ViewportSize = 'desktop' | 'tablet' | 'mobile';
type PreviewRoute =
  | { readonly kind: 'home' }
  | { readonly kind: 'post'; readonly postId: string }
  | { readonly kind: 'moments' }
  | { readonly kind: 'page'; readonly slug: string };

const THEME_PALETTES: Record<
  SiteThemeId,
  {
    readonly bg: string;
    readonly surface: string;
    readonly border: string;
    readonly text: string;
    readonly muted: string;
    readonly accent: string;
    readonly heroBg: string;
    readonly fontFamily: string;
    readonly badgeBg: string;
  }
> = {
  'earth-classic': {
    bg: '#f8fafc',
    surface: '#ffffff',
    border: '#e2e8f0',
    text: '#0f172a',
    muted: '#64748b',
    accent: '#0050b5',
    heroBg: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 60%, #eef2ff 100%)',
    fontFamily: "'Inter', 'PingFang SC', 'Microsoft YaHei', sans-serif",
    badgeBg: 'rgba(0, 80, 181, 0.1)',
  },
  'sakura-editorial': {
    bg: '#fff8f9',
    surface: '#ffffff',
    border: '#fbcfe8',
    text: '#3b1d2a',
    muted: '#834b63',
    accent: '#db2777',
    heroBg: 'linear-gradient(135deg, #fdf2f8 0%, #fce7f3 50%, #fff1f2 100%)',
    fontFamily: "Georgia, 'Songti SC', 'Noto Serif SC', serif",
    badgeBg: 'rgba(219, 39, 119, 0.1)',
  },
  'terminal-mono': {
    bg: '#090d16',
    surface: '#111827',
    border: '#1f2937',
    text: '#e2e8f0',
    muted: '#94a3b8',
    accent: '#10b981',
    heroBg: 'linear-gradient(135deg, #0b1120 0%, #111827 65%, #064e3b 100%)',
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    badgeBg: 'rgba(16, 185, 129, 0.16)',
  },
};

export function ThemePreviewView({
  workspace,
  locale,
  onSelectTheme,
  onUpdateSiteMeta,
}: ThemePreviewViewProps) {
  const t = HALO_I18N[locale];
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [route, setRoute] = useState<PreviewRoute>({ kind: 'home' });

  const activeTheme = workspace.settings.activeTheme;
  const palette = THEME_PALETTES[activeTheme];
  const sortedMenus = useMemo(
    () => [...workspace.menus].sort((a, b) => a.order - b.order),
    [workspace.menus],
  );
  const visiblePosts = useMemo(() => {
    const pub = workspace.posts.filter((p) => p.status === 'published');
    return pub.length > 0 ? pub : workspace.posts;
  }, [workspace.posts]);

  const activePost =
    route.kind === 'post' ? workspace.posts.find((p) => p.id === route.postId) ?? null : null;
  const activePage =
    route.kind === 'page' ? workspace.pages.find((p) => p.slug === route.slug) ?? null : null;

  const viewportWidthClass =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[740px]' : 'max-w-5xl';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Theme Selector & Controls */}
      <div
        className="space-y-3 border-b px-6 py-4"
        style={{
          backgroundColor: 'var(--halo-surface)',
          borderColor: 'var(--halo-border)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--halo-text)' }}>
              {t.previewTitle}
            </h2>
            <p className="text-xs" style={{ color: 'var(--halo-muted)' }}>
              {t.previewSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="inline-flex rounded-lg border p-0.5"
              style={{
                borderColor: 'var(--halo-border)',
                backgroundColor: 'var(--halo-surface-subtle)',
              }}
            >
              {(
                [
                  { id: 'desktop', icon: Monitor },
                  { id: 'tablet', icon: Tablet },
                  { id: 'mobile', icon: Smartphone },
                ] as const
              ).map((vp) => {
                const Icon = vp.icon;
                const active = viewport === vp.id;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    aria-label={`Viewport ${vp.id}`}
                    onClick={() => setViewport(vp.id)}
                    className="cursor-pointer rounded-md p-1.5"
                    style={{
                      backgroundColor: active ? 'var(--halo-surface)' : 'transparent',
                      color: active ? 'var(--halo-accent)' : 'var(--halo-muted)',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                triggerTextDownload(
                  `halo-${activeTheme}-site.html`,
                  buildStaticSiteHtml(workspace),
                  'text/html;charset=utf-8',
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--halo-accent)' }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.exportHtmlBtn}</span>
            </button>
          </div>
        </div>

        {/* 3 Theme Cards */}
        <div className="grid gap-3 md:grid-cols-3">
          {(['earth-classic', 'sakura-editorial', 'terminal-mono'] as const).map((themeId) => {
            const p = THEME_PALETTES[themeId];
            const selected = activeTheme === themeId;
            return (
              <button
                key={themeId}
                type="button"
                data-testid={`halo-theme-${themeId}`}
                onClick={() => onSelectTheme(themeId)}
                className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-all"
                style={{
                  borderColor: selected ? 'var(--halo-accent)' : 'var(--halo-border)',
                  backgroundColor: selected ? 'var(--halo-accent-soft)' : 'var(--halo-surface-subtle)',
                }}
              >
                <div
                  className="mt-0.5 flex h-9 w-12 shrink-0 items-center justify-center rounded-lg border"
                  style={{ background: p.heroBg, borderColor: p.border }}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: p.accent }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold" style={{ color: 'var(--halo-text)' }}>
                      {t.themeNames[themeId].name}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5" style={{ color: 'var(--halo-accent)' }} />}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--halo-muted)' }}>
                    {t.themeNames[themeId].desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Inline Site Title / Subtitle Editor */}
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            aria-label="Site Title"
            value={workspace.settings.siteTitle}
            onChange={(e) => onUpdateSiteMeta({ siteTitle: e.target.value })}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
              color: 'var(--halo-text)',
            }}
          />
          <input
            type="text"
            aria-label="Site Subtitle"
            value={workspace.settings.siteSubtitle}
            onChange={(e) => onUpdateSiteMeta({ siteSubtitle: e.target.value })}
            className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
              color: 'var(--halo-text)',
            }}
          />
        </div>
      </div>

      {/* Rendered Live Site Preview Frame */}
      <div className="flex-1 overflow-y-auto p-6" style={{ backgroundColor: 'var(--halo-bg)' }}>
        <div
          data-testid="halo-live-site-preview"
          data-active-theme={activeTheme}
          className={`mx-auto w-full overflow-hidden rounded-2xl border shadow-sm transition-all ${viewportWidthClass}`}
          style={{
            backgroundColor: palette.bg,
            borderColor: palette.border,
            color: palette.text,
            fontFamily: palette.fontFamily,
          }}
        >
          {/* Preview Browser Chrome */}
          <div
            className="flex items-center justify-between border-b px-4 py-2 text-[11px]"
            style={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.muted,
            }}
          >
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </div>
            <span className="font-mono">
              {workspace.settings.siteUrl}
              {route.kind === 'moments'
                ? '/moments'
                : route.kind === 'page'
                  ? `/pages/${route.slug}`
                  : route.kind === 'post' && activePost
                    ? `/posts/${activePost.slug}`
                    : '/'}
            </span>
            <span>{t.themeNames[activeTheme].name}</span>
          </div>

          {/* Site Header & Navigation */}
          <div
            className="border-b px-6 py-7"
            style={{
              background: palette.heroBg,
              borderColor: palette.border,
            }}
          >
            <nav className="mb-5 flex flex-wrap items-center gap-4 text-xs font-semibold">
              {sortedMenus.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.href === '/moments') setRoute({ kind: 'moments' });
                    else if (item.pageSlug) setRoute({ kind: 'page', slug: item.pageSlug });
                    else setRoute({ kind: 'home' });
                  }}
                  className="cursor-pointer transition-opacity hover:opacity-75"
                  style={{ color: palette.accent }}
                >
                  {activeTheme === 'terminal-mono' ? `./${item.label.toLowerCase()}` : locale === 'zh' ? item.labelZh : item.label}
                </button>
              ))}
            </nav>

            <h3 className="text-2xl font-bold tracking-tight">
              {activeTheme === 'terminal-mono' ? `$ ${workspace.settings.siteTitle}` : workspace.settings.siteTitle}
            </h3>
            <p className="mt-1.5 text-sm" style={{ color: palette.muted }}>
              {workspace.settings.siteSubtitle}
            </p>
          </div>

          {/* Site Body */}
          <div className="p-6">
            {route.kind === 'home' && (
              <div className="grid gap-4 md:grid-cols-2">
                {visiblePosts.map((post) => {
                  const m = computeReadingMetrics(post.content);
                  return (
                    <article
                      key={post.id}
                      onClick={() => setRoute({ kind: 'post', postId: post.id })}
                      className="cursor-pointer overflow-hidden rounded-xl border transition-transform hover:-translate-y-0.5"
                      style={{
                        backgroundColor: palette.surface,
                        borderColor: palette.border,
                      }}
                    >
                      <div
                        className="h-28 w-full"
                        style={
                          post.coverImageUrl
                            ? {
                                backgroundImage: `url(${post.coverImageUrl})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                            : { background: post.coverGradient }
                        }
                      />
                      <div className="p-4">
                        <div className="mb-1.5 flex items-center gap-2 text-[11px]" style={{ color: palette.muted }}>
                          <span>{(post.publishedAt ?? post.updatedAt).slice(0, 10)}</span>
                          <span>· {m.readingMinutes} min</span>
                          {post.pinned && (
                            <span
                              className="rounded px-1.5 py-0.5 font-semibold"
                              style={{ backgroundColor: palette.badgeBg, color: palette.accent }}
                            >
                              {t.pinned}
                            </span>
                          )}
                        </div>
                        <h4 className="text-base font-bold leading-snug">{post.title}</h4>
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed" style={{ color: palette.muted }}>
                          {post.excerpt}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {post.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                              style={{ backgroundColor: palette.badgeBg, color: palette.accent }}
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {route.kind === 'post' && activePost && (
              <div className="mx-auto max-w-2xl space-y-4">
                <button
                  type="button"
                  onClick={() => setRoute({ kind: 'home' })}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold"
                  style={{ color: palette.accent }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{locale === 'zh' ? '返回文章列表' : 'Back to posts'}</span>
                </button>
                <div
                  className="h-40 w-full rounded-xl"
                  style={{ background: activePost.coverGradient }}
                />
                <h2 className="text-2xl font-bold">{activePost.title}</h2>
                <p className="text-sm" style={{ color: palette.muted }}>
                  {activePost.excerpt}
                </p>
                <div
                  className="halo-prose"
                  dangerouslySetInnerHTML={{ __html: renderMarkdownToHtml(activePost.content) }}
                />
              </div>
            )}

            {route.kind === 'moments' && (
              <div className="mx-auto max-w-2xl space-y-3">
                {workspace.moments.map((moment) => (
                  <div
                    key={moment.id}
                    className="rounded-xl border p-4"
                    style={{
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                    }}
                  >
                    <div className="mb-1 text-[11px]" style={{ color: palette.muted }}>
                      {moment.createdAt.slice(0, 10)} · {t.moodLabels[moment.mood]}
                    </div>
                    <p className="text-sm leading-relaxed">{moment.content}</p>
                  </div>
                ))}
              </div>
            )}

            {route.kind === 'page' && activePage && (
              <div className="mx-auto max-w-2xl space-y-3">
                <h2 className="text-xl font-bold">{activePage.title}</h2>
                <div
                  className="halo-prose"
                  dangerouslySetInnerHTML={{ __html: renderMarkdownToHtml(activePage.content) }}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
