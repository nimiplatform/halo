# Halo — 数字花园与无头博客 CMS 工作室

Halo 是一款受 Halo 2 启发的本地优先中英双语数字花园与无头博客 CMS 工作室。无需登录或部署后端服务，即可进行 Markdown 长文撰写与实时预览、发布瞬间（Moments）轻动态、管理静态页面与站点导航菜单、在三套视觉主题之间实时预览站点，并一键导出静态 HTML、Markdown 与 Halo JSON 备份，同时按需调用 **AI 写作与 SEO 工作室**。

## 快速上手

1. **开箱即用** — 首次打开即内置双语数字花园示例数据（4 篇博客文章、4 条瞬间动态、3 个静态页面：关于/友链/近况、3 个分类、6 个标签），无需账号登录或启动 Java/数据库服务即可全部使用。
2. **文章工作室（Posts Studio）** — 使用 Markdown 快捷工具栏与双栏实时预览撰写文章，自动统计中英文字数与预计阅读时间，并在属性面板中编辑 URL Slug、封面渐变或图片链接、分类、标签、摘要、置顶开关以及状态（草稿 / 已发布 / 已归档）。
3. **瞬间（Moments 轻动态）** — 随时记录灵感、读书笔记与开发进度，支持心情标记、标签与卡片/代码片段附件，也可一键将单条瞬间送入 AI 工作室扩写为长文。
4. **静态页面与导航菜单** — 管理关于、友链、近况等独立页面，并自由调整站点顶部导航菜单顺序。
5. **三套主题实时预览与一键导出** — 在 **Earth Classic**、**Sakura Editorial** 与 **Terminal Mono** 三套内置主题间切换预览文章、瞬间和独立页面，随时一键导出独立静态 HTML 站点、Markdown Frontmatter 合集或 Halo JSON 完整备份，也支持导入 JSON 与 `.md` 文档。

## 按需 AI 写作与 SEO 工作室（Nimi Runtime）

点击顶部工具栏中的 **AI 写作台**，即可按需调用已连接 Nimi PC 的 `content_studio` 文本生成槽位：

- **生成完整博客文章** — 输入主题或点击示例提示词，自动生成标题、SEO Slug、摘要、分类、标签与结构化 Markdown 正文，点击 **保存并打开文章** 即可加入文章列表。
- **瞬间扩写成长文** — 选择时间线中的任意一条瞬间动态，扩写为结构清晰的深度博客文章。

未连接 Nimi 或尚未配置模型槽位时，点击生成将唤起 Nimi Center 引导配置，不会影响或清除任何本地内容。

## 跨应用文章集成

连接 Nimi Runtime 后，Halo 被动提供本地集成 `io.github.nimiplatform.halo.articles.v1`，支持 `articles.list`（查询文章与计数）和 `articles.create_draft`（在本地 Halo 工作区新建草稿文章）。

## 数据与隐私

- 所有文章、瞬间、页面、菜单、分类、标签与界面偏好均保存在本机浏览器 `localStorage` 中。
- 应用不发送任何遥测数据，也不发起直接第三方网络请求。
- 仅在您主动使用 AI 写作台提交提示词或选定瞬间时，相关文本才会发往您配置的 Nimi Runtime 模型槽位。

## 限制说明

- 本版本为纯浏览器本地优先运行形态，不依赖 Java/Spring Boot 服务端、外部数据库或服务端插件运行时。
- 导出的静态 HTML、Markdown 或 JSON 文件可直接用于静态托管或迁移至自托管 Halo 服务器；不包含服务端动态评论与多用户后台。

## 帮助与上游项目

- Halo Nimi 适配与问题反馈：https://github.com/nimiplatform/halo/issues
- 上游 Halo 开源项目（GPL-3.0 协议）：https://github.com/halo-dev/halo
- Halo 官方文档：https://docs.halo.run
