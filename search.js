/* 顶部菜单（5 组）和全站搜索面板。
   搜索词命中的顺序：名称完全相同 > 开头相同 > 名称包含 > 别名 > 说明文字。 */
(() => {
  const H = window.HT, { $, $$, esc } = H, narrow = () => matchMedia("(max-width: 820px)").matches;

  /* ---------- 菜单：电脑悬停或点击展开，手机从底部弹出 ---------- */
  const nav = $("#nav"), groups = $$(".nv", nav), close = keep => groups.forEach(g => { if (g !== keep) { g.classList.remove("open"); $("button", g).setAttribute("aria-expanded", "false"); } });
  const open = g => { close(g); g.classList.add("open"); $("button", g).setAttribute("aria-expanded", "true"); };
  nav.addEventListener("click", e => {
    const b = e.target.closest(".nv > button"), g = b?.parentElement;
    if (g) g.classList.contains("open") ? close() : open(g); else if (e.target.closest("a")) close();
  });
  document.addEventListener("click", e => { if (!e.target.closest(".nv")) close(); });
  groups.forEach(g => g.addEventListener("focusout", e => { if (e.relatedTarget && !g.contains(e.relatedTarget)) close(); }));
  nav.addEventListener("keydown", e => {
    const g = e.target.closest(".nv"); if (!g) return; const L = $$("a", g), i = L.indexOf(document.activeElement);
    if (e.key === "Escape" && g.classList.contains("open")) { close(); $("button", g).focus(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(g); L[(i + (e.key === "ArrowDown" ? 1 : i < 0 ? 0 : -1) + L.length) % L.length].focus(); }
  });
  const mark = () => {
    const h = location.hash.split("?")[0] || "#/", k = h.split("/")[1] || "", links = $$("a", nav), base = k === "r" ? "#/body" : "#/" + k;
    const hit = links.find(a => a.getAttribute("href") === h) || links.find(a => a.getAttribute("href") === base);
    links.forEach(a => { a.classList.toggle("active", a === hit); a === hit ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
    groups.forEach(g => g.classList.toggle("active", !!hit && g.contains(hit)));
  };
  addEventListener("hashchange", () => { close(); mark(); }); addEventListener("DOMContentLoaded", mark); if (document.readyState !== "loading") mark();

  /* ---------- 搜索 ---------- */
  const ALIAS = {      // 平时的叫法 → 动作
    benchpress: "卧推 平板卧推 杠铃卧推 推胸 胸", inclinepress: "上斜推胸 上胸", floorpress: "哑铃卧推 地板推胸", backsquat: "深蹲 杠铃蹲 后蹲 腿", squat: "徒手深蹲 自重深蹲 下蹲", goblet: "哑铃深蹲 深蹲", legpress: "倒蹬 腿推", hinge: "罗马尼亚硬拉 RDL 直腿硬拉", deadlift: "硬拉", latpulldown: "下拉 背阔肌 背", seatedrow: "划船 坐姿划船 背", row: "哑铃划船 单臂划船", bbrow: "杠铃划船", pullup: "引体向上 反手引体", pronepullup: "引体向上 正手引体", press: "推肩 肩推 哑铃推举 肩", raise: "哑铃侧平举 中束 肩", frontraise: "前束", reversefly: "后束 反向飞鸟", curl: "二头弯举 哑铃弯举 手臂", bbcurl: "杠铃弯举 二头", pushdown: "三头下压 三头 手臂", legcurl: "腿弯举 腘绳肌 大腿后侧", legext: "腿屈伸 股四头", hipthrust: "臀推 臀冲", calf: "小腿", pushup: "伏地挺身", plank: "核心", facepull: "面拉 后束 圆肩", cableraise: "绳索侧平举 中束 肩", splitsquat: "保加利亚 单腿蹲 腿", seatedcalf: "提踵机 小腿", chestpress: "推胸机 坐姿推胸 胸", hacksquat: "哈克 哈克机 腿", st_chest: "拉伸 胸肌拉伸 圆肩", st_rear: "拉伸 肩膀拉伸", st_lat: "拉伸 背部拉伸", st_ham: "拉伸 腘绳肌 大腿后侧拉伸", st_quad: "拉伸 股四头 大腿前侧拉伸", st_calf: "拉伸 小腿拉伸", dips: "臂屈伸", cablefly: "夹胸 飞鸟", revcrunch: "卷腹 腹肌", crunch: "腹肌", hangraise: "悬垂举腿 腹肌"
  };
  const PAGES = () => [["首页", "#/", "今天"], ["今天练什么", "#/train", "训练 健身 跟着练"], ["我的训练计划", "#/train/plan", "分化 四练"], ["动作大全", "#/train/moves", "动作 3D 演示 最大力量 1RM"], ["训练进度", "#/train/log", ""], ["六艺十式", "#/cc", "囚徒健身 徒手"], ["今天吃什么", "#/food", "饮食 热量"], ["一周菜单", "#/food/menu", "食谱 买菜 购物清单"], ["热量与目标", "#/food/goal", "卡路里 减脂 增肌 蛋白质 TDEE 基础代谢"], ["主食换算和问答", "#/food/ref", "GI 碳水 有氧消耗"], ["身体地图", "#/body", "3D 解剖 器官"], ["哪里不舒服", "#/symptoms", "症状 疼 痛"], ["化验单怎么看", "#/labs", "血脂 血糖 体检 尿酸 指标"], ["检查与筛查", "#/checks", "体检"], ["习惯", "#/habits", ""], ["原理", "#/principles", "第一性原理"], ["知识库", "#/lib", "文章"], ["趋势", "#/trend", "图表"], ["N=1 实验", "#/exp", ""], ["资料、备份", "#/data", "导出 导入 出生年份 性别"]].filter(p => p[1] !== "#/lib" || window.LIB);
  let IDX = null;
  function build() {
    const mine = window.HTFIT?.moves?.() || [], L = [], add = (g, n, href, alias = "", sub = "") => L.push({ g, n, href, a: (g === "食物" ? alias : alias + " " + sub).toLowerCase(), l: n.toLowerCase(), sub });
    const EX = window.FITCORE?.EX || {}, MV = window.MOVES || {}, PAT = { squat: "腿", lunge: "腿", quad: "大腿前侧", ham: "大腿后侧", hinge: "臀腿后侧", glute: "臀", calf: "小腿", hpush: "胸", ipush: "上胸", fly: "胸", hpull: "背", vpull: "背", lat: "背", vpush: "肩", front: "肩", side: "肩", rear: "肩后侧", bi: "手臂前侧", tri: "手臂后侧", abs: "腹", core: "核心", ere: "下背" };
    const step = {}; (window.CC?.arts || []).forEach(a => a.steps.forEach((s, i) => step[s.id] = `#/cc/${a.id}/${i + 1}`));
    (window.BODY3D?.actions || []).filter(a => a.id !== "idle").forEach(a => add("动作", a.n, a.c === "cc" && step[a.id] || "#/train/" + a.id, ALIAS[a.id] || "", MV[a.id]?.feel?.split("。")[0] || PAT[EX[a.id]?.[0]] || "")); L.forEach((x, i) => { if (mine.includes(x.href.split("/").pop())) x.k = 6; });      // 自己计划里的动作排前面
    (window.PAINS || []).forEach(p => add("哪里不舒服", p.n, "#/symptoms/" + p.id, p.kw, p.lead));
    Object.values(window.FITCORE?.F || {}).forEach(f => add("食物", f.n, "#/food/ref?q=" + encodeURIComponent(f.n), f.cat, `每 100 g：${Math.round(f.kcal)} 大卡，蛋白质 ${Math.round(f.p)} g，碳水 ${Math.round(f.c)} g，脂肪 ${Math.round(f.f)} g`));
    window.REGIONS.forEach(r => add("身体部位", r.name, "#/r/" + r.id, r.kw.join(" "), r.lead));
    window.REGIONS.forEach(r => { const d = window.DEEP?.[r.id], u = "#/r/" + r.id + "#"; if (!d) return; d.do.forEach((x, i) => add("做法和问答", x[0], u + "d" + i, r.name, r.name + "：" + x[2])); d.qa.forEach((x, i) => add("做法和问答", x[0], u + "q" + i, r.name, x[1])); d.myth.forEach((x, i) => add("做法和问答", "误区：" + x[0], u + "m" + i, r.name, x[1])); });
    window.CHECKS.forEach(c => add("检查", c.n, "#/checks", "检查 体检"));
    PAGES().filter(p => !window.HTLITE?.hide.includes(p[1].slice(2))).forEach(([n, h, k]) => add("页面", n, h, k));
    (window.LIB || []).forEach(i => add("知识库", i.t, "#/lib/" + i.id, i.tags.join(" "), i.sum));
    return L;
  }
  const score = (x, q) => x.l === q ? 100 : x.a.split(/[\s、，]+/).includes(q) ? (x.l.includes(q) || x.g === "动作" ? 95 : 82) : x.l.startsWith(q) ? 90 - Math.min(9, x.l.length - q.length) : x.l.includes(q) ? 80 - Math.min(9, x.l.length - q.length) : x.a.includes(q) ? 40 : 0;
  function find(text) {
    IDX = IDX || build(); const ws = text.toLowerCase().trim().split(/\s+/).filter(Boolean); if (!ws.length) return [];
    const bonus = { 动作: 6, 哪里不舒服: 5, 食物: 4, 页面: 3, 身体部位: 2, 做法和问答: 1.5, 检查: 1, 知识库: 0 }, by = {};
    let hits = IDX.map(x => ({ x, s: ws.reduce((m, w) => { const v = score(x, w); return v && m ? m + v : 0; }, 1) })).filter(h => h.s > 1);
    if (!hits.length && text.length > 2 && /[疼痛酸麻]/.test(text)) { const t = text.replace(/[疼痛酸麻胀紧不舒服有点很的我\s]/g, ""); if (t) hits = IDX.filter(x => x.g === "哪里不舒服").map(x => ({ x, s: score(x, t) + 1 })).filter(h => h.s > 1); }
    hits.sort((a, b) => b.s + bonus[b.x.g] + (b.x.k || 0) - a.s - bonus[a.x.g] - (a.x.k || 0)).forEach(h => (by[h.x.g] = by[h.x.g] || []).push(h.x));
    return Object.entries(by).map(([g, L]) => [g, L.slice(0, g === "知识库" ? 6 : 5)]);
  }
  const box = document.createElement("dialog"); box.id = "sbox"; box.setAttribute("aria-label", "搜索");
  box.innerHTML = `<div class="sb-in"><input type="search" placeholder="动作、食物、身体部位、哪里不舒服…" aria-label="搜索" autocomplete="off" spellcheck="false"><button type="button" class="ghost" data-x>关闭</button></div><div class="sb-out" aria-live="polite"></div>`;
  document.body.append(box);
  const inp = $("input", box), out = $(".sb-out", box); let sel = 0;
  const HINT = `<p class="meta">可以搜：</p><div class="chips">${["卧推", "深蹲", "鸡胸", "膝盖疼", "睡不着", "血脂"].map(q => `<button type="button" class="chip" data-q="${q}">${q}</button>`).join("")}</div>`;
  const draw = () => {
    const q = inp.value.trim(), G = find(q); sel = 0;
    out.innerHTML = !q ? HINT : G.length ? G.map(([g, L]) => `<div class="sb-g"><span>${g}</span>${L.map(x => `<a href="${esc(x.href)}"><b>${esc(x.n)}</b>${x.sub ? `<em>${esc(x.sub)}</em>` : ""}</a>`).join("")}</div>`).join("") : `<p class="meta">没有找到「${esc(q)}」。换个短一点的词试试。</p>`;
    pick(0);
  };
  const pick = i => { const L = $$("a", out); if (!L.length) return; sel = (i + L.length) % L.length; L.forEach((a, j) => a.classList.toggle("on", j === sel)); if (i) L[sel].scrollIntoView({ block: "nearest" }); };
  const show = (q = "") => { if (box.open) return; close(); IDX = null; inp.value = q; draw(); box.showModal(); inp.focus(); };
  let comp = false; inp.addEventListener("compositionstart", () => comp = true); inp.addEventListener("compositionend", () => { comp = false; draw(); }); inp.addEventListener("input", () => { if (!comp) draw(); });
  box.addEventListener("keydown", e => { if (comp || e.isComposing) return; if (e.key === "ArrowDown") { e.preventDefault(); pick(sel + 1); } else if (e.key === "ArrowUp") { e.preventDefault(); pick(sel - 1); } else if (e.key === "Enter" && e.target === inp) { e.preventDefault(); $$("a", out)[sel]?.click(); } });
  box.addEventListener("click", e => { const c = e.target.closest("[data-q]"); if (c) { inp.value = c.dataset.q; draw(); inp.focus(); } else if (e.target === box || e.target.closest("[data-x], a")) box.close(); });
  $("#search").onclick = () => show();
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); show(); }
    else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.target.closest?.("input, textarea, select, [contenteditable]")) { e.preventDefault(); show(); }
  });
  window.HTSEARCH = { find, show };
})();
