# Ever Gauzy for Dopame OS

把开源的企业管理系统 Ever Gauzy（ERP / CRM / HRM、计时、发票）做成 Dopame OS 应用：API 和数据库随包运行，只在本机可见，网页端作为应用页面。

## 原项目

- [ever-co/ever-gauzy](https://github.com/ever-co/ever-gauzy)，提交 `add6ea4badc19d9528872fa28519fa65c636d5ff`，AGPL-3.0（见 `LICENSE`）
- 用的是官方发布的构建产物，不改源码：
  - API：镜像 `ghcr.io/ever-co/gauzy-api`，取应用所在的两层（按摘要固定）
  - 网页：镜像 `ghcr.io/ever-co/gauzy-webapp`，取静态文件和占位符替换表两层（按摘要固定）
- 数据库：[theseus-rs/postgresql-binaries](https://github.com/theseus-rs/postgresql-binaries) 的 PostgreSQL 17.12 便携版（自带依赖库），PostgreSQL 许可证

`scripts/vendor.ts` 把以上内容按固定版本下载到 `vendor/`（不进 Git），逐个核对 SHA-256。

## 改了什么

- **API 的依赖裁剪**：镜像里的 `node_modules` 有 2.2 GB，其中大半是网页端和构建工具的包。`scripts/api-packages.txt` 列出 API 运行时实际加载的 881 个包（跑一遍启动并用 strace 记录得到），只保留这些，再去掉源码映射、类型声明和文档，剩 471 MB。
- **资源与上传目录**（`scripts/vendor.ts` 里的 `PATCHES`，两处文字替换）：API 在 `main.js` 和 `@gauzy/config` 里按 `__dirname` 推算资源目录和公开目录，不在 `/srv/gauzy` 时会落到安装目录以外。改成由 `GAUZY_ASSET_PATH`、`GAUZY_PUBLIC_PATH` 决定：种子资源读安装目录，上传、导出写应用数据目录。
- **后端**（`server.ts`、`src/server/`）：
  - 首次启动在数据目录 `postgres/` 里 `initdb`，之后启动 PostgreSQL，只监听应用套接字目录里的 Unix 套接字（`listen_addresses` 为空，不开 TCP）；以 `postmaster.pid` 里的进程号和 `ready` 状态判断就绪，重启时旧实例还没退干净也不会误判。
  - 生成一次 JWT、会话等密钥和三个内置种子账号的随机密码，存在数据目录 `gauzy/secrets.json`（权限 600）。
  - 在同一进程里加载 API，它监听的 3000 端口由运行时换成应用自己的套接字。
  - `SIGNUP_EMAIL_VERIFICATION_REQUIRED=false`（Gauzy 自带的开关）：本机应用发不出邮件，注册后直接可用。
- **页面**（`scripts/page.ts`、`page/`）：
  - 网页端的占位符在构建时按 `replacements.sed` 的清单替换，API 地址就是页面自己的地址。
  - `index.html` 是启动页：显示“正在启动 Gauzy…”，API 应答后进入 `app.html`（原 `index.html`，锚点路由，改名不影响）。
  - 字体打包进应用：样式表里引用的四个 Google 字体（Inter、Open Sans、Roboto、Crimson Text）换成 Fontsource 包里的同名字体（`scripts/fonts.ts`，只带用到的字重的 woff2，2.4 MB），没有网络也能马上显示。
  - `webidl-enumerable.js` 在所有脚本之前运行：zone.js 靠枚举原型来复制 `MutationObserver`、`FileReader`，而当前运行时把这些方法定义成了不可枚举，复制后 `observe()`、`readAsText()` 都丢了，页面卡在骨架屏。这段脚本把它们改成可枚举（按 Web IDL 本应如此；已报告：0x00-Community/libacde#24）。

## 服务

- 随包：PostgreSQL 17.12，通信用 AF_UNIX：套接字放在 `$ACDE_APP_SOCKETS/.s.PGSQL.5432`，API 用 `DB_HOST=<该目录>` 连接。
- 不用 Redis（`REDIS_ENABLED=false`，Gauzy 支持关闭，缓存与会话改在进程内）。
- 没有现场安装的服务。
- 文档检索用的 pgvector 扩展没有带：Gauzy 的迁移遇到缺扩展会自动退回全文检索，不影响启动和核心功能。

## 核心功能怎么验

1. **首次创建组织和管理员**：打开应用，等“正在启动”过去出现登录页 → 点“注册”，填姓名、邮箱、两次密码，勾选同意条款 → 注册后直接进入“让我们创建您的第一个组织” → 填组织名称，一路“继续”，最后“创建组织” → 看到“你已经准备好了！”。
2. **添加员工和客户**：点“Dashboard”进入主界面 → 左侧“员工 → 管理” → “添加”，填名字、邮箱、密码 → “Continue” → “Create employees” → 列表里出现新员工；左侧“联系人 → 客户” → 列表页右上角“添加”，填姓名，“下一个”三次后“保存” → 列表里出现新客户。
3. **开计时器记录工时，工时表里看到**：点顶栏的计时器（“00:00:00”）→ 填描述，点开始 → 一分钟后再点停止 → 点“查看工时记录” → 当天的工时表里出现这条记录（时长、起止时间、描述）。
4. **给客户开一张发票**：左侧“会计 → 发票” → “添加” → “联系方式”选刚建的客户，“发票类型”选“详细项目”，点“生成发票项目” → 明细表点“添加”，填描述、价格、数量后点“保存” → “保存为草稿” → 发票列表里出现这张发票（客户、总价、状态“草稿”）。

## 已知问题

- 从侧边栏客户旁的“+”直接进入添加表单时，原项目的加载遮罩不会消失，挡住点击；先点“客户”打开列表、再点“添加”就正常。

## 新功能

暂无。

## 总管

暂无（总管调用接口发布后再加）。

## 构建与调试

```bash
bun install
bun run vendor     # 下载并裁剪随包内容到 vendor/
acdev check
acdev dev          # 本机调试
acdev build        # 打包到 .acde/
```

## AI 工具

- Claude Code（Claude Opus 5.5）
