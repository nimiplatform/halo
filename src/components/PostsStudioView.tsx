import {
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Pin,
  Plus,
  Quote,
  Search,
  SlidersHorizontal,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { triggerTextDownload } from '@/halo/export';
import { HALO_I18N } from '@/halo/i18n';
import {
  computeReadingMetrics,
  formatFrontmatterMarkdown,
  renderMarkdownToHtml,
  slugify,
} from '@/halo/markdown';
import {
  COVER_GRADIENTS,
  type AppLocale,
  type HaloCategory,
  type HaloPost,
  type PostStatus,
} from '@/halo/types';

export interface PostsStudioViewProps {
  readonly posts: readonly HaloPost[];
  readonly categories: readonly HaloCategory[];
  readonly activePostId: string | null;
  readonly locale: AppLocale;
  readonly onSelectPost: (postId: string) => void;
  readonly onCreatePost: () => void;
  readonly onUpdatePost: (postId: string, patch: Partial<HaloPost>) => void;
  readonly onDuplicatePost: (postId: string) => void;
  readonly onDeletePost: (postId: string) => void;
}

type EditorPaneMode = 'write' | 'split' | 'preview';

export function PostsStudioView({
  posts,
  categories,
  activePostId,
  locale,
  onSelectPost,
  onCreatePost,
  onUpdatePost,
  onDuplicatePost,
  onDeletePost,
}: PostsStudioViewProps) {
  const t = HALO_I18N[locale];
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PostStatus>('all');
  const [paneMode, setPaneMode] = useState<EditorPaneMode>('split');
  const [showFrontmatter, setShowFrontmatter] = useState(true);
  const [tagDraft, setTagDraft] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...posts]
      .filter((post) => {
        if (statusFilter !== 'all' && post.status !== statusFilter) return false;
        if (!q) return true;
        return [post.title, post.slug, post.excerpt, post.tags.join(' '), post.content]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      });
  }, [posts, searchQuery, statusFilter]);

  const activePost =
    posts.find((p) => p.id === activePostId) ?? filteredPosts[0] ?? posts[0] ?? null;

  const metrics = useMemo(
    () => computeReadingMetrics(activePost?.content ?? ''),
    [activePost?.content],
  );

  const renderedPreviewHtml = useMemo(
    () => renderMarkdownToHtml(activePost?.content ?? ''),
    [activePost?.content],
  );

  const insertMarkdownSnippet = (before: string, after = '', placeholder = '') => {
    if (!activePost) return;
    const el = textareaRef.current;
    if (!el) {
      onUpdatePost(activePost.id, {
        content: `${activePost.content}\n${before}${placeholder}${after}`,
      });
      return;
    }
    const start = el.selectionStart ?? activePost.content.length;
    const end = el.selectionEnd ?? activePost.content.length;
    const selected = activePost.content.slice(start, end) || placeholder;
    const next =
      activePost.content.slice(0, start) +
      before +
      selected +
      after +
      activePost.content.slice(end);
    onUpdatePost(activePost.id, { content: next });
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleAddTag = () => {
    if (!activePost) return;
    const cleaned = tagDraft.trim().replace(/^#+/, '');
    if (!cleaned) return;
    if (!activePost.tags.includes(cleaned)) {
      onUpdatePost(activePost.id, { tags: [...activePost.tags, cleaned] });
    }
    setTagDraft('');
  };

  const handleToggleCategory = (catId: string) => {
    if (!activePost) return;
    const exists = activePost.categoryIds.includes(catId);
    const next = exists
      ? activePost.categoryIds.filter((id) => id !== catId)
      : [...activePost.categoryIds, catId];
    onUpdatePost(activePost.id, { categoryIds: next });
  };

  const statusBadgeStyle = (status: PostStatus) => {
    if (status === 'published') {
      return { backgroundColor: 'var(--halo-emerald-soft)', color: 'var(--halo-emerald)' };
    }
    if (status === 'archived') {
      return { backgroundColor: 'var(--halo-surface-subtle)', color: 'var(--halo-muted)' };
    }
    return { backgroundColor: 'var(--halo-amber-soft)', color: 'var(--halo-amber)' };
  };

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Left Post Catalog Rail */}
      <section
        className="flex h-full w-72 shrink-0 flex-col border-r"
        style={{
          backgroundColor: 'var(--halo-surface)',
          borderColor: 'var(--halo-border)',
        }}
        aria-label="Posts List"
      >
        <div className="space-y-2 border-b p-3" style={{ borderColor: 'var(--halo-border)' }}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--halo-muted)' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPosts}
              className="w-full rounded-lg border py-1.5 pr-2.5 pl-8 text-xs outline-none focus:ring-2"
              style={{
                borderColor: 'var(--halo-border)',
                backgroundColor: 'var(--halo-surface-subtle)',
                color: 'var(--halo-text)',
              }}
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {(['all', 'published', 'draft', 'archived'] as const).map((status) => {
              const selected = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className="cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: selected
                      ? 'var(--halo-accent-soft)'
                      : 'var(--halo-surface-subtle)',
                    color: selected ? 'var(--halo-accent)' : 'var(--halo-muted)',
                  }}
                >
                  {status === 'all' ? t.allStatuses : t.statusLabels[status]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {filteredPosts.map((post) => {
            const isSelected = activePost?.id === post.id;
            const postMetrics = computeReadingMetrics(post.content);
            return (
              <button
                key={post.id}
                type="button"
                onClick={() => onSelectPost(post.id)}
                className="w-full cursor-pointer rounded-xl border p-2.5 text-left transition-all"
                style={{
                  borderColor: isSelected ? 'var(--halo-accent)' : 'var(--halo-border)',
                  backgroundColor: isSelected
                    ? 'var(--halo-accent-soft)'
                    : 'var(--halo-surface)',
                }}
              >
                <div className="mb-1 flex items-center justify-between gap-1.5">
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    style={statusBadgeStyle(post.status)}
                  >
                    {t.statusLabels[post.status]}
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]" style={{ color: 'var(--halo-muted)' }}>
                    {post.pinned && <Pin className="h-3 w-3 text-amber-500" />}
                    <span>{postMetrics.wordCount} {t.wordsUnit}</span>
                  </div>
                </div>
                <div
                  className="line-clamp-2 text-xs font-semibold leading-snug"
                  style={{ color: 'var(--halo-text)' }}
                >
                  {post.title}
                </div>
                <div
                  className="mt-1 line-clamp-1 text-[11px]"
                  style={{ color: 'var(--halo-muted)' }}
                >
                  {post.excerpt || `/${post.slug}`}
                </div>
                {post.tags.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {post.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="rounded px-1.5 py-0.5 text-[10px]"
                        style={{
                          backgroundColor: 'var(--halo-surface-subtle)',
                          color: 'var(--halo-text-secondary)',
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}

          {filteredPosts.length === 0 && (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--halo-muted)' }}>
              <p className="mb-2">{locale === 'zh' ? '没有匹配的文章' : 'No matching posts'}</p>
              <button
                type="button"
                onClick={onCreatePost}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white"
                style={{ backgroundColor: 'var(--halo-accent)' }}
              >
                <Plus className="h-3.5 w-3.5" />
                {t.newPost}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main Editor + Live Preview + Frontmatter Panel */}
      {activePost ? (
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Post Title + Action Strip */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
            style={{
              backgroundColor: 'var(--halo-surface)',
              borderColor: 'var(--halo-border)',
            }}
          >
            <input
              type="text"
              aria-label="Post Title"
              value={activePost.title}
              onChange={(e) => onUpdatePost(activePost.id, { title: e.target.value })}
              className="min-w-[220px] flex-1 bg-transparent text-base font-bold outline-none"
              style={{ color: 'var(--halo-text)' }}
              placeholder={locale === 'zh' ? '输入文章标题…' : 'Enter article title…'}
            />

            <div className="flex items-center gap-1.5">
              <span
                className="rounded-md px-2 py-1 text-[11px] font-medium tabular-nums"
                style={{
                  backgroundColor: 'var(--halo-surface-subtle)',
                  color: 'var(--halo-muted)',
                }}
                data-testid="halo-reading-metrics"
              >
                {metrics.wordCount} {t.wordsUnit} · {t.minRead(metrics.readingMinutes)}
              </span>

              <div
                className="inline-flex rounded-lg border p-0.5"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface-subtle)',
                }}
              >
                {(
                  [
                    { id: 'write', label: t.writeTab, icon: FileCode2 },
                    { id: 'split', label: t.splitTab, icon: Columns2 },
                    { id: 'preview', label: t.previewTab, icon: Eye },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = paneMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPaneMode(mode.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: active ? 'var(--halo-surface)' : 'transparent',
                        color: active ? 'var(--halo-accent)' : 'var(--halo-muted)',
                      }}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowFrontmatter((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium"
                style={{
                  borderColor: showFrontmatter ? 'var(--halo-accent)' : 'var(--halo-border)',
                  backgroundColor: showFrontmatter
                    ? 'var(--halo-accent-soft)'
                    : 'var(--halo-surface)',
                  color: showFrontmatter ? 'var(--halo-accent)' : 'var(--halo-text-secondary)',
                }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>SEO</span>
              </button>
            </div>
          </div>

          {/* Markdown Formatting Toolbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-1.5"
            style={{
              backgroundColor: 'var(--halo-surface-subtle)',
              borderColor: 'var(--halo-border)',
            }}
          >
            <div className="flex flex-wrap items-center gap-1">
              {[
                { label: 'H2', icon: Heading2, run: () => insertMarkdownSnippet('\n## ', '\n', 'Heading') },
                { label: 'H3', icon: Heading3, run: () => insertMarkdownSnippet('\n### ', '\n', 'Subheading') },
                { label: 'Bold', icon: Bold, run: () => insertMarkdownSnippet('**', '**', 'bold text') },
                { label: 'Italic', icon: Italic, run: () => insertMarkdownSnippet('*', '*', 'italic') },
                { label: 'Code', icon: Code, run: () => insertMarkdownSnippet('`', '`', 'code') },
                { label: 'Quote', icon: Quote, run: () => insertMarkdownSnippet('\n> ', '\n', 'Insight quote') },
                { label: 'Link', icon: Link2, run: () => insertMarkdownSnippet('[', '](https://www.halo.run)', 'Halo') },
                { label: 'Task', icon: CheckSquare, run: () => insertMarkdownSnippet('\n- [ ] ', '\n', 'Action item') },
                {
                  label: 'Table',
                  icon: Table,
                  run: () =>
                    insertMarkdownSnippet(
                      '\n| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |\n',
                    ),
                },
                {
                  label: 'Fence',
                  icon: FileCode2,
                  run: () => insertMarkdownSnippet('\n```ts\n', '\n```\n', 'console.log("Hello Halo");'),
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.label}
                    type="button"
                    title={tool.label}
                    onClick={tool.run}
                    className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors hover:opacity-80"
                    style={{
                      color: 'var(--halo-text-secondary)',
                      backgroundColor: 'var(--halo-surface)',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">{tool.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  triggerTextDownload(
                    `${activePost.slug || 'post'}.md`,
                    formatFrontmatterMarkdown(activePost, categories),
                    'text/markdown;charset=utf-8',
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--halo-surface)',
                  color: 'var(--halo-text-secondary)',
                }}
              >
                <Download className="h-3 w-3" />
                <span>{t.exportPostMd}</span>
              </button>

              <button
                type="button"
                onClick={() => onDuplicatePost(activePost.id)}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--halo-surface)',
                  color: 'var(--halo-text-secondary)',
                }}
              >
                <Copy className="h-3 w-3" />
                <span>{t.duplicatePost}</span>
              </button>

              <button
                type="button"
                onClick={() => onDeletePost(activePost.id)}
                className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--halo-rose-soft)',
                  color: 'var(--halo-rose)',
                }}
              >
                <Trash2 className="h-3 w-3" />
                <span>{t.deletePost}</span>
              </button>
            </div>
          </div>

          {/* Workspace Body: Markdown Editor + Live Preview + Optional Frontmatter Drawer */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {/* Markdown textarea */}
            {(paneMode === 'write' || paneMode === 'split') && (
              <div
                className="flex min-h-0 flex-1 flex-col border-r"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-bg)',
                }}
              >
                <textarea
                  ref={textareaRef}
                  aria-label="Markdown Content"
                  value={activePost.content}
                  onChange={(e) => onUpdatePost(activePost.id, { content: e.target.value })}
                  className="h-full w-full flex-1 resize-none bg-transparent p-5 font-mono text-[13px] leading-relaxed outline-none"
                  style={{ color: 'var(--halo-text)' }}
                  placeholder={
                    locale === 'zh'
                      ? '开始用 Markdown 撰写文章…'
                      : 'Start writing your Markdown post…'
                  }
                />
              </div>
            )}

            {/* Live Rendered Preview */}
            {(paneMode === 'preview' || paneMode === 'split') && (
              <div
                className="min-h-0 flex-1 overflow-y-auto p-6"
                style={{ backgroundColor: 'var(--halo-surface)' }}
                data-testid="halo-markdown-preview"
              >
                <div className="mx-auto max-w-2xl">
                  <div
                    className="mb-5 h-32 w-full overflow-hidden rounded-xl"
                    style={
                      activePost.coverImageUrl
                        ? {
                            backgroundImage: `url(${activePost.coverImageUrl})`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                          }
                        : { background: activePost.coverGradient }
                    }
                  />
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--halo-muted)' }}>
                    <span
                      className="rounded px-2 py-0.5 font-semibold"
                      style={statusBadgeStyle(activePost.status)}
                    >
                      {t.statusLabels[activePost.status]}
                    </span>
                    <span>/{activePost.slug}</span>
                    <span>· {metrics.wordCount} {t.wordsUnit}</span>
                    <span>· {t.minRead(metrics.readingMinutes)}</span>
                  </div>
                  <h1 className="mb-2 text-2xl font-bold tracking-tight" style={{ color: 'var(--halo-text)' }}>
                    {activePost.title}
                  </h1>
                  {activePost.excerpt && (
                    <p
                      className="mb-5 border-l-2 pl-3 text-sm"
                      style={{
                        borderColor: 'var(--halo-border-strong)',
                        color: 'var(--halo-muted)',
                      }}
                    >
                      {activePost.excerpt}
                    </p>
                  )}
                  <div
                    className="halo-prose"
                    dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
                  />
                </div>
              </div>
            )}

            {/* Frontmatter & SEO Panel */}
            {showFrontmatter && (
              <aside
                className="w-72 shrink-0 space-y-4 overflow-y-auto border-l p-4"
                style={{
                  backgroundColor: 'var(--halo-surface)',
                  borderColor: 'var(--halo-border)',
                }}
                aria-label="Frontmatter Settings"
              >
                <h2 className="text-xs font-bold tracking-wider uppercase" style={{ color: 'var(--halo-muted)' }}>
                  {t.frontmatterTitle}
                </h2>

                {/* Status */}
                <div className="space-y-1">
                  <label className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.statusLabel}
                  </label>
                  <select
                    aria-label={t.statusLabel}
                    value={activePost.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as PostStatus;
                      onUpdatePost(activePost.id, {
                        status: nextStatus,
                        publishedAt:
                          nextStatus === 'published'
                            ? activePost.publishedAt ?? new Date().toISOString()
                            : activePost.publishedAt,
                      });
                    }}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--halo-border-strong)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  >
                    <option value="draft">{t.statusLabels.draft}</option>
                    <option value="published">{t.statusLabels.published}</option>
                    <option value="archived">{t.statusLabels.archived}</option>
                  </select>
                </div>

                {/* Pinned toggle */}
                <label className="flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-xs" style={{ borderColor: 'var(--halo-border)' }}>
                  <span style={{ color: 'var(--halo-text-secondary)' }}>{t.pinnedLabel}</span>
                  <input
                    type="checkbox"
                    checked={activePost.pinned}
                    onChange={(e) => onUpdatePost(activePost.id, { pinned: e.target.checked })}
                  />
                </label>

                {/* Slug */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                      {t.slugLabel}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePost(activePost.id, { slug: slugify(activePost.title) })
                      }
                      className="cursor-pointer text-[11px] font-medium"
                      style={{ color: 'var(--halo-accent)' }}
                    >
                      {t.autoSlug}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={activePost.slug}
                    onChange={(e) => onUpdatePost(activePost.id, { slug: e.target.value })}
                    className="w-full rounded-lg border px-2.5 py-1.5 font-mono text-xs outline-none"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  />
                </div>

                {/* Excerpt */}
                <div className="space-y-1">
                  <label className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.excerptLabel}
                  </label>
                  <textarea
                    rows={3}
                    value={activePost.excerpt}
                    onChange={(e) => onUpdatePost(activePost.id, { excerpt: e.target.value })}
                    className="w-full resize-none rounded-lg border p-2 text-xs outline-none"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  />
                </div>

                {/* Cover Gradient */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.coverGradientLabel}
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {COVER_GRADIENTS.map((grad) => {
                      const active = activePost.coverGradient === grad.value;
                      return (
                        <button
                          key={grad.id}
                          type="button"
                          title={grad.label}
                          onClick={() =>
                            onUpdatePost(activePost.id, {
                              coverGradient: grad.value,
                              coverImageUrl: '',
                            })
                          }
                          className="h-7 w-full cursor-pointer rounded-md border-2 transition-transform hover:scale-105"
                          style={{
                            background: grad.value,
                            borderColor: active ? 'var(--halo-text)' : 'transparent',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Optional Cover Image URL */}
                <div className="space-y-1">
                  <label className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.coverUrlLabel}
                  </label>
                  <input
                    type="url"
                    value={activePost.coverImageUrl}
                    onChange={(e) => onUpdatePost(activePost.id, { coverImageUrl: e.target.value })}
                    placeholder="https://…"
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                    style={{
                      borderColor: 'var(--halo-border)',
                      backgroundColor: 'var(--halo-surface-subtle)',
                      color: 'var(--halo-text)',
                    }}
                  />
                </div>

                {/* Categories */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.categoriesLabel}
                  </span>
                  <div className="space-y-1">
                    {categories.map((cat) => {
                      const checked = activePost.categoryIds.includes(cat.id);
                      return (
                        <label
                          key={cat.id}
                          className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs"
                          style={{
                            backgroundColor: checked ? 'var(--halo-accent-soft)' : 'transparent',
                            color: 'var(--halo-text-secondary)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleCategory(cat.id)}
                          />
                          <span>{locale === 'zh' ? cat.nameZh : cat.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Tags */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium" style={{ color: 'var(--halo-text-secondary)' }}>
                    {t.tagsLabel}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {activePost.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--halo-accent-soft)',
                          color: 'var(--halo-accent)',
                        }}
                      >
                        #{tag}
                        <button
                          type="button"
                          aria-label={`Remove ${tag}`}
                          onClick={() =>
                            onUpdatePost(activePost.id, {
                              tags: activePost.tags.filter((x) => x !== tag),
                            })
                          }
                          className="cursor-pointer opacity-75 hover:opacity-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder={t.addTagPlaceholder}
                      className="flex-1 rounded-lg border px-2 py-1 text-xs outline-none"
                      style={{
                        borderColor: 'var(--halo-border)',
                        backgroundColor: 'var(--halo-surface-subtle)',
                        color: 'var(--halo-text)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium text-white"
                      style={{ backgroundColor: 'var(--halo-accent)' }}
                    >
                      +
                    </button>
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm" style={{ color: 'var(--halo-muted)' }}>
          <p>{locale === 'zh' ? '还没有文章，开始写第一篇吧' : 'No posts yet — start writing your first article.'}</p>
          <button
            type="button"
            onClick={onCreatePost}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--halo-accent)' }}
          >
            <Plus className="h-4 w-4" />
            {t.newPost}
          </button>
        </div>
      )}
    </div>
  );
}
