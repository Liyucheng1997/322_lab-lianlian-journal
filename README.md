# 恋恋手账本

一个网页版手账本：多套手账模板、带 3D 翻页动画的书本、内置静态/动态贴画、可自由拖拽排版，用本地 Codex 图片生成把照片抠成贴纸的"AI 贴画"，以及把**纸质手账扫描成可编辑电子版**（类似 GoodNotes）。

## 快速开始

```bash
npm install
npm run dev
```

- 前端：http://localhost:5173（Vite）
- API：http://localhost:3721（Express，前端通过 Vite 代理访问 `/api` 和 `/custom-stickers`）

`npm run dev` 会同时启动两者。只要前端不需要自定义贴画，也可以单独 `npm run dev:web`。

## 自定义贴画依赖：本地 Codex

自定义贴画走本地 `codex` CLI 的内置 `image_gen`，消耗的是你的 Codex 订阅额度，不需要配置任何 API Key。

- 需要全局安装并登录：`npm i -g @openai/codex`，然后 `codex login`
- 服务端会在本机所有 Codex CLI 里挑**版本号最新**的那个：Codex 桌面版自带的（`Program Files\WindowsApps\OpenAI.Codex_*\app\resources\codex.exe`、`%LOCALAPPDATA%\OpenAI\Codex\bin\**\codex.exe`）、npm 全局装的 `codex.js`，最后是 PATH 里的 `codex`；也可以用环境变量 `CODEX_BIN` 指定。旧版 CLI 不认识 `config.toml` 里的新模型，会直接报 `model_not_found`
- 每次生成 = 一次 `codex exec --json -i <照片> "<提示词>"`，生成图会落到 `~/.codex/generated_images/<thread_id>/`，服务端据此取图

三种模式：

| 模式 | 输入 | 产出 |
| --- | --- | --- |
| 抠出主体 | 一张照片 | 1 张透明底贴纸 |
| 拆分元素 | 一张照片 | N 张贴纸（照片里每个元素一张） |
| 文字生成 | 一段描述 | 1 张或多张贴纸 |

流程：Codex 生成"纯白底 + 白色模切边"的贴纸图 → 服务端用 sharp 从四边洪水填充去底成透明 PNG → 拆分模式再做连通域切分 → 存到 `server/data/custom/`，索引在 `index.json`。

## 扫描纸质手账

书架点"扫描纸质手账"（或编辑器顶栏"扫描添加"），拖入手机拍的照片或扫描 App 导出的 PDF：

1. **找边 + 透视矫正**：自动找纸张四个角（亮区最大连通域的四个极点），可以手动拖四个蓝点微调；横着拍的会自动识别为"左右两页"，拆成两页
2. **画质**：去阴影（默认，保留纸色）/ 原色 / 纯白 / 黑白。原理是降采样 + 最大值滤波 + 模糊估出"纯纸张"光照图，再用原图除以它
3. **页面比例**：自动（离手账页比例 ±28% 内就铺满，否则保持原比例留纸色边）/ 铺满 / 原比例
4. **拆分笔迹**（可选，之后也能在页面面板重做或还原）：把每一块字迹、贴纸、照片切成透明底的"原稿块"，原位置补上纸色。块可以拖动、缩放、旋转、删除；按行 / 按段 / 按区域三种粒度

全部在浏览器里完成，照片不上传。图片存在 IndexedDB，元素里只存 `asset:<id>` 引用。

编辑（GoodNotes 式）：

- 顶部工具条：选择（V）、钢笔（P，支持数位板压感）、荧光笔（H）、修正带（C，自动取纸色盖住原稿字迹）、橡皮擦（E，按笔画擦）
- 选中一个原稿块 → "识别为可编辑文字"：本地 Codex 读出手写内容，换成同位置、同颜色的手写字体文字
- 页面面板 → "识别本页文字"：整页转写，之后在书架搜索框里能搜到这一页
- `Ctrl+Z` / `Ctrl+Shift+Z` 撤销重做（拖动、输入会自动合并成一步）
- "导出备份"把扫描图一起打包进 JSON（data URL），换电脑可完整恢复

文字识别走 `POST /api/ocr`（multipart `image` + `scope=page|block`），后台调用 `codex exec` 看图转写，结果用 `/api/jobs/:id` 轮询。

## 目录结构

```
server/
  index.ts       Express API：生成任务、贴纸库 CRUD、静态文件
  codex.ts       调用 codex exec 并定位生成的图片
  imageproc.ts   去底（洪水填充）、连通域拆分、裁剪
  data/custom/   自定义贴纸（png + index.json）
src/
  data/templates.tsx   手账模板（封面 + 内页样式 + 装饰）
  data/stickers.tsx    内置 SVG 贴画（静态 + 自带动画）
  store/journal.ts     zustand 状态（IndexedDB 持久化、撤销重做、手写笔迹）
  store/ui.ts          弹窗、提示
  lib/scan.ts          找边、透视矫正、去阴影、拆分笔迹（纯前端图像处理）
  lib/scanPages.ts     扫描图 → 手账页（存图、拆分 / 还原）
  lib/db.ts            IndexedDB：手账数据 + 图片资源（asset:<id>）
  lib/ink.ts           perfect-freehand 笔迹、橡皮擦命中
  lib/backup.ts        含图片的备份导出 / 导入
  lib/pdf.ts           PDF → 图片（pdf.js，按需加载）
  components/Library.tsx      书架首页 + 搜索
  components/ScanImport.tsx   扫描导入窗口（四角编辑、预览、选项）
  components/Book.tsx         react-pageflip 翻页书（按舞台大小缩放）
  components/PageView.tsx / ElementView.tsx / InkLayer.tsx   页面、可拖拽元素、手写层
  components/Toolbar.tsx / ToolPalette.tsx / Sidebar.tsx / PagePanel.tsx / Inspector.tsx
```

## 操作提示

- 编辑模式：点击页面选中"当前页"，点击/拖拽贴画进页面；选中元素后可拖动、右下角缩放、顶部圆点旋转（按 Shift 吸附 15°）；`Delete` 删除，方向键微调，`Ctrl+D` 复制
- 翻阅模式：拖动页角或点击页面翻页；任何模式下 `←` `→` 也能翻页
- 模板可以应用到整本，也可以只给当前页换模板
- 任何元素都能加整体动效（弹跳 / 漂浮 / 心跳 / 旋转…），和贴画自带动画可叠加
- 手账数据和扫描图保存在浏览器 IndexedDB（旧版 localStorage 数据首次打开时自动迁移），可用右上角"…"里的导出 / 导入备份
- 界面按苹果式简约设计语言：单一主题蓝 + 中性灰、白底大圆角卡片、胶囊控件；右上角可切换深色模式

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `API_PORT` | API 端口，默认 3721 |
| `CODEX_BIN` | 自定义 codex 可执行文件路径 |
| `CODEX_HOME` | Codex 数据目录，默认 `~/.codex` |


## GitHub Pages 在线版

https://liyucheng1997.github.io/322_lab-lianlian-journal/

在线编辑、模板、内置贴画、翻页、扫描导入（找边 / 去阴影 / 拆分笔迹）与备份导入导出均在浏览器运行；AI 贴画和手写文字识别需本机 Codex 服务。

`npm run build -- --mode pages` 构建纯静态版；普通构建保留本机服务功能。
