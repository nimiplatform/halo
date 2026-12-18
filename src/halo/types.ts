export type AppLocale = 'zh' | 'en';
export type SurfaceTheme = 'light' | 'dark';
export type SiteThemeId = 'earth-classic' | 'sakura-editorial' | 'terminal-mono';
export type PostStatus = 'draft' | 'published' | 'archived';
export type PageStatus = 'published' | 'draft';
export type PageTemplate = 'standard' | 'links' | 'now';
export type MomentMood = 'inspired' | 'shipping' | 'reading' | 'coffee' | 'note';
export type HaloNavSection = 'posts' | 'moments' | 'pages' | 'preview' | 'export';

export interface HaloPost {
  readonly id: string;
  readonly title: string;
  readonly slug: string;
  readonly excerpt: string;
  readonly content: string;
  readonly coverGradient: string;
  readonly coverImageUrl: string;
  readonly categoryIds: readonly string[];
  readonly tags: readonly string[];
  readonly pinned: boolean;
  readonly status: PostStatus;
  readonly author: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly publishedAt: string | null;
}

export interface MomentMedia {
  readonly id: string;
  readonly kind: 'image-card' | 'link' | 'code';
  readonly title: string;
  readonly subtitle?: string;
  readonly accent?: string;
  readonly snippet?: string;
}

export interface HaloMoment {
  readonly id: string;
  readonly content: string;
  readonly tags: readonly string[];
  readonly mood: MomentMood;
  readonly media: readonly MomentMedia[];
  readonly pinned: boolean;
  readonly likes: number;
  readonly createdAt: string;
}

export interface HaloPage {
  readonly id: string;
  readonly title: string;
  readonly slug: string;
  readonly template: PageTemplate;
  readonly content: string;
  readonly status: PageStatus;
  readonly showInMenu: boolean;
  readonly updatedAt: string;
}

export interface HaloMenuItem {
  readonly id: string;
  readonly label: string;
  readonly labelZh: string;
  readonly href: string;
  readonly target: '_self' | '_blank';
  readonly pageSlug?: string;
  readonly order: number;
}

export interface HaloCategory {
  readonly id: string;
  readonly name: string;
  readonly nameZh: string;
  readonly slug: string;
  readonly description: string;
  readonly color: string;
}

export interface HaloTag {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly color: string;
}

export interface SiteSettings {
  readonly siteTitle: string;
  readonly siteSubtitle: string;
  readonly siteUrl: string;
  readonly authorName: string;
  readonly authorBio: string;
  readonly activeTheme: SiteThemeId;
  readonly locale: AppLocale;
  readonly surfaceTheme: SurfaceTheme;
  readonly followSystemTheme: boolean;
}

export interface HaloWorkspace {
  readonly version: 1;
  readonly settings: SiteSettings;
  readonly posts: readonly HaloPost[];
  readonly moments: readonly HaloMoment[];
  readonly pages: readonly HaloPage[];
  readonly menus: readonly HaloMenuItem[];
  readonly categories: readonly HaloCategory[];
  readonly tags: readonly HaloTag[];
}

export interface ReadingMetrics {
  readonly wordCount: number;
  readonly cjkCount: number;
  readonly latinWordCount: number;
  readonly readingMinutes: number;
}

export const COVER_GRADIENTS: readonly {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}[] = [
  {
    id: 'halo-cobalt',
    label: 'Halo Cobalt',
    value: 'linear-gradient(135deg, #0050b5 0%, #0b87fd 55%, #38bdf8 100%)',
  },
  {
    id: 'slate-indigo',
    label: 'Slate Indigo',
    value: 'linear-gradient(135deg, #1e293b 0%, #3730a3 58%, #6366f1 100%)',
  },
  {
    id: 'sakura-dawn',
    label: 'Sakura Dawn',
    value: 'linear-gradient(135deg, #be185d 0%, #f43f5e 52%, #fda4af 100%)',
  },
  {
    id: 'forest-garden',
    label: 'Digital Garden',
    value: 'linear-gradient(135deg, #065f46 0%, #059669 55%, #34d399 100%)',
  },
  {
    id: 'amber-paper',
    label: 'Editorial Amber',
    value: 'linear-gradient(135deg, #92400e 0%, #d97706 55%, #fbbf24 100%)',
  },
  {
    id: 'terminal-noir',
    label: 'Terminal Noir',
    value: 'linear-gradient(135deg, #090d16 0%, #111827 55%, #10b981 100%)',
  },
];
