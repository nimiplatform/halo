# Halo — Digital Garden & Headless Blog CMS Studio

Halo is a local-first bilingual Chinese and English digital garden and headless blog CMS studio inspired by Halo 2. Write and preview Markdown posts with rich frontmatter, publish short-form Moments, organize static pages and navigation menus, preview your site across three built-in visual themes, export standalone HTML/Markdown/JSON bundles, and invoke an optional **AI Writing & SEO Studio** on demand.

## First Steps

1. **Start publishing right away** — Halo opens with a preloaded bilingual digital garden containing 4 blog posts, 4 Moments, 3 static pages (About, Links, Now), 3 categories, and 6 tags. No sign-in, Java server, database, or Docker container is required to write, organize, preview, or export.
2. **Compose in Posts Studio** — Open any article or create a new post to edit Markdown with toolbar shortcuts, live rendered preview, accurate Chinese/English word count and reading time, and a frontmatter inspector for URL slug, cover gradient or image URL, categories, tags, excerpt, pinned flag, and publication status (**Draft**, **Published**, or **Archived**).
3. **Share quick thoughts in Moments** — Switch to **Moments** to post micro-updates with moods, hashtags, and lightweight link, image-card, or code snippet attachments, or send any Moment directly into the AI Studio to expand into a full blog article.
4. **Organize Pages & Navigation Menus** — Edit static pages (About, Links, Now, or custom pages) and reorder your site's top navigation menu tree.
5. **Preview themes and export anywhere** — Switch between **Earth Classic**, **Sakura Editorial**, and **Terminal Mono** inside **Theme & Live Preview**, inspect rendered posts, moments, and static pages at desktop, tablet, or mobile widths, and export a standalone Static HTML site, a Markdown frontmatter bundle, or a Halo JSON backup (with full JSON and Markdown import).

## Optional AI Writing & SEO Studio (Nimi Runtime)

Click **AI Studio** in the top toolbar whenever you want on-demand writing assistance powered by your connected Nimi PC (`content_studio` text generation slot):

- **Draft Full Blog Post** — Provide a topic brief (or load the built-in sample prompt) to draft a complete article with title, SEO slug, excerpt, categories, tags, and structured Markdown, then click **Save & Open Post** to add it to your catalog and open it in Posts Studio.
- **Expand Moment into Article** — Pick any existing Moment from your timeline and turn it into a structured, publish-ready blog post.

If Nimi is disconnected or the `content_studio` slot is not configured yet, invoking AI opens Nimi Center to guide setup while preserving all local posts, moments, pages, menus, and settings.

## Cross-App Articles Integration

When connected to Nimi Runtime, Halo passively provides the local integration `io.github.nimiplatform.halo.articles.v1` with operations `articles.list` (query posts and counts) and `articles.create_draft` (create a new draft post in your local Halo workspace) for approved Nimi Apps.

## Data & Privacy

- All posts, moments, pages, navigation menus, categories, tags, and studio preferences are stored locally in your browser's `localStorage` on this device.
- Halo makes no direct third-party network calls and collects no telemetry.
- Only the brief or selected Moment you explicitly submit inside **AI Content Studio** is sent to your configured Nimi Runtime model slot.
- Export portable **Static HTML**, **Markdown**, or **Halo JSON** archives at any time.

## Limitations

- This standalone local-first edition runs completely in the browser without requiring a Java/Spring Boot backend, external SQL database, or plugin runtime.
- Exporting Static HTML, Markdown, or JSON creates local portable files for hosting on static site hosts or migrating into a self-hosted Halo server; live multi-user comments and server-side dynamic plugins are not hosted locally.

## Help & Upstream Project

- Halo Nimi adaptation & issue tracker: https://github.com/nimiplatform/halo/issues
- Upstream Halo project (GPL-3.0 License): https://github.com/halo-dev/halo
- Halo documentation & community: https://docs.halo.run
