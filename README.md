# 2027 元旦晚会 · 节目评分

给现场晚会用的多端评分站：观众扫码、选择部门、给正在表演的节目打分；主持人控台负责开始/结束评分、切换节目、公布结果；舞台大屏展示扫码入口；全部节目结束后按部门平均分排名。

前端用 Vue 3 + TypeScript + Vite。后端有两种实现：本机/自托管用 Express + SQLite，Cloudflare Workers 部署用同一个 Worker + SQLite-backed Durable Object。项目自带 Dockerfile、Wrangler 配置和完整的本地测试，既可以先在本机预览，也可以部署到公网给现场手机扫码。

> 以下截图使用演示数据，实际活动数据以现场为准。

<table>
  <tr>
    <td width="58%"><img src="docs/screenshots/login-desktop.webp" alt="登录页：选择部门"></td>
    <td width="42%"><img src="docs/screenshots/results-desktop.webp" alt="最终结果页"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stage-voting.webp" alt="舞台大屏：当前节目与评分二维码"></td>
    <td><img src="docs/screenshots/host-console.webp" alt="主持人控台"></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/login-mobile.webp" alt="手机登录" width="24%">
  <img src="docs/screenshots/ballot-mobile.webp" alt="手机评分" width="24%">
  <img src="docs/screenshots/receipt-mobile.webp" alt="评分回执" width="24%">
  <img src="docs/screenshots/results-mobile.webp" alt="手机最终结果" width="24%">
</p>

开场前，舞台大屏显示节目单：

<img src="docs/screenshots/stage-playbill.webp" alt="舞台节目单" width="100%">

## 入口

| 页面 | 路径 | 用途 |
| --- | --- | --- |
| 观众入口 | `/` | 选择部门登录、评分、查看回执；结果公布后自动跳到结果页 |
| 主持人控台 | `/host` | 输入 `.env` 中的主持人密码后操作 |
| 舞台大屏 | `/stage` | 投影到现场大屏：节目单、二维码、下一首、最终结果 |
| 最终结果 | `/results` | 公布后任何人都能查看和截图分享 |

本地默认地址是 `http://localhost:8787`，对应：

- 观众：`http://localhost:8787/`
- 主持人：`http://localhost:8787/host`
- 舞台：`http://localhost:8787/stage`
- 结果：`http://localhost:8787/results`

主持人密码只写在 `.env` 的 `ADMIN_PASSWORD`（Node 后端）或 `.dev.vars` / Worker secret（Cloudflare 后端）里，不会出现在前端代码或公开接口中。工作区里的 `.env` 已预填一个本地密码供调试，正式上线前请换成自己的强密码。

## 现场怎么用

1. 活动前部署好网站，确认观众入口可以用手机流量打开。Node 后端建议让 `.env` 里的 `PUBLIC_URL` 与线上域名一致；Cloudflare Workers 默认用打开舞台页时的当前域名生成二维码，也可以显式设置 `PUBLIC_URL`。
2. 投影电脑打开 `/stage`，全屏投出节目单或二维码。
3. 主持人在自己手机或后台电脑打开 `/host` 并登录。
4. 某个节目演完后，在“节目流程”里点该节目的“开始评分”。舞台大屏随即切换到当前节目和二维码，观众扫码、选部门、打分。
5. 看观众差不多投完，点“结束评分”。可以再点下一个节目的“开始评分”，也可以先停一会儿。
6. 7 个节目都结束后，点“公布最终结果”，`/stage` 和 `/results` 会显示部门排名；`/` 也会自动跳到结果页。
7. 活动结束后可在控台导出“投票明细”和“得分表”两份 CSV。需要重来一遍时，用“清空重置”。

补充：

- 正在评分时，`/stage` 只显示参与人数，不显示分数，避免后续观众从众；只有控台里的“得分预览”能看到实时平均分。
- 主持人可以“跳过”某个节目（标记已结束且不参与排名），之后也可以重新开放。
- 公布后仍可“撤回公布”，或重新开放任一节目（重新开放会自动撤回已公布结果）。
- 二维码指向观众入口 `/`。观众提前选好部门后，页面会自动跟随主持人切换当前节目，不必每次重新扫码。

## 评分规则

