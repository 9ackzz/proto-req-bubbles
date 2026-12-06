---
name: proto-req-bubbles
description: 为 HTML 页面原型添加可定位、可编辑、可删除、可新增的需求气泡标注层。页面上只显示锚定到具体元素的编号气泡，点击气泡在右上角查看单条需求（标题/摘要/规则）；浮层内「编辑」需密码（默认 123456），「删除本条」可删除该标注；右下角「＋新增」可新增标注（含点选页面元素自动生成锚点）；改动自动存 localStorage 随手改；右下角独立「导出标注」按钮一键把页面与全部最新标注存为新 HTML 文件（时间戳命名）。当用户要求给原型加需求气泡、需求备注、需求标注、交互标注、原型走查标注，或要求标注内容可编辑/可删/可增/需密码/不能让研发随便改/导出交付时使用。This skill should be used when annotating HTML prototypes with element-anchored requirement bubbles that support password-protected editing, in-page delete and add, local persistence, and export back into the HTML file via a standalone export button.
agent_created: true
---

# 原型需求气泡（可编辑版）

## Overview

为现有 HTML 原型增加独立的**元素级需求标注层**：橙色编号气泡锚定到具体 DOM 元素，点击气泡在右上角浮层查看单条需求（标题 + 摘要 + 详细规则）。浮层内可**密码保护编辑**（默认 `123456`，防研发随意改），改动自动存 localStorage（刷新不丢，随手改无需存文件）；右下角独立「导出标注」按钮一键把页面与全部最新标注存为新 HTML（时间戳命名，不覆盖历史）。同一时间只显示一条备注；弹层打开时气泡集合自动切换到弹层作用域。

来源：气泡/作用域/锚点引擎源自开源 annotate-html-requirements（已重构），密码编辑/持久化/导出能力源自 dev-notes-card。

## When to Use

- 用户要求"给原型加需求气泡 / 需求备注 / 标注"，且希望**定位到具体元素**（某个按钮、某个区块）而非整页说明卡
- 用户要求标注内容"可编辑、需密码、不能让研发随便改"
- 用户要求标注"保存、导出、存进 HTML、随页面交付"
- 元素级 UI 走查、逐点向研发确认交互细节的场景

不要用于：整页/模块级的开发对接总说明（用 dev-notes-card，两者互补）；客户可见的产品文案。

## How to Use

### 1. 调研原型（只读）

- 检查页面结构、弹层、状态变化和稳定 DOM 锚点（语义类名、`data-*`、明确 ID；禁用 `nth-child` 和易消失文本节点）。
- 区分页面、弹层、状态作用域，避免跨上下文重复备注。
- 按"用户明确决定 > 已验证的原型行为 > 现有文档 > 推断"确定口径；推断必须标记为待确认。

### 2. 建模需求

每条需求默认字段为 `id` / `title` / `summary` / `rules[]`，**不默认生成**验收标准、优先级或状态标签。数据结构、scopes/anchors 语义见 `references/bubble-spec.md`。

### 3. 接入备注层

从 `assets/` 复制 `proto-req-bubbles.css`（`.prb-*` 样式）与 `proto-req-bubbles.js`（运行时）到宿主页面（或整体内联），然后在宿主页面中放置带标记的需求数据块并挂载：

```html
<script>
/*PRB*/
var PRB_DATA = {          // 必须用 var：const/let 不挂到 window，运行时读不到（会静默显示 0 个气泡）
  "password": "123456",            // 交付前必改
  "panelTitle": "页面名 + 需求备注",
  "notes": [ { "id": "REQ-001", "title": "...", "summary": "...", "rules": ["..."] } ],
  "scopes":  { "pages": { "detail": ["REQ-001"] }, "overlays": { "confirm": ["REQ-002"] } },
  "anchors": { "pages": { "detail": { "REQ-001": ".gallery" } },
               "overlays": { "confirm": { "REQ-002": "#confirmSubmit" } } },
  "overlayMode": "replace"
};
/*END*/
</script>
<script>
var prb = ProtoReqBubbles.mount({
  root: "#prototype-app",
  getContext: function () {
    return { page: state.page, overlay: state.overlay, states: [] };
  }
});
</script>
```

