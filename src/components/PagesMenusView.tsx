import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { HALO_I18N } from '@/halo/i18n';
import { renderMarkdownToHtml, slugify } from '@/halo/markdown';
import type {
  AppLocale,
  HaloMenuItem,
  HaloPage,
  PageStatus,
  PageTemplate,
} from '@/halo/types';

export interface PagesMenusViewProps {
  readonly pages: readonly HaloPage[];
  readonly menus: readonly HaloMenuItem[];
  readonly locale: AppLocale;
  readonly onCreatePage: () => void;
  readonly onUpdatePage: (pageId: string, patch: Partial<HaloPage>) => void;
  readonly onDeletePage: (pageId: string) => void;
  readonly onAddMenuItem: (item: Omit<HaloMenuItem, 'id' | 'order'>) => void;
  readonly onUpdateMenuItem: (menuId: string, patch: Partial<HaloMenuItem>) => void;
  readonly onMoveMenuItem: (menuId: string, direction: 'up' | 'down') => void;
  readonly onReorderMenuItems: (sourceId: string, targetId: string) => void;
  readonly onDeleteMenuItem: (menuId: string) => void;
}

export function PagesMenusView({
  pages,
  menus,
  locale,
  onCreatePage,
  onUpdatePage,
  onDeletePage,
  onAddMenuItem,
  onUpdateMenuItem,
  onMoveMenuItem,
  onReorderMenuItems,
  onDeleteMenuItem,
}: PagesMenusViewProps) {
  const t = HALO_I18N[locale];
  const [selectedPageId, setSelectedPageId] = useState<string>(pages[0]?.id ?? '');
  const [dragMenuId, setDragMenuId] = useState<string | null>(null);
  const [newMenuLabel, setNewMenuLabel] = useState('');
  const [newMenuLabelZh, setNewMenuLabelZh] = useState('');
  const [newMenuHref, setNewMenuHref] = useState('');

  const activePage = pages.find((p) => p.id === selectedPageId) ?? pages[0] ?? null;
  const sortedMenus = useMemo(() => [...menus].sort((a, b) => a.order - b.order), [menus]);
  const previewHtml = useMemo(
    () => renderMarkdownToHtml(activePage?.content ?? ''),
    [activePage?.content],
  );

  const handleAddMenu = () => {
    const label = newMenuLabel.trim() || newMenuLabelZh.trim();
    const href = newMenuHref.trim();
    if (!label || !href) return;
    onAddMenuItem({
      label,
      labelZh: newMenuLabelZh.trim() || label,
      href,
      target: href.startsWith('http') ? '_blank' : '_self',
    });
    setNewMenuLabel('');
    setNewMenuLabelZh('');
    setNewMenuHref('');
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-12">
        {/* Left: Static Pages Manager (7 cols) */}
        <section
          className="flex flex-col rounded-2xl border lg:col-span-7"
          style={{
            backgroundColor: 'var(--halo-surface)',
            borderColor: 'var(--halo-border)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{ borderColor: 'var(--halo-border)' }}
          >
            <h2 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
              {t.pagesTitle} ({pages.length})
            </h2>
            <button
              type="button"
              onClick={onCreatePage}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--halo-accent)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.addPage}</span>
            </button>
          </div>

          {/* Page Tabs */}
          <div
            className="flex flex-wrap gap-1.5 border-b px-4 py-2.5"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
            }}
          >
            {pages.map((page) => {
              const active = activePage?.id === page.id;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => setSelectedPageId(page.id)}
                  className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium"
                  style={{
                    borderColor: active ? 'var(--halo-accent)' : 'var(--halo-border)',
                    backgroundColor: active ? 'var(--halo-surface)' : 'transparent',
                    color: active ? 'var(--halo-accent)' : 'var(--halo-text-secondary)',
                  }}
                >
                  {page.title}
                </button>
              );
            })}
          </div>

          {activePage && (
            <div className="space-y-3 p-4">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  aria-label="Page Title"
                  value={activePage.title}
                  onChange={(e) => onUpdatePage(activePage.id, { title: e.target.value })}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none sm:col-span-2"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-surface-subtle)',
                    color: 'var(--halo-text)',
                  }}
                />
                <input
                  type="text"
                  aria-label="Page Slug"
                  value={activePage.slug}
                  onChange={(e) =>
                    onUpdatePage(activePage.id, { slug: slugify(e.target.value, 'page') })
                  }
                  className="rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-surface-subtle)',
                    color: 'var(--halo-text)',
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <select
                    value={activePage.template}
                    onChange={(e) =>
                      onUpdatePage(activePage.id, {
                        template: e.target.value as PageTemplate,
                      })
                    }
                    className="rounded-lg border px-2 py-1 text-xs"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  >
                    <option value="standard">Standard Page</option>
                    <option value="links">Links / 友链</option>
                    <option value="now">Now / 近况</option>
                  </select>

                  <select
                    value={activePage.status}
                    onChange={(e) =>
                      onUpdatePage(activePage.id, {
                        status: e.target.value as PageStatus,
                      })
                    }
                    className="rounded-lg border px-2 py-1 text-xs"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  >
                    <option value="published">{locale === 'zh' ? '已发布' : 'Published'}</option>
                    <option value="draft">{locale === 'zh' ? '草稿' : 'Draft'}</option>
                  </select>
                </div>

                {pages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeletePage(activePage.id)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs"
                    style={{
                      backgroundColor: 'var(--halo-rose-soft)',
                      color: 'var(--halo-rose)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.deletePost}</span>
                  </button>
                )}
              </div>

              <textarea
                rows={8}
                aria-label="Page Markdown Content"
                value={activePage.content}
                onChange={(e) => onUpdatePage(activePage.id, { content: e.target.value })}
                className="w-full resize-y rounded-xl border p-3 font-mono text-xs leading-relaxed outline-none"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-bg)',
                  color: 'var(--halo-text)',
                }}
              />

              <div
                className="rounded-xl border p-4"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface-subtle)',
                }}
              >
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--halo-muted)' }}>
                  {locale === 'zh' ? '页面实时预览' : 'Live Page Preview'}
                </div>
                <div
                  className="halo-prose text-xs"
                  dangerouslySetInnerHTML={{ __html: previewHtml }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Right: Reorderable Navigation Menu Tree (5 cols) */}
        <section
          className="flex flex-col rounded-2xl border lg:col-span-5"
          style={{
            backgroundColor: 'var(--halo-surface)',
            borderColor: 'var(--halo-border)',
          }}
        >
          <div
            className="border-b px-4 py-3"
            style={{ borderColor: 'var(--halo-border)' }}
          >
            <h2 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
              {t.menusTitle}
            </h2>
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--halo-muted)' }}>
              {locale === 'zh'
                ? '拖拽或使用上下箭头调整站点顶部导航顺序'
                : 'Drag rows or use arrows to reorder your site navigation bar'}
            </p>
          </div>

          {/* Live Nav Strip Preview */}
          <div
            className="border-b px-4 py-2.5"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
              {sortedMenus.map((m) => (
                <span key={m.id} style={{ color: 'var(--halo-accent)' }}>
                  {locale === 'zh' ? m.labelZh : m.label}
                </span>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-2 p-4">
            {sortedMenus.map((item, idx) => (
              <div
                key={item.id}
                draggable
                onDragStart={() => setDragMenuId(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragMenuId && dragMenuId !== item.id) {
                    onReorderMenuItems(dragMenuId, item.id);
                  }
                  setDragMenuId(null);
                }}
                className="flex items-center gap-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface-subtle)',
                }}
              >
                <GripVertical
                  className="h-4 w-4 shrink-0 cursor-grab"
                  style={{ color: 'var(--halo-muted)' }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      aria-label={`Menu ZH ${item.id}`}
                      value={item.labelZh}
                      onChange={(e) =>
                        onUpdateMenuItem(item.id, { labelZh: e.target.value })
                      }
                      className="rounded border px-2 py-0.5 text-xs outline-none"
                      style={{
                        borderColor: 'var(--halo-border)',
                        backgroundColor: 'var(--halo-surface)',
                        color: 'var(--halo-text)',
                      }}
                    />
                    <input
                      type="text"
                      aria-label={`Menu EN ${item.id}`}
                      value={item.label}
                      onChange={(e) =>
                        onUpdateMenuItem(item.id, { label: e.target.value })
                      }
                      className="rounded border px-2 py-0.5 text-xs outline-none"
                      style={{
                        borderColor: 'var(--halo-border)',
                        backgroundColor: 'var(--halo-surface)',
                        color: 'var(--halo-text)',
                      }}
                    />
                  </div>
                  <input
                    type="text"
                    value={item.href}
                    onChange={(e) => onUpdateMenuItem(item.id, { href: e.target.value })}
                    className="w-full rounded border px-2 py-0.5 font-mono text-[11px] outline-none"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface)',
                      color: 'var(--halo-muted)',
                    }}
                  />
                </div>

                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    aria-label="Move menu item up"
                    onClick={() => onMoveMenuItem(item.id, 'up')}
                    className="cursor-pointer rounded p-1 disabled:opacity-30"
                    style={{ color: 'var(--halo-text-secondary)' }}
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sortedMenus.length - 1}
                    aria-label="Move menu item down"
                    onClick={() => onMoveMenuItem(item.id, 'down')}
                    className="cursor-pointer rounded p-1 disabled:opacity-30"
                    style={{ color: 'var(--halo-text-secondary)' }}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  aria-label="Delete menu item"
                  onClick={() => onDeleteMenuItem(item.id)}
                  className="cursor-pointer rounded p-1"
                  style={{ color: 'var(--halo-rose)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}

            {/* Add Menu Item form */}
            <div
              className="mt-3 space-y-2 rounded-xl border border-dashed p-3"
              style={{ borderColor: 'var(--halo-border-strong)' }}
            >
              <div className="text-xs font-semibold" style={{ color: 'var(--halo-text-secondary)' }}>
                {t.addMenuItem}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={newMenuLabelZh}
                  onChange={(e) => setNewMenuLabelZh(e.target.value)}
                  placeholder={locale === 'zh' ? '中文名称（如 归档）' : 'Chinese label'}
                  className="rounded-lg border px-2 py-1 text-xs outline-none"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-surface-subtle)',
                    color: 'var(--halo-text)',
                  }}
                />
                <input
                  type="text"
                  value={newMenuLabel}
                  onChange={(e) => setNewMenuLabel(e.target.value)}
                  placeholder="English label (e.g. Archive)"
                  className="rounded-lg border px-2 py-1 text-xs outline-none"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-surface-subtle)',
                    color: 'var(--halo-text)',
                  }}
                />
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newMenuHref}
                  onChange={(e) => setNewMenuHref(e.target.value)}
                  placeholder="/pages/about or https://…"
                  className="flex-1 rounded-lg border px-2 py-1 font-mono text-xs outline-none"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-surface-subtle)',
                    color: 'var(--halo-text)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddMenu}
                  className="cursor-pointer rounded-lg px-3 py-1 text-xs font-semibold text-white"
                  style={{ backgroundColor: 'var(--halo-accent)' }}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