- 每位观众给当前节目打 **1 到 10 的整数分**。
- 每个节目只接受同一台设备的 1 次提交；同一台设备换节目可以继续投。
- 登录时选择自己的部门。**如果所选部门与节目所属部门相同，这一票会被记录并显示在回执里，但不计入该节目得分。** 例如技术部同学给技术部的《江南》打分，会看到“同部门评分，不计入”的回执。
- 同一节目只用一个设备；同部门票和有效票分开统计。
- 节目平均分 = 该节目所有有效票的平均值，保留两位小数。
- **部门得分 = 该部门各节目平均分的平均**。例如技术部有《江南》和《稻香》两个节目，则技术部得分 =（《江南》平均分 + 《稻香》平均分）÷ 2。
- 没有获得任何有效评分的节目不参与该部门平均分；没有有效评分的部门显示为“暂无”，不参与排名。
- 节目平均分和部门得分都按两位小数展示；部门排名按展示后的两位小数比较，**同分并列**（例如两个部门同为 9.00，则都显示为并列名次，后一名从并列后的下一名开始）。
- 所有节目都结束评分且至少有 1 张有效票，才能公布最终结果。
- 部门得分最高的部门即获奖部门；如果出现并列第一，结果页会标示“并列第一”，需要现场自行决定奖品怎么分。

> 这个系统的“部门身份”来自观众自己选择，没有接入统一身份认证；同一台设备的重复提交限制依赖匿名 Cookie。对晚会现场来说足够用，但它不是严格的反作弊系统。如果需要更强的身份校验，需要接入企业账号、手机号验证码或现场签到码。

## 本地运行

需要 Node.js **22.12 及以上**（推荐 24，`.nvmrc` 已写 24）和 npm。

```powershell
npm install
Copy-Item .env.example .env   # 首次使用才需要；然后编辑 ADMIN_PASSWORD
npm run build
npm start
```

macOS / Linux 把 `Copy-Item .env.example .env` 换成 `cp .env.example .env`。

启动后终端会打印观众、主持人、大屏和结果地址。工作区已经安装依赖并构建好，直接运行 `npm start` 即可预览。

开发时用：

```powershell
npm run dev
```

它会同时启动 API（`http://localhost:8787`）和 Vite 开发服务器（`http://localhost:5173`），前端通过 Vite 代理访问 `/api`。改完代码后，生产预览请重新 `npm run build`。

## 部署上线

GitHub Pages 只能托管静态文件，这个评分站需要后端，**不能只靠 GitHub Pages**。线上运行有两种后端方案：Cloudflare Workers（仓库已包含，免费额度够一场晚会），或自己的 Node / Docker 环境。GitHub 可以继续作为源码仓库。

### 方案一：Cloudflare Workers（推荐，仓库已包含）

`wrangler.toml` 和 `cloudflare/src/` 把同一套前端和 API 部署到 Cloudflare Workers：一个 Worker 同时提供静态资源、API 和 WebSocket；全部评分数据保存在一个 SQLite-backed Durable Object 中，不需要单独的数据库、磁盘或服务器。观众页、舞台页、结果页通过 `/api/ws` 实时接收状态变化，断线时自动退回 HTTP 轮询；主持人控台仍每 3 秒轮询一次。

本地调试（默认端口 `8787`，如果本机 Node 服务也占用该端口，先停掉其中一个）：

```powershell
npm run build
Copy-Item .dev.vars.example .dev.vars   # 填入 ADMIN_PASSWORD
npm run cloudflare:dev
```

第一次部署到自己的 Cloudflare 账号：

```powershell
npm run build
npx wrangler login
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy
```

也可以不登录直接生成一个可在 60 分钟内认领的临时部署：

```powershell
npx wrangler deploy --temporary
```

Wrangler 会打印认领链接；在 60 分钟内打开并登录 Cloudflare 认领，部署和临时账号就会长期保留，否则会在认领期后删除。认领后可在 Cloudflare 后台绑定自定义域名。

注意：

- `ADMIN_PASSWORD` 应作为 Worker secret 保存；`EVENT_NAME`、`EVENT_YEAR` 写在 `wrangler.toml` 的 `[vars]` 里；`PUBLIC_URL` 可选，不设置时二维码使用打开 `/stage` 时的当前域名。
- 免费版每天有 100,000 次 Worker 请求。本项目的公开页面常驻 WebSocket，不会持续轮询；按一场晚会的规模通常够用。如果预计人数很多、页面频繁刷新，建议升级 Workers Paid（约 $5/月起），或先在 Cloudflare 后台查看用量。
- Durable Object 是单实例，正好符合单场活动；不要把同一场活动的数据分散到多个 Worker 或多个部署。
- 部分中国大陆网络访问 `*.workers.dev` 可能不稳定。正式活动前一定要用现场手机流量实测；如果有自有域名，建议在 Cloudflare 绑定自定义域名。
- Cloudflare 版的登录限流计数保存在 Durable Object 内存中，实例回收后会归零；主持人令牌仍为 12 小时有效。

