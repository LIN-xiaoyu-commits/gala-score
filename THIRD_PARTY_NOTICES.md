# 第三方资源与许可

本项目使用了以下开源字体、图标和软件包。完整的许可文本保存在 `licenses/` 目录，原始版权归各自作者所有。

## 字体

界面中的中文衬线体、中文无衬线体和拉丁展示字体均为自托管 WOFF2 子集，由 `scripts/build-fonts.py` 从 Google Fonts 的原始字体文件裁剪生成，只包含本页面用到的字符。

| 字体 | 来源 | 许可 | 许可文件 |
| --- | --- | --- | --- |
| Noto Serif SC（思源宋体） | https://github.com/google/fonts/tree/main/ofl/notoserifsc | SIL Open Font License 1.1 | [licenses/OFL-NotoSerifSC.txt](licenses/OFL-NotoSerifSC.txt) |
| Noto Sans SC（思源黑体） | https://github.com/google/fonts/tree/main/ofl/notosanssc | SIL Open Font License 1.1 | [licenses/OFL-NotoSansSC.txt](licenses/OFL-NotoSansSC.txt) |
| Bodoni Moda | https://github.com/google/fonts/tree/main/ofl/bodonimoda | SIL Open Font License 1.1 | [licenses/OFL-BodoniModa.txt](licenses/OFL-BodoniModa.txt) |

生成的文件位于 `client/src/assets/fonts/`。如需修改活动标题或大量界面文案，请重新运行 `npm run fonts`，具体见 README。

## 图标

- **Phosphor Icons for Vue**：MIT，Copyright (c) 2020 Phosphor Icons。来源：https://github.com/phosphor-icons/vue。许可全文见 [licenses/MIT-Phosphor-Icons.txt](licenses/MIT-Phosphor-Icons.txt)。

## 运行时依赖

| 包 | 版本 | 用途 | 许可 | 许可文件 |
| --- | --- | --- | --- | --- |
| Vue | 3.5.x | 前端框架 | MIT | [licenses/MIT-vue.txt](licenses/MIT-vue.txt) |
| Vue Router | 4.6.x | 前端路由 | MIT | [licenses/MIT-vue-router.txt](licenses/MIT-vue-router.txt) |
| qrcode | 1.5.x | 浏览器端二维码生成 | MIT | [licenses/MIT-qrcode.txt](licenses/MIT-qrcode.txt) |
| Express | 5.3.x | HTTP 服务 | MIT | [licenses/MIT-express.txt](licenses/MIT-express.txt) |
| better-sqlite3 | 13.2.x | SQLite 存储 | MIT | [licenses/MIT-better-sqlite3.txt](licenses/MIT-better-sqlite3.txt) |
| cookie-parser | 1.4.x | 观众匿名 Cookie 解析 | MIT | [licenses/MIT-cookie-parser.txt](licenses/MIT-cookie-parser.txt) |
| dotenv | 18.x | 读取 `.env` 配置 | BSD-2-Clause | [licenses/BSD-2-Clause-dotenv.txt](licenses/BSD-2-Clause-dotenv.txt) |

构建和测试工具（Vite、TypeScript、vue-tsc、Vitest、Supertest、Playwright Core、concurrently 等）及其传递依赖的许可信息，以 `package-lock.json` 中锁定的版本和各自包内的 LICENSE 文件为准；这些工具不会作为运行时服务的一部分向观众分发。

## 其他

- 页面中的“岁”字印章、节目单排版、评分格、回执和结果纸张均为项目内手写 CSS/HTML，没有使用第三方 UI 模板或图片素材。
- 背景颗粒纹理 `client/src/assets/grain.png` 由项目内的简单随机噪声脚本生成。
