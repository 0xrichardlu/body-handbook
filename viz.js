/* 可视化组件：统一的图表 + 阅读辅助
   规则：单一主色表示数量（越多越深）；好 / 注意 / 红旗用状态色并带图标和文字；每张图都有表格视图；悬停有提示。 */
(() => {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = n => (Math.round(n * 10) / 10).toString();

  /* ---------- 容器：标题 + 图 + 表格视图 ---------- */
  function figure({ title, sub, body, table, legend }) {
    return `<figure class="dv">
      ${title ? `<figcaption><b>${esc(title)}</b>${sub ? `<span>${sub}</span>` : ""}</figcaption>` : ""}
      ${legend ? `<div class="dv-legend">${legend}</div>` : ""}
      ${body}
      ${table ? `<details class="dv-table"><summary>表格</summary><div class="tablewrap"><table><tr>${table[0].map(h => `<th>${esc(h)}</th>`).join("")}</tr>${table[1].map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table></div></details>` : ""}
    </figure>`;
  }
  const sw = (cls, label, icon = "") => `<span class="dv-sw"><i class="${cls}"></i>${icon}${esc(label)}</span>`;

  /* ---------- 数字卡片 ---------- */
  const tiles = list => `<div class="dv-tiles">${list.map(t => `<${t.href ? `a href="${t.href}"` : "div"} class="dv-tile ${t.tone || ""}">
      <span class="dv-tl">${esc(t.l)}</span><b>${t.tone === "bad" ? "⚑ " : ""}${esc(t.v)}</b>${t.sub ? `<span class="dv-ts">${t.sub}</span>` : ""}${t.meter != null ? `<span class="dv-tm"><i style="width:${Math.min(100, t.meter * 100)}%"></i></span>` : ""}
    </${t.href ? "a" : "div"}>`).join("")}</div>`;

  /* ---------- 条形列表：名称 · 条 · 数字，可带参考线 ---------- */
  function meters(rows, opt = {}) {
    const max = opt.max ?? Math.max(1, ...rows.map(r => r.value ?? 0));
    const ref = opt.ref != null ? `<i class="dv-ref" style="left:${opt.ref / max * 100}%" title="${esc(opt.refLabel || "")}"></i>` : "";
    return `<div class="dv-meters ${opt.compact ? "compact" : ""}">${rows.map(r => {
      const v = r.value, none = v == null;
      const lab = r.href ? `<a href="${r.href}">${r.label}</a>` : r.label;
      return `<div class="dv-mrow" tabindex="0" data-tip="${esc(r.tip || `${r.plain || r.label}：${none ? "未观察" : (r.display ?? fmt(v))}`)}">
        <span class="dv-ml">${lab}</span>
        <span class="dv-mt">${none ? "" : `<i class="${r.tone || ""}" style="width:${Math.max(1.5, v / max * 100)}%"></i>`}${ref}</span>
        <span class="dv-mv ${r.tone === "bad" ? "bad" : ""}">${none ? `<span class="meta">${opt.noneText || "–"}</span>` : (r.display ?? fmt(v))}</span>
      </div>`;
    }).join("")}${opt.refLabel ? `<div class="dv-refnote"><span class="dv-refline"></span>${esc(opt.refLabel)}</div>` : ""}</div>`;
  }

  /* ---------- 横向堆叠条：每行几段（好 / 中 / 坏），长度按全局最大值 ---------- */
  function stack(rows, opt = {}) {
    const max = Math.max(1, ...rows.map(r => r.parts.reduce((s, p) => s + p.v, 0)));
    return `<div class="dv-meters">${rows.map(r => {
      const tot = r.parts.reduce((s, p) => s + p.v, 0);
      const lab = r.href ? `<a href="${r.href}">${r.label}</a>` : r.label;
      return `<div class="dv-mrow ${r.dim ? "dim" : ""}" tabindex="0" data-tip="${esc(`${r.plain || r.label}：${tot ? r.parts.map(p => `${p.n} ${p.v}`).join(" · ") : (opt.empty || "无")}${r.dim ? "（样本太少，证据不足）" : ""}`)}">
        <span class="dv-ml">${lab}</span>
        <span class="dv-mt dv-stk">${r.parts.filter(p => p.v).map(p => `<i class="${p.cls}" style="width:${p.v / max * 100}%"></i>`).join("")}</span>
        <span class="dv-mv">${r.display ? `<span class="meta">${esc(r.display)}</span>` : tot ? r.parts.map(p => p.v).join("/") : `<span class="meta">${opt.empty || "–"}</span>`}</span></div>`;
    }).join("")}</div>`;
  }

  /* ---------- 柱状图（单色，顺序保持） ---------- */
  function columns(data, opt = {}) {
    const W = opt.width || 940, H = opt.height || 150, pad = 22, base = H - 26;
    const max = Math.max(1, ...data.map(d => d.value));
    const bw = Math.min(24, (W / data.length) * 0.5), step = W / data.length;
    const bars = data.map((d, i) => {
      const h = d.value / max * (base - pad), x = i * step + step / 2 - bw / 2, y = base - h;
      const path = h > 0 ? `M${x},${base} V${y + Math.min(4, h)} Q${x},${y} ${x + Math.min(4, bw / 2)},${y} H${x + bw - Math.min(4, bw / 2)} Q${x + bw},${y} ${x + bw},${y + Math.min(4, h)} V${base} Z` : "";
      return `<g class="dv-col ${d.emph ? "emph" : ""}" tabindex="0" data-tip="${esc(d.tip || `${d.label}：${d.value}`)}">
        <rect x="${i * step}" y="0" width="${step}" height="${H}" fill="transparent"/>
        ${path ? `<path d="${path}"/>` : ""}
        ${d.value ? `<text x="${x + bw / 2}" y="${y - 6}" class="dv-val">${d.value}</text>` : ""}
        <text x="${x + bw / 2}" y="${H - 8}" class="dv-lab">${esc(d.label)}</text></g>`;
    }).join("");
    return `<svg class="dv-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><line x1="0" x2="${W}" y1="${base}" y2="${base}" class="dv-axis"/>${bars}</svg>`;
  }

  /* ---------- 上下分向柱：正面向上、负面向下、红旗标记 ---------- */
  function diverging(data, opt = {}) {
    const W = opt.width || 940, H = opt.height || 150, mid = (H - 22) / 2 + 4;
    const max = Math.max(1, ...data.map(d => Math.max(d.pos, d.neg)));
    const step = W / data.length, bw = Math.min(16, step * 0.55), sc = (mid - 14) / max;
    const g = data.map((d, i) => {
      const x = i * step + step / 2 - bw / 2, hp = d.pos * sc, hn = d.neg * sc;
      return `<g tabindex="0" data-tip="${esc(`${d.label}：＋${d.pos}　－${d.neg}${d.red ? `　⚑ 红旗 ${d.red}` : ""}`)}">
        <rect x="${i * step}" y="0" width="${step}" height="${H}" fill="transparent"/>
        ${hp ? `<path class="dv-pos" d="M${x},${mid - 1} V${mid - 1 - hp + 3} Q${x},${mid - 1 - hp} ${x + 3},${mid - 1 - hp} H${x + bw - 3} Q${x + bw},${mid - 1 - hp} ${x + bw},${mid - 1 - hp + 3} V${mid - 1} Z"/>` : ""}
        ${hn ? `<path class="dv-neg" d="M${x},${mid + 1} V${mid + 1 + hn - 3} Q${x},${mid + 1 + hn} ${x + 3},${mid + 1 + hn} H${x + bw - 3} Q${x + bw},${mid + 1 + hn} ${x + bw},${mid + 1 + hn - 3} V${mid + 1} Z"/>` : ""}
        ${d.red ? `<text x="${x + bw / 2}" y="${mid + 1 + hn + 14}" class="dv-flag">⚑${d.red > 1 ? d.red : ""}</text>` : ""}
        ${i % Math.ceil(data.length / 8) === 0 || i === data.length - 1 ? `<text x="${x + bw / 2}" y="${H - 4}" class="dv-lab">${esc(d.label)}</text>` : ""}</g>`;
    }).join("");
    return `<svg class="dv-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" class="dv-axis"/>${g}</svg>`;
  }

  /* ---------- 日历热力图（单色，5 档） ---------- */
  function calendar(counts, weeks = 16) {
    const end = new Date(); end.setHours(12);
    const start = new Date(end); start.setDate(start.getDate() - (weeks * 7 - 1));
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const vals = Object.values(counts), max = Math.max(1, ...vals);
    const lvl = n => n <= 0 ? 0 : Math.min(4, Math.ceil(n / max * 4));
    const cs = 17, gap = 4, cols = [], months = [];
    let lastW = -9;
    let d = new Date(start), w = 0, lastM = -1;
    while (d <= end) {
      const col = [];
      for (let k = 0; k < 7; k++) {
        const iso = d.toISOString().slice(0, 10), n = counts[iso] || 0;
        if (d <= end) col.push(`<rect x="${w * (cs + gap) + 24}" y="${k * (cs + gap) + 16}" width="${cs}" height="${cs}" rx="3" class="dv-h${lvl(n)}" tabindex="0" data-tip="${iso}：${n ? n + " 件事" : "没有记录"}"/>`);
        if (k === 0 && d.getMonth() !== lastM && w - lastW >= 3) { lastW = w; months.push(`<text x="${w * (cs + gap) + 24}" y="10" class="dv-lab" text-anchor="start">${d.getMonth() + 1}月</text>`); lastM = d.getMonth(); }
        d.setDate(d.getDate() + 1);
      }
      cols.push(col.join("")); w++;
    }
    const W = w * (cs + gap) + 30, H = 7 * (cs + gap) + 20;
    const days = ["一", "", "三", "", "五", "", "日"].map((t, k) => t ? `<text x="0" y="${k * (cs + gap) + 28}" class="dv-lab" text-anchor="start">${t}</text>` : "").join("");
    return `<svg class="dv-svg cal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">${months.join("")}${days}${cols.join("")}</svg>
      <div class="dv-scale"><span>少</span>${[0, 1, 2, 3, 4].map(l => `<i class="dv-h${l}"></i>`).join("")}<span>多</span></div>`;
  }

  /* ---------- 热力单元格（给已有表格上色） ---------- */
  const heat = (n, max) => n ? `style="background:color-mix(in srgb, var(--accent) ${Math.round(8 + n / max * 42)}%, transparent)"` : "";

  /* ---------- 悬停提示（鼠标和键盘焦点都可用） ---------- */
  let tipEl;
  function showTip(t, x, y) {
    if (!tipEl) { tipEl = document.createElement("div"); tipEl.className = "dv-tip"; document.body.appendChild(tipEl); }
    tipEl.textContent = t; tipEl.style.display = "block";
    const r = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.min(innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + "px";
    tipEl.style.top = Math.max(8, y - r.height - 12) + "px";
  }
  const hideTip = () => tipEl && (tipEl.style.display = "none");
  document.addEventListener("mouseover", e => { const t = e.target.closest?.("[data-tip]"); t ? showTip(t.dataset.tip, e.clientX, e.clientY) : hideTip(); });
  document.addEventListener("mousemove", e => { if (tipEl?.style.display === "block" && e.target.closest?.("[data-tip]")) showTip(tipEl.textContent, e.clientX, e.clientY); });
  document.addEventListener("focusin", e => { const t = e.target.closest?.("[data-tip]"); if (t) { const r = t.getBoundingClientRect(); showTip(t.dataset.tip, r.left + r.width / 2, r.top); } });
  document.addEventListener("focusout", hideTip);
  addEventListener("scroll", hideTip, { passive: true });

  /* ---------- 阅读辅助：进度条 + 回到顶部 ---------- */
  const bar = document.createElement("div"); bar.className = "readbar";
  const top = document.createElement("button"); top.className = "totop"; top.textContent = "↑"; top.title = "回到顶部"; top.setAttribute("aria-label", "回到顶部");
  top.onclick = () => scrollTo({ top: 0, behavior: "smooth" });
  addEventListener("DOMContentLoaded", () => { document.body.append(bar, top); });
  const onScroll = () => {
    const art = document.querySelector("article");
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.width = art && h > 400 ? Math.min(100, scrollY / h * 100) + "%" : "0";
    top.classList.toggle("show", scrollY > 900);
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("hashchange", () => setTimeout(onScroll, 50));

  /* ---------- 数据汇总：所有带日期的记录 ---------- */
  function activity(store) {
    const c = {}, add = d => { if (d) c[d.slice(0, 10)] = (c[d.slice(0, 10)] || 0) + 1; };
    store.get("journal", []).forEach(e => add(e.date));
    store.get("protoRuns", []).forEach(e => add(e.date));
    store.get("intimLog", []).forEach(e => add(e.date));
    store.get("outreach", []).forEach(e => add(e.date));
    store.get("conflicts", []).forEach(e => add(e.date));
    Object.values(store.get("simScores", {})).forEach(e => add(e.date));
    store.get("people", []).forEach(p => { (p.signals || []).forEach(s => add(s.date)); (p.history || []).forEach(h => add(h.date)); });
    return c;
  }
  function weeklySignals(p, weeks = 12) {
    const out = [], now = new Date();
    const monday = d => { const x = new Date(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x.toISOString().slice(0, 10); };
    for (let i = weeks - 1; i >= 0; i--) { const d = new Date(now); d.setDate(d.getDate() - i * 7); out.push({ wk: monday(d), pos: 0, neg: 0, red: 0 }); }
    (p.signals || []).forEach(s => { const w = out.find(o => o.wk === monday(s.date)); if (w) w[s.type]++; });
    return out.map(o => ({ ...o, label: o.wk.slice(5).replace("-", "/") }));
  }

  window.DV = { figure, tiles, meters, stack, columns, diverging, calendar, heat, sw, activity, weeklySignals, esc };
})();
