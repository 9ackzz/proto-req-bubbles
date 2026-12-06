"use strict";
/* proto-req-bubbles demo.html 的 jsdom 交互冒烟测试（v2：编辑与导出解耦） */
const fs = require("fs");
const { JSDOM, VirtualConsole } = require("jsdom");

const DEMO = "C:/Users/zhaoz/.workbuddy/skills/proto-req-bubbles/assets/demo.html";
const html = fs.readFileSync(DEMO, "utf-8");

const vc = new VirtualConsole();
const consoleWarns = [];
vc.on("jsdomError", (e) => { if (!/not implemented/i.test(String(e))) consoleWarns.push(String(e)); });
vc.on("error", (m) => consoleWarns.push(String(m)));
vc.on("warn", (m) => consoleWarns.push(String(m)));

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  url: "https://demo.local/demo.html",
  virtualConsole: vc
});
const { window } = dom;
const { document } = window;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("PASS -", name); }
  else { fail++; console.log("FAIL -", name); }
}
function click(el) {
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}
function esc() {
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
}

setTimeout(() => {
  try {
    const layer = document.querySelector("[data-prb-owned='layer']");
    const panel = document.querySelector("[data-prb-owned='panel']");
    const pwmask = document.querySelector("[data-prb-owned='pwmask']");
    const toast = document.querySelector("[data-prb-owned='toast']");
    const fab = document.querySelector("[data-prb-owned='fab']");
    const fabAdd = document.querySelector("[data-prb-owned='fab-add']");

    ok(!!layer && !!panel && !!pwmask, "动态节点全部挂载（layer/panel/pwmask）");
    ok(!!fab && fab.textContent === "导出标注", "独立导出按钮存在（右下角 FAB）");
    ok(layer.querySelectorAll(".prb-bubble").length === 5, "详情页作用域显示 5 个气泡");
    ok(panel.hidden === true, "浮层默认隐藏");

    /* 点击气泡打开浮层 */
    click(layer.querySelector("[data-prb-id='REQ-002']"));
    ok(panel.hidden === false, "点击气泡后浮层显示");
    ok(panel.textContent.includes("编辑入口权限控制"), "浮层内容为 REQ-002 标题");
    ok(!!panel.querySelector("[data-prb-action='edit']"), "浮层底部有「编辑」按钮");
    ok(!panel.querySelector("[data-prb-action='export']"), "浮层底部不再有「保存到文件」（已解耦）");
    ok(layer.querySelector("[data-prb-id='REQ-002']").classList.contains("active"), "活动气泡高亮");

    /* 编辑 → 密码弹窗 */
    click(panel.querySelector("[data-prb-action='edit']"));
    ok(pwmask.hidden === false, "点编辑弹出密码框");

    /* 错误密码 */
    const pwinput = pwmask.querySelector("input");
    pwinput.value = "wrong";
    click(pwmask.querySelector(".prb-btn-primary"));
    ok(pwmask.hidden === false && pwmask.textContent.includes("密码错误"), "错误密码显示红字提示");

    /* 正确密码 → 编辑表单 */
    pwinput.value = "123456";
    click(pwmask.querySelector(".prb-btn-primary"));
    ok(pwmask.hidden === true, "正确密码后弹窗关闭");
    ok(!!document.getElementById("prb-edit-title"), "进入编辑表单");

    /* 编辑中点导出 → 拦截 */
    click(fab);
    ok(toast.textContent.includes("请先保存或取消"), "编辑中点导出被拦截并提示");
    ok(!!document.getElementById("prb-edit-title"), "拦截后仍停留在编辑表单");

    /* 修改并保存 */
    document.getElementById("prb-edit-title").value = "编辑入口权限控制（V2 修订）";
    document.getElementById("prb-edit-rules").value = "规则A\n规则B\n";
    click(panel.querySelector("[data-prb-action='save']"));
    ok(!document.getElementById("prb-edit-title"), "保存后退出编辑表单");
    ok(panel.textContent.includes("V2 修订"), "浮层显示修改后的标题");

    /* localStorage 持久化 */
    const stored = JSON.parse(window.localStorage.getItem("prb_v1::demo"));
    const saved = stored.find((n) => n.id === "REQ-002");
    ok(saved && saved.title.includes("V2 修订") && saved.rules.join("|") === "规则A|规则B", "localStorage 写入最新内容（无需存文件）");

    /* 切换气泡 */
    click(layer.querySelector("[data-prb-id='REQ-001']"));
    ok(panel.textContent.includes("主图规范"), "点其他气泡替换为 REQ-001 内容");

    /* 弹层作用域切换 */
    click(document.getElementById("buyBtn"));
    ok(layer.querySelectorAll(".prb-bubble").length === 1, "确认弹层打开后只剩 1 个气泡（replace 模式）");
    ok(layer.querySelector("[data-prb-id='REQ-006']") !== null, "弹层作用域显示 REQ-006");
    ok(panel.hidden === true, "上下文切换后浮层自动关闭");

    click(layer.querySelector("[data-prb-id='REQ-006']"));
    ok(panel.textContent.includes("提交防重"), "弹层内气泡可打开需求");

    /* 恢复默认（还原当前 REQ-006；REQ-002 修改保留） */
    click(panel.querySelector("[data-prb-action='edit']"));
    pwinput.value = "123456";
    click(pwmask.querySelector(".prb-btn-primary"));
    click(panel.querySelector("[data-prb-action='reset']"));
    const stored2 = JSON.parse(window.localStorage.getItem("prb_v1::demo"));
    const r6 = stored2.find((n) => n.id === "REQ-006");
    const r2 = stored2.find((n) => n.id === "REQ-002");
    ok(r6 && r6.title === "提交防重与二次确认", "恢复默认还原当前需求 REQ-006");
    ok(r2 && r2.title.includes("V2 修订"), "其他需求的修改不受恢复默认影响");

    /* 关闭弹层回到页面作用域 */
    click(document.getElementById("confirmSubmit"));
    ok(layer.querySelectorAll(".prb-bubble").length === 5, "弹层关闭后恢复 5 个气泡");

    /* Esc 关闭浮层 */
    click(layer.querySelector("[data-prb-id='REQ-001']"));
    esc();
    ok(panel.hidden === true, "Esc 关闭浮层");

    /* ===== 删除功能（页面内按钮） ===== */
    window.confirm = () => true;
    click(layer.querySelector("[data-prb-id='REQ-005']"));
    click(panel.querySelector("[data-prb-action='edit']"));
    pwinput.value = "123456";
    click(pwmask.querySelector(".prb-btn-primary"));
    ok(!!panel.querySelector("[data-prb-action='delete']"), "编辑态底部有「删除本条」按钮");
    const beforeDel = layer.querySelectorAll(".prb-bubble").length;
    click(panel.querySelector("[data-prb-action='delete']"));
    ok(layer.querySelectorAll(".prb-bubble").length === beforeDel - 1, "删除后气泡数量 -1");
    ok(layer.querySelector("[data-prb-id='REQ-005']") === null, "被删气泡从页面移除");
    const storedDel = JSON.parse(window.localStorage.getItem("prb_v1::demo"));
    ok(!storedDel.some((n) => n.id === "REQ-005"), "删除后 localStorage 不再包含该标注");

    /* ===== 新增功能（页面内按钮 + 选锚点表单） ===== */
    click(fabAdd);
    ok(!!document.getElementById("prb-add-title"), "点 ＋新增 打开新增表单");
    ok(!!panel.querySelector("[data-prb-action='pick']"), "新增表单含「选锚点」按钮");
    document.getElementById("prb-add-title").value = "售后时效承诺";
    document.getElementById("prb-add-summary").value = "下单后 7 日内发货。";
    document.getElementById("prb-add-rules").value = "超时自动补偿券";
    document.getElementById("prb-add-anchor").value = "#editBtn";
    document.getElementById("prb-add-scope").value = "page";
    const beforeAdd = layer.querySelectorAll(".prb-bubble").length;
    click(panel.querySelector("[data-prb-action='add']"));
    ok(layer.querySelectorAll(".prb-bubble").length === beforeAdd + 1, "新增后气泡数量 +1");
    const storedAdd = JSON.parse(window.localStorage.getItem("prb_v1::demo"));
    const added = storedAdd.find((n) => n.title === "售后时效承诺");
    ok(!!added && added.id === "REQ-007", "新增标注生成递增 id REQ-007");
    ok(added && added.rules.join("|") === "超时自动补偿券", "新增标注包含规则");

    ok(consoleWarns.length === 0, "无 console 报错/警告（实际: " + JSON.stringify(consoleWarns.slice(0, 3)) + "）");

    /* ===== 导出流程（stub blob 捕获） ===== */
    let captured = null;
    window.URL.createObjectURL = (blob) => { captured = blob; return "blob:fake"; };
    window.URL.revokeObjectURL = () => {};
    click(fab);

    setTimeout(async () => {
      try {
        ok(!!captured, "点导出后生成下载内容");
        if (captured) {
          let text;
          if (typeof captured.text === "function") text = await captured.text();
          else text = await new Promise((res) => {
            const fr = new window.FileReader();
            fr.onload = () => res(fr.result);
            fr.readAsText(captured);
          });
          ok(text.includes("V2 修订") && text.includes("规则A"), "导出内容包含最新编辑的标注");
          ok(text.includes("/*PRB*/") && text.includes("var PRB_DATA"), "导出内容含标记与最新 PRB_DATA");
          ok(!text.includes('"REQ-005"'), "导出内容已剔除被删标注 REQ-005");
          ok(text.includes("REQ-007") && text.includes("售后时效承诺"), "导出内容包含新增标注 REQ-007");
          ok(!text.includes('data-prb-owned="layer"') && !text.includes("<div class=\"prb-bubbles\""), "导出内容无烤入的动态气泡层");
          ok(!/<div[^>]*class="[^"]*prb-toast[^"]*"[^>]*>[^<]+/.test(text), "toast 内容未烤入文件");
        }
        ok(toast.textContent.includes("已导出"), "导出后 toast 提示成功");
        console.log("\n结果: " + pass + " 通过, " + fail + " 失败");
        process.exit(fail === 0 ? 0 : 1);
      } catch (error) {
        console.error("导出测试异常:", error);
        process.exit(1);
      }
    }, 400);
  } catch (error) {
    console.error("测试执行异常:", error);
    process.exit(1);
  }
}, 300);
