import {
  AlertCircle,
  BookOpenText,
  FilePlus2,
  MessageSquareHeart,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HALO_I18N } from '@/halo/i18n';
import { computeReadingMetrics, renderMarkdownToHtml } from '@/halo/markdown';
import type { AppLocale, HaloWorkspace } from '@/halo/types';
import {
  HALO_AI_MAX_TOKENS,
  SLOT_CONTENT_STUDIO,
  streamContentStudioTurn,
  type RequireRuntimeFn,
} from '@/nimi/runtime';
import {
  buildDraftPostMessages,
  buildExpandMomentMessages,
  parseGeneratedArticle,
  SAMPLE_DRAFT_PROMPTS,
  SAMPLE_EXPAND_PROMPTS,
  type GeneratedArticleDraft,
  type HaloStudioMode,
} from '@/nimi/studio';

export interface AiContentStudioDrawerProps {
  readonly open: boolean;
  readonly initialMode?: HaloStudioMode;
  readonly initialMomentId?: string | null;
  readonly workspace: HaloWorkspace;
  readonly locale: AppLocale;
  readonly onClose: () => void;
  readonly onSaveGeneratedDraft: (draft: GeneratedArticleDraft) => void;
  readonly registerAbortHandler?: (abort: () => void) => () => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export function AiContentStudioDrawer({
  open,
  initialMode = 'draft-post',
  initialMomentId = null,
  workspace,
  locale,
  onClose,
  onSaveGeneratedDraft,
  registerAbortHandler,
  requireRuntimeFn,
}: AiContentStudioDrawerProps) {
  const t = HALO_I18N[locale];
  const [mode, setMode] = useState<HaloStudioMode>(initialMode);
  const [selectedMomentId, setSelectedMomentId] = useState<string>(
    initialMomentId ?? workspace.moments[0]?.id ?? '',
  );
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [streamedRaw, setStreamedRaw] = useState('');
  const [generatedDraft, setGeneratedDraft] = useState<GeneratedArticleDraft | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  useEffect(() => {
    if (!registerAbortHandler) return;
    return registerAbortHandler(() => {
      stopGeneration();
      setBusy(false);
    });
  }, [registerAbortHandler]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    if (initialMomentId) {
      setSelectedMomentId(initialMomentId);
    } else if (!selectedMomentId && workspace.moments[0]) {
      setSelectedMomentId(workspace.moments[0].id);
    }
    setErrorMessage('');
  }, [open, initialMode, initialMomentId, workspace.moments]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
      stopGeneration();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const selectedMoment = useMemo(
    () => workspace.moments.find((m) => m.id === selectedMomentId) ?? workspace.moments[0] ?? null,
    [workspace.moments, selectedMomentId],
  );

  const draftMetrics = useMemo(
    () => (generatedDraft ? computeReadingMetrics(generatedDraft.content) : null),
    [generatedDraft],
  );

  const draftHtml = useMemo(
    () => (generatedDraft ? renderMarkdownToHtml(generatedDraft.content) : ''),
    [generatedDraft],
  );

  if (!open) return null;

  const handleLoadSample = () => {
    setErrorMessage('');
    if (mode === 'expand-moment') {
      setPrompt(SAMPLE_EXPAND_PROMPTS[locale]);
    } else {
      setPrompt(SAMPLE_DRAFT_PROMPTS[locale]);
    }
  };

  const handleGenerate = async () => {
    if (mode === 'draft-post' && !prompt.trim()) {
      setErrorMessage(
        locale === 'zh'
          ? '请先输入博客主题或点击「填入示例主题」。'
          : 'Please enter an article brief or click Load Sample Brief first.',
      );
      return;
    }

    if (mode === 'expand-moment' && !selectedMoment) {
      setErrorMessage(
        locale === 'zh'
          ? '当前没有可扩写的瞬间动态，请先在「瞬间动态」中发布一条。'
          : 'No Moment is available to expand. Post a Moment first.',
      );
      return;
    }

    stopGeneration();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setErrorMessage('');
    setStreamedRaw('');
    setGeneratedDraft(null);

    const messages =
      mode === 'expand-moment' && selectedMoment
        ? buildExpandMomentMessages(selectedMoment, prompt, workspace)
        : buildDraftPostMessages(prompt, workspace);

    const outcome = await streamContentStudioTurn({
      feature: 'AI Content Studio',
      messages,
      maxTokens: HALO_AI_MAX_TOKENS,
      signal: controller.signal,
      onDelta: (_chunk, accumulated) => setStreamedRaw(accumulated),
      requireRuntimeFn,
    });

    setBusy(false);
    abortRef.current = null;

    if (outcome.status === 'connection-required' || outcome.status === 'canceled') {
      // Nimi Center handles connection / slot setup guidance cleanly.
      return;
    }

    if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
      return;
    }

    const parsed = parseGeneratedArticle(outcome.text, workspace);
    if (!parsed.valid || !parsed.draft) {
      setErrorMessage(
        parsed.errorSummary ??
          'Unable to parse structured blog draft from AI response. Please retry.',
      );
      return;
    }

    setGeneratedDraft(parsed.draft);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={t.aiDrawerTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopGeneration();
          onClose();
        }
      }}
    >
      <div
        data-testid="halo-ai-drawer"
        className="flex h-full w-full max-w-xl flex-col border-l shadow-2xl"
        style={{
          backgroundColor: 'var(--halo-surface)',
          borderColor: 'var(--halo-border)',
        }}
      >
        {/* Header with exclusive <nimi-model-pill> mount */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--halo-border)' }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--halo-indigo)' }} />
              <h2 className="text-sm font-bold" style={{ color: 'var(--halo-text)' }}>
                {t.aiDrawerTitle}
              </h2>
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--halo-muted)' }}>
              {t.aiDrawerSubtitle}
            </p>
            <div className="mt-2.5">
              <nimi-model-pill slot-id={SLOT_CONTENT_STUDIO}></nimi-model-pill>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close AI Content Studio"
            onClick={() => {
              stopGeneration();
              onClose();
            }}
            className="cursor-pointer rounded-lg p-1.5"
            style={{ color: 'var(--halo-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div
          className="flex gap-2 border-b px-5 py-2.5"
          style={{
            borderColor: 'var(--halo-border)',
            backgroundColor: 'var(--halo-surface-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('draft-post');
              setErrorMessage('');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
            style={{
              backgroundColor:
                mode === 'draft-post' ? 'var(--halo-surface)' : 'transparent',
              color: mode === 'draft-post' ? 'var(--halo-accent)' : 'var(--halo-muted)',
            }}
          >
            <BookOpenText className="h-3.5 w-3.5" />
            <span>{t.aiTabDraft}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('expand-moment');
              setErrorMessage('');
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
            style={{
              backgroundColor:
                mode === 'expand-moment' ? 'var(--halo-surface)' : 'transparent',
              color: mode === 'expand-moment' ? 'var(--halo-accent)' : 'var(--halo-muted)',
            }}
          >
            <MessageSquareHeart className="h-3.5 w-3.5" />
            <span>{t.aiTabExpand}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {mode === 'expand-moment' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold" style={{ color: 'var(--halo-text-secondary)' }}>
                {t.aiSelectMoment}
              </label>
              <select
                aria-label={t.aiSelectMoment}
                value={selectedMoment?.id ?? ''}
                onChange={(e) => setSelectedMomentId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface-subtle)',
                  color: 'var(--halo-text)',
                }}
              >
                {workspace.moments.map((m) => (
                  <option key={m.id} value={m.id}>
                    [{m.createdAt.slice(0, 10)}] {m.content.slice(0, 72)}
                  </option>
                ))}
              </select>
              {selectedMoment && (
                <div
                  className="rounded-xl border p-3 text-xs leading-relaxed"
                  style={{
                    borderColor: 'var(--halo-border)',
                    backgroundColor: 'var(--halo-bg)',
                    color: 'var(--halo-text-secondary)',
                  }}
                >
                  {selectedMoment.content}
                </div>
              )}
            </div>
          )}

          {/* Prompt Input + Sample Button */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold" style={{ color: 'var(--halo-text-secondary)' }}>
                {mode === 'expand-moment'
                  ? locale === 'zh'
                    ? '扩写说明（可选）'
                    : 'Expansion Guidance (optional)'
                  : locale === 'zh'
                    ? '文章主题与写作要求'
                    : 'Article Brief & SEO Focus'}
              </label>
              <button
                type="button"
                data-testid="halo-ai-sample-btn"
                onClick={handleLoadSample}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--halo-accent-soft)',
                  color: 'var(--halo-accent)',
                }}
              >
                <Wand2 className="h-3 w-3" />
                <span>{t.aiSampleBtn}</span>
              </button>
            </div>

            <textarea
              rows={4}
              data-testid="halo-ai-input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'expand-moment' ? t.aiExpandPlaceholder : t.aiPromptPlaceholder
              }
              className="w-full resize-none rounded-xl border p-3 text-xs leading-relaxed outline-none focus:ring-2"
              style={{
                borderColor: 'var(--halo-border-strong)',
                backgroundColor: 'var(--halo-surface-subtle)',
                color: 'var(--halo-text)',
              }}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px]" style={{ color: 'var(--halo-muted)' }}>
                {locale === 'zh'
                  ? `AI 生成草稿仅供编辑参考 · maxTokens ${HALO_AI_MAX_TOKENS}`
                  : `AI-generated draft for editorial review · maxTokens ${HALO_AI_MAX_TOKENS}`}
              </span>

              {busy ? (
                <button
                  type="button"
                  onClick={() => {
                    stopGeneration();
                    setBusy(false);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Square className="h-3 w-3" />
                  <span>{t.aiStopBtn}</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="halo-ai-generate-btn"
                  onClick={() => void handleGenerate()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold text-white"
                  style={{
                    background: 'linear-gradient(135deg, #1d4ed8 0%, #4f46e5 100%)',
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.aiGenerateBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div
              data-testid="halo-ai-error"
              role="alert"
              className="flex items-start gap-2 rounded-xl border p-3 text-xs"
              style={{
                borderColor: 'var(--halo-rose)',
                backgroundColor: 'var(--halo-rose-soft)',
                color: 'var(--halo-rose)',
              }}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Streaming Progress */}
          {busy && (
            <div
              className="rounded-xl border p-3"
              style={{
                borderColor: 'var(--halo-border)',
                backgroundColor: 'var(--halo-bg)',
              }}
            >
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--halo-accent)' }}>
                <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-current" />
                <span>
                  {locale === 'zh' ? '正在生成结构化文章草稿…' : 'Drafting structured article…'}
                </span>
              </div>
              {streamedRaw && (
                <pre
                  className="max-h-48 overflow-y-auto whitespace-pre-wrap font-mono text-[11px]"
                  style={{ color: 'var(--halo-muted)' }}
                >
                  {streamedRaw}
                </pre>
              )}
            </div>
          )}

          {/* Generated Structured Draft Preview */}
          {generatedDraft && (
            <div
              className="space-y-3 rounded-2xl border p-4"
              style={{
                borderColor: 'var(--halo-accent)',
                backgroundColor: 'var(--halo-bg)',
              }}
            >
              <div
                className="h-16 w-full rounded-xl"
                style={{ background: generatedDraft.coverGradient }}
              />
              <div>
                <h3 className="text-base font-bold" style={{ color: 'var(--halo-text)' }}>
                  {generatedDraft.title}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px]" style={{ color: 'var(--halo-muted)' }}>
                  <span>/{generatedDraft.slug}</span>
                  {draftMetrics && (
                    <span>
                      · {draftMetrics.wordCount} {t.wordsUnit} · {t.minRead(draftMetrics.readingMinutes)}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--halo-text-secondary)' }}>
                  {generatedDraft.excerpt}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {generatedDraft.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--halo-accent-soft)',
                      color: 'var(--halo-accent)',
                    }}
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              <div
                className="max-h-64 overflow-y-auto rounded-xl border p-3"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface)',
                }}
              >
                <div
                  className="halo-prose text-xs"
                  dangerouslySetInnerHTML={{ __html: draftHtml }}
                />
              </div>

              <button
                type="button"
                data-testid="halo-ai-save-btn"
                onClick={() => {
                  onSaveGeneratedDraft(generatedDraft);
                  setGeneratedDraft(null);
                  setStreamedRaw('');
                  onClose();
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--halo-emerald)' }}
              >
                <FilePlus2 className="h-4 w-4" />
                <span>{t.aiSaveBtn}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
