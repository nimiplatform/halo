# Halo — Nimi Adaptation

Local-first bilingual Chinese/English digital garden and headless blog CMS studio adapted from [halo-dev/halo](https://github.com/halo-dev/halo) (baseline commit `cd9655d`, GPL-3.0) for Nimi (`managed-web` + `web`).

## Features

- **Posts Studio**: Split Markdown editor with live rendered preview, formatting toolbar, frontmatter inspector (slug, cover gradient/image, categories, tags, excerpt, pinned toggle, `Draft | Published | Archived`), and CJK/English word count & reading time.
- **Moments (瞬间)**: Short-form microblog timeline with moods, tags, media/link/code attachments, likes, pinning, and 1-click handoff to AI article expansion.
- **Pages & Navigation Menus**: Static page editor (About, Links, Now, custom pages) and reorderable site navigation menu tree.
- **Theme & Live Site Preview**: Switch between **Earth Classic**, **Sakura Editorial**, and **Terminal Mono** with interactive desktop/tablet/mobile preview.
- **Portability**: 1-click Static HTML site export, Markdown frontmatter bundle export, and Halo JSON workspace export/import (plus single `.md` file import).
- **Non-Intrusive Nimi v2 Integration**:
  - Empty sibling `<nimi-shell app-id="io.github.nimiplatform.halo"></nimi-shell>` in `index.html`.
  - On-demand **AI Writing & SEO Studio** drawer using slot `content_studio` (`text.generate`, `maxTokens: 2800`).
  - Passive cross-app integration provider `io.github.nimiplatform.halo.articles.v1` exposing `articles.list` and `articles.create_draft`.

## Development

```bash
pnpm install
pnpm exec nimi-app sync
pnpm run dev:web        # http://127.0.0.1:4488
pnpm exec tsc --noEmit
pnpm test
pnpm run build
pnpm run build:web
pnpm exec nimi-app check --json
pnpm exec nimi-app pack --target desktop-universal --json
```

## License

Preserved under **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE](./LICENSE).
