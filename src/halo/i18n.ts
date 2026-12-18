import type { AppLocale, MomentMood, PostStatus, SiteThemeId } from './types';

export interface HaloTranslations {
  readonly navPosts: string;
  readonly navMoments: string;
  readonly navPages: string;
  readonly navPreview: string;
  readonly navExport: string;
  readonly aiStudioBtn: string;
  readonly newPost: string;
  readonly searchPosts: string;
  readonly allStatuses: string;
  readonly statusLabels: Record<PostStatus, string>;
  readonly pinned: string;
  readonly wordsUnit: string;
  readonly minRead: (min: number) => string;
  readonly writeTab: string;
  readonly splitTab: string;
  readonly previewTab: string;
  readonly frontmatterTitle: string;
  readonly slugLabel: string;
  readonly autoSlug: string;
  readonly statusLabel: string;
  readonly pinnedLabel: string;
  readonly coverGradientLabel: string;
  readonly coverUrlLabel: string;
  readonly categoriesLabel: string;
  readonly tagsLabel: string;
  readonly addTagPlaceholder: string;
  readonly excerptLabel: string;
  readonly exportPostMd: string;
  readonly duplicatePost: string;
  readonly deletePost: string;
  readonly momentsTitle: string;
  readonly momentsSubtitle: string;
  readonly momentPlaceholder: string;
  readonly publishMoment: string;
  readonly expandToArticle: string;
  readonly moodLabels: Record<MomentMood, string>;
  readonly pagesTitle: string;
  readonly menusTitle: string;
  readonly addPage: string;
  readonly addMenuItem: string;
  readonly previewTitle: string;
  readonly previewSubtitle: string;
  readonly themeNames: Record<SiteThemeId, { readonly name: string; readonly desc: string }>;
  readonly exportTitle: string;
  readonly exportSubtitle: string;
  readonly exportHtmlBtn: string;
  readonly exportMdBtn: string;
  readonly exportJsonBtn: string;
  readonly importTitle: string;
  readonly importPlaceholder: string;
  readonly importJsonBtn: string;
  readonly importMdBtn: string;
  readonly resetGardenBtn: string;
  readonly aiDrawerTitle: string;
  readonly aiDrawerSubtitle: string;
  readonly aiTabDraft: string;
  readonly aiTabExpand: string;
  readonly aiSampleBtn: string;
  readonly aiPromptPlaceholder: string;
  readonly aiExpandPlaceholder: string;
  readonly aiGenerateBtn: string;
  readonly aiStopBtn: string;
  readonly aiSaveBtn: string;
  readonly aiSelectMoment: string;
  readonly statsPublished: string;
  readonly statsDrafts: string;
  readonly statsMoments: string;
}

