# 变更日志

本项目遵循“只记录已完成并经过验证的变更”的原则；未完成事项不写入本文件。

## Unreleased

- 2026-12-09 目录分享页按 ↑/↓ 切换预览文件（含折叠目录、遵循搜索过滤），侧栏方向键落到文件即预览，代码预览 iframe 转发方向键（分支 `pr/dir-arrow-file-nav`）。
- 2026-12-02 HTML 预览加 `form-action 'none'`，直接打开 render 地址改跳分享页；预览页的相对资源请求返回 404 且不计浏览量；名为 `render` 的文件可正常访问。
- 2026-11-22 HTML 预览沙箱加 `allow-forms`，带表单的页面（如口令解锁）在预览中可提交；仍不含 `allow-same-origin`。
- 2026-11-22 新增 HTML 分享「Source / Preview」切换：`/f/:token/render`、`/d/:token/render?path=` 以 `CSP: sandbox allow-scripts` 返回 HTML，页面用 `sandbox="allow-scripts"` iframe 预览（支持 `?view=preview`），raw 路由不变（分支 `pr/html-preview-toggle`）。
- 2026-11-14 将限流桶封装到中间件实例中，应用仍使用原有共享实例及每分钟 300 次限制；代理信任测试使用独立实例，避免耗尽 localhost 桶后污染其它全量测试。补充独立实例互不影响、原实例仍拒绝超限请求的回归。

验证：2026-05-26 在本机运行 `scripts/verify.sh` 通过，包含 `tsc --noEmit`、`bun test`（78 pass / 0 fail，361 expect() calls）和 `bun run scripts/build.ts`。2026-05-19 另完成本地二进制、线上 `template` / `writing-craft` 页面截图验证、slug、密钥扫描、QR 输出和访问统计冒烟测试。

### 运维

- 2026-10-27 按用户确认关闭备用分享域名 DNS 排查待办：不使用 `share.neat-packaging.com`（主域解析在 DNSPod，当前隧道方案不支持），统一使用 `share.niaite.com`；已在 TODO 中保留域名使用约定。本次只更新文档，没有修改 DNS 或隧道配置。

- 2026-10-27 完成 Intel Mac named tunnel 的 cloudflared 运行时更新：Homebrew 已安装 2026.10.3，随后通过用户级 launchctl 重启原有服务，使旧的 2026.5.2 进程切换到新版。没有卸载服务或修改凭证；本机启动日志与 Cloudflare 隧道详情均确认 2026.10.3，后台报告 darwin_amd64，4 条连接注册正常，主分享域名 HTTPS 返回 200。仅更新运维记录，未运行应用代码测试。

- 2026-09-09 将第二批修复（junping1/drop#19–#24）合并进本地 master 并重启 `drop.service`。合并冲突三处：`secret-scan.ts` 中 #24 把 `runGit` 换成返回 Buffer 的 `runGitBuffer`，与本地 #14 的 `getCommitDiff` 不兼容，已统一走 Buffer 并同时保留“扫描与渲染同源的 diff”和“字节上限 + 截断提示”；`dir.ts`、`file.ts` 中 #20/#21 因上游缺少 #16 的共享 `contentDisposition` 而各自自建了语义等价实现，已统一到共享 helper 并删除重复。验证：`scripts/verify.sh` 通过（163 pass / 0 fail / 578 expect），构建产物为 `dist/drop-linux-arm64`（本机可执行）。重启后线上实测：目录 raw 对 `.html` 返回 `text/plain` + `attachment` + CSP sandbox；含中文、空格和 `%` 的文件名返回 200 且 `filename*` 正确；畸形转义路径返回 400；6 MB `.log` 走流式 raw，20 毫秒返回。

- 2026-09-07 合并 upstream/master（含 `38c107c` 分享排除规则套用到 commit diff、`bb608a4` 密钥扫描覆盖 served context 行两个安全修复），随后重启 `drop.service`；确认 daemon 仍从源码 `bun run src/cli/index.ts serve` 启动，`~/.drop` 权限保持 700。2026-09-08 复核：本地 master 对 upstream 0 落后，`scripts/verify.sh` 通过（88 pass / 0 fail / 394 expect）。

### 2026-10-31 原始文件响应安全与一致性修复（本地提交 `cdbf8b3`；上游 PR：junping1/drop#21 追加 `fe5a644`、#25 追加 `cd11449`）

依据 2026-10-31 近一周提交的审阅结论。`drop.service` 进程启动于 09:41 UTC，晚于各源码文件最后修改时间，线上已加载本节改动。上游拆分：XML 安全、raw 响应共用、Office 下载、HEAD/Range 不计数追加到 #21（同时 cherry-pick #20 的提交作前置）；超时收窄与 255 秒追加到 #25；两个 PR 的标题与正文已重写。验证：`bun test` 全量通过、`bun run check` 通过（数字见归档文件「处理记录」）。

