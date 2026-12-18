import {
  CheckCircle2,
  Download,
  FileCode2,
  FileJson,
  Globe,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import {
  buildMarkdownBundle,
  buildStaticSiteHtml,
  exportHaloWorkspaceJson,
  importHaloWorkspaceJson,
  triggerTextDownload,
} from '@/halo/export';
import { HALO_I18N } from '@/halo/i18n';
import { parseMarkdownWithFrontmatter } from '@/halo/markdown';
import { COVER_GRADIENTS, type AppLocale, type HaloPost, type HaloWorkspace } from '@/halo/types';

export interface ExportImportViewProps {
  readonly workspace: HaloWorkspace;
  readonly locale: AppLocale;
  readonly onReplaceWorkspace: (next: HaloWorkspace) => void;
  readonly onImportMarkdownPost: (post: HaloPost) => void;
  readonly onResetWorkspace: () => void;
}

export function ExportImportView({
  workspace,
  locale,
  onReplaceWorkspace,
  onImportMarkdownPost,
  onResetWorkspace,
}: ExportImportViewProps) {
  const t = HALO_I18N[locale];
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<{ readonly kind: 'ok' | 'error'; readonly text: string } | null>(
    null,
  );
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExportHtml = () => {
    const html = buildStaticSiteHtml(workspace);
    triggerTextDownload(
      `halo-garden-${workspace.settings.activeTheme}.html`,
      html,
      'text/html;charset=utf-8',
    );
    setFeedback({
      kind: 'ok',
      text:
        locale === 'zh'
          ? `已导出静态 HTML 站点（${html.length.toLocaleString()} 字符）`
          : `Exported standalone Static HTML site (${html.length.toLocaleString()} chars).`,
    });
  };

  const handleExportMarkdown = () => {
    const md = buildMarkdownBundle(workspace);
    triggerTextDownload('halo-garden-bundle.md', md, 'text/markdown;charset=utf-8');
    setFeedback({
      kind: 'ok',
      text:
        locale === 'zh'
          ? `已导出 Markdown Frontmatter 合集（${workspace.posts.length} 篇文章）`
          : `Exported Markdown bundle (${workspace.posts.length} posts, ${workspace.moments.length} moments, ${workspace.pages.length} pages).`,
    });
  };

  const handleExportJson = () => {
    const json = exportHaloWorkspaceJson(workspace);
    triggerTextDownload('halo-workspace.json', json, 'application/json;charset=utf-8');
    setFeedback({
      kind: 'ok',
      text:
        locale === 'zh'
          ? '已导出完整 Halo JSON 备份'
          : 'Exported portable Halo JSON workspace archive.',
    });
  };

  const handleImportJson = (raw: string = importText) => {
    const result = importHaloWorkspaceJson(raw);
    if (!result.ok || !result.workspace) {
      setFeedback({ kind: 'error', text: result.error ?? 'Import failed.' });
      return;
    }
    onReplaceWorkspace(result.workspace);
    setImportText('');
    setFeedback({
      kind: 'ok',
      text:
        locale === 'zh'
          ? `成功导入 Halo 备份（${result.workspace.posts.length} 篇文章，${result.workspace.moments.length} 条瞬间）`
          : `Imported Halo JSON workspace (${result.workspace.posts.length} posts, ${result.workspace.moments.length} moments).`,
    });
  };

  const handleImportMarkdown = (raw: string = importText) => {
    if (!raw.trim()) {
      setFeedback({
        kind: 'error',
        text: locale === 'zh' ? '请先粘贴或选择 Markdown 文档' : 'Paste or choose a Markdown file first.',
      });
      return;
    }
    const parsed = parseMarkdownWithFrontmatter(raw);
    const now = new Date().toISOString();
    const matchedCatIds = parsed.categories
      .map(
        (name) =>
          workspace.categories.find(
            (c) =>
              c.name.toLowerCase() === name.toLowerCase() ||
              c.nameZh.toLowerCase() === name.toLowerCase() ||
              c.slug.toLowerCase() === name.toLowerCase(),
          )?.id,
      )
      .filter((id): id is string => Boolean(id));

    const newPost: HaloPost = {
      id: `post-md-${Date.now().toString(36)}`,
      title: parsed.title,
      slug: parsed.slug,
      excerpt: parsed.excerpt,
      content: parsed.content,
      coverGradient: COVER_GRADIENTS[workspace.posts.length % COVER_GRADIENTS.length]!.value,
      coverImageUrl: '',
      categoryIds:
        matchedCatIds.length > 0
          ? matchedCatIds
          : workspace.categories[0]
            ? [workspace.categories[0].id]
            : [],
      tags: parsed.tags.length > 0 ? [...parsed.tags] : ['Imported'],
      pinned: parsed.pinned,
      status: parsed.status,
      author: workspace.settings.authorName,
      createdAt: now,
      updatedAt: now,
      publishedAt: parsed.status === 'published' ? now : null,
    };

    onImportMarkdownPost(newPost);
    setImportText('');
    setFeedback({
      kind: 'ok',
      text:
        locale === 'zh'
          ? `已导入文章《${newPost.title}》`
          : `Imported Markdown article “${newPost.title}”.`,
    });
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      handleImportJson(text);
    } else {
      handleImportMarkdown(text);
    }
    event.target.value = '';
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--halo-text)' }}>
            {t.exportTitle}
          </h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--halo-muted)' }}>
            {t.exportSubtitle}
          </p>
        </div>

        {/* 1-Click Export Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <div
            className="flex flex-col justify-between rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--halo-surface)',
              borderColor: 'var(--halo-border)',
            }}
          >
            <div>
              <Globe className="mb-2.5 h-5 w-5" style={{ color: 'var(--halo-accent)' }} />
              <h3 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
                Static HTML Site
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--halo-muted)' }}>
                {locale === 'zh'
                  ? `使用当前主题（${workspace.settings.activeTheme}）生成单文件独立博客网站。`
                  : `Single-file standalone blog site styled with active theme (${workspace.settings.activeTheme}).`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportHtml}
              className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--halo-accent)' }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.exportHtmlBtn}</span>
            </button>
          </div>

          <div
            className="flex flex-col justify-between rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--halo-surface)',
              borderColor: 'var(--halo-border)',
            }}
          >
            <div>
              <FileCode2 className="mb-2.5 h-5 w-5" style={{ color: 'var(--halo-indigo)' }} />
              <h3 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
                Markdown Bundle
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--halo-muted)' }}>
                {locale === 'zh'
                  ? '包含完整 YAML Frontmatter 的全部文章、瞬间与静态页面纯文本合集。'
                  : 'Portable YAML frontmatter archive of all posts, moments, and static pages.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
              style={{
                borderColor: 'var(--halo-border-strong)',
                color: 'var(--halo-text)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.exportMdBtn}</span>
            </button>
          </div>

          <div
            className="flex flex-col justify-between rounded-2xl border p-4"
            style={{
              backgroundColor: 'var(--halo-surface)',
              borderColor: 'var(--halo-border)',
            }}
          >
            <div>
              <FileJson className="mb-2.5 h-5 w-5" style={{ color: 'var(--halo-emerald)' }} />
              <h3 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
                Halo JSON Archive
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--halo-muted)' }}>
                {locale === 'zh'
                  ? '完整保存文章、瞬间、菜单、分类与主题配置，随时无损还原。'
                  : 'Complete JSON backup of posts, moments, pages, menus, taxonomy, and theme settings.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportJson}
              className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
              style={{
                borderColor: 'var(--halo-border-strong)',
                color: 'var(--halo-text)',
              }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.exportJsonBtn}</span>
            </button>
          </div>
        </div>

        {/* Import Section */}
        <section
          className="space-y-3 rounded-2xl border p-5"
          style={{
            backgroundColor: 'var(--halo-surface)',
            borderColor: 'var(--halo-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
              {t.importTitle}
            </h3>
            <label
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium"
              style={{
                borderColor: 'var(--halo-border-strong)',
                color: 'var(--halo-text-secondary)',
              }}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{locale === 'zh' ? '选择 .json / .md 文件' : 'Upload .json / .md'}</span>
              <input
                type="file"
                accept=".json,.md,.markdown"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={6}
            aria-label="Import Payload"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={t.importPlaceholder}
            className="w-full resize-y rounded-xl border p-3 font-mono text-xs outline-none"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
              color: 'var(--halo-text)',
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleImportJson()}
                className="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--halo-accent)' }}
              >
                {t.importJsonBtn}
              </button>
              <button
                type="button"
                onClick={() => handleImportMarkdown()}
                className="cursor-pointer rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  borderColor: 'var(--halo-border-strong)',
                  color: 'var(--halo-text)',
                }}
              >
                {t.importMdBtn}
              </button>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                style={{ color: 'var(--halo-rose)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.resetGardenBtn}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span style={{ color: 'var(--halo-rose)' }}>
                  {locale === 'zh' ? '确认重置为初始示例？' : 'Reset to starter garden?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetWorkspace();
                    setConfirmReset(false);
                    setFeedback({
                      kind: 'ok',
                      text:
                        locale === 'zh' ? '已恢复初始示例花园' : 'Restored starter digital garden.',
                    });
                  }}
                  className="cursor-pointer rounded bg-rose-600 px-2.5 py-1 font-semibold text-white"
                >
                  {locale === 'zh' ? '确认' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="cursor-pointer rounded border px-2 py-1"
                  style={{ borderColor: 'var(--halo-border)' }}
                >
                  {locale === 'zh' ? '取消' : 'Cancel'}
                </button>
              </div>
            )}
          </div>

          {feedback && (
            <div
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor:
                  feedback.kind === 'ok' ? 'var(--halo-emerald-soft)' : 'var(--halo-rose-soft)',
                color: feedback.kind === 'ok' ? 'var(--halo-emerald)' : 'var(--halo-rose)',
              }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
