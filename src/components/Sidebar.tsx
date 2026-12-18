import {
  Download,
  FileText,
  Layers,
  MessageSquareHeart,
  Palette,
} from 'lucide-react';
import { HALO_I18N } from '@/halo/i18n';
import type { AppLocale, HaloNavSection, HaloWorkspace } from '@/halo/types';
import { HaloLogo } from './HaloLogo';

export interface SidebarProps {
  readonly activeSection: HaloNavSection;
  readonly workspace: HaloWorkspace;
  readonly locale: AppLocale;
  readonly onSelectSection: (section: HaloNavSection) => void;
}

export function Sidebar({
  activeSection,
  workspace,
  locale,
  onSelectSection,
}: SidebarProps) {
  const t = HALO_I18N[locale];
  const publishedCount = workspace.posts.filter((p) => p.status === 'published').length;
  const draftCount = workspace.posts.filter((p) => p.status === 'draft').length;

  const navItems: readonly {
    readonly id: HaloNavSection;
    readonly label: string;
    readonly testId: string;
    readonly icon: typeof FileText;
    readonly badge?: number;
    readonly badgeTestId?: string;
  }[] = [
    {
      id: 'posts',
      label: t.navPosts,
      testId: 'halo-nav-posts',
      icon: FileText,
      badge: workspace.posts.length,
      badgeTestId: 'halo-post-count',
    },
    {
      id: 'moments',
      label: t.navMoments,
      testId: 'halo-nav-moments',
      icon: MessageSquareHeart,
      badge: workspace.moments.length,
    },
    {
      id: 'pages',
      label: t.navPages,
      testId: 'halo-nav-pages',
      icon: Layers,
      badge: workspace.pages.length,
    },
    {
      id: 'preview',
      label: t.navPreview,
      testId: 'halo-nav-preview',
      icon: Palette,
    },
    {
      id: 'export',
      label: t.navExport,
      testId: 'halo-nav-export',
      icon: Download,
    },
  ];

  return (
    <aside
      className="flex h-full w-60 shrink-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--halo-surface)',
        borderColor: 'var(--halo-border)',
      }}
    >
      {/* Brand header */}
      <div
        className="flex flex-col gap-1.5 border-b px-4 py-4"
        style={{ borderColor: 'var(--halo-border)' }}
      >
        <div className="flex items-center justify-between">
          <HaloLogo className="h-6 w-auto" />
          <span
            className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase"
            style={{
              backgroundColor: 'var(--halo-accent-soft)',
              color: 'var(--halo-accent)',
            }}
          >
            CMS 2.x
          </span>
        </div>
        <p
          className="truncate text-xs font-medium"
          style={{ color: 'var(--halo-muted)' }}
          title={workspace.settings.siteTitle}
        >
          {workspace.settings.siteTitle}
        </p>
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label="Halo Console Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={item.testId}
              onClick={() => onSelectSection(item.id)}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--halo-accent-soft)' : 'transparent',
                color: active ? 'var(--halo-accent)' : 'var(--halo-text-secondary)',
              }}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  data-testid={item.badgeTestId}
                  className="rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums"
                  style={{
                    backgroundColor: active
                      ? 'var(--halo-accent)'
                      : 'var(--halo-surface-subtle)',
                    color: active ? '#ffffff' : 'var(--halo-muted)',
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Compact garden summary footer */}
      <div
        className="border-t px-4 py-3"
        style={{
          borderColor: 'var(--halo-border)',
          backgroundColor: 'var(--halo-surface-subtle)',
        }}
      >
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--halo-text)' }}>
              {publishedCount}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--halo-muted)' }}>
              {t.statsPublished}
            </div>
          </div>
          <div>
            <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--halo-text)' }}>
              {draftCount}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--halo-muted)' }}>
              {t.statsDrafts}
            </div>
          </div>
          <div>
            <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--halo-text)' }}>
              {workspace.moments.length}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--halo-muted)' }}>
              {t.statsMoments}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