export const HALO_I18N: Record<AppLocale, HaloTranslations> = {
  zh: {
    navPosts: '文章工作室',
    navMoments: '瞬间动态',
    navPages: '页面与菜单',
    navPreview: '主题与预览',
    navExport: '导出与备份',
    aiStudioBtn: 'AI 写作台',
    newPost: '新建文章',
    searchPosts: '搜索标题、标签或正文…',
    allStatuses: '全部状态',
    statusLabels: {
      draft: '草稿',
      published: '已发布',
      archived: '已归档',
    },
    pinned: '置顶',
    wordsUnit: '字',
    minRead: (min) => `约 ${min} 分钟阅读`,
    writeTab: '编辑',
    splitTab: '双栏',
    previewTab: '预览',
    frontmatterTitle: '文章元数据与 SEO',
    slugLabel: 'URL Slug',
    autoSlug: '自动生成',
    statusLabel: '发布状态',
    pinnedLabel: '置顶到首页',
    coverGradientLabel: '封面渐变',
    coverUrlLabel: '封面图片链接（可选）',
    categoriesLabel: '分类',
    tagsLabel: '标签',
    addTagPlaceholder: '输入标签后按回车…',
    excerptLabel: '摘要 / SEO 描述',
    exportPostMd: '导出 .md',
    duplicatePost: '复制',
    deletePost: '删除',
    momentsTitle: '瞬间 · Moments',
    momentsSubtitle: '轻量化微动态时间线，记录随时闪现的灵感、代码与阅读笔记',
    momentPlaceholder: '记录此刻的想法、读书摘录或开发进展… 支持 #标签',
    publishMoment: '发布瞬间',
    expandToArticle: 'AI 扩写成长文',
    moodLabels: {
      inspired: '灵感',
      shipping: '发布',
      reading: '阅读',
      coffee: '咖啡',
      note: '随记',
    },
    pagesTitle: '静态页面',
    menusTitle: '站点导航菜单',
    addPage: '新建页面',
    addMenuItem: '新增菜单项',
    previewTitle: '主题与实时站点预览',
    previewSubtitle: '在三套内置视觉主题之间即时切换，预览文章、瞬间与静态页面效果',
    themeNames: {
      'earth-classic': {
        name: 'Earth Classic',
        desc: '经典蓝灰网格与舒适长文阅读排版',
      },
      'sakura-editorial': {
        name: 'Sakura Editorial',
        desc: '温柔樱粉杂志留白与衬线编辑质感',
      },
      'terminal-mono': {
        name: 'Terminal Mono',
        desc: '高对比暗色终端与等宽极客花园',
      },
    },
    exportTitle: '导出与备份',
    exportSubtitle: '一键导出独立静态 HTML 站点、Markdown Frontmatter 合集或 Halo JSON 完整备份',
    exportHtmlBtn: '导出静态 HTML 站点',
    exportMdBtn: '导出 Markdown 合集',
    exportJsonBtn: '导出 Halo JSON 备份',
    importTitle: '导入 Halo JSON 或 Markdown 文章',
    importPlaceholder: '粘贴 Halo JSON 备份内容，或带 YAML Frontmatter 的 Markdown 正文…',
    importJsonBtn: '导入 Halo JSON',
    importMdBtn: '导入为新文章 (.md)',
    resetGardenBtn: '恢复初始示例花园',
    aiDrawerTitle: 'AI 写作与 SEO 工作室',
    aiDrawerSubtitle: '按需生成完整博客文章（含 SEO Slug、摘要、分类标签）或将瞬间扩写为长文',
    aiTabDraft: '起草完整文章',
    aiTabExpand: '瞬间扩写成长文',
    aiSampleBtn: '填入示例主题',
    aiPromptPlaceholder: '描述你想写的博客主题、目标读者与核心观点…',
    aiExpandPlaceholder: '补充扩写角度、语言（中文/英文）或希望包含的代码示例（可选）…',
    aiGenerateBtn: '开始生成',
    aiStopBtn: '停止生成',
    aiSaveBtn: '保存并打开文章',
    aiSelectMoment: '选择要扩写的瞬间',
    statsPublished: '已发布',
    statsDrafts: '草稿',
    statsMoments: '瞬间',
  },
  en: {
    navPosts: 'Posts Studio',
    navMoments: 'Moments',
    navPages: 'Pages & Menus',
    navPreview: 'Themes & Preview',
    navExport: 'Export & Backup',
    aiStudioBtn: 'AI Studio',
    newPost: 'New Post',
    searchPosts: 'Search titles, tags, or content…',
    allStatuses: 'All',
    statusLabels: {
      draft: 'Draft',
      published: 'Published',
      archived: 'Archived',
    },
    pinned: 'Pinned',
    wordsUnit: 'words',
    minRead: (min) => `${min} min read`,
    writeTab: 'Write',
    splitTab: 'Split',
    previewTab: 'Preview',
    frontmatterTitle: 'Frontmatter & SEO',
    slugLabel: 'URL Slug',
    autoSlug: 'Auto',
    statusLabel: 'Status',
    pinnedLabel: 'Pin to top of garden',
    coverGradientLabel: 'Cover Gradient',
    coverUrlLabel: 'Cover Image URL (optional)',
    categoriesLabel: 'Categories',
    tagsLabel: 'Tags',
    addTagPlaceholder: 'Add tag and press Enter…',
    excerptLabel: 'Excerpt / SEO Description',
    exportPostMd: 'Export .md',
    duplicatePost: 'Duplicate',
    deletePost: 'Delete',
    momentsTitle: 'Moments · Microblog Feed',
    momentsSubtitle: 'Lightweight timeline for quick notes, shipping updates, code snippets, and reading sparks',
    momentPlaceholder: 'Capture a quick thought, snippet, or reading spark… supports #tags',
    publishMoment: 'Post Moment',
    expandToArticle: 'Expand with AI',
    moodLabels: {
      inspired: 'Inspired',
      shipping: 'Shipping',
      reading: 'Reading',
      coffee: 'Coffee',
      note: 'Note',
    },
    pagesTitle: 'Static Pages',
    menusTitle: 'Navigation Menu Tree',
    addPage: 'New Page',
    addMenuItem: 'Add Menu Link',
    previewTitle: 'Themes & Live Site Preview',
    previewSubtitle: 'Switch between 3 built-in visual themes and browse your rendered blog, moments, and pages',
    themeNames: {
      'earth-classic': {
        name: 'Earth Classic',
        desc: 'Halo signature crisp blue-slate grid and balanced longform cadence',
      },
      'sakura-editorial': {
        name: 'Sakura Editorial',
        desc: 'Soft blossom editorial banner with serif headings and airy magazine cards',
      },
      'terminal-mono': {
        name: 'Terminal Mono',
        desc: 'High-contrast dark developer garden with monospace prompt chrome',
      },
    },
    exportTitle: 'Export & Portability',
    exportSubtitle: '1-click Static HTML site export, Markdown frontmatter bundle, or full Halo JSON backup & restore',
    exportHtmlBtn: 'Export Static HTML Site',
    exportMdBtn: 'Export Markdown Bundle',
    exportJsonBtn: 'Export Halo JSON Backup',
    importTitle: 'Import Halo JSON or Markdown Article',
    importPlaceholder: 'Paste a Halo JSON backup or a Markdown document with YAML frontmatter…',
    importJsonBtn: 'Import Halo JSON',
    importMdBtn: 'Import as Post (.md)',
    resetGardenBtn: 'Reset Starter Garden',
    aiDrawerTitle: 'AI Writing & SEO Studio',
    aiDrawerSubtitle: 'Draft complete blog posts with SEO metadata or expand any Halo Moment into a longform article',
    aiTabDraft: 'Draft Full Post',
    aiTabExpand: 'Expand Moment',
    aiSampleBtn: 'Load Sample Brief',
    aiPromptPlaceholder: 'Describe your article topic, target audience, and key takeaways…',
    aiExpandPlaceholder: 'Optional angle, preferred language, or code examples to include…',
    aiGenerateBtn: 'Generate Draft',
    aiStopBtn: 'Stop',
    aiSaveBtn: 'Save & Open Post',
    aiSelectMoment: 'Choose a Moment to expand',
    statsPublished: 'Published',
    statsDrafts: 'Drafts',
    statsMoments: 'Moments',
  },
};