- 安全：`.xml`（以及 `text/xml`、所有 `+xml` 类型）不再内联直出。此前 XHTML 命名空间里带 `<script>` 的 XML 文件在 `/f/:token/raw`、`/d/:token/raw?path=`，以及超过 5 MB 时走 `/f/:token` 页面路由，都会作为同源文档执行，可读取 owner 的 `/dashboard`、`/api/stats`。新增 `isUnsafeInline()`（`src/shared/mime.ts`）统一判定 HTML/XHTML/XML/`+xml`，命中时一律 `text/plain` + `attachment` + `Content-Security-Policy: sandbox`；文件分享原先缺的 CSP 头一并补上。
- 修复：文件分享和目录分享的原始字节改走同一个 `rawFileResponse()`（新文件 `src/server/raw-response.ts`）。目录 raw 因此补上 Range/206/416、`Accept-Ranges`、准确 `Content-Length`（HEAD 不再报 0）、流式输出（不再整文件 `readFileSync`），Office 等下载型类型在目录分享里也改为 `attachment`；目录 raw 请求子目录路径时返回 400 而不是 500。
- 修复：HEAD 请求忽略 Range（RFC 9110 §14.2），返回 200 和整文件长度；`Range` 单位大小写不敏感（`Bytes=` 生效）；支持 `If-Range`，响应新增 `ETag`、`Last-Modified`，校验值不匹配时回 200 整文件，避免断点续传拼接新旧两版文件。
- 修复：空闲超时只对可能返回原始字节的路径（`/f/:token`、`/f/:token/raw`、`/f/:token/:filename`、`/d/:token/raw`）放宽，且从“无超时（0）”改为 255 秒（Bun 1.3.14 请求级超时实测上限，填 600 也会在约 256 秒断开）；目录页面、目录 API、git 解锁接口等恢复默认超时。
- 修复：HEAD 请求和起点不为 0 的 Range 请求（播放器拖动/缓冲、后缀区间）不再记为访问事件，一次播放不会被统计成多次浏览。
- 新增：`.docx/.xlsx/.pptx/.doc/.xls/.ppt` 识别为对应 Office 类型，与压缩包、未知二进制一起以 `attachment` 下载（`DOWNLOAD_ONLY_TYPES`）。
- 测试：`tests/mime.test.ts` 表驱动覆盖 `isUnsafeInline` 与 Office 类型；`tests/file-raw-range.test.ts` 对 `/f/:token`、`/f/:token/raw`、`/d/:token/raw?path=` 三条路由参数化，覆盖 `bytes=-0`、反向区间、多段、空文件、大写单位、末尾截断、HEAD+Range、If-Range，真实套接字测试改用 9 MiB 文件断言 8 MiB 截断；`tests/file-render-size.test.ts`、`tests/dir-raw-content-security.test.ts` 补 XML 与 `.docx` 路由用例；`tests/stream-idle-timeout.test.ts` 改用真实路由形态并断言 API/页面不放宽超时；`tests/access-logging-routes.test.ts` 补 HEAD/Range 不计数用例。上述测试文件同时把 `DROP_CONFIG` 指向临时文件，避免写真实配置。

### 新增

- Git 仓库目录分享页面新增 Owner unlock，可在当前分享范围内用 owner key 临时解锁到最近 100 条 commit，解锁随分享过期失效。
- Git 仓库目录分享页面新增 `Commits` 标签页，默认只展示最近 5 条 commit，并且只允许查看这 5 条 commit 的 diff。
- 安装脚本现在会强制创建或更新 `drop-preview` 别名，作为 `drop` 的无歧义入口，便于 AI agent 避免和 Git 丢弃改动语义混淆。
- 新增 `bun run build:release` / `scripts/build-release.ts`，用于一次性构建 `install.sh` 期望的四个平台 release assets，并自动生成 Darwin 平台的 `drop-darwin-*` 文件名。
- `scripts/build.ts` 新增 `--skip-web`，发布构建会复用一次前端构建产物，避免为每个平台重复执行 `vite build`。
- 新增终端二维码输出：分享命令和 `drop owner-url` 支持 `--qr`，二维码写入 stderr，stdout 仍保持纯 URL 或可解析 JSON。
- 新增分享前密钥扫描：文件、目录、stdin/内联内容和 Git commit 分享默认扫描高置信密钥；支持 `--force` 和 `--no-secret-scan`，扫描结果脱敏输出。
- 新增自定义分享别名：分享命令支持 `--slug`，可生成 `/f/:slug`、`/d/:slug` 和 `/git/:slug` 可读 URL；`drop list --json` 展示 slug URL，`drop revoke <token-or-slug>` 支持 token 或 slug。
- 新增隐私保护访问日志和统计：记录成功访问事件，新增 `drop stats`、owner-only `/api/stats` 与 `/api/stats/:token-or-slug`，dashboard 展示 Views、Unique 和 Last access。
- 新增数据库表：`share_aliases` 用于 slug 映射，`access_events` 用于访问事件统计。

### 修复

