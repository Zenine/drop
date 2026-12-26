# TODO

本页跟踪待合并的上游修改与待修问题。已完成的功能见[变更日志](CHANGELOG.md)和[历史验收](docs/archive/2026-12-20-历史验收.md)。

## 当前状态

### 等待上游合并的修改

按下列编号核对上游合并状态。各项已在本地合入，后续只跟踪上游处理与合并后的验证。

- [ ] junping1/drop#14 `pr/secret-scan-gaps`：commit 分享的密钥扫描改为扫描与渲染一致的 `git diff <hash>~1 <hash>`（合并提交不再漏扫）；`.env`/`.env.*`（排除 example/sample/template）和 `id_rsa`/`id_ed25519` 等按敏感文件名阻断；阻断提示补 `--force`/`--no-secret-scan` 说明。
- [ ] junping1/drop#15 `pr/no-highlight-auto`：未映射语言（`.log`/`.txt`/无扩展名）不再走 `highlightAuto`（285 KB 日志曾同步阻塞 38 秒），改为转义后的 plaintext。
- [ ] junping1/drop#16 `pr/filename-headers`：`/d/:token/raw` 对非 ASCII 文件名不再 500；`/f/:token` 原始文件补 `Content-Disposition`（DOCX/TIFF 下载不再丢文件名和扩展名）。
- [ ] junping1/drop#17 `pr/cli-pid-port`：`serve` 先绑端口再写 pid、绑定失败不删他人 pid 文件；`list`/`owner-url`/`serve` 统一读 `config.port`，`owner-url` 走 `buildUrl`。
- [ ] junping1/drop#18 `pr/loopback-default`：自动拉起的 daemon 默认绑 `127.0.0.1`（原为 `0.0.0.0`，等于无鉴权暴露到局域网），新增 `host` 配置项可显式恢复；含破坏性变更说明与中英文档。
- [ ] junping1/drop#19 `pr/trust-proxy-config`：限流与访问日志统一用 `isProxyTrusted()`（原先限流只认环境变量，导致公网访客共用一个 300 次/分钟的桶）；新增 `DROP_CONFIG` 路径覆盖并让所有触碰配置的测试指向临时文件。
- [ ] junping1/drop#20 `pr/raw-content-security`：`/d/:token/raw` 对 HTML/XHTML/SVG 改为非可执行类型 + `attachment` + CSP sandbox，并顺带修掉该路由上非 ASCII 文件名 500 的问题。
- [ ] junping1/drop#21 `pr/render-size-limits`：（2026-10-27 追加两个提交：原始文件响应补 `Content-Length`、`Accept-Ranges`，单段 Range 返回 206/416，HEAD 报真实大小；修复 Chrome PDF 查看器“未能加载 PDF 文档”。测试 `tests/file-raw-range.test.ts`；本地 master 已合并并重启服务；同日再追加：206 响应改为内存字节体并带准确 `Content-Length`、单次最多 8 MB——Bun 对流式响应体会丢掉 Content-Length 改成分块传输，Safari 因此无法播放视频；补真实 Bun.serve 套接字测试）`/f/` 套用 `MAX_RENDER_SIZE`、改 `Bun.file()` 流式输出、媒体不再 base64 内嵌；新增 `/f/:token/raw`（复用原鉴权与过期逻辑）。2026-10-31 再追加两个提交并重写 PR 标题与正文（旧正文仍写“Range 无测试”）：`b43764d` 原样 cherry-pick #20 的提交（正文注明 stacks on #20，#20 先合则重复提交可干净合并，本 PR 先合则 #20 可关）；`fe5a644` 对应本地 `cdbf8b3` 的 raw 部分——XML/`+xml` 改为沙箱纯文本下载（安全）、`rawFileResponse` 抽到 `src/server/raw-response.ts` 供 `/f/` 与 `/d/:token/raw` 共用（目录 raw 获得 Range/HEAD/ETag/If-Range 与流式输出）、Office/压缩包按 `attachment` 下载、HEAD 与起点非 0 的 Range 不计浏览量。分支上的 `contentDisposition` 仍是本地实现（上游无 #16 的共享 helper），后合并的一方改用共享 helper 即可。
- [ ] junping1/drop#22 `pr/path-encoding`：目录分享路径按段编码，前后端 `decodeURIComponent` 加保护，含 `%`/`#`/`?` 的文件名不再破坏前进后退和深链。
- [ ] junping1/drop#23 `pr/build-host-target`：`scripts/build.ts` 默认目标按宿主平台推断（`build-release.ts` 保持显式四目标不变）。
- [ ] junping1/drop#24 `pr/git-commit-shares`：合并提交页面不再空白（`diff-tree` 支持合并并按路径去重），commit 密钥扫描补敏感文件名规则与字节上限。
- [ ] junping1/drop#25 `pr/stream-idle-timeout`（2026-10-27）：`/f/`、`/d/` 分享请求取消 Bun 空闲超时（`server.timeout(req, 0)`），暂停读取的视频下载不再在 10 秒后被截断（58 MB 视频暂停 20 秒只收到不到 5 MB → 现在完整收到）；测试 `tests/stream-idle-timeout.test.ts`。本地 master 已合并、重编 `~/.local/bin/drop`（旧版留 `drop.bak-20260806`）并重启服务。2026-10-31 追加提交 `cd11449`（对应本地 `cdbf8b3` 的超时部分）：放宽范围收窄到原始字节路径（`/f/:token`、`/f/:token/:filename`、`/f/:token/raw`、`/d/:token/raw`），超时从 0 改为 255 秒；PR 正文已重写（旧正文“API 保持默认”与旧实现不符）。
- [ ] junping1/drop#26 `pr/html-preview` 依赖 #21。合并后检查[预览与源码切换](docs/superpowers/specs/2026-11-22-html-preview-toggle-design.md)的变更范围。
- [ ] junping1/drop#27 `pr/dir-arrow-file-nav` 合并时保留与 #22 冲突的两行导入，验证目录页方向键切换。
- 合并顺序提示：#21 含 #20 的提交，两者都开着；#25 的路径正则已匹配 #21 才新增的 `/f/:token/raw`，单独合并也无副作用。
- 上游合并后：`git fetch upstream && git merge upstream/master`（同样的改动从两边进来，Git 一般能干净处理），重跑 `scripts/verify.sh`，`systemctl --user restart drop.service`，并把本节移入 `CHANGELOG.md`。