要点：

- `/*PRB*/ ... /*END*/` 标记必须保留——导出写回依赖它在源码中定位并替换需求数据。
- 宿主完成页面切换、弹层开闭或重绘后调用 `prb.update()`。
- `assets/demo.html` 是完整可运行示例（直充商品详情页原型，含弹层作用域演示），接入时照抄其组装方式。

### 4. 编辑与导出行为（内置，无需开发）

**编辑与导出完全解耦**：标注随手改（自动本地保存），导出是独立功能，需要交付时才点。

- **查看态**：气泡 + 单条浮层，底部只有「编辑」按钮。
- **编辑**：点「编辑」→ 密码弹窗（错误提示"密码错误，请联系产品经理"）→ 表单编辑标题/摘要/规则（规则每行一条）→「保存」写 localStorage 并回查看态；「取消」放弃；「恢复默认」从原始 PRB_DATA 还原本条。改多少条、改多少次都行，不需要保存文件。
- **编辑中防护**：Esc 不关闭浮层；点其他气泡提示"请先保存或取消"；点关闭按钮需 confirm 放弃。
- **删除（页面内按钮）**：编辑态底部「删除本条」（密码保护下）→ confirm 二次确认后，从内存、scopes 各作用域、anchors 中彻底移除该需求，气泡立即消失，写 localStorage；之后点导出即带走"无此条"的结果。删除不可恢复（可用导出文件还原）。
- **新增（页面内按钮）**：右下角「＋新增」悬浮按钮 → 打开新增表单：填标题/摘要/规则/作用域（page/弹层）、点「选锚点」进入拾取模式（全屏遮罩 + 悬停高亮，点击任意元素自动生成稳定 CSS 选择器，可手动改）→「保存」生成递增 id（如 `REQ-007`）、push 进 notes、写入 anchors 与当前作用域数组、立即渲染新气泡、存 localStorage。不指定锚点时气泡显示在页面左上角（仍可查看/编辑/导出）。
- **导出（独立按钮）**：页面右下角常驻「导出标注」悬浮按钮。**点击仅弹出代码浮层，不会立即下载、不会立即弹系统存盘对话框**（这是刻意设计：Windows 下 Chrome/Edge 若开启"下载前询问保存位置"，一点导出就自动弹系统存盘 + toast，用户会误以为 BUG）。时间戳文件名（如 `recharge-detail-20260920-170301.html`）；fetch 源码失败时用剥离动态节点后的克隆 DOM 兜底；标记验证通过才写文件，绝不留 0 字节残文件。编辑未完成时点导出会提示先保存或取消。
- **导出必弹代码浮层（健壮性 + 正确触发保存）**：点击导出后必在当前页内弹「导出标注 · 完整 HTML 代码」浮层，用 `<textarea>` 展示完整源码（含 PRB_DATA / 原型主体 / 运行时），并提供三个按钮：
  - **「复制全部代码」**：复制整段 HTML 源码。
  - **「下载 HTML 文件」**：**真正的保存触发点**——优先调系统 `showSaveFilePicker`（Windows 体验最佳，显式"选择文件地址"），用户取消则留在浮层；浏览器不支持（如 `file://` 或非安全上下文）时降级为 blob 下载。**选择保存位置这个动作只发生在这里，不发生在点击导出时。**
  - **「关闭」**：关闭浮层。
  - **原因**：WorkBuddy 预览沙箱 iframe 或 `file://` 下 blob 自动下载常被静默拦截，仅靠 toast 会让用户以为"导出是空的"；同时"点击即存盘"会抢走本应属于按钮的系统选盘时机。浮层 + 按钮分层既保证可见非空代码，又把保存时机交还给用户。
  - **预览环境检测提示（iframed）**：浮层会检测 `window.self !== window.top`（即处于 WorkBuddy 预览等内嵌 iframe）。若是，则在浮层内显示橙色警示条，明确告知「内嵌预览可能拦截下载，点下载易得空文件；建议用『复制全部代码』或改用外部浏览器打开本文件再导出」。外部浏览器（顶层页面）不显示该提示。