### 方案二：Docker Compose（自己的服务器或支持 Compose 的平台）

1. 准备一个带公网 HTTPS 的服务器，把项目放上去，填好 `.env`，尤其是 `ADMIN_PASSWORD` 和 `PUBLIC_URL`（如 `https://gala.example.com`）。
2. 运行：

   ```bash
   docker compose up -d --build
   ```

3. 打开 `https://你的域名/host` 登录，`https://你的域名/stage` 投屏。
4. 数据保存在 Docker 命名卷 `gala-data` 的 `/app/data/gala.db` 中，重启容器不丢。用 `docker compose logs -f` 看日志，`docker compose down` 停止。

如果平台给的是自动注入的端口，`docker-compose.yml` 已经使用 `${PORT:-8787}` 映射，并让容器内部继续监听 `PORT`；默认 `PORT=8787`。

### 方案三：Railway / Render / Zeabur 等托管平台

把项目推到 GitHub 后，新建一个 Web Service / Docker 服务：

- **构建命令**：`npm ci && npm run build`（用 Dockerfile 构建时，平台会自动执行 Dockerfile 里的步骤）
- **启动命令**：`npm start`（或 `node server/src/index.js`）
- **Node 版本**：24
- **端口**：使用平台注入的 `PORT`（服务默认监听 `0.0.0.0`）
- **环境变量**：
  - `NODE_ENV=production`
  - `ADMIN_PASSWORD=你的强密码`
  - `EVENT_NAME=2027 元旦晚会`
  - `EVENT_YEAR=2027`
  - `PUBLIC_URL=https://你的线上域名`
  - `DATABASE_PATH=/app/data/gala.db`（使用 Docker 镜像时数据目录就是 `/app/data`）
- **持久化磁盘**：把平台的 Volume / Persistent Disk 挂载到 `/app/data`。如果平台不提供持久盘，实例重启或重新部署会丢失评分数据；正式活动前请确认磁盘或改用带卷的方案。

提示：

- `PUBLIC_URL` 用于生成二维码。没有设置时，大屏会用“打开大屏时的当前地址”生成二维码；如果大屏是在 `localhost` 上打开的，会给出提示，但手机无法扫码。用线上域名打开大屏时一般可用，显式设置更稳妥。
- 扫码地址建议使用 HTTPS，Cookie 在 HTTPS 下也会自动带上 `Secure` 标记。
- 免费实例可能会休眠或重新部署。活动当天请用不会自动休眠的方案，并避免在活动中途重新部署。
- 这是一个单实例 SQLite 应用，不要同时启动多个副本写同一个数据库文件。
- 本项目已带 `.github/workflows/ci.yml`，在 GitHub 上每次推送都会跑服务端测试、前端构建，以及一次 Worker dry-run 打包检查。

## 配置

Node 后端读取 `.env`（可提交的示例是 `.env.example`，真实 `.env` 已被 `.gitignore` 忽略）：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 服务端口 |
| `HOST` | `0.0.0.0` | 监听地址；本地只允许本机访问可设为 `127.0.0.1` |
| `ADMIN_PASSWORD` | 无（必填） | 主持人控台密码；未设置时服务会拒绝启动 |
| `EVENT_NAME` | `2027 元旦晚会` | 页面和结果页上的活动名称 |
| `EVENT_YEAR` | `2027` | 首页和舞台页的大年份数字 |
| `PUBLIC_URL` | 空 | 二维码使用的公开地址，不含末尾斜杠 |
| `DATABASE_PATH` | `./data/gala.db` | SQLite 文件位置；相对项目根目录，或绝对路径 |

Cloudflare Workers 版支持 `EVENT_NAME`、`EVENT_YEAR`、`PUBLIC_URL` 和 `ADMIN_PASSWORD`（Worker secret）；配置写在 `wrangler.toml` 的 `[vars]` / secret，本地开发读取 `.dev.vars`。`PORT`、`HOST`、`DATABASE_PATH` 仅用于 Node 后端。

安全相关：

- 主持人登录后拿到 12 小时有效的签名令牌，保存在 `sessionStorage`；关闭浏览器标签页或令牌过期后需要重新输入密码。
- 登录连续失败 8 次后，同一 IP 会被限流 10 分钟。
- 页面启用了 CSP、`X-Content-Type-Options`、`X-Frame-Options` 等基础安全响应头。
- 观众只会看到当前节目的参与人数和自己那一票；未公布前公开接口不返回各节目/部门的平均分。
- Node 版的 SQLite 文件 `data/gala.db` 和配套的 `-wal` / `-shm` 文件是全部评分数据；Cloudflare 版的数据在 Durable Object 存储中，没有本地数据库文件。两种后端都可以用控台导出 CSV，活动前建议先做一次导出/备份演练。