### 2026-09-08 审阅遗留（按产品定位分级）

- [ ] 隔离测试的进程文件。`PID_PATH` 尚不能由环境变量覆盖，`tests/cli-slug.test.ts` 会快照并还原真实进程文件，`ensureStateDir()` 也会创建状态目录。运行全量测试前使用独立的 `HOME`，验证真实配置、状态目录和进程文件均未变化。事故记录见[历史验收](docs/archive/2026-12-20-历史验收.md)。
- [ ] 核实 2026-09-08 另一台 Mac 的遗留运维事项。确认旧日志的来源、临时隧道是否已停用、标准错误日志是否已轮转。对照[历史验收](docs/archive/2026-12-20-历史验收.md)记录结果，改动服务前另行确认。

明确不做（与单用户自用工具定位不匹配，记录以免反复翻出）：owner/auth cookie 服务端过期与 `secure`、`/dashboard?key=` 改 POST、`next` 开放重定向、pid 复用误杀、stdin 空输入、`--ttl` 非数字校验、`--exclude` 变参、符号链接绕过排除、CommitsTab 切换重置、面包屑无效、搜索大小写、Google Fonts 外链、`install.sh` 原子写入。

流程文档：本轮「审阅 → 分级 → 提上游 PR」的可复用步骤记在 `docs/workflows/upstream-fix-pr.md`，下次同类任务先读该文件。
