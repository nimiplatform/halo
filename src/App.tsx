import { useCallback, useEffect, useRef, useState } from 'react';
import { AiContentStudioDrawer } from '@/components/AiContentStudioDrawer';
import { ExportImportView } from '@/components/ExportImportView';
import { MomentsView } from '@/components/MomentsView';
import { PagesMenusView } from '@/components/PagesMenusView';
import { PostsStudioView } from '@/components/PostsStudioView';
import { Sidebar } from '@/components/Sidebar';
import { ThemePreviewView } from '@/components/ThemePreviewView';
import { TopBar } from '@/components/TopBar';
import { slugify } from '@/halo/markdown';
import { loadHaloWorkspace, resetHaloWorkspace, saveHaloWorkspace } from '@/halo/storage';
import {
  COVER_GRADIENTS,
  type HaloMenuItem,
  type HaloMoment,
  type HaloNavSection,
  type HaloPage,
  type HaloPost,
  type HaloWorkspace,
  type SiteThemeId,
  type SurfaceTheme,
} from '@/halo/types';
import {
  attachHaloArticlesIntegrationProvider,
  buildDraftPostForIntegration,
} from '@/nimi/articles-provider';
import { attachPassiveNimiLifecycle, type RequireRuntimeFn } from '@/nimi/runtime';
import {
  createPostFromGeneratedDraft,
  type GeneratedArticleDraft,
  type HaloStudioMode,
} from '@/nimi/studio';

export interface AppProps {
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

function detectSystemSurface(): SurfaceTheme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function App({ requireRuntimeFn }: AppProps = {}) {
  const [workspace, setWorkspace] = useState<HaloWorkspace>(() => loadHaloWorkspace());
  const [activeSection, setActiveSection] = useState<HaloNavSection>('posts');
  const [activePostId, setActivePostId] = useState<string | null>(
    () => workspace.posts[0]?.id ?? null,
  );
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiInitialMode, setAiInitialMode] = useState<HaloStudioMode>('draft-post');
  const [aiInitialMomentId, setAiInitialMomentId] = useState<string | null>(null);
  const [systemSurface, setSystemSurface] = useState<SurfaceTheme>(() => detectSystemSurface());

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  const aiAbortHandlersRef = useRef<Set<() => void>>(new Set());

  const registerAiAbortHandler = useCallback((abort: () => void) => {
    aiAbortHandlersRef.current.add(abort);
    return () => {
      aiAbortHandlersRef.current.delete(abort);
    };
  }, []);

  // Persist workspace to localStorage on every change
  useEffect(() => {
    saveHaloWorkspace(workspace);
  }, [workspace]);

