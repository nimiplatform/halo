import { Globe, Moon, Plus, Sparkles, Sun } from 'lucide-react';
import { HALO_I18N } from '@/halo/i18n';
import type { AppLocale, HaloNavSection, SurfaceTheme } from '@/halo/types';

export interface TopBarProps {
  readonly activeSection: HaloNavSection;
  readonly locale: AppLocale;
  readonly surfaceTheme: SurfaceTheme;
  readonly onToggleLocale: () => void;
  readonly onToggleSurfaceTheme: () => void;
  readonly onCreateNewPost: () => void;
  readonly onOpenAiStudio: () => void;
}

export function TopBar({
  activeSection,
  locale,
  surfaceTheme,
  onToggleLocale,
  onToggleSurfaceTheme,
  onCreateNewPost,
  onOpenAiStudio,
}: TopBarProps) {
  const t = HALO_I18N[locale];

  const titleBySection: Record<HaloNavSection, string> = {
    posts: t.navPosts,
    moments: t.navMoments,
    pages: t.navPages,
    preview: t.navPreview,
    export: t.navExport,
  };

  return (
    <header
      className="flex h-13 shrink-0 items-center justify-between border-b px-4"
      style={{
        backgroundColor: 'var(--halo-surface)',
        borderColor: 'var(--halo-border)',
      }}
    >
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold tracking-tight" style={{ color: 'var(--halo-text)' }}>
          {titleBySection[activeSection]}
        </h1>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCreateNewPost}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--halo-border-strong)',
            backgroundColor: 'var(--halo-surface)',
            color: 'var(--halo-text)',
          }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{t.newPost}</span>
        </button>

        <button
          type="button"
          data-testid="halo-open-ai-btn"
          onClick={onOpenAiStudio}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          style={{
            background: 'linear-gradient(135deg, #1d4ed8 0%, #4f46e5 100%)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{t.aiStudioBtn}</span>
        </button>

        <div
          className="mx-1 h-4 w-px"
          style={{ backgroundColor: 'var(--halo-border)' }}
          aria-hidden="true"
        />

        <button
          type="button"
          data-testid="halo-locale-toggle"
          onClick={onToggleLocale}
          title={locale === 'zh' ? 'Switch to English' : '切换为中文'}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--halo-border)',
            backgroundColor: 'var(--halo-surface-subtle)',
            color: 'var(--halo-text-secondary)',
          }}
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{locale === 'zh' ? '中文 / EN' : 'EN / 中文'}</span>
        </button>

        <button
          type="button"
          data-testid="halo-surface-toggle"
          onClick={onToggleSurfaceTheme}
          aria-label={surfaceTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex cursor-pointer items-center justify-center rounded-lg border p-1.5 transition-colors"
          style={{
            borderColor: 'var(--halo-border)',
            backgroundColor: 'var(--halo-surface-subtle)',
            color: 'var(--halo-text-secondary)',
          }}
        >
          {surfaceTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
}
