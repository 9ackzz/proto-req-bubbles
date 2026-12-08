# proto-req-bubbles v2.0.0

> 原型需求气泡（可编辑版） · **当前版本 v2.0.0（稳定版）**

![version](https://img.shields.io/badge/version-2.0.0-orange) ![license](https://img.shields.io/badge/license-MIT-blue)

给 HTML 原型加一层**元素级需求标注**：橙色编号气泡锚定到具体 DOM 元素，点击气泡在右上角浮层查看单条需求（标题 / 摘要 / 详细规则）。标注内容**密码保护编辑**（默认 `123456`，防止研发随意改），随手改自动存 localStorage（刷新不丢）；右下角「导出标注」按钮把页面与全部最新标注导出为新 HTML（时间戳命名，不覆盖历史）。

原生 DOM/CSS，零运行时依赖。

## 功能特性

- **元素级锚定**：气泡绑定到具体按钮 / 区块 / 表单项，支持页面、弹层、状态多作用域，弹层打开时气泡集合自动切换。
- **密码保护编辑**：编辑需密码，错误提示「密码错误，请联系产品经理」；规则每行一条，支持「恢复默认」。
- **删除 / 新增（页面内按钮）**：编辑态「删除本条」彻底移除需求与锚点；右下角「＋新增」进入拾取模式，点选页面元素自动生成稳定 CSS 选择器作为锚点。
- **编辑与导出解耦**：随手改标注自动存本地，只有点「导出标注」才生成文件，不必每次改都另存一份。
- **稳健导出**：点导出只弹代码浮层（textarea 展示完整源码，可「复制全部代码」）；点浮层内「下载 HTML 文件」才调系统选地址（Windows 下走 `showSaveFilePicker`）。内嵌预览（iframe）环境会显示橙色警示条，提示改用复制或外部浏览器打开。
- **防注入 / 防残留**：需求文本一律 `textContent` 渲染；所有动态节点带 `data-prb-owned`，导出序列化前从克隆 DOM 剥离，避免重开页面双重挂载。

## 文件结构

```
.
├── SKILL.md                      # WorkBuddy 技能定义（触发词 / 用法 / 工程约束）
├── assets/
│   ├── proto-req-bubbles.css     # 气泡 / 浮层 / 编辑表单 / 密码弹窗 / 导出浮层样式
│   ├── proto-req-bubbles.js      # 运行时：挂载、作用域、锚点、编辑、持久化、导出
│   ├── demo.html                 # 直充商品详情页完整示例（自包含，可直接打开）
│   └── .smoke-test.js            # jsdom 回归冒烟测试（45 项断言）
└── references/
    └── bubble-spec.md            # 数据 / 视觉 / 交互 / 编辑 / 导出完整规范
```

## 快速开始

把 `assets/proto-req-bubbles.css` 与 `assets/proto-req-bubbles.js` 内联进宿主页面（或整体复制），放置带标记的需求数据块并挂载：

```html
<script>
/*PRB*/
var PRB_DATA = {          // 必须用 var：const/let 不挂到 window，运行时读不到
  "password": "123456",            // 交付前必改
  "panelTitle": "页面名 + 需求备注",
  "notes": [ { "id": "REQ-001", "title": "...", "summary": "...", "rules": ["..."] } ],
  "scopes":  { "pages": { "detail": ["REQ-001"] } },
  "anchors": { "pages": { "detail": { "REQ-001": ".gallery" } } },
  "overlayMode": "replace"
};
/*END*/
</script>
<script>
/* 运行时 proto-req-bubbles.js 先加载，再挂载 */
var prb = ProtoReqBubbles.mount({
  root: "#prototype-app",
  getContext: function () { return { page: state.page, overlay: state.overlay, states: [] }; }
});
</script>
```

> ⚠️ **脚本顺序**：运行时必须先于 `mount()` 加载。内联脚本按文档顺序同步执行，顺序反了会在 `window.ProtoReqBubbles` 尚未定义时抛 `ReferenceError`，气泡与全部按钮都不会创建。
>
> `/*PRB*/ ... /*END*/` 标记必须保留，导出写回依赖它定位数据块；标记后必须紧跟 `var PRB_DATA =`，避免误匹配页面注释里出现的开闭标记字样。

完整示例见 `assets/demo.html`。

## 使用说明

| 操作 | 入口 | 说明 |
|---|---|---|
| 查看需求 | 点击橙色气泡 | 右上角浮层显示单条需求（标题 / 摘要 / 规则） |
| 编辑 | 浮层底部「编辑」 | 输入密码 → 修改 → 保存，自动写 localStorage |
| 删除 | 编辑态「删除本条」 | 二次确认后从内存 / scopes / anchors 彻底移除 |
| 新增 | 右下角「＋新增」 | 填内容 → 点「选锚点」→ 点选页面元素 → 保存，生成递增 id |
| 导出 | 右下角「导出标注」 | 弹出代码浮层 →「复制全部代码」或「下载 HTML 文件」 |

宿主页面在切换页面、开闭弹层或重绘后调用 `prb.update()` 刷新气泡。

## v2.0.0 更新

- 编辑与导出**完全解耦**：随手改只存本地，导出独立触发。
- 页面内**删除 / 新增**标注按钮，无需再手工改数据块。
- 导出改为**两步式浮层**：导出只展示代码，点浮层「下载 HTML 文件」才选择保存地址，修复 Windows 上「点导出就抢系统选盘」的错位。
- 导出正则强制跟随 `var PRB_DATA =` 声明，运行时分隔符拆串拼接，彻底修复「导出残留已删标注」的数据一致性 BUG。
- 导出浮层新增 iframe 环境检测提示（WorkBuddy 预览沙箱下下载可能落空文件）。
- jsdom 回归测试扩展至 **45 项断言**，并补充「真实加载页面验证脚本挂载顺序」的检查。

## 验证

```bash
NODE_PATH=<含 jsdom 的 node_modules> node assets/.smoke-test.js
```

当前 45/45 通过，覆盖气泡渲染 / 浮层 / 密码 / 编辑 / 持久化 / 作用域切换 / 删除 / 新增 / 导出剔除被删项等。

## License

MIT