## 修改节目与文案

节目、部门、顺序都写在 [server/src/event.js](server/src/event.js)：

| 序号 | 节目 | 部门 | 形式 |
| --- | --- | --- | --- |
| 01 | 江南 | 技术部 | 合唱 |
| 02 | 我会等 | 网新部 | 合唱 |
| 03 | 隆里电丝 | 人事部 | 独唱 |
| 04 | Trouble Marker | 外联部 | 双人舞 |
| 05 | 我们俩 | 网新部 | 未填写 |
| 06 | 稻香 | 技术部 | 合唱 |
| 07 | 最炫民族风 | 宣传部 | 合唱 |

- 当前节目名按需求原文录入，包括《Trouble Marker》；如果实际曲名是《Trouble Maker》，直接改 `server/src/event.js` 里的标题，然后重新 `npm run build`。
- “我们俩”没有提供表演形式，页面只显示“网新部”，不会编造一个形式；需要的话在 `type` 字段补上。
- 活动开始、产生投票后，不要修改已有节目的 `id`（投票记录按 `id` 关联）。可以改标题、形式、顺序；新增节目也可以，但评分规则和前端文案会相应变化。
- 页面文字主要写在 `client/src`。改完标题或大量中文文案后，可以重新生成字体子集，避免新字走系统回退字体：

  ```powershell
  python -m pip install fonttools brotli
  npm run fonts
  npm run build
  ```

  字体子集脚本在 `scripts/build-fonts.py`，只包含界面实际用到的汉字和拉丁字符，体积约 350 KB；找不到的字会自动回退到系统宋体/黑体，不会显示成方块。

## 数据导出

主持人控台底部有：

- **投票明细 CSV**：每条投票的节目、所属部门、形式、分数、投票部门、是否计入、投票时间（Asia/Shanghai 时区）。
- **得分表 CSV**：部门排名、部门得分、各节目平均分、有效票数、同部门未计入票数和汇总。

两份文件都带 UTF-8 BOM，直接用 Excel 打开中文不会乱码。

## 测试

服务端测试：

```powershell
npm test
```

覆盖同部门票剔除、多节目部门平均、两位小数与同分并列、未评分节目处理、一人一节目一票、关闭/重新开放/跳过、公布门槛、主持人鉴权与登录限流、CSV 导出、重置等。当前 14 个用例。

浏览器端到端测试：

```powershell
npm run test:e2e
```

它会先构建前端，然后启动一个独立的测试服务（端口 `8790`，使用临时数据库，不碰 `data/gala.db`），用本机 Edge 或 Chrome 跑完整流程：手机登录、同部门票、有效票、回执、关闭/切换节目、全流程评分、公布/撤回、结果页、CSV 下载、重置。需要本机装有 Edge 或 Chrome；也可以用 `E2E_BROWSER_PATH` 指定浏览器路径。

同一套 E2E 也可以针对正在运行的 Worker（本地 `wrangler dev` 或已经部署的 Workers）跑，会真实走 WebSocket。测试会修改状态并在最后重置数据，**只可以对测试站点或活动前的空站点使用，不要对已经收集了现场数据的站点运行**：

```powershell
npm run build
npx wrangler dev --port 8793    # 另开一个终端
$env:E2E_BASE_URL='http://127.0.0.1:8793'
$env:E2E_ADMIN_PASSWORD='与 .dev.vars 里的 ADMIN_PASSWORD 一致'
$env:E2E_QR_HOST='gala.test'
node tests/e2e.mjs
```

对本地 Worker 跑时，需要在 `.dev.vars` 里加一行 `PUBLIC_URL=http://gala.test`；否则本机地址会触发“手机扫不了”的提示，和 E2E 的断言不一致。对线上部署跑时，把 `E2E_BASE_URL` 换成线上地址、`E2E_QR_HOST` 换成线上域名的主机部分，并设置 `E2E_ADMIN_PASSWORD`。

开发过程中还使用 axe-core 对登录、评分、回执、舞台大屏、主持人控台和结果页做过 WCAG A / AA 自动检查，均未发现违规项。

## 项目结构

