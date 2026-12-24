# Halo

Halo 是一款本地优先的博客与内容发布桌面应用，内置原版上游 Halo 引擎（Java 21 Spring WebFlux、嵌入式 H2 R2DBC 数据库与 Vue 3 控制台 / 用户中心）。您可以在本机完整使用文章创作、独立页面、分类、标签、导航菜单、附件库、评论与站点主题管理，并按需唤起 **AI 发布助手（Publishing Copilot）**。

## 快速上手

1. **完成首次站点初始化** — 首次启动时，Halo 会在本机回环地址（`127.0.0.1`）自动拉起内置 Java 21 Spring WebFlux 服务，并在窗口内打开 Halo 初始化引导页，设置站点标题、语言与本地管理员账号。
2. **在 Halo 控制台创作与管理** — 登录 Halo 控制台（`/console`）即可使用原版富文本与 Markdown 编辑器撰写草稿或发布文章，管理分类、标签、独立页面、导航菜单与媒体附件，并实时预览内置 Earth 主题或其他站点主题。
3. **按需唤起 AI 发布助手** — 点击右下角悬浮的 **Publishing Copilot** 按钮（或按快捷键 `Alt+H`）即可打开侧边抽屉，日常编辑时界面保持纯净无打扰。

## 按需 AI 发布助手（Nimi Runtime）

AI 发布助手按需调用您已连接的 Nimi Runtime `editor` 文本生成槽位（`text.generate`）：

- **大纲与草稿（Outline & Draft）** — 结合您当前的站点标题、已有文章、分类与标签，生成结构化的文章大纲与 Markdown 初稿。
- **SEO 与标签建议（SEO & Tags）** — 基于选中的实时 Halo 文章与站点分类标签体系，生成 SEO 标题候选、URL Slug、摘要及推荐分类标签。
- **编辑审校（Editorial Review）** — 对选中的草稿或已发布文章进行结构、清晰度与可读性审校，并给出具体修改建议。

所有 AI 生成内容均仅作为参考草稿展示在抽屉中，需由您人工审阅后复制回 Halo 控制台，**绝不会自动公开发布**。若尚未连接 Nimi 或未配置 `editor` 槽位，调用时会引导打开 Nimi Center，不会中断您的本地写作。

## 跨应用内容集成

连接 Nimi Runtime 后，Halo 被动提供只读本地集成 `io.github.nimiplatform.halo.cms.v1` 供授权 Nimi 应用调用：

- `cms.list_posts` — 查询本地 Halo 文章的标题、Slug、发布状态、摘要、分类、标签与链接。
- `cms.get_site_summary` — 读取站点标题、初始化状态、文章/分类/标签统计与分类体系概览，绝不泄露任何凭据、Cookie 或账号信息。

## 配置与数据处理

- **本地嵌入式数据库与工作目录** — 所有 Halo 数据均保存在 Nimi 分配的 Electron `userData` 配置目录下的 `halo-work/` 中：
  - `halo-work/db/halo-next.mv.db` — 嵌入式 H2 R2DBC 数据库，存储文章、内容历史快照、页面、分类、标签、菜单、评论、站点设置及本地 Halo 用户与会话（本机共享，不按 Nimi 账号隔离）。
  - `halo-work/attachments/`、`themes/`、`plugins/`、`indices/`、`keys/`、`logs/` — 上传的媒体附件、站点主题与插件、Apache Lucene 检索索引、登录加密 RSA 密钥对、临时文件及滚动服务日志。
- **仅限本机回环监听** — 内置 Halo 服务仅绑定 `127.0.0.1` 随机空闲端口，关闭应用时自动干净退出。
- **隐私说明** — 应用不发送任何遥测数据；仅在您主动使用 **Publishing Copilot** 时，才会将当前选中的文章上下文与提示词发送至您配置的 Nimi Runtime 模型槽位。

## 限制说明

- 运行内置原版 Halo Spring Boot 引擎需要本机已安装 Java 21（或更高版本）运行时。Halo 会自动从 `HALO_JAVA_BIN`、`JAVA_HOME`、系统 `PATH` 或操作系统标准 Java 安装目录检测 Java 21+；若未找到兼容版本，将显示明确的安装引导提示（如安装 Eclipse Temurin 21）并提示重新打开 Halo。
- 内置服务仅在 `127.0.0.1` 回环接口运行，仅限本机访问；如需公网发布，请导出内容或部署至自托管 Halo 服务器。
- 在 Halo 控制台内从外部市场安装主题或插件属于用户主动操作。

## 帮助与上游项目

- Halo Nimi 适配与问题反馈：[Nimi Issues](https://github.com/nimiplatform/nimi/issues)
- 上游 Halo 开源项目（GPL-3.0 协议）：https://github.com/halo-dev/halo
- Halo 官方文档与社区：https://docs.halo.run