### 5. 验证

按 `references/bubble-spec.md` 末尾的验证清单逐项检查：气泡数量与锚点警告、单条浮层开关、密码错误路径、编辑保存后刷新仍在（localStorage）、导出文件独立打开数据正确且无双重气泡层。

## 工程约束

- 原生 DOM/CSS，零运行时依赖；`prb-` 前缀隔离样式与事件。
- 备注层事件不得提交表单、保存数据、改变筛选、导航或修改原型业务状态。
- 所有动态挂载节点（气泡层/浮层/密码弹窗/toast）带 `data-prb-owned`；导出序列化前从克隆中剥离，防止重开页面双重挂载。
- 需求文本一律 `textContent` 渲染，防注入。
- 锚点缺失时隐藏对应气泡并在 console 输出可定位警告（需求 ID + 上下文 + 选择器）。
- localStorage 按文件名隔离（`prb_v1::<文件名>`）；导出的新文件首次打开时读取内嵌数据，与编辑态无缝衔接。
- **自包含打包的脚本顺序（关键坑）**：把运行时内联进宿主页做自包含文件时，**运行时 `<script>` 必须排在任何 `ProtoReqBubbles.mount(...)` 调用之前**。HTML 按内联脚本顺序同步执行，若 mount 先于运行时，会因 `ProtoReqBubbles` 未定义而抛 `ReferenceError`，导致整段挂载失败——气泡、导出按钮、＋新增按钮全部不创建（页面看着"什么都没有"）。正确顺序：运行时 → `/*PRB*/ var PRB_DATA` → mount。修改/重建宿主文件后，务必用 jsdom 实际加载页面验证 `.prb-bubble` 数量、`[data-prb-owned="fab"]`（导出）与 `.prb-fab-add`（＋新增）均存在，不能只跑运行时隔离冒烟测试。

### 导出写回的正确性约束（关键坑）

- 数据块标记 `/*PRB*/ ... /*END*/` 之间**必须紧跟 `var PRB_DATA =`**（也兼容 `let`/`const`）；导出正则据此精确定位，避免误匹配页面注释/文本里出现的开闭标记字样（例如集成说明、示例注释中常会写这两个标记）。
- 运行时代码内部用**拆串拼接**构造这些分隔符（`"/*PRB" + "*/"`），确保运行时源码中不存在连续字面量，导出序列化页面时不会反向干扰正则。
- 宿主页面里若用 HTML 注释写"复制 `/*PRB*/.../*END*/` 数据块"之类的说明，导出仍安全（因为正则要求其后紧跟 `var PRB_DATA`）；但为彻底干净，建议这类注释不要原样写开闭标记。
- 修改运行时后必须跑 `assets/.smoke-test.js`（jsdom 回归，需 `NODE_PATH` 指向含 jsdom 的 node_modules）；当前覆盖气泡/浮层/密码/编辑/持久化/作用域切换/删除/新增/导出剔除被删项等共 45 项断言。

## Resources

- `assets/proto-req-bubbles.css` — 气泡/浮层/编辑表单/密码弹窗/toast 样式（`prb-` 前缀）
- `assets/proto-req-bubbles.js` — 运行时：挂载、作用域、锚点、定位、编辑、持久化、导出
- `assets/demo.html` — 直充详情页完整自包含示例（原型样式 + 内联运行时 + PRB_DATA），可直接打开预览，也是组装参考
- `assets/.smoke-test.js` — jsdom 回归冒烟测试（45 项断言，覆盖气泡/浮层/密码/编辑/持久化/作用域切换/删除/新增/导出剔除被删项；运行需 NODE_PATH 指向含 jsdom 的 node_modules）。修改运行时后必跑
- `references/bubble-spec.md` — 数据/视觉/交互/编辑/持久化/导出的完整规范与验证清单