  // Listen to OS color scheme changes for `surface_tone: auto`
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemSurface(event.matches ? 'dark' : 'light');
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  const effectiveSurface: SurfaceTheme = workspace.settings.followSystemTheme
    ? systemSurface
    : workspace.settings.surfaceTheme;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = effectiveSurface;
      document.documentElement.lang = workspace.settings.locale === 'zh' ? 'zh-CN' : 'en';
    }
  }, [effectiveSurface, workspace.settings.locale]);

  // Passive Nimi lifecycle observer: never prompts on load; retains all local content on disconnect.
  useEffect(() => {
    return attachPassiveNimiLifecycle({
      onAbortInFlightWork: () => {
        for (const abort of aiAbortHandlersRef.current) {
          abort();
        }
      },
    });
  }, []);

  // Passive cross-app integration provider (`io.github.nimiplatform.halo.articles.v1`)
  useEffect(() => {
    return attachHaloArticlesIntegrationProvider({
      store: {
        readWorkspace: () => workspaceRef.current,
        createDraft: (input) => {
          const created = buildDraftPostForIntegration(workspaceRef.current, input);
          workspaceRef.current = created.workspace;
          saveHaloWorkspace(created.workspace);
          setWorkspace(created.workspace);
          return created;
        },
      },
    });
  }, []);

  // ---- Post Handlers ----
  const handleCreateNewPost = () => {
    const now = new Date().toISOString();
    const isZh = workspace.settings.locale === 'zh';
    const title = isZh ? '未命名新文章' : 'Untitled Halo Article';
    const newPost: HaloPost = {
      id: `post-${Date.now().toString(36)}`,
      title,
      slug: `post-${Date.now().toString(36)}`,
      excerpt: '',
      content: isZh
        ? '## 开始写作\n\n在这里记录你的想法、技术笔记或数字花园条目。\n'
        : '## Start Writing\n\nCapture your thoughts, technical notes, or evergreen ideas here.\n',
      coverGradient: COVER_GRADIENTS[workspace.posts.length % COVER_GRADIENTS.length]!.value,
      coverImageUrl: '',
      categoryIds: workspace.categories[0] ? [workspace.categories[0].id] : [],
      tags: ['Halo'],
      pinned: false,
      status: 'draft',
      author: workspace.settings.authorName,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };

    setWorkspace((prev) => ({
      ...prev,
      posts: [newPost, ...prev.posts],
    }));
    setActivePostId(newPost.id);
    setActiveSection('posts');
  };

  const handleUpdatePost = (postId: string, patch: Partial<HaloPost>) => {
    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      posts: prev.posts.map((post) =>
        post.id === postId ? { ...post, ...patch, updatedAt: now } : post,
      ),
    }));
  };

  const handleDuplicatePost = (postId: string) => {
    const src = workspace.posts.find((p) => p.id === postId);
    if (!src) return;
    const now = new Date().toISOString();
    const copy: HaloPost = {
      ...src,
      id: `post-${Date.now().toString(36)}`,
      title: `${src.title} (Copy)`,
      slug: `${src.slug}-copy-${Date.now().toString(36).slice(-3)}`,
      status: 'draft',
      pinned: false,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      posts: [copy, ...prev.posts],
    }));
    setActivePostId(copy.id);
  };

  const handleDeletePost = (postId: string) => {
    setWorkspace((prev) => {
      const remaining = prev.posts.filter((p) => p.id !== postId);
      if (activePostId === postId) {
        setActivePostId(remaining[0]?.id ?? null);
      }
      return { ...prev, posts: remaining };
    });
  };

  const handleSaveGeneratedDraft = (draft: GeneratedArticleDraft) => {
    const post = createPostFromGeneratedDraft(draft, workspaceRef.current);
    setWorkspace((prev) => ({
      ...prev,
      posts: [post, ...prev.posts],
    }));
    setActivePostId(post.id);
    setActiveSection('posts');
  };

  // ---- Moment Handlers ----
  const handleCreateMoment = (
    moment: Omit<HaloMoment, 'id' | 'createdAt' | 'likes' | 'pinned'>,
  ) => {
    const created: HaloMoment = {
      ...moment,
      id: `moment-${Date.now().toString(36)}`,
      pinned: false,
      likes: 0,
      createdAt: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      moments: [created, ...prev.moments],
    }));
  };

  const handleTogglePinMoment = (momentId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      moments: prev.moments.map((m) =>
        m.id === momentId ? { ...m, pinned: !m.pinned } : m,
      ),
    }));
  };

  const handleLikeMoment = (momentId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      moments: prev.moments.map((m) =>
        m.id === momentId ? { ...m, likes: m.likes + 1 } : m,
      ),
    }));
  };

  const handleDeleteMoment = (momentId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      moments: prev.moments.filter((m) => m.id !== momentId),
    }));
  };

  const handleExpandMomentWithAi = (momentId: string) => {
    setAiInitialMode('expand-moment');
    setAiInitialMomentId(momentId);
    setAiDrawerOpen(true);
  };

  // ---- Page & Menu Handlers ----
  const handleCreatePage = () => {
    const now = new Date().toISOString();
    const num = workspace.pages.length + 1;
    const newPage: HaloPage = {
      id: `page-${Date.now().toString(36)}`,
      title: workspace.settings.locale === 'zh' ? `独立页面 ${num}` : `Static Page ${num}`,
      slug: `page-${num}`,
      template: 'standard',
      status: 'published',
      showInMenu: false,
      updatedAt: now,
      content: '## New Static Page\n\nAdd Markdown content for this standalone page.\n',
    };
    setWorkspace((prev) => ({
      ...prev,
      pages: [...prev.pages, newPage],
    }));
  };

  const handleUpdatePage = (pageId: string, patch: Partial<HaloPage>) => {
    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === pageId ? { ...p, ...patch, updatedAt: now } : p,
      ),
    }));
  };

  const handleDeletePage = (pageId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      pages: prev.pages.filter((p) => p.id !== pageId),
    }));
  };

  const handleAddMenuItem = (item: Omit<HaloMenuItem, 'id' | 'order'>) => {
    const newMenu: HaloMenuItem = {
      ...item,
      id: `menu-${Date.now().toString(36)}`,
      order: workspace.menus.length,
    };
    setWorkspace((prev) => ({
      ...prev,
      menus: [...prev.menus, newMenu],
    }));
  };

  const handleUpdateMenuItem = (menuId: string, patch: Partial<HaloMenuItem>) => {
    setWorkspace((prev) => ({
      ...prev,
      menus: prev.menus.map((m) => (m.id === menuId ? { ...m, ...patch } : m)),
    }));
  };

  const handleMoveMenuItem = (menuId: string, direction: 'up' | 'down') => {
    setWorkspace((prev) => {
      const sorted = [...prev.menus].sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((m) => m.id === menuId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= sorted.length) return prev;
      const tmp = sorted[idx]!;
      sorted[idx] = sorted[targetIdx]!;
      sorted[targetIdx] = tmp;
      return {
        ...prev,
        menus: sorted.map((m, order) => ({ ...m, order })),
      };
    });
  };

  const handleReorderMenuItems = (sourceId: string, targetId: string) => {
    setWorkspace((prev) => {
      const sorted = [...prev.menus].sort((a, b) => a.order - b.order);
      const fromIdx = sorted.findIndex((m) => m.id === sourceId);
      const toIdx = sorted.findIndex((m) => m.id === targetId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const [moved] = sorted.splice(fromIdx, 1);
      sorted.splice(toIdx, 0, moved!);
      return {
        ...prev,
        menus: sorted.map((m, order) => ({ ...m, order })),
      };
    });
  };

  const handleDeleteMenuItem = (menuId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      menus: prev.menus
        .filter((m) => m.id !== menuId)
        .sort((a, b) => a.order - b.order)
        .map((m, order) => ({ ...m, order })),
    }));
  };

  // ---- Settings / Theme / Import Handlers ----
  const handleToggleLocale = () => {
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        locale: prev.settings.locale === 'zh' ? 'en' : 'zh',
      },
    }));
  };

  const handleToggleSurfaceTheme = () => {
    const nextSurface: SurfaceTheme = effectiveSurface === 'dark' ? 'light' : 'dark';
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        surfaceTheme: nextSurface,
        followSystemTheme: false,
      },
    }));
  };

  const handleSelectSiteTheme = (theme: SiteThemeId) => {
    setWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, activeTheme: theme },
    }));
  };

  const handleUpdateSiteMeta = (patch: { siteTitle?: string; siteSubtitle?: string }) => {
    setWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleReplaceWorkspace = (next: HaloWorkspace) => {
    setWorkspace(next);
    setActivePostId(next.posts[0]?.id ?? null);
  };

  const handleImportMarkdownPost = (post: HaloPost) => {
    const existingSlugs = new Set(workspace.posts.map((p) => p.slug));
    const uniqueSlug = existingSlugs.has(post.slug)
      ? `${slugify(post.slug)}-${Date.now().toString(36).slice(-3)}`
      : post.slug;
    const normalizedPost = { ...post, slug: uniqueSlug };
    setWorkspace((prev) => ({
      ...prev,
      posts: [normalizedPost, ...prev.posts],
    }));
    setActivePostId(normalizedPost.id);
    setActiveSection('posts');
  };

  const handleResetWorkspace = () => {
    const fresh = resetHaloWorkspace();
    setWorkspace(fresh);
    setActivePostId(fresh.posts[0]?.id ?? null);
  };

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ backgroundColor: 'var(--halo-bg)', color: 'var(--halo-text)' }}
    >
      <Sidebar
        activeSection={activeSection}
        workspace={workspace}
        locale={workspace.settings.locale}
        onSelectSection={setActiveSection}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          activeSection={activeSection}
          locale={workspace.settings.locale}
          surfaceTheme={effectiveSurface}
          onToggleLocale={handleToggleLocale}
          onToggleSurfaceTheme={handleToggleSurfaceTheme}
          onCreateNewPost={handleCreateNewPost}
          onOpenAiStudio={() => {
            setAiInitialMode('draft-post');
            setAiInitialMomentId(null);
            setAiDrawerOpen(true);
          }}
        />

        <main className="min-h-0 flex-1 overflow-hidden">
          {activeSection === 'posts' && (
            <PostsStudioView
              posts={workspace.posts}
              categories={workspace.categories}
              activePostId={activePostId}
              locale={workspace.settings.locale}
              onSelectPost={setActivePostId}
              onCreatePost={handleCreateNewPost}
              onUpdatePost={handleUpdatePost}
              onDuplicatePost={handleDuplicatePost}
              onDeletePost={handleDeletePost}
            />
          )}

          {activeSection === 'moments' && (
            <MomentsView
              moments={workspace.moments}
              locale={workspace.settings.locale}
              onCreateMoment={handleCreateMoment}
              onTogglePinMoment={handleTogglePinMoment}
              onLikeMoment={handleLikeMoment}
              onDeleteMoment={handleDeleteMoment}
              onExpandMomentWithAi={handleExpandMomentWithAi}
            />
          )}

          {activeSection === 'pages' && (
            <PagesMenusView
              pages={workspace.pages}
              menus={workspace.menus}
              locale={workspace.settings.locale}
              onCreatePage={handleCreatePage}
              onUpdatePage={handleUpdatePage}
              onDeletePage={handleDeletePage}
              onAddMenuItem={handleAddMenuItem}
              onUpdateMenuItem={handleUpdateMenuItem}
              onMoveMenuItem={handleMoveMenuItem}
              onReorderMenuItems={handleReorderMenuItems}
              onDeleteMenuItem={handleDeleteMenuItem}
            />
          )}

          {activeSection === 'preview' && (
            <ThemePreviewView
              workspace={workspace}
              locale={workspace.settings.locale}
              onSelectTheme={handleSelectSiteTheme}
              onUpdateSiteMeta={handleUpdateSiteMeta}
            />
          )}

          {activeSection === 'export' && (
            <ExportImportView
              workspace={workspace}
              locale={workspace.settings.locale}
              onReplaceWorkspace={handleReplaceWorkspace}
              onImportMarkdownPost={handleImportMarkdownPost}
              onResetWorkspace={handleResetWorkspace}
            />
          )}
        </main>
      </div>

      <AiContentStudioDrawer
        open={aiDrawerOpen}
        initialMode={aiInitialMode}
        initialMomentId={aiInitialMomentId}
        workspace={workspace}
        locale={workspace.settings.locale}
        onClose={() => setAiDrawerOpen(false)}
        onSaveGeneratedDraft={handleSaveGeneratedDraft}
        registerAbortHandler={registerAiAbortHandler}
        requireRuntimeFn={requireRuntimeFn}
      />
    </div>
  );
}

export default App;
