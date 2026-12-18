import {
  BookOpen,
  Code2,
  Coffee,
  Heart,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  Pin,
  Rocket,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { HALO_I18N } from '@/halo/i18n';
import {
  COVER_GRADIENTS,
  type AppLocale,
  type HaloMoment,
  type MomentMedia,
  type MomentMood,
} from '@/halo/types';

export interface MomentsViewProps {
  readonly moments: readonly HaloMoment[];
  readonly locale: AppLocale;
  readonly onCreateMoment: (moment: Omit<HaloMoment, 'id' | 'createdAt' | 'likes' | 'pinned'>) => void;
  readonly onTogglePinMoment: (momentId: string) => void;
  readonly onLikeMoment: (momentId: string) => void;
  readonly onDeleteMoment: (momentId: string) => void;
  readonly onExpandMomentWithAi: (momentId: string) => void;
}

const MOOD_ICONS: Record<MomentMood, typeof Lightbulb> = {
  inspired: Lightbulb,
  shipping: Rocket,
  reading: BookOpen,
  coffee: Coffee,
  note: StickyNote,
};

export function MomentsView({
  moments,
  locale,
  onCreateMoment,
  onTogglePinMoment,
  onLikeMoment,
  onDeleteMoment,
  onExpandMomentWithAi,
}: MomentsViewProps) {
  const t = HALO_I18N[locale];
  const [content, setContent] = useState('');
  const [mood, setMood] = useState<MomentMood>('inspired');
  const [tagInput, setTagInput] = useState('');
  const [attachmentKind, setAttachmentKind] = useState<'none' | 'image-card' | 'link' | 'code'>('none');
  const [attachmentTitle, setAttachmentTitle] = useState('');
  const [attachmentBody, setAttachmentBody] = useState('');
  const [filterTag, setFilterTag] = useState<string>('all');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const m of moments) {
      for (const tag of m.tags) set.add(tag);
    }
    return [...set];
  }, [moments]);

  const sortedMoments = useMemo(() => {
    return [...moments]
      .filter((m) => (filterTag === 'all' ? true : m.tags.includes(filterTag)))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
  }, [moments, filterTag]);

  const handlePublish = () => {
    const trimmed = content.trim();
    if (!trimmed) return;

    // Extract inline #tags plus explicit comma-separated tag input
    const inlineTags = [...trimmed.matchAll(/#([A-Za-z0-9_\u4e00-\u9fff-]{1,24})/g)].map(
      (m) => m[1]!,
    );
    const manualTags = tagInput
      .split(/[,，\s]+/)
      .map((s) => s.trim().replace(/^#+/, ''))
      .filter(Boolean);
    const mergedTags = Array.from(new Set([...manualTags, ...inlineTags])).slice(0, 6);

    const media: MomentMedia[] = [];
    if (attachmentKind !== 'none' && (attachmentTitle.trim() || attachmentBody.trim())) {
      media.push({
        id: `mm-${Date.now().toString(36)}`,
        kind: attachmentKind,
        title: attachmentTitle.trim() || (attachmentKind === 'code' ? 'snippet.ts' : 'Card'),
        ...(attachmentKind === 'code'
          ? { snippet: attachmentBody.trim() }
          : { subtitle: attachmentBody.trim() }),
        ...(attachmentKind === 'image-card'
          ? { accent: COVER_GRADIENTS[moments.length % COVER_GRADIENTS.length]!.value }
          : {}),
      });
    }

    onCreateMoment({
      content: trimmed,
      mood,
      tags: mergedTags.length > 0 ? mergedTags : ['Moment'],
      media,
    });

    setContent('');
    setTagInput('');
    setAttachmentKind('none');
    setAttachmentTitle('');
    setAttachmentBody('');
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--halo-text)' }}>
            {t.momentsTitle}
          </h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--halo-muted)' }}>
            {t.momentsSubtitle}
          </p>
        </div>

        {/* Quick Composer */}
        <section
          className="rounded-2xl border p-4 shadow-xs"
          style={{
            backgroundColor: 'var(--halo-surface)',
            borderColor: 'var(--halo-border)',
          }}
        >
          <textarea
            rows={3}
            aria-label="Moment Composer"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t.momentPlaceholder}
            className="w-full resize-none rounded-xl border p-3 text-sm outline-none focus:ring-2"
            style={{
              borderColor: 'var(--halo-border)',
              backgroundColor: 'var(--halo-surface-subtle)',
              color: 'var(--halo-text)',
            }}
          />

          {/* Moods & Attachment toggles */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(Object.keys(MOOD_ICONS) as MomentMood[]).map((mKey) => {
                const Icon = MOOD_ICONS[mKey];
                const active = mood === mKey;
                return (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => setMood(mKey)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--halo-accent-soft)'
                        : 'var(--halo-surface-subtle)',
                      color: active ? 'var(--halo-accent)' : 'var(--halo-muted)',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.moodLabels[mKey]}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'image-card', label: locale === 'zh' ? '视觉卡片' : 'Card', icon: ImageIcon },
                  { id: 'link', label: locale === 'zh' ? '链接' : 'Link', icon: Link2 },
                  { id: 'code', label: locale === 'zh' ? '代码' : 'Code', icon: Code2 },
                ] as const
              ).map((att) => {
                const Icon = att.icon;
                const active = attachmentKind === att.id;
                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => setAttachmentKind(active ? 'none' : att.id)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs"
                    style={{
                      borderColor: active ? 'var(--halo-accent)' : 'var(--halo-border)',
                      backgroundColor: active ? 'var(--halo-accent-soft)' : 'transparent',
                      color: active ? 'var(--halo-accent)' : 'var(--halo-muted)',
                    }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{att.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {attachmentKind !== 'none' && (
            <div
              className="mt-3 grid gap-2 rounded-xl border p-3 sm:grid-cols-2"
              style={{
                borderColor: 'var(--halo-border)',
                backgroundColor: 'var(--halo-surface-subtle)',
              }}
            >
              <input
                type="text"
                value={attachmentTitle}
                onChange={(e) => setAttachmentTitle(e.target.value)}
                placeholder={
                  attachmentKind === 'code'
                    ? 'filename.ts'
                    : locale === 'zh'
                      ? '附件标题'
                      : 'Attachment title'
                }
                className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface)',
                  color: 'var(--halo-text)',
                }}
              />
              <input
                type="text"
                value={attachmentBody}
                onChange={(e) => setAttachmentBody(e.target.value)}
                placeholder={
                  attachmentKind === 'code'
                    ? 'const garden = createHalo();'
                    : attachmentKind === 'link'
                      ? 'https://www.halo.run'
                      : locale === 'zh'
                        ? '副标题或说明'
                        : 'Subtitle or caption'
                }
                className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                style={{
                  borderColor: 'var(--halo-border)',
                  backgroundColor: 'var(--halo-surface)',
                  color: 'var(--halo-text)',
                }}
              />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder={locale === 'zh' ? '标签（逗号分隔，如 Halo, Reading）' : 'Tags (comma separated, e.g. Halo, Reading)'}
              className="min-w-[200px] flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none"
              style={{
                borderColor: 'var(--halo-border)',
                backgroundColor: 'var(--halo-surface-subtle)',
                color: 'var(--halo-text)',
              }}
            />
            <button
              type="button"
              data-testid="halo-publish-moment-btn"
              onClick={handlePublish}
              disabled={!content.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-45"
              style={{ backgroundColor: 'var(--halo-accent)' }}
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t.publishMoment}</span>
            </button>
          </div>
        </section>

        {/* Tag Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterTag('all')}
            className="cursor-pointer rounded-full px-3 py-1 text-xs font-medium"
            style={{
              backgroundColor:
                filterTag === 'all' ? 'var(--halo-accent)' : 'var(--halo-surface)',
              color: filterTag === 'all' ? '#ffffff' : 'var(--halo-text-secondary)',
            }}
          >
            {locale === 'zh' ? `全部 (${moments.length})` : `All (${moments.length})`}
          </button>
          {allTags.map((tag) => {
            const active = filterTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setFilterTag(tag)}
                className="cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium"
                style={{
                  borderColor: active ? 'var(--halo-accent)' : 'var(--halo-border)',
                  backgroundColor: active ? 'var(--halo-accent-soft)' : 'var(--halo-surface)',
                  color: active ? 'var(--halo-accent)' : 'var(--halo-text-secondary)',
                }}
              >
                #{tag}
              </button>
            );
          })}
        </div>

        {/* Moments Timeline */}
        <div className="space-y-3" data-testid="halo-moments-list">
          {sortedMoments.map((moment) => {
            const MoodIcon = MOOD_ICONS[moment.mood];
            return (
              <article
                key={moment.id}
                className="rounded-2xl border p-4 transition-colors"
                style={{
                  backgroundColor: 'var(--halo-surface)',
                  borderColor: moment.pinned ? 'var(--halo-accent)' : 'var(--halo-border)',
                }}
              >
                <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium"
                      style={{
                        backgroundColor: 'var(--halo-accent-soft)',
                        color: 'var(--halo-accent)',
                      }}
                    >
                      <MoodIcon className="h-3 w-3" />
                      {t.moodLabels[moment.mood]}
                    </span>
                    <span style={{ color: 'var(--halo-muted)' }}>
                      {moment.createdAt.slice(0, 10)}
                    </span>
                    {moment.pinned && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-amber-500">
                        <Pin className="h-3 w-3" /> {t.pinned}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onExpandMomentWithAi(moment.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--halo-indigo-soft)',
                        color: 'var(--halo-indigo)',
                      }}
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>{t.expandToArticle}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePinMoment(moment.id)}
                      aria-label="Pin moment"
                      className="cursor-pointer rounded-lg p-1.5"
                      style={{ color: moment.pinned ? '#f59e0b' : 'var(--halo-muted)' }}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMoment(moment.id)}
                      aria-label="Delete moment"
                      className="cursor-pointer rounded-lg p-1.5"
                      style={{ color: 'var(--halo-rose)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--halo-text)' }}>
                  {moment.content}
                </p>

                {moment.media.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {moment.media.map((att) => {
                      if (att.kind === 'image-card') {
                        return (
                          <div
                            key={att.id}
                            className="rounded-xl p-4 text-white"
                            style={{
                              background: att.accent ?? COVER_GRADIENTS[0]!.value,
                            }}
                          >
                            <div className="text-sm font-bold">{att.title}</div>
                            {att.subtitle && (
                              <div className="mt-0.5 text-xs opacity-90">{att.subtitle}</div>
                            )}
                          </div>
                        );
                      }
                      if (att.kind === 'code') {
                        return (
                          <div
                            key={att.id}
                            className="overflow-hidden rounded-xl bg-slate-950 text-slate-100"
                          >
                            <div className="border-b border-slate-800 px-3 py-1 font-mono text-[11px] text-slate-400">
                              {att.title}
                            </div>
                            <pre className="m-0 overflow-x-auto p-3 font-mono text-xs">
                              <code>{att.snippet}</code>
                            </pre>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs"
                          style={{
                            borderColor: 'var(--halo-border)',
                            backgroundColor: 'var(--halo-surface-subtle)',
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--halo-accent)' }} />
                          <div className="min-w-0">
                            <div className="truncate font-semibold" style={{ color: 'var(--halo-text)' }}>
                              {att.title}
                            </div>
                            {att.subtitle && (
                              <div className="truncate text-[11px]" style={{ color: 'var(--halo-muted)' }}>
                                {att.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between">
                  <div className="flex flex-wrap gap-1.5">
                    {moment.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full px-2 py-0.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--halo-surface-subtle)',
                          color: 'var(--halo-text-secondary)',
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onLikeMoment(moment.id)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      borderColor: 'var(--halo-border)',
                      color: 'var(--halo-rose)',
                    }}
                  >
                    <Heart className="h-3 w-3" />
                    <span className="tabular-nums">{moment.likes}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
