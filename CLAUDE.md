# 恋恋手账本 — 开发说明

Vite + React 19 + TypeScript 前端，Express + sharp 后端。`npm run dev` 同时起前端（5173）和 API（3721）。

## 关键约束

- 自定义贴画只走本地 `codex exec` 内置 image_gen（用户的 Codex 订阅额度），不要接入其他图片 API 或 Key。
- `codex exec --json` 的 `thread.started` 事件给出 thread_id，生成图固定在 `~/.codex/generated_images/<thread_id>/`；不要靠"取最新文件"定位图片。
- 服务端端口用 `API_PORT`（不能用 `PORT`：开发预览工具会把 `PORT` 设成 5173，导致和 Vite 冲突）。
- react-pageflip 只在初始化时读 props，`useMouseEvents` 等切换必须通过 `key` 重建（Book.tsx 已用 `journal.id-页数-mode` 做 key）。
- 元素坐标存的是页面百分比（x/y 中心点，w 宽度），页面固定 400×560。手写笔迹（`page.strokes`）坐标是页面像素 400×560。
- Codex CLI 要用本机版本最新的那个（server/codex.ts 会自动挑）：npm 全局的旧版 CLI 不认识 config.toml 里的新模型，会报 `model_not_found`。`-i` 接受多个值，后面不能再跟位置参数 `-`（会被当成图片）；prompt 走 stdin 即可。
- 扫描图、拆分块等图片存 IndexedDB，元素/页面里只存 `asset:<id>`，渲染用 `useAsset()`。启动时会清理没被任何手账引用的图片，所以写入图片后必须马上挂到手账上。
- 扫描处理全在浏览器（src/lib/scan.ts），不要搬到服务端：在线静态版也要能用，照片也不该上传。
- 书本按舞台大小 `transform: scale` 缩放；page-flip 用 `clientX - rect.left` 算鼠标位置，Book.tsx 在首次 pointerdown 时给它的 `ui.getMousePos` 打了除以缩放比的补丁。书本自己翻页触发的 pageIndex 变化不能再反向 `turnToPage`（否则翻不到封底）。
- 元素外层 class 用 `el-kind-${kind}`，不要用 `el-${kind}`（会和文字内容的 `.el-text` 撞名）。
- 界面遵循用户的苹果式简约设计语言（单一主题蓝、中性灰、无装饰渐变、白底 20px 圆角卡片、胶囊按钮）。颜色只用 src/index.css 里的变量；手账纸张、封面、贴画是内容，保留各自颜色。

## 校验

```bash
npx tsc -b                      # 前端类型检查
npx tsc -p tsconfig.server.json # 后端类型检查
npx tsx server/scripts/test_key.mts <含 test_cat.png 的目录>  # 去底流水线冒烟测试
```