- 修复移动端 Git 仓库目录分享页中从 `Commits` 切回 `Files` 时，在未选中文件的情况下仍停留在预览面板导致文件列表看起来为空的问题。
- 修复目录 Git `Commits` 页面在浅色背景下 commit 列表、文件展开行和 diff 行高亮对比度不足的问题；新增/删除行现在分别使用可辨识的绿色/红色背景。
- 修复打包后二进制在无 `node_modules` 环境中渲染代码预览时仍尝试通过 `highlight.js/package.json` 解析主题 CSS，导致 `drop serve --tunnel` 等服务启动或访问代码预览报缺失依赖的问题；现在 highlight.js 主题 CSS 会在构建时内嵌进二进制。
- 修复编译后二进制自动启动 daemon 时错误执行 `bun serve` 的问题；现在源码模式和二进制模式都会构造正确的 daemon 启动命令。
- 修复后台自动启动的 daemon 可能在父进程退出后结束的问题；现在使用 `nohup` 并显式保持 `serve` 进程存活。

### 安全

- 目录分享默认排除所有 dotfile 和隐藏目录；如需包含隐藏文件，必须显式传入 `--include-hidden`，且分享前密钥扫描会同步覆盖这些隐藏文件。
- Git 历史 Owner unlock 使用独立 signed cookie 绑定当前分享 token、权限范围、窗口大小和过期时间；owner key 只通过同源 POST 提交，不进入 URL，并拒绝 query key、跨站请求、伪造 cookie 和跨分享复用。
- 分享前密钥扫描可阻止误分享私钥、API key、service account JSON 和敏感凭证文件名。
- 访问日志不保存原始 IP、完整 User-Agent、完整 Referer、完整目录路径、query、cookies 或 owner key；客户端身份和目录目标路径使用 HMAC 哈希保存。
- 自定义 slug 保持 token URL 优先，拒绝与现有 token 冲突的 slug，减少 slug 遮蔽 token URL 的风险。
- 撤销分享时同步删除对应 slug 和访问事件。

### 测试

- 扩展目录 Git API 测试，覆盖 Owner unlock、最近 100 条窗口、第 101 条拒绝、query key 拒绝、跨站请求拒绝、伪造 cookie、跨分享复用失败和分享过期失效。
- 新增目录 Git API 测试，覆盖 Git 仓库识别、最近 5 条 commit 限制、旧 SHA 拒绝、邮箱不暴露和 diff HTML 转义。
- 新增发布构建脚本 dry-run 测试，覆盖四个平台 release assets 名称和构建步骤。
- 新增打包回归测试，防止代码渲染器重新引入运行时 `highlight.js/package.json` 依赖。
- 新增 QR 输出测试，覆盖 stderr/stdout 分离、JSON 可解析性和失败降级。
- 新增隐藏文件排除 helper、密钥扫描单元与 CLI 集成测试，覆盖文件、目录、stdin、Git commit、`--force`、`--no-secret-scan`、隐藏文件默认排除、`--include-hidden`、显式排除优先级和脱敏输出。
- 新增 Commits UI 回归测试，防止 diff 新增/删除行高亮和 Recent commits 高对比度文本样式回退。
- 新增 slug 测试，覆盖格式校验、保留词、唯一性、路由访问、dashboard 展示、CLI 输出和撤销。
- 新增访问日志与统计测试，覆盖数据库隐私字段、统计口径、owner API、CLI stats、路由事件记录、slug stats 查询和撤销清理。

### 文档

- 新增 `docs/workflows/upstream-fix-pr.md`，固化「只读上下文检查 → 分面审阅与按产品定位分级 → 基于 upstream/master 建独立工作树修复 → 审阅与复审 → 提 PR → 收尾」的流程，含测试隔离红线（不得读写真实 `~/.drop`、不得绑定 17173/17174）和提交信息不加署名的要求。
- 更新目录分享文档，说明 `Commits` 切回 `Files` 时未选中文件会回到文件树列表，并新增 UI 回归修复工作流。
- 更新源码编译安装说明，补充按当前平台选择构建目标、安装 `drop` / `drop-preview` 到 `~/.local/bin`，以及 macOS 与 Linux 构建产物名称差异。
- 更新 TODO，归档 Git history、隐藏文件默认排除和 diff 对比度修复的完成状态。
- 更新目录分享文档，说明默认排除隐藏文件、`--include-hidden` 的显式放行语义，以及已配置 `default_excludes` / 显式 `--exclude` 仍优先生效。
- 更新目录分享文档，说明 Owner unlock 的当前分享范围、最近 100 条窗口、分享过期失效和 owner key 不应分享给访客。
- 更新目录分享文档，说明 Git 仓库目录的 `Commits` 标签页、最近 5 条限制和历史内容敏感性。
- AI Agent 指令块改为优先使用 `drop-preview`，并说明它是 `drop` 的别名，不应理解为 Git discard/drop changes。
- 更新 `README.md` 和 `README.zh-CN.md`，补充 QR、密钥扫描、自定义 slug、访问统计、安全边界和使用示例。
- 补充 Cloudflare Tunnel named tunnel 的 `127.0.0.1:17173` 配置建议和本地/公网冒烟测试步骤。
- 明确 `drop serve --tunnel` 目前只是未来内置隧道支持的预留选项，现阶段需要手动运行外部 tunnel 并设置 `base_url`。
- 补充跨平台源码构建命令和发布清单，明确 release assets 命名约定以及不提交编译后二进制的发布流程。
