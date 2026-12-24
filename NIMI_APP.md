# Halo

Halo is a local-first publishing and blogging CMS desktop application powered by the real embedded upstream Halo engine (Java 21 Spring WebFlux, embedded H2 R2DBC database, and Vue 3 Console & User Center). Author and manage posts, single pages, categories, tags, navigation menus, attachments, comments, and themes locally on your machine, and invoke an optional **Publishing Copilot** on demand.

## First Steps

1. **Complete initial site setup** — On first launch, Halo starts its local Java 21 Spring WebFlux server on a private loopback address (`127.0.0.1`) and opens the Halo Setup page inside the window. Choose your site title, language, and local administrator account.
2. **Write and organize in Halo Console** — Sign into Halo Console (`/console`) to draft and publish articles with Halo's rich-text and Markdown editors, manage categories, tags, single pages, menus, attachments, and preview your site with the built-in Earth theme or additional Halo themes.
3. **Open Publishing Copilot when needed** — Click the floating **Publishing Copilot** button in the lower-right corner (or press `Alt+H`) whenever you want grounded drafting, SEO, or editorial assistance without cluttering Halo Console.

## Optional Publishing Copilot (Nimi Runtime)

Publishing Copilot connects on demand to your configured Nimi Runtime `editor` text-generation slot (`text.generate`):

- **Outline & Draft** — Generate structured blog outlines and opening Markdown drafts grounded in your live Halo site title, existing articles, categories, and tags.
- **SEO & Tags** — Produce SEO title options, clean URL slugs, meta excerpts, and recommended categories/tags matched to your live Halo taxonomy.
- **Editorial Review** — Review any selected Halo draft or published post for clarity, structure, flow, and concrete revisions.

All AI suggestions remain advisory drafts inside the Publishing Copilot drawer until you review and copy them into Halo Console. Nothing is ever auto-published publicly. If Nimi is disconnected or the `editor` slot is not configured yet, invoking the copilot opens Nimi Center while leaving your Halo Console session untouched.

## Cross-App CMS Integration

When connected to Nimi Runtime, Halo passively provides the read-only local integration `io.github.nimiplatform.halo.cms.v1` for approved Nimi Apps:

- `cms.list_posts` — Query live local Halo posts (title, slug, publish phase, excerpt, categories, tags, and permalink) with optional filters.
- `cms.get_site_summary` — Read site title, setup status, post/category/tag counts, and taxonomy overview without exposing any credentials, cookies, or account details.

## Configuration & Data Handling

- **Local embedded database & workspace** — All Halo data stays inside the Nimi-assigned Electron `userData` profile under `halo-work/`:
  - `halo-work/db/halo-next.mv.db` — Embedded H2 R2DBC database holding posts, content revision snapshots, pages, categories, tags, menus, comments, settings, and local Halo user accounts/sessions (machine-local, not isolated per Nimi account).
  - `halo-work/attachments/`, `themes/`, `plugins/`, `indices/`, `keys/`, `logs/` — Uploaded media files, installed themes and plugins, Apache Lucene search indices, local RSA login keypair, temporary files, and rotating server logs.
- **Loopback-only server** — The embedded Halo server binds strictly to `127.0.0.1` on an ephemeral port and shuts down cleanly when you close Halo.
- **Privacy** — Halo makes no background publisher telemetry calls. Only the live post metadata, taxonomy, and prompt you explicitly submit inside **Publishing Copilot** are sent to your configured Nimi Runtime model slot.

## Limitations

- Requires a local Java 21 (or newer) runtime to run the embedded upstream Halo Spring Boot engine. Halo discovers Java 21+ automatically from `HALO_JAVA_BIN`, `JAVA_HOME`, your system `PATH`, or standard OS Java installation directories, and displays setup guidance to install a Java 21 runtime (such as Eclipse Temurin 21) and reopen Halo if none is found.
- Because the embedded server listens strictly on `127.0.0.1`, your Halo site is accessible only on this device unless you export or deploy it to an external Halo host.
- Installing remote themes or plugins from external marketplaces inside Halo Console is optional and initiated only by your own actions inside Halo.

## Help & Upstream Project

- [Nimi fork](https://github.com/nimiplatform/halo) · [Report an issue](https://github.com/nimiplatform/nimi/issues)
- Upstream Halo project (GPL-3.0 License): https://github.com/halo-dev/halo
- Halo documentation & community: https://docs.halo.run
