(function (global) {
  "use strict";

  /* ============================================================
   * ProtoReqBubbles — 原型需求气泡（可编辑版）
   * 气泡定位 + 单条浮层引擎来自 annotate-html-requirements 思路；
   * 密码保护编辑 / localStorage 持久化 / 导出写回 来自 dev-notes-card 思路。
   * 前缀 prb-；所有动态挂载节点带 data-prb-owned，导出序列化时剥离。
   * ============================================================ */

  function resolveElement(value) {
    if (typeof value === "string") return document.querySelector(value);
    return value || null;
  }

  function unique(values) {
    return values.filter(function (value, index) {
      return value && values.indexOf(value) === index;
    });
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function contextKey(context) {
    return JSON.stringify({
      page: context.page || "default",
      overlay: context.overlay || "",
      states: context.states.slice().sort()
    });
  }

  function createElement(tagName, className, textContent) {
    var element = document.createElement(tagName);
    if (className) element.className = className;
    if (textContent != null) element.textContent = textContent;
    return element;
  }

  function deepCopyNotes(notes) {
    return (notes || []).map(function (note) {
      return {
        id: note.id,
        title: note.title,
        summary: note.summary || "",
        rules: Array.isArray(note.rules) ? note.rules.slice() : []
      };
    });
  }

  function storageKeyFor() {
    var file = (location.pathname.split("/").pop() || "page").replace(/\.html?$/i, "") || "page";
    return "prb_v1::" + file;
  }

  function loadStoredNotes(fallback) {
    try {
      var raw = global.localStorage.getItem(storageKeyFor());
      if (!raw) return deepCopyNotes(fallback);
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch (error) { /* 损坏的存储直接回退 */ }
    return deepCopyNotes(fallback);
  }

  function mount(options) {
    options = options || {};
    var embedded = global.PRB_DATA && Array.isArray(global.PRB_DATA.notes)
      ? global.PRB_DATA
      : {};

    var root = resolveElement(options.root);
    var anchorRoot = resolveElement(options.anchorRoot) || document;
    if (!root) throw new Error("ProtoReqBubbles.mount requires a root element.");
    if (document.querySelector("[data-prb-owned='layer']")) {
      throw new Error("ProtoReqBubbles is already mounted.");
    }

    var pristineNotes = deepCopyNotes(embedded.notes || options.notes || []);
    var notes = loadStoredNotes(options.notes || embedded.notes || []);
    var scopes = options.scopes || embedded.scopes || {};
    var anchors = options.anchors || embedded.anchors || {};
    var password = options.password || embedded.password || "123456";
    var panelTitle = options.panelTitle || embedded.panelTitle || "需求备注";
    var getContext = typeof options.getContext === "function"
      ? options.getContext
      : function () { return { page: "default", states: [] }; };
    var overlayMode = (options.overlayMode || embedded.overlayMode) === "append" ? "append" : "replace";

    var noteMap = new Map();
    notes.forEach(function (note) {
      if (!note || !note.id || !note.title) {
        throw new Error("Every requirement note needs id and title fields.");
      }
      if (noteMap.has(note.id)) throw new Error("Duplicate requirement id: " + note.id);
      noteMap.set(note.id, note);
    });

    root.classList.add("prb-prototype");

    /* ---------- 动态节点：全部 data-prb-owned，导出时剥离 ---------- */
    var layer = createElement("div", "prb-bubbles");
    layer.setAttribute("aria-label", "原型需求气泡编号");
    layer.setAttribute("data-prb-owned", "layer");

    var panel = createElement("aside", "prb-panel");
    panel.hidden = true;
    panel.setAttribute("aria-label", panelTitle);
    panel.setAttribute("aria-live", "polite");
    panel.setAttribute("data-prb-owned", "panel");

    var pwmask = createElement("div", "prb-pwmask");
    pwmask.setAttribute("data-prb-owned", "pwmask");
    pwmask.hidden = true;
    var pwbox = createElement("div", "prb-pwbox");
    pwbox.appendChild(createElement("h3", "", "编辑验证"));
    pwbox.appendChild(createElement("p", "prb-pwtip", "请输入编辑密码以修改本条需求"));
    var pwinput = createElement("input");
    pwinput.type = "password";
    pwinput.placeholder = "请输入编辑密码";
    pwinput.maxLength = 20;
    pwinput.setAttribute("aria-label", "编辑密码");
    var pwerr = createElement("div", "prb-pwerr");
    pwerr.setAttribute("role", "alert");
    var pwbtns = createElement("div", "prb-pwbtns");
    var pwok = createElement("button", "prb-btn prb-btn-primary", "确认");
    pwok.type = "button";
    var pwcancel = createElement("button", "prb-btn prb-btn-line", "取消");
    pwcancel.type = "button";
    pwbtns.appendChild(pwok);
    pwbtns.appendChild(pwcancel);
    pwbox.appendChild(pwinput);
    pwbox.appendChild(pwerr);
    pwbox.appendChild(pwbtns);
    pwmask.appendChild(pwbox);

    var toast = createElement("div", "prb-toast");
    toast.setAttribute("data-prb-owned", "toast");
    toast.setAttribute("role", "status");

    /* 独立导出按钮：与编辑解耦，随手改标注（自动存本地），需要交付时一键导出页面+全部最新标注 */
    var fab = createElement("button", "prb-fab", "导出标注");
    fab.type = "button";
    fab.setAttribute("data-prb-owned", "fab");
    fab.setAttribute("aria-label", "导出页面与最新需求标注到 HTML 文件");

    /* 新增标注按钮：进入新增表单（含选锚点交互） */
    var fabAdd = createElement("button", "prb-fab prb-fab-add", "＋ 新增");
    fabAdd.type = "button";
    fabAdd.setAttribute("data-prb-owned", "fab-add");
    fabAdd.setAttribute("aria-label", "新增一条需求标注");

    document.body.appendChild(layer);
    document.body.appendChild(panel);
    document.body.appendChild(pwmask);
    document.body.appendChild(toast);
    document.body.appendChild(fab);
    document.body.appendChild(fabAdd);

    var state = {
      activeId: null,
      contextKey: null,
      entries: [],
      bubbles: new Map(),
      lastTriggerId: null,
      frame: null,
      editing: false,
      dirty: false,
      adding: false
    };

    /* 选锚点模式状态 */
    var picking = false;
    var pickOverlay = null;
    var lastHover = null;

    /* ---------- 上下文解析（scopes / anchors） ---------- */

    function currentContext() {
      var context = getContext() || {};
      context.page = context.page || "default";
      context.states = Array.isArray(context.states) ? context.states : [];
      return context;
    }

    function idsForContext(context) {
      var globalIds = Array.isArray(scopes.global) ? scopes.global : [];
      var pageIds = scopes.pages && Array.isArray(scopes.pages[context.page])
        ? scopes.pages[context.page]
        : [];
      var overlayIds = context.overlay && scopes.overlays && Array.isArray(scopes.overlays[context.overlay])
        ? scopes.overlays[context.overlay]
        : [];
      var baseIds = context.overlay && overlayMode === "replace"
        ? overlayIds
        : pageIds.concat(overlayIds);
      var stateIds = [];

      context.states.forEach(function (stateName) {
        if (scopes.states && Array.isArray(scopes.states[stateName])) {
          stateIds = stateIds.concat(scopes.states[stateName]);
        }
      });

      return unique(globalIds.concat(baseIds, stateIds));
    }

    function anchorMapForContext(context) {
      var pageRoot = anchors.pages || anchors;
      var pageMap = pageRoot[context.page] || {};
      var overlayMap = context.overlay && anchors.overlays
        ? anchors.overlays[context.overlay] || {}
        : {};
      var result = {};

      if (!(context.overlay && overlayMode === "replace")) Object.assign(result, pageMap);
      Object.assign(result, overlayMap);
      context.states.forEach(function (stateName) {
        if (anchors.states && anchors.states[stateName]) {
          Object.assign(result, anchors.states[stateName]);
        }
      });

      return result;
    }

    function resolveEntries(context) {
      var anchorMap = anchorMapForContext(context);
      return idsForContext(context).map(function (id, scopeIndex) {
        var note = noteMap.get(id);
        var selector = anchorMap[id];
        var target = selector ? anchorRoot.querySelector(selector) : null;

        if (!note) {
          console.warn("[prb] Unknown requirement id:", id);
          return null;
        }
        if (!target) {
          console.warn("[prb] Anchor not found, shown at corner:", id, selector || "(unanchored)");
          return {
            id: id,
            note: note,
            target: null,
            noAnchor: true,
            scopeIndex: scopeIndex,
            top: 0
          };
        }

        return {
          id: id,
          note: note,
          target: target,
          scopeIndex: scopeIndex,
          top: target.getBoundingClientRect().top
        };
      }).filter(Boolean).sort(function (left, right) {
        return left.top - right.top || left.scopeIndex - right.scopeIndex;
      });
    }

    /* ---------- 气泡渲染与定位 ---------- */

    function syncBubbleState() {
      state.bubbles.forEach(function (bubble, id) {
        var active = id === state.activeId;
        bubble.classList.toggle("active", active);
        bubble.setAttribute("aria-pressed", String(active));
      });
    }

    function renderBubbles() {
      layer.replaceChildren();
      state.bubbles.clear();

      state.entries.forEach(function (entry, index) {
        var bubble = createElement("button", "prb-bubble", String(index + 1));
        bubble.type = "button";
        bubble.setAttribute("data-prb-id", entry.id);
        bubble.setAttribute("aria-label", "查看需求 " + (index + 1) + "：" + entry.note.title);
        bubble.setAttribute("aria-pressed", "false");
        layer.appendChild(bubble);
        state.bubbles.set(entry.id, bubble);
      });

      syncBubbleState();
    }

    function rectanglesOverlap(left, right) {
      return left.left < right.right && left.right > right.left &&
        left.top < right.bottom && left.bottom > right.top;
    }

    function positionBubbles() {
      var previousBottom = -Infinity;
      var panelRect = panel.hidden ? null : panel.getBoundingClientRect();
      var noAnchorIndex = 0;

      state.entries.forEach(function (entry, index) {
        var bubble = state.bubbles.get(entry.id);
        if (!bubble) return;

        /* 无锚点（未锚定 / 锚点缺失）：固定堆叠在页面左上角 */
        if (!entry.target) {
          bubble.hidden = false;
          bubble.style.top = Math.round(6 + noAnchorIndex * 32) + "px";
          bubble.style.left = "6px";
          noAnchorIndex += 1;
          return;
        }

        var rect = entry.target.getBoundingClientRect();
        var outsideViewport = rect.bottom < 0 || rect.top > window.innerHeight ||
          rect.right < 0 || rect.left > window.innerWidth;
        bubble.hidden = outsideViewport;
        if (outsideViewport) return;

        var wantedTop = rect.top + Math.min(18, Math.max(0, rect.height / 2)) - 14;
        var top = clamp(wantedTop, 4, window.innerHeight - 32);
        top = Math.max(top, previousBottom + 4);
        top = clamp(top, 4, window.innerHeight - 32);
        var left = clamp(rect.right - 20 - (index % 2) * 32, 4, window.innerWidth - 32);

        bubble.style.top = Math.round(top) + "px";
        bubble.style.left = Math.round(left) + "px";
        previousBottom = top + 28;

        if (panelRect && rectanglesOverlap(bubble.getBoundingClientRect(), panelRect)) {
          bubble.style.left = Math.round(clamp(panelRect.left - 36, 4, window.innerWidth - 32)) + "px";
        }
      });
    }

    /* ---------- 浮层：查看态 ---------- */

    function panelIndex(entry) {
      return state.entries.indexOf(entry) + 1;
    }

    function renderPanel(entry) {
      panel.replaceChildren();

      var header = createElement("header", "prb-panel-head");
      var headingWrap = createElement("div", "prb-panel-heading");
      var kicker = createElement("span", "prb-panel-kicker", "REQUIREMENTS · " + panelTitle);
      var title = createElement("h2", "prb-panel-title");
      var number = createElement("span", "prb-panel-number", String(panelIndex(entry)));
      var titleText = createElement("span", "", entry.note.title);
      var close = createElement("button", "prb-panel-close", "×");

      title.appendChild(number);
      title.appendChild(titleText);
      headingWrap.appendChild(kicker);
      headingWrap.appendChild(title);
      close.type = "button";
      close.setAttribute("data-prb-action", "close");
      close.setAttribute("aria-label", "关闭需求备注");
      header.appendChild(headingWrap);
      header.appendChild(close);

      var body = createElement("div", "prb-panel-body");
      var idLine = createElement("div", "prb-note-id", entry.note.id);
      body.appendChild(idLine);
      body.appendChild(createElement("p", "prb-summary", entry.note.summary));

      var rules = Array.isArray(entry.note.rules) ? entry.note.rules : [];
      if (rules.length) {
        var section = createElement("section", "prb-section");
        var list = createElement("ul");
        section.appendChild(createElement("h4", "", "详细规则"));
        rules.forEach(function (rule) {
          list.appendChild(createElement("li", "", rule));
        });
        section.appendChild(list);
        body.appendChild(section);
      }

      var foot = createElement("footer", "prb-panel-foot");
      var editBtn = createElement("button", "prb-btn prb-btn-primary", "编辑");
      editBtn.type = "button";
      editBtn.setAttribute("data-prb-action", "edit");
      foot.appendChild(editBtn);

      panel.appendChild(header);
      panel.appendChild(body);
      panel.appendChild(foot);
      panel.hidden = false;
    }

    /* ---------- 浮层：编辑态 ---------- */

    function renderEditForm(entry) {
      panel.replaceChildren();

      var header = createElement("header", "prb-panel-head");
      var headingWrap = createElement("div", "prb-panel-heading");
      var kicker = createElement("span", "prb-panel-kicker", "EDITING · " + panelTitle);
      var title = createElement("h2", "prb-panel-title");
      var number = createElement("span", "prb-panel-number prb-panel-number-edit", String(panelIndex(entry)));
      var titleText = createElement("span", "", "编辑需求");
      var close = createElement("button", "prb-panel-close", "×");

      title.appendChild(number);
      title.appendChild(titleText);
      headingWrap.appendChild(kicker);
      headingWrap.appendChild(title);
      close.type = "button";
      close.setAttribute("data-prb-action", "close");
      close.setAttribute("aria-label", "关闭需求备注");
      header.appendChild(headingWrap);
      header.appendChild(close);

      var body = createElement("div", "prb-panel-body prb-edit-body");

      body.appendChild(createElement("label", "prb-field-label", "需求 ID（不可修改）"));
      var idInput = createElement("input", "prb-field-input");
      idInput.value = entry.note.id;
      idInput.readOnly = true;
      body.appendChild(idInput);

      body.appendChild(createElement("label", "prb-field-label", "标题"));
      var titleInput = createElement("input", "prb-field-input");
      titleInput.value = entry.note.title;
      titleInput.id = "prb-edit-title";
      body.appendChild(titleInput);

      body.appendChild(createElement("label", "prb-field-label", "摘要（一句话说明用户可见行为）"));
      var summaryArea = createElement("textarea", "prb-field-area");
      summaryArea.value = entry.note.summary || "";
      summaryArea.id = "prb-edit-summary";
      summaryArea.rows = 3;
      body.appendChild(summaryArea);

      body.appendChild(createElement("label", "prb-field-label", "详细规则（每行一条）"));
      var rulesArea = createElement("textarea", "prb-field-area");
      rulesArea.value = (entry.note.rules || []).join("\n");
      rulesArea.id = "prb-edit-rules";
      rulesArea.rows = 6;
      body.appendChild(rulesArea);

      var foot = createElement("footer", "prb-panel-foot");
      var saveBtn = createElement("button", "prb-btn prb-btn-primary", "保存");
      saveBtn.type = "button";
      saveBtn.setAttribute("data-prb-action", "save");
      var cancelBtn = createElement("button", "prb-btn prb-btn-line", "取消");
      cancelBtn.type = "button";
      cancelBtn.setAttribute("data-prb-action", "cancel");
      var resetBtn = createElement("button", "prb-btn prb-btn-ghost", "恢复默认");
      resetBtn.type = "button";
      resetBtn.setAttribute("data-prb-action", "reset");
      var delBtn = createElement("button", "prb-btn prb-btn-danger", "删除本条");
      delBtn.type = "button";
      delBtn.setAttribute("data-prb-action", "delete");
      foot.appendChild(saveBtn);
      foot.appendChild(cancelBtn);
      foot.appendChild(resetBtn);
      foot.appendChild(delBtn);

      panel.appendChild(header);
      panel.appendChild(body);
      panel.appendChild(foot);
      panel.hidden = false;

      state.dirty = false;
      function markDirty() { state.dirty = true; }
      [titleInput, summaryArea, rulesArea].forEach(function (field) {
        field.addEventListener("input", markDirty);
      });
      setTimeout(function () { titleInput.focus(); }, 0);
    }

    /* ---------- 编辑流程（密码 → 表单 → 保存） ---------- */

    function currentEntry() {
      return state.entries.find(function (item) { return item.id === state.activeId; }) || null;
    }

    function openPasswordModal() {
      pwerr.textContent = "";
      pwinput.value = "";
      pwmask.hidden = false;
      pwinput.focus();
    }

    function closePasswordModal() {
      pwmask.hidden = true;
    }

    function confirmPassword() {
      if (pwinput.value === password) {
        closePasswordModal();
        var entry = currentEntry();
        if (entry) {
          state.editing = true;
          renderEditForm(entry);
        }
      } else {
        pwerr.textContent = "密码错误，请联系产品经理";
        pwinput.value = "";
        pwinput.focus();
      }
    }

    function saveEdit() {
      var entry = currentEntry();
      if (!entry) return;

      var titleInput = document.getElementById("prb-edit-title");
      var summaryArea = document.getElementById("prb-edit-summary");
      var rulesArea = document.getElementById("prb-edit-rules");
      var title = (titleInput.value || "").trim();
      if (!title) {
        showToast("标题不能为空");
        titleInput.focus();
        return;
      }

      entry.note.title = title;
      entry.note.summary = (summaryArea.value || "").trim();
      entry.note.rules = (rulesArea.value || "")
        .split("\n")
        .map(function (line) { return line.trim(); })
        .filter(Boolean);

      persistNotes();
      state.editing = false;
      state.dirty = false;
      renderPanel(entry);
      syncBubbleState();
      showToast("已保存（本地）");
    }

    function cancelEdit() {
      var entry = currentEntry();
      state.editing = false;
      state.dirty = false;
      if (entry) renderPanel(entry);
    }

    function resetEdit() {
      var entry = currentEntry();
      if (!entry) return;
      var pristine = pristineNotes.find(function (note) { return note.id === entry.id; });
      if (!pristine) {
        showToast("无默认版本可恢复");
        return;
      }
      entry.note.title = pristine.title;
      entry.note.summary = pristine.summary;
      entry.note.rules = pristine.rules.slice();
      persistNotes();
      state.editing = false;
      state.dirty = false;
      renderPanel(entry);
      showToast("已恢复默认内容");
    }

    function persistNotes() {
      try {
        global.localStorage.setItem(storageKeyFor(), JSON.stringify(notes));
      } catch (error) {
        console.warn("[prb] localStorage 保存失败：", error);
      }
    }

    /* ---------- 删除 / 新增（页面内自助） ---------- */

    function nextId() {
      var max = 0;
      notes.forEach(function (note) {
        var m = /^REQ-(\d+)$/.exec(note.id || "");
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
      return "REQ-" + String(max + 1).padStart(3, "0");
    }

    function removeIdEverywhere(id) {
      if (Array.isArray(scopes.global)) {
        scopes.global = scopes.global.filter(function (x) { return x !== id; });
      }
      ["pages", "overlays", "states"].forEach(function (group) {
        var g = scopes[group];
        if (!g) return;
        Object.keys(g).forEach(function (key) {
          if (Array.isArray(g[key])) g[key] = g[key].filter(function (x) { return x !== id; });
        });
      });
      if (anchors.pages) {
        ["pages", "overlays", "states"].forEach(function (group) {
          var g = anchors[group];
          if (!g) return;
          Object.keys(g).forEach(function (key) {
            if (g[key]) delete g[key][id];
          });
        });
      } else {
        delete anchors[id];
      }
    }

    function deleteCurrent() {
      var entry = currentEntry();
      if (!entry) return;
      if (!global.confirm("确定删除这条需求标注吗？删除后不可恢复（仍可用导出文件还原）。")) return;
      var id = entry.id;
      notes = notes.filter(function (n) { return n.id !== id; });
      noteMap.delete(id);
      pristineNotes = pristineNotes.filter(function (n) { return n.id !== id; });
      removeIdEverywhere(id);
      persistNotes();
      closePanel(false);
      update();
      showToast("已删除需求 " + id);
    }

    function cssSelectorFor(el) {
      if (!el || el === document || el === document.body) return "";
      if (el.id) return "#" + el.id;
      var best = "";
      var node = el;
      while (node && node.nodeType === 1) {
        var tag = node.tagName.toLowerCase();
        var classes = (node.className || "").toString().split(/\s+/).filter(Boolean)
          .filter(function (c) { return !/^(prb-|vue-|react-|v-)/.test(c); });
        var seg = tag + (classes.length ? "." + classes.join(".") : "");
        best = best ? seg + " " + best : seg;
        if (anchorRoot.querySelectorAll(best).length === 1) break;
        if (node.id) { best = "#" + node.id + " " + best; break; }
        node = node.parentElement;
      }
      return best;
    }

    function validateAnchor(sel) {
      var status = document.getElementById("prb-add-anchor-status");
      if (!status) return;
      if (!sel) {
        status.textContent = "未锚定：气泡将显示在页面左上角（仍可查看/编辑/导出）";
        status.className = "prb-anchor-status warn";
        return;
      }
      var count = 0;
      try { count = anchorRoot.querySelectorAll(sel).length; } catch (_) { count = -1; }
      if (count === 1) { status.textContent = "✓ 锚点唯一有效"; status.className = "prb-anchor-status ok"; }
      else if (count > 1) { status.textContent = "✗ 该选择器匹配 " + count + " 个元素，请细化"; status.className = "prb-anchor-status bad"; }
      else { status.textContent = "✗ 选择器无效或无匹配元素"; status.className = "prb-anchor-status bad"; }
    }

    function renderAddForm() {
      panel.replaceChildren();
      state.adding = true;
      state.editing = false;
      state.activeId = null;

      var header = createElement("header", "prb-panel-head");
      var headingWrap = createElement("div", "prb-panel-heading");
      var kicker = createElement("span", "prb-panel-kicker", "ADDING · " + panelTitle);
      var title = createElement("h2", "prb-panel-title");
      var number = createElement("span", "prb-panel-number prb-panel-number-edit", "＋");
      var titleText = createElement("span", "", "新增需求");
      var close = createElement("button", "prb-panel-close", "×");
      title.appendChild(number);
      title.appendChild(titleText);
      headingWrap.appendChild(kicker);
      headingWrap.appendChild(title);
      close.type = "button";
      close.setAttribute("data-prb-action", "cancel-add");
      close.setAttribute("aria-label", "关闭新增表单");
      header.appendChild(headingWrap);
      header.appendChild(close);

      var body = createElement("div", "prb-panel-body prb-edit-body");

      body.appendChild(createElement("label", "prb-field-label", "标题（必填）"));
      var titleInput = createElement("input", "prb-field-input");
      titleInput.id = "prb-add-title";
      body.appendChild(titleInput);

      body.appendChild(createElement("label", "prb-field-label", "摘要（一句话说明用户可见行为）"));
      var summaryArea = createElement("textarea", "prb-field-area");
      summaryArea.id = "prb-add-summary";
      summaryArea.rows = 2;
      body.appendChild(summaryArea);

      body.appendChild(createElement("label", "prb-field-label", "详细规则（每行一条）"));
      var rulesArea = createElement("textarea", "prb-field-area");
      rulesArea.id = "prb-add-rules";
      rulesArea.rows = 4;
      body.appendChild(rulesArea);

      body.appendChild(createElement("label", "prb-field-label", "锚点选择器（点击选锚点自动生成，也可手填）"));
      var anchorRow = createElement("div", "prb-anchor-row");
      var anchorInput = createElement("input", "prb-field-input");
      anchorInput.id = "prb-add-anchor";
      anchorInput.placeholder = "留空则不锚定（气泡显示在左上角）";
      var pickBtn = createElement("button", "prb-btn prb-btn-line", "选锚点");
      pickBtn.type = "button";
      pickBtn.setAttribute("data-prb-action", "pick");
      anchorRow.appendChild(anchorInput);
      anchorRow.appendChild(pickBtn);
      body.appendChild(anchorRow);
      var anchorStatus = createElement("div", "prb-anchor-status warn", "未锚定：气泡将显示在页面左上角（仍可查看/编辑/导出）");
      anchorStatus.id = "prb-add-anchor-status";
      body.appendChild(anchorStatus);
      anchorInput.addEventListener("input", function () { validateAnchor(anchorInput.value.trim()); });

      body.appendChild(createElement("label", "prb-field-label", "作用域"));
      var scopeSelect = createElement("select", "prb-field-input");
      scopeSelect.id = "prb-add-scope";
      var ctx = currentContext();
      var optGlobal = createElement("option", "", "全局（所有视图都显示）");
      optGlobal.value = "global";
      scopeSelect.appendChild(optGlobal);
      var optPage = createElement("option", "", "当前页（" + (ctx.page || "default") + "）");
      optPage.value = "page";
      scopeSelect.appendChild(optPage);
      body.appendChild(scopeSelect);

      var foot = createElement("footer", "prb-panel-foot");
      var saveBtn = createElement("button", "prb-btn prb-btn-primary", "保存新增");
      saveBtn.type = "button";
      saveBtn.setAttribute("data-prb-action", "add");
      var cancelBtn = createElement("button", "prb-btn prb-btn-line", "取消");
      cancelBtn.type = "button";
      cancelBtn.setAttribute("data-prb-action", "cancel-add");
      foot.appendChild(saveBtn);
      foot.appendChild(cancelBtn);

      panel.appendChild(header);
      panel.appendChild(body);
      panel.appendChild(foot);
      panel.hidden = false;
      setTimeout(function () { titleInput.focus(); }, 0);
    }

    function saveAdd() {
      var titleInput = document.getElementById("prb-add-title");
      var title = (titleInput.value || "").trim();
      if (!title) {
        showToast("标题不能为空");
        titleInput.focus();
        return;
      }
      var summary = (document.getElementById("prb-add-summary").value || "").trim();
      var rules = (document.getElementById("prb-add-rules").value || "")
        .split("\n").map(function (line) { return line.trim(); }).filter(Boolean);
      var anchorSel = (document.getElementById("prb-add-anchor").value || "").trim();
      var scopeMode = document.getElementById("prb-add-scope").value;

      var id = nextId();
      var note = { id: id, title: title, summary: summary, rules: rules };
      notes.push(note);
      noteMap.set(id, note);

      if (scopeMode === "page") {
        var pg = currentContext().page;
        scopes.pages = scopes.pages || {};
        scopes.pages[pg] = scopes.pages[pg] || [];
        scopes.pages[pg].push(id);
      } else {
        scopes.global = scopes.global || [];
        scopes.global.push(id);
      }

      if (anchorSel) {
        if (anchors.pages) {
          var pg2 = currentContext().page;
          anchors.pages[pg2] = anchors.pages[pg2] || {};
          anchors.pages[pg2][id] = anchorSel;
        } else {
          anchors[id] = anchorSel;
        }
      }

      persistNotes();
      state.adding = false;
      closePanel(false);
      update();
      showToast("已新增需求 " + id);
    }

    function cancelAdd() {
      if (picking) exitPickMode();
      state.adding = false;
      closePanel(false);
    }

    function enterPickMode() {
      if (picking) return;
      picking = true;
      document.body.classList.add("prb-picking");
      pickOverlay = createElement("div", "prb-pick-overlay");
      pickOverlay.setAttribute("data-prb-owned", "pick");
      pickOverlay.appendChild(createElement("div", "prb-pick-tip", "点击页面中的任意元素，将其作为新标注的锚点（Esc 取消）"));
      document.body.appendChild(pickOverlay);
      document.addEventListener("mousemove", handlePickMove, true);
      document.addEventListener("click", handlePickClick, true);
    }

    function exitPickMode() {
      picking = false;
      document.body.classList.remove("prb-picking");
      document.removeEventListener("mousemove", handlePickMove, true);
      document.removeEventListener("click", handlePickClick, true);
      if (lastHover) { lastHover.classList.remove("prb-pick-hover"); lastHover = null; }
      if (pickOverlay) { pickOverlay.remove(); pickOverlay = null; }
    }

    function handlePickMove(event) {
      if (!picking) return;
      var el = event.target;
      if (lastHover && lastHover !== el) lastHover.classList.remove("prb-pick-hover");
      if (el && el.nodeType === 1 && el !== pickOverlay && !(el.closest && el.closest("[data-prb-owned]"))) {
        el.classList.add("prb-pick-hover");
        lastHover = el;
      }
    }

    function handlePickClick(event) {
      if (!picking) return;
      event.preventDefault();
      event.stopPropagation();
      var el = event.target;
      var sel = cssSelectorFor(el);
      exitPickMode();
      var input = document.getElementById("prb-add-anchor");
      if (input) {
        input.value = sel;
        validateAnchor(sel);
      }
      showToast(sel ? "已选锚点：" + sel : "无法生成选择器，请手动输入");
    }

    /* ---------- 导出写回 HTML ---------- */

    function buildExportPayload() {
      var data = {
        password: password,
        panelTitle: panelTitle,
        notes: notes,
        scopes: scopes,
        anchors: anchors,
        overlayMode: overlayMode
      };
      return JSON.stringify(data, null, 2).replace(/<\/script>/gi, "<\\/script>");
    }

    function serializeCleanDom() {
      /* 关键：先克隆再剥离，绝不改动真实 DOM。
       * 动态挂载的气泡层/浮层/密码弹窗/toast 若被烤进文件，重开后 mount 会再挂一份 → 双重叠加。 */
      var clone = document.documentElement.cloneNode(true);
      clone.querySelectorAll("[data-prb-owned]").forEach(function (node) { node.remove(); });
      var cloneRoot = clone.querySelector(".prb-prototype");
      if (cloneRoot) cloneRoot.classList.remove("prb-prototype");
      return "<!doctype html>\n" + clone.outerHTML;
    }

    async function exportToFile() {
      if (state.editing) {
        showToast("请先保存或取消当前编辑");
        return;
      }
      var payload = buildExportPayload();
      var base = (location.pathname.split("/").pop() || "page").replace(/\.html?$/i, "") || "page";
      var d = new Date(), p = function (n) { return String(n).padStart(2, "0"); };
      var ts = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
      var fname = base + "-" + ts + ".html";
      /* 分隔符用拆串拼接，确保运行时源码中不存在连续字面量数据块标记
       * —— 否则导出序列化页面时这些字面量会干扰正则，使其误匹配代码内的占位串而非真实数据块。 */
      var PRB_OPEN = "/*PRB" + "*/";
      var PRB_CLOSE = "/*END" + "*/";
      function prbEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
      /* 必须紧跟 var PRB_DATA = ，避免误匹配页面注释/文本里出现的开闭标记字样
       * （例如本文件的集成说明注释、宿主原型里的示例代码注释都会写这两个标记，若不限定会替换错位置）。 */
      var RE = new RegExp(prbEsc(PRB_OPEN) + "\\s*(?:var|let|const)\\s+PRB_DATA\\s*=" + "[\\s\\S]*?" + prbEsc(PRB_CLOSE));

      /* 取源码：优先 fetch 原始 HTML；失败用剥离动态节点后的克隆 DOM 兜底。
       * 注意：不在“点击导出”这一刻自动下载 / 弹系统存盘。
       * Windows 下 Chrome/Edge 若开启“下载前询问保存位置”，a.click() 会自动弹出
       * 系统存盘对话框 + toast，用户会误以为这是 BUG。真正的保存动作交给下方
       * 代码浮层里的「下载 HTML 文件」按钮，由用户显式触发才选地址。 */
      var src = "";
      var fetchErr = null;
      try {
        var res = await fetch(location.href, { cache: "no-store" });
        var txt = await res.text();
        if (txt && RE.test(txt)) src = txt;
        else throw new Error("fetch 源码为空或缺少需求数据标记");
      } catch (error) {
        fetchErr = error;
        try {
          var dom = serializeCleanDom();
          if (RE.test(dom)) src = dom;
          else throw new Error("DOM 序列化也缺少需求数据标记");
        } catch (error2) {
          fetchErr = fetchErr || error2;
          src = "";
        }
      }
      if (src) {
        src = src.replace(RE, PRB_OPEN + "\nvar PRB_DATA = " + payload + ";\n" + PRB_CLOSE);
        src = src.replace(/(<div[^>]*class="[^"]*prb-toast[^"]*"[^>]*>)[\s\S]*?(<\/div>)/, "$1$2");
      }
      /* 始终弹代码浮层（不再先 toast / 先自动下载）。浮层内「下载 HTML 文件」才触发保存。 */
      if (!src) showToast("未能生成完整源码，已弹出代码浮层，请用「复制全部代码」");
      showExportResult(src, fname, payload);
    }

    /* 导出结果浮层：始终展示完整 HTML 代码（或兜底 JSON），支持复制与手动下载 */
    function showExportResult(src, fname, payload) {
      var old = document.querySelector("[data-prb-owned='export']");
      if (old) old.remove();
      var mask = createElement("div", "prb-export-mask");
      mask.setAttribute("data-prb-owned", "export");
      var box = createElement("div", "prb-export-box");
      var head = createElement("div", "prb-export-head");
      head.appendChild(createElement("strong", "", "导出标注 · 完整 HTML 代码"));
      var sub = createElement("div", "prb-export-sub");
      sub.textContent = src
        ? ("已生成 " + src.length + " 字节，点「下载 HTML 文件」选择保存位置，或用「复制全部代码」复制源码。")
        : "未能生成完整源码（请检查页面是否含 PRB_DATA 数据块），已附需求数据 JSON，请手动回填后再导出。";
      var ta = createElement("textarea", "prb-export-text");
      ta.readOnly = true;
      ta.value = src || JSON.stringify(payload, null, 2);
      var bar = createElement("div", "prb-export-bar");
      var copyBtn = createElement("button", "prb-btn prb-btn-primary", "复制全部代码");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", function () {
        ta.select(); ta.setSelectionRange(0, ta.value.length);
        var done = function () { copyBtn.textContent = "已复制 ✓"; setTimeout(function () { copyBtn.textContent = "复制全部代码"; }, 1500); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(ta.value).then(done, function () { try { document.execCommand("copy"); done(); } catch (e) {} });
        } else { try { document.execCommand("copy"); done(); } catch (e) {} }
      });
      var dlBtn = createElement("button", "prb-btn prb-btn-line", "下载 HTML 文件");
      dlBtn.type = "button";
      dlBtn.addEventListener("click", async function () {
        var code = ta.value;
        /* 优先系统「选择文件地址」（Windows 体验最佳，显式存盘）；
         * 用户取消 AbortError 则留在浮层；不可用（如 file://）时降级 blob 下载。 */
        if (global.showSaveFilePicker) {
          try {
            var handle = await global.showSaveFilePicker({
              suggestedName: fname,
              types: [{ description: "HTML 文件", accept: { "text/html": [".html"] } }]
            });
            var w = await handle.createWritable();
            await w.write(code);
            await w.close();
            showToast("已保存：" + handle.name);
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
            /* 其他错误继续走 blob 兜底 */
          }
        }
        try {
          var blob = new Blob([code], { type: "text/html;charset=utf-8" });
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = fname;
          a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          showToast("已触发下载：" + fname);
        } catch (e) {
          showToast("下载失败，请用「复制全部代码」");
        }
      });
      var closeBtn = createElement("button", "prb-btn", "关闭");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", function () { mask.remove(); });
      bar.appendChild(copyBtn); bar.appendChild(dlBtn); bar.appendChild(closeBtn);
      box.appendChild(head); box.appendChild(sub);
      /* 预览环境（内嵌 iframe）检测：沙箱 iframe 中浏览器常拦截 blob 自动下载，
       * 且 showSaveFilePicker 多不可用，点「下载」易落空文件。提示用户改用复制或外部浏览器。 */
      var inFrame = (typeof window !== "undefined" && window.self !== window.top);
      if (inFrame) {
        var hint = createElement("div", "prb-export-hint");
        hint.innerHTML = "⚠️ 检测到当前处于<b>内嵌预览环境</b>：浏览器可能拦截下载，点「下载 HTML 文件」易得到空文件。" +
          "建议：① 用「复制全部代码」复制后本地存为 .html；② 或<b>用外部浏览器打开本文件</b>再导出（可正常弹出 Windows 选地址对话框）。";
        box.appendChild(hint);
      }
      box.appendChild(ta); box.appendChild(bar);
      mask.appendChild(box);
      mask.addEventListener("click", function (e) { if (e.target === mask) mask.remove(); });
      (root && root.appendChild ? root : document.body).appendChild(mask);
    }

    /* ---------- 打开 / 关闭 ---------- */

    function closePanel(restoreFocus) {
      var triggerId = state.lastTriggerId;
      state.activeId = null;
      state.editing = false;
      state.dirty = false;
      state.adding = false;
      panel.hidden = true;
      panel.replaceChildren();
      syncBubbleState();
      positionBubbles();

      if (restoreFocus && triggerId && state.bubbles.has(triggerId)) {
        state.bubbles.get(triggerId).focus();
      }
    }

    function requestClose(restoreFocus) {
      if (state.editing && state.dirty && !global.confirm("正在编辑，确定放弃修改并关闭？")) return;
      closePanel(restoreFocus);
    }

    function openPanel(id) {
      if (state.editing) {
        showToast("请先保存或取消当前编辑");
        return;
      }
      if (state.adding) {
        showToast("请先完成或取消新增");
        return;
      }
      var entry = state.entries.find(function (item) { return item.id === id; });
      if (!entry) return;

      if (state.activeId === id) {
        requestClose(false);
        return;
      }

      state.activeId = id;
      state.lastTriggerId = id;
      renderPanel(entry);
      syncBubbleState();
      requestAnimationFrame(positionBubbles);
    }

    /* ---------- 更新与事件 ---------- */

    function update() {
      var context = currentContext();
      var nextKey = contextKey(context);
      var changedContext = state.contextKey !== null && state.contextKey !== nextKey;
      state.contextKey = nextKey;
      state.entries = resolveEntries(context);

      if (changedContext || (state.activeId && !state.entries.some(function (entry) {
        return entry.id === state.activeId;
      }))) {
        state.activeId = null;
        state.editing = false;
        state.dirty = false;
        panel.hidden = true;
        panel.replaceChildren();
      }

      renderBubbles();
      positionBubbles();
    }

    function scheduleUpdate() {
      if (state.frame != null) return;
      state.frame = requestAnimationFrame(function () {
        state.frame = null;
        update();
      });
    }

    function handleLayerClick(event) {
      var bubble = event.target.closest(".prb-bubble");
      if (!bubble || !layer.contains(bubble)) return;
      openPanel(bubble.getAttribute("data-prb-id"));
    }

    function handlePanelClick(event) {
      var action = event.target.closest("[data-prb-action]");
      if (!action) return;
      var name = action.getAttribute("data-prb-action");
      if (name === "close") requestClose(true);
      else if (name === "edit") openPasswordModal();
      else if (name === "save") saveEdit();
      else if (name === "cancel") cancelEdit();
      else if (name === "reset") resetEdit();
      else if (name === "delete") deleteCurrent();
      else if (name === "add") saveAdd();
      else if (name === "cancel-add") cancelAdd();
      else if (name === "pick") enterPickMode();
    }

    function handleKeydown(event) {
      if (event.key === "Escape") {
        if (picking) { exitPickMode(); return; }
        if (!pwmask.hidden) { closePasswordModal(); return; }
        if (state.editing) return; /* 编辑中不响应 Esc，防止误关丢内容 */
        if (state.adding) { cancelAdd(); return; }
        if (state.activeId) requestClose(true);
      }
      if (event.key === "Enter" && !pwmask.hidden && document.activeElement === pwinput) {
        confirmPassword();
      }
    }

    function handleViewportChange() {
      requestAnimationFrame(positionBubbles);
    }

    var observer = null;
    if (options.observe !== false && global.MutationObserver) {
      observer = new MutationObserver(scheduleUpdate);
      observer.observe(root, { childList: true, subtree: true });
    }

    var toastTimer = null;
    function showToast(message) {
      toast.textContent = message;
      toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toast.classList.remove("show");
        toast.textContent = "";
      }, 1800);
    }

    layer.addEventListener("click", handleLayerClick);
    panel.addEventListener("click", handlePanelClick);
    fab.addEventListener("click", exportToFile);
    fabAdd.addEventListener("click", renderAddForm);
    pwok.addEventListener("click", confirmPassword);
    pwcancel.addEventListener("click", closePasswordModal);
    pwmask.addEventListener("click", function (event) {
      if (event.target === pwmask) closePasswordModal();
    });
    document.addEventListener("keydown", handleKeydown);
    document.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    update();

    return {
      update: update,
      open: openPanel,
      close: function () { requestClose(false); },
      showToast: showToast,
      destroy: function () {
        if (observer) observer.disconnect();
        if (state.frame != null) cancelAnimationFrame(state.frame);
        if (picking) exitPickMode();
        layer.removeEventListener("click", handleLayerClick);
        panel.removeEventListener("click", handlePanelClick);
        fab.removeEventListener("click", exportToFile);
        fabAdd.removeEventListener("click", renderAddForm);
        pwok.removeEventListener("click", confirmPassword);
        pwcancel.removeEventListener("click", closePasswordModal);
        document.removeEventListener("keydown", handleKeydown);
        document.removeEventListener("scroll", handleViewportChange, true);
        window.removeEventListener("resize", handleViewportChange);
        layer.remove();
        panel.remove();
        pwmask.remove();
        toast.remove();
        fab.remove();
        fabAdd.remove();
        root.classList.remove("prb-prototype");
      }
    };
  }

  global.ProtoReqBubbles = { mount: mount };
})(window);