```text
gala-score/
├─ client/                     Vue 3 + TypeScript + Vite 前端
│  ├─ src/
│  │  ├─ views/                VoteView / HostView / StageView / ResultsView
│  │  ├─ components/           AudienceLogin、VoteReceipt、QrPanel、ResultsBoard 等
│  │  ├─ composables/          实时状态（WebSocket + 轮询回退）
│  │  ├─ styles/               设计变量、基础样式、字体声明
│  │  └─ assets/fonts/         自托管字体子集（Noto Serif/Sans SC、Bodoni Moda）
│  └─ public/                  favicon
├─ server/                     Express 5 + better-sqlite3
│  ├─ src/
│  │  ├─ event.js              节目与部门配置
│  │  ├─ scoring.js            纯函数评分规则
│  │  ├─ app.js                公开 API、主持人 API、导出、静态资源
│  │  ├─ auth.js               密码比较、签名令牌、登录限流
│  │  ├─ db.js                 SQLite 表结构与状态
│  │  └─ index.js              启动入口
│  └─ test/                    Vitest 服务端测试
├─ cloudflare/src/             Cloudflare Worker 后端（复用 server/src 的节目与评分规则）
│  ├─ index.js                 静态资源、API 路由、安全响应头
│  ├─ room.js                  Durable Object：状态、投票、WebSocket 推送、导出
│  ├─ auth.js                  Web Crypto 密码/令牌/登录限流
│  └─ http.js                  JSON/CSV/错误响应辅助
├─ tests/e2e.mjs               Playwright 浏览器端到端测试
├─ scripts/build-fonts.py      字体子集裁剪脚本
├─ docs/screenshots/           README 截图
├─ Dockerfile / docker-compose.yml
├─ wrangler.toml               Cloudflare Workers / Durable Object 配置
├─ .github/workflows/ci.yml
├─ .env.example
└─ .dev.vars.example
```

## 实现说明

- 同步分两种模式：Node 后端没有 WebSocket，观众页 3 秒、舞台页 2 秒、结果页 3 秒、控台 3 秒轮询；Cloudflare Worker 的 `/api/state` 会返回 `realtime: true`，公开页面改为常驻一条 `/api/ws` WebSocket，状态一变由 Durable Object 直接推送。WebSocket 断开时自动退回较慢的 HTTP 轮询并重连；页面回到前台时会立即刷新或请求一次当前状态。主持人控台在两种后端下都保持 3 秒轮询。
- Cloudflare 版把同一份公开状态推给所有 WebSocket 连接，不在推送里携带个人 `myVote`；观众的 `myVote` 来自初始 HTTP 状态，并只在当前节目不变时本地保留，节目切换后自动清空。这样 100 个连接也只序列化一份公共状态。
- Cloudflare Worker 直接复用 `server/src/scoring.js` 和 `server/src/event.js`，评分规则和节目配置没有第二份实现；两个后端各自有独立的状态存储，不能互相切换同一批数据。
- 没有引入 UI 组件库或图表库。视觉语言是深松墨、米纸、朱砂印章的节目单/选票系统：节目单、评分格、回执、结果纸张都是手写 CSS，避免大圆角卡片和通用 SaaS 模板感。
- 字体全部本地自托管，生产环境不依赖 Google Fonts 或任何 CDN；中文主字体使用 Noto Serif SC / Noto Sans SC，年份和分数使用 Bodoni Moda。
- 二维码在浏览器本地用 `qrcode` 生成；观众扫描后不需要任何第三方服务。
- 观众评分使用匿名 HttpOnly Cookie 识别设备，不收集姓名、手机号或微信信息。
- 同部门票在写入时记为 `counted=0`，接口和导出里都保留记录；所有统计只聚合 `counted=1`。

## 已知边界

- 没有接入真实身份系统；“同部门”由观众自己选择，清理 Cookie 后可以再次投票。这是为了保证现场扫码的顺畅，同时满足“同部门票不计入”的规则。更高安全要求请接统一身份认证。
- 单场活动：Node 版是单实例 SQLite，Cloudflare 版是单个 Durable Object；不面向同时举办多场活动或多个租户，两种后端的状态也不互通。
- Cloudflare 版的实时推送依赖 WebSocket；受限网络下会退回较慢的轮询。`*.workers.dev` 在中国大陆的访问情况需要在活动前用现场手机流量实测，必要时绑定自定义域名。
- 页面不提供在线上修改节目单或部门的功能；活动前编辑 `server/src/event.js` 即可。
- 舞台大屏适合 16:9 投影，已针对 1920×1080、1600×900、1366×768 和 1280×720 调整结果页排版；其他比例可能需要在浏览器里缩放。
- 主持人密码只有一个，没有多账号/操作审计日志；适合小型晚会。
- 结果是按展示的两位小数比较的；如果希望用未舍入原始值排序，需要修改 `server/src/scoring.js` 并重新测试。

## 第三方资源

字体和图标等第三方资源的来源与许可信息见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
