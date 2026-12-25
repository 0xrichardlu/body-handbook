/* 身体手册 · 核心：存储、状态引擎、图表、路由、首页、今日记录、身体地图、部位页 */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const app = $("#app");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("ht:" + k)) ?? d; } catch { return d; } },
    set(k, v) { localStorage.setItem("ht:" + k, JSON.stringify(v)); }
  };
  const R = window.REGIONS, RG = Object.fromEntries(R.map(r => [r.id, r]));
  const M = window.METRIC, LV = Object.fromEntries(window.LEVERS.map(l => [l.id, l]));
  const AXM = Object.fromEntries(window.AXIOMS.map(a => [a.id, a]));
  const CK = Object.fromEntries(window.CHECKS.map(c => [c.id, c]));

  /* ---------- 日期 ---------- */
  const iso = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  const diffDays = (a, b) => Math.round((new Date(a + "T12:00:00") - new Date(b + "T12:00:00")) / 864e5);
  const addMonths = (s, n) => { const d = new Date(s + "T12:00:00"); d.setMonth(d.getMonth() + n); return iso(d); };
  const fmtD = s => s ? s.slice(5).replace("-", "/") : "";
  const WD = "日一二三四五六";

  /* ---------- 数据访问 ---------- */
  const profile = () => store.get("profile", {});
  const days = () => store.get("days", {});
  const meas = () => store.get("meas", []);
  const timeToMin = t => { if (!t) return null; const [h, m] = t.split(":").map(Number); let v = h * 60 + m; if (v < 12 * 60) v += 24 * 60; return v; };
  const minToTime = v => { v = Math.round(v) % (24 * 60); return String(Math.floor(v / 60)).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0"); };

  /* 某指标的时间序列 [{d, v}]，每日指标来自 days，测量 / 化验来自 meas */
  function series(k, from) {
    const m = M[k], out = [];
    if (m.kind === "daily") {
      const D = days();
      for (const d of Object.keys(D).sort()) {
        if (from && d < from) continue;
        let v = D[d][k];
        if (v == null || v === "") continue;
        if (m.time) v = timeToMin(v);
        else if (m.bool) v = v ? 1 : 0;
        else v = +v;
        if (!isNaN(v)) out.push({ d, v });
      }
    } else {
      meas().filter(x => x.k === k && (!from || x.date >= from)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(x => out.push({ d: x.date, v: +x.v }));
    }
    return out;
  }
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) : 0; };
  const r1 = v => v == null ? "–" : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (Math.round(v * 10) / 10).toString();

  /* 个人基线：过去 30 天（不含最近 3 天） */
  function baseline(k) {
    const s = series(k, addDays(today(), -33)).filter(x => x.d < addDays(today(), -2)).map(x => x.v);
    return s.length >= 7 ? { mean: mean(s), sd: sd(s), n: s.length } : null;
  }

  /* 周目标型指标 */
  const WEEKLY = {
    zone2: { label: "本周有氧", unit: "分钟", calc: s => s.reduce((a, x) => a + x.v, 0), tone: v => v >= 150 ? ["good", "≥ 150 分钟"] : v >= 75 ? ["ok", "过半"] : ["warn", "< 75 分钟"] },
    strength: { label: "本周力量训练", unit: "次", calc: s => s.filter(x => x.v > 0).length, tone: v => v >= 2 ? ["good", "≥ 2 次"] : v >= 1 ? ["ok", "1 次"] : ["warn", "没练"] },
    mobility: { label: "本周拉伸", unit: "次", calc: s => s.filter(x => x.v > 0).length, tone: v => v >= 3 ? ["good", "≥ 3 次"] : v >= 1 ? ["ok", "有"] : ["warn", "没做"] }
  };

  /* 指标当前读数：{v, display, tone, label, when, src} */
  function reading(k) {
    const m = M[k], p = profile();
    if (WEEKLY[k]) {
      const s = series(k, addDays(today(), -6));
      if (!s.length) return null;
      const v = WEEKLY[k].calc(s), [tone, label] = WEEKLY[k].tone(v);
      return { v, display: `${r1(v)} ${WEEKLY[k].unit}`, tone, label: `${WEEKLY[k].label}：${label}`, when: "近 7 天" };
    }
    if (m.kind === "daily") {
      const s = series(k, addDays(today(), -6));
      if (!s.length) return null;
      const v = mean(s.map(x => x.v));
      if (m.bool) {
        const share = v, tone = m.badIfTrue ? (share > 0.4 ? "warn" : share > 0 ? "ok" : "good") : (share >= 0.6 ? "good" : share >= 0.3 ? "ok" : "warn");
        return { v: share, display: `${Math.round(share * 100)}%`, tone, label: `近 7 天 ${s.filter(x => x.v).length}/${s.length} 天${m.badIfTrue ? "有" : "做到"}`, when: "近 7 天" };
      }
      if (m.time) return { v, display: minToTime(v), tone: v > 24.5 * 60 ? "warn" : v > 23.5 * 60 ? "ok" : "good", label: v > 24.5 * 60 ? "偏晚" : "", when: "近 7 天均值" };
      let t = window.toneOf(k, v, p);
      const b = m.base && baseline(k);
      let label = t?.label || "", tone = t?.tone || (m.trendOnly ? "ok" : null);
      if (b) {
        const recent = mean(series(k, addDays(today(), -2)).map(x => x.v));
        if (recent != null) {
          const off = m.base === "down" ? recent < b.mean - Math.max(b.sd, b.mean * 0.05) : recent > b.mean + Math.max(b.sd, 3);
          if (off) { tone = rank(tone) < 2 ? "warn" : tone; label = (m.base === "down" ? "近 3 天低于" : "近 3 天高于") + `你的基线（${r1(b.mean)}）`; }
          else if (!t) { tone = "good"; label = `在你的基线附近（${r1(b.mean)}）`; }
        }
      }
      return { v, display: `${r1(v)}${m.u && !m.u.startsWith("/") ? " " + m.u : m.u}`, tone, label, when: "近 7 天均值" };
    }
    const s = series(k);
    if (!s.length) return null;
    const last = s[s.length - 1], t = window.toneOf(k, last.v, p);
    const stale = diffDays(today(), last.d) > (m.kind === "lab" ? 400 : 120);
    return { v: last.v, display: `${r1(last.v)} ${m.u}`, tone: t?.tone || "ok", label: (t?.label || "") + (stale ? " · 数据已过期" : ""), when: last.d, stale };
  }
  const ZERO = new Set(["pain", "protein", "veg"]);
  const RANK = { good: 0, ok: 1, warn: 2, bad: 3 };
  const rank = t => t == null ? -1 : RANK[t];
  const TONE_TXT = { good: "良好", ok: "一般", warn: "注意", bad: "需处理", none: "看参考" };

  function goodRange(m) {
    if (!m.t) return null;
    const i = m.t.findIndex(x => x[1] === "good"); if (i < 0) return null;
    const lo = i > 0 ? m.t[i - 1][0] : null; let hi = m.t[i][0];
    if (hi > 1e5) hi = null; if (m.scale && hi != null) hi = Math.min(hi, m.scale);
    return lo != null && hi != null ? `${lo}–${hi}` : lo != null ? `≥ ${lo}` : `< ${hi}`;
  }

  /* ---------- 检查 ---------- */
  const checkLog = () => store.get("checks", {});
  function checkState(c) {
    const p = profile();
    if (c.when && !c.when(p)) return null;
    const done = (checkLog()[c.id] || []).slice().sort();
    const last = done[done.length - 1] || null, every = c.every(p);
    const due = last ? addMonths(last, every) : null;
    const left = due ? diffDays(due, today()) : null;
    const tone = !last ? "none" : left < 0 ? "warn" : left < 30 ? "ok" : "good";
    return { c, last, every, due, left, tone };
  }
  const allChecks = () => window.CHECKS.map(checkState).filter(Boolean);

  /* ---------- 症状 ---------- */
  const symptoms = () => store.get("symptoms", []);
  const openSymptoms = rid => symptoms().filter(s => !s.resolved && (!rid || s.region === rid));

  /* ---------- 部位状态 ---------- */
  function regionStatus(rid) {
    const r = RG[rid], reasons = [];
    let worst = -1;
    const bump = (tone, txt, href) => { if (rank(tone) > worst) worst = rank(tone); if (txt) reasons.push({ tone, txt, href }); };
    for (const k of r.metrics) {
      const x = reading(k); if (!x || !x.tone) continue;
      bump(x.stale ? "ok" : x.tone, `${M[k].n}：${x.display}${x.label ? "（" + x.label + "）" : ""}`, `#/trend/${k}`);
    }
    for (const id of r.checks) {
      const s = checkState(CK[id]); if (!s) continue;
      if (s.tone === "warn") bump("warn", `${s.c.n}：已逾期 ${-s.left} 天`, "#/checks");
      else if (s.tone !== "none") bump("good", null);
    }
    for (const s of openSymptoms(rid)) bump(s.red?.length || s.sev >= 7 ? "bad" : "warn", `症状：${s.desc}${s.red?.length ? "（红旗）" : ""}`, "#/symptoms");
    const tone = worst < 0 ? "none" : Object.keys(RANK)[worst];
    reasons.sort((a, b) => rank(b.tone) - rank(a.tone));
    return { tone, reasons };
  }

  /* ---------- 杠杆得分（某天） ---------- */
  const TS = { good: 1, ok: 0.66, warn: 0.33, bad: 0 };
  function leverScore(day, lever) {
    const D = days()[day]; if (!D) return null;
    const p = profile(), sc = [];
    for (const m of window.METRICS) {
      if (m.lever !== lever || m.kind !== "daily" || D[m.k] == null || D[m.k] === "") continue;
      if (m.bool) sc.push(m.badIfTrue ? (D[m.k] ? 0.2 : 1) : (D[m.k] ? 1 : 0.3));
      else if (m.time) { const v = timeToMin(D[m.k]); sc.push(v > 24.5 * 60 ? 0.33 : v > 23.5 * 60 ? 0.66 : 1); }
      else if (WEEKLY[m.k]) { if (+D[m.k] > 0) sc.push(1); }
      else { const t = window.toneOf(m.k, D[m.k], p); if (t) sc.push(TS[t.tone]); }
    }
    return sc.length ? mean(sc) : null;
  }
  const leverAvg = (lever, n = 7) => { const v = []; for (let i = 0; i < n; i++) { const s = leverScore(addDays(today(), -i), lever); if (s != null) v.push(s); } return v.length ? { v: mean(v), n: v.length } : null; };

  /* ---------- 小图表 ---------- */
  function spark(k, n = 30) {
    const s = series(k, addDays(today(), -(n - 1))); if (s.length < 2) return "";
    const W = 120, H = 30, vs = s.map(x => x.v), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1;
    const pts = s.map(x => `${(diffDays(x.d, addDays(today(), -(n - 1))) / (n - 1) * (W - 4) + 2).toFixed(1)},${(H - 3 - (x.v - lo) / sp * (H - 6)).toFixed(1)}`).join(" ");
    return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${pts}"/></svg>`;
  }

  /* 折线图：原始点 + 7 日均线 + 参考区间 + 个人基线；phases 用于实验分段 */
  function lineChart(k, opt = {}) {
    const m = M[k], n = opt.days || 90, from = opt.from || addDays(today(), -(n - 1)), to = opt.to || today();
    const s = series(k, from).filter(x => x.d <= to);
    if (!s.length) return `<div class="empty">「${esc(m.n)}」的参考值：${esc(window.refTxt(m.k, profile()))}<br><span class="meta">不记录也没关系。记了的话，这里会画出变化。</span></div>`;
    const W = opt.width || 900, H = opt.height || 220, L = 44, Rr = 12, T = 14, B = 26;
    const span = Math.max(1, diffDays(to, from));
    const X = d => L + diffDays(d, from) / span * (W - L - Rr);
    let vs = s.map(x => x.v);
    const good = m.t ? m.t.filter(x => x[1] === "good") : [];
    let gLo = null, gHi = null;
    if (good.length && !m.time) {
      const i = m.t.findIndex(x => x[1] === "good"); gLo = i > 0 ? m.t[i - 1][0] : null; gHi = m.t[i][0];
      if (gHi > 1e5) gHi = null;
      if (m.scale && gHi != null) gHi = Math.min(gHi, m.scale);
    }
    const pool = vs.concat([gLo, gHi].filter(x => x != null && Math.abs(x) < Math.max(...vs) * 3 + 10));
    let lo = Math.min(...pool), hi = Math.max(...pool);
    if (m.bool) { lo = 0; hi = 1; }
    const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    if (m.scale) { lo = (ZERO.has(k) ? 0 : 1) - 0.3; hi = m.scale + 0.3; }
    const Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const fmtV = v => m.time ? minToTime(v) : r1(v);
    let g = "";
    // 网格 + 纵轴
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); g += `<line x1="${L}" x2="${W - Rr}" y1="${y}" y2="${y}" class="lc-grid"/><text x="${L - 6}" y="${y + 4}" class="dv-lab" text-anchor="end">${fmtV(v)}</text>`; }
    // 参考区间
    if (gLo != null || gHi != null) {
      const y1 = Y(Math.min(hi, gHi ?? hi)), y2 = Y(Math.max(lo, gLo ?? lo));
      if (y2 > y1) g += `<rect x="${L}" y="${y1}" width="${W - L - Rr}" height="${y2 - y1}" class="lc-band"><title>参考良好范围</title></rect>`;
    }
    // 实验分段
    (opt.phases || []).forEach(ph => { const x1 = X(ph.from < from ? from : ph.from), x2 = X(ph.to > to ? to : ph.to); g += `<rect x="${x1}" y="${T}" width="${Math.max(0, x2 - x1)}" height="${H - T - B}" class="lc-phase ${ph.cls}"/><text x="${x1 + 4}" y="${T + 12}" class="dv-lab" text-anchor="start">${esc(ph.label)}</text>`; });
    // 个人基线
    const b = m.base ? baseline(k) : null;
    if (b) g += `<line x1="${L}" x2="${W - Rr}" y1="${Y(b.mean)}" y2="${Y(b.mean)}" class="lc-base"/><text x="${W - Rr}" y="${Y(b.mean) - 4}" class="dv-lab" text-anchor="end">你的基线 ${fmtV(b.mean)}</text>`;
    // 横轴日期
    const ticks = 6; for (let i = 0; i <= ticks; i++) { const d = addDays(from, Math.round(span * i / ticks)); g += `<text x="${X(d)}" y="${H - 6}" class="dv-lab">${fmtD(d)}</text>`; }
    // 7 日均线
    if (s.length >= 4 && m.kind === "daily") {
      const pts = s.map(x => { const w = s.filter(y => y.d <= x.d && y.d > addDays(x.d, -7)).map(y => y.v); return `${X(x.d).toFixed(1)},${Y(mean(w)).toFixed(1)}`; });
      g += `<polyline points="${pts.join(" ")}" class="lc-avg"/>`;
    } else if (s.length > 1) g += `<polyline points="${s.map(x => `${X(x.d).toFixed(1)},${Y(x.v).toFixed(1)}`).join(" ")}" class="lc-avg"/>`;
    // 点
    const p = profile();
    g += s.map(x => { const t = window.toneOf(k, x.v, p); return `<circle cx="${X(x.d).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="${s.length > 60 ? 2.6 : 3.6}" class="lc-pt ${t ? t.tone : ""}" tabindex="0" data-tip="${x.d}（周${WD[new Date(x.d + "T12:00").getDay()]}）：${fmtV(x.v)} ${esc(m.u)}${t ? " · " + t.label : ""}"/>`; }).join("");
    return `<svg class="dv-svg lc" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(m.n)}趋势">${g}</svg>`;
  }

  /* ---------- 身体地图 ---------- */
  const ANCHOR = { hair: [258, 30], brain: [274, 40], sleep: [284, 54], mind: [238, 46], eyes: [249, 60], ears: [231, 66], mouth: [260, 80],
    neck: [254, 102], thyroid: [266, 108], lungs: [236, 148], heart: [276, 150], immune: [300, 128], liver: [242, 198], metabolism: [280, 206],
    gut: [260, 230], kidney: [286, 236], repro: [260, 292], skin: [206, 240], muscle: [318, 178], bones: [284, 420], feet: [238, 548] };
  function bodyMap(opt = {}) {
    const W = 540, H = 580, cx = 260;
    const st = Object.fromEntries(R.map(r => [r.id, regionStatus(r.id)]));
    const sil = `<g class="sil">
      <circle cx="${cx}" cy="58" r="32"/>
      <rect x="${cx - 12}" y="86" width="24" height="24" rx="6"/>
      <path d="M${cx - 58},116 Q${cx},104 ${cx + 58},116 Q${cx + 66},120 ${cx + 64},140 L${cx + 46},250 Q${cx + 50},270 ${cx + 50},298 L${cx - 50},298 Q${cx - 50},270 ${cx - 46},250 L${cx - 64},140 Q${cx - 66},120 ${cx - 58},116 Z"/>
      <path d="M${cx - 62},122 Q${cx - 80},128 ${cx - 84},160 L${cx - 92},250 Q${cx - 96},290 ${cx - 90},312 L${cx - 78},312 Q${cx - 76},286 ${cx - 72},250 L${cx - 60},176 Z"/>
      <path d="M${cx + 62},122 Q${cx + 80},128 ${cx + 84},160 L${cx + 92},250 Q${cx + 96},290 ${cx + 90},312 L${cx + 78},312 Q${cx + 76},286 ${cx + 72},250 L${cx + 60},176 Z"/>
      <path d="M${cx - 50},292 L${cx - 2},300 L${cx - 8},420 L${cx - 14},532 Q${cx - 14},548 ${cx - 34},552 L${cx - 40},544 L${cx - 38},420 Z"/>
      <path d="M${cx + 50},292 L${cx + 2},300 L${cx + 8},420 L${cx + 14},532 Q${cx + 14},548 ${cx + 34},552 L${cx + 40},544 L${cx + 38},420 Z"/>
    </g>`;
    const left = R.filter(r => ANCHOR[r.id][0] < cx || (ANCHOR[r.id][0] === cx && r.id === "mouth")), right = R.filter(r => !left.includes(r));
    const place = (arr, side) => {
      arr.sort((a, b) => ANCHOR[a.id][1] - ANCHOR[b.id][1]);
      const step = (H - 40) / arr.length;
      return arr.map((r, i) => {
        const [ax, ay] = ANCHOR[r.id], y = 26 + step * i + step / 2 - 10, s = st[r.id];
        const lx = side === "L" ? 8 : W - 158, tx = side === "L" ? lx + 150 : lx;
        const tip = `${r.name}：${TONE_TXT[s.tone]}${s.reasons.length ? " · " + s.reasons.slice(0, 2).map(x => x.txt).join("；") : ""}`;
        return `<a href="#/r/${r.id}" class="bm-item t-${s.tone}" data-tip="${esc(tip)}">
          <path d="M${tx},${y + 11} L${side === "L" ? tx + 14 : tx - 14},${y + 11} L${ax},${ay}" class="bm-line"/>
          <circle cx="${ax}" cy="${ay}" r="5.5" class="bm-dot"/>
          <rect x="${lx}" y="${y}" width="150" height="22" rx="11" class="bm-pill"/>
          <text x="${lx + (side === "L" ? 140 : 10)}" y="${y + 15.5}" text-anchor="${side === "L" ? "end" : "start"}" class="bm-txt">${esc(r.name.length > 9 ? r.name.split("：")[0].split("、")[0] : r.name)}</text>
          <circle cx="${side === "L" ? lx + 11 : lx + 140}" cy="${y + 11}" r="4" class="bm-st"/>
        </a>`;
      }).join("");
    };
    return `<div class="bodymap"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="身体地图">${sil}${place(left, "L")}${place(right, "R")}</svg>
      <div class="dv-legend bm-legend">${["good", "ok", "warn", "bad", "none"].map(t => `<span class="dv-sw"><i class="sw-${t}"></i>${TONE_TXT[t]}</span>`).join("")}</div></div>`;
  }

  /* ---------- 3D 人体舞台 ---------- */
  const ZONES = ["头", "颈", "胸", "腹", "盆", "四肢", "全身"];
  const ACT_DEFAULT = { muscle: "curl", bones: "squat", feet: "calf", neck: "neck", lungs: "breathe" };
  function stage3d(opt = {}) {
    window._b3 = { focus: opt.focus || null, action: opt.action || null, mode: opt.mode || null };
    if (!window.BODY3D || !window.BODY3D.supported) { window._b3 = null; return bodyMap(); }
    const list = opt.list ? `<div class="b3-list">${ZONES.map(z => { const rs = R.filter(r => r.zone === z); return rs.length ? `<div class="b3-zone"><span class="b3-zh">${z}</span>${rs.map(r => { const s = regionStatus(r.id); return `<a href="#/r/${r.id}" data-r="${r.id}" class="b3-item t-${s.tone}" title="${esc(s.reasons[0]?.txt || TONE_TXT[s.tone])}"><i></i>${esc(r.name)}</a>`; }).join("")}</div>` : ""; }).join("")}</div>` : "";
    const six = opt.actions && window.CC?.arts ? window.CC.arts.filter(a => !opt.cc || a.id === opt.cc).map(a => `<div class="b3-six"><span>${a.n}</span>${a.steps.map((s, i) => `<button data-act="${s.id}" data-six="${i + 1}" title="${a.n}第 ${i + 1} 式：${s.n}"><i>${i + 1}</i>${s.n}</button>`).join("")}</div>`).join("") : "";
    const nAct = opt.actions ? window.BODY3D.actions.length - 1 : 0;
    const acts = opt.actions ? `<div class="b3-marks" hidden></div><div class="b3-acts"><button type="button" class="b3-cap" hidden></button><button type="button" class="b3-fold" data-fold>收起 ▴</button>${opt.cc ? "" : `<input class="b3-q" data-q type="search" placeholder="搜 ${nAct} 个动作，或肌肉名" aria-label="搜索动作或肌肉"><div class="b3-cats" role="group" aria-label="动作分类">${window.BODY3D.cats.map(([c, n]) => `<button data-cat="${c}">${n}</button>`).join("")}</div>`}<div class="b3-actbar" role="group" aria-label="动作">${opt.cc ? "" : window.BODY3D.actions.filter(a => a.c !== "cc").map(a => `<button data-act="${a.id}" data-c="${a.c}" title="${a.n}">${a.n}</button>`).join("")}${six}<p class="b3-none" hidden>没有找到，换个词试试，比如“臀大肌”“拉伸”。</p></div>
          <div class="b3-note" hidden></div>
          <div class="b3-tl" hidden><div class="b3-tlh"><b data-name></b><em data-cue aria-live="off"></em><span>曲线 = 肌肉发力，颜色对应右上角</span></div><div class="b3-track"><canvas class="b3-curve" aria-hidden="true"></canvas><input type="range" min="0" max="1000" value="0" data-scrub aria-label="动作进度"></div><div class="b3-tlb"><button type="button" data-step="-1" aria-label="上一个动作" title="上一个动作 [">⏮</button><button class="b3-play" data-play aria-label="暂停 / 播放" title="空格">❚❚</button><button type="button" data-step="1" aria-label="下一个动作" title="下一个动作 ]">⏭</button><select data-speed aria-label="速度"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select><button type="button" class="b3-auto" data-auto aria-pressed="false" title="每个动作做两遍后自动换下一个">连播</button></div></div></div>
        <div class="b3-read" hidden></div>` : "";
    return `<div class="b3 ${opt.cls || ""}" data-b3>
      <div class="b3-stage">
        <div class="b3-ctrl"><div class="b3-seg" role="group" aria-label="显示方式"><button data-mode="health" title="半透明皮肤，器官按健康状态着色">健康</button><button data-mode="muscle" title="400 块肌肉 + 骨骼">肌肉</button><button data-mode="bone" title="骨骼与器官的真实颜色">骨骼</button><button data-mode="vessel" title="动脉（红）与静脉（蓝），约 630 段">血管</button><button data-mode="nerve" title="脑、脊髓与周围神经（黄）">神经</button><button data-mode="skin" title="体表">皮肤</button></div><div class="b3-seg b3-sex" role="group" aria-label="性别"><button data-sex="m" title="男性解剖模型">男</button><button data-sex="f" title="女性解剖模型">女</button></div><button class="b3-reset" data-reset title="复位视角" aria-label="复位视角">⟲</button><button class="b3-reset" data-full title="全屏（F）" aria-label="全屏">⛶</button></div>
        <div class="b3-seg b3-views" role="group" aria-label="视角"><button data-view="front" title="正面（1）">前</button><button data-view="side" title="侧面（2）">侧</button><button data-view="back" title="背面（3）">背</button><button data-view="top" title="俯视（4）">顶</button>${opt.actions ? `<button data-tips title="显示 / 隐藏注意点（T）">注意点</button>` : ""}</div>
        <button class="b3-skin2" data-skin2 hidden aria-pressed="false" title="在新旧两种男性体表之间切换；新体表抬手时腋下不再拉扯">换回旧皮肤</button>
        ${acts}
        <div class="b3-loading"><span></span>正在载入解剖模型…</div>
        <div class="b3-hint">拖拽旋转 · 点一下后可滚轮缩放 · 双击放大</div>
        <div class="b3-legend">${R.some(r => regionStatus(r.id).tone !== "none") ? ["good", "ok", "warn", "bad"].map(t => `<span><i class="sw-${t}"></i>${TONE_TXT[t]}</span>`).join("") : ""}</div>
        <div class="b3-card" hidden></div><div class="b3-zoomhint" hidden>先点一下模型，再滚动就能缩放</div>
        <div class="b3-tip" hidden></div>
      </div>${list}</div>`;
  }
  function mount3d() {
    const el = $("[data-b3]"); if (!el || !window._b3) return; const B = window._b3;
    const info = {};
    for (const r of R) { const s = regionStatus(r.id); info[r.id] = { name: esc(r.name), tone: s.tone, toneTxt: TONE_TXT[s.tone], reason: esc(s.reasons[0]?.txt || "") }; }
    const go = () => window.BODY3D.mount(el, { info, focus: B.focus, action: B.action, mode: B.mode, onPick: id => { location.hash = "#/r/" + id; } })
      .then(ok => { if (!ok && document.body.contains(el)) el.outerHTML = bodyMap(); });
    if (!window._b3.focus && !window._b3.action && el.closest(".hh-3d") && matchMedia("(max-width: 820px)").matches && window.IntersectionObserver) {      // 手机首页：滑到模型附近才下载
      const io = new IntersectionObserver(E => { if (!el.isConnected) io.disconnect(); else if (E.some(x => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "0px 0px -80px" }); io.observe(el);
    } else go();
  }

  /* ---------- 首页 ---------- */
  const refList = (g, p) => `<ul class="ref-list">${g.items.map(([n, v, c]) => `<li><span>${n}</span><b>${esc(v)}</b><p>${esc(c)}</p></li>`).join("")}</ul>`;
  const every = x => x.every >= 9999 ? "一生一次" : x.every >= 12 ? (x.every === 12 ? "每年一次" : `每 ${x.every / 12} 年一次`) : `每 ${x.every} 个月一次`;
  function home() {
    const D = days(), t = today(), pro = profile(), now = new Date();
    const st = R.map(r => ({ r, s: regionStatus(r.id) })), top = st.filter(x => x.s.tone === "bad" || x.s.tone === "warn").sort((a, b) => rank(b.s.tone) - rank(a.s.tone)).slice(0, 5);
    const recent = Object.keys(D).filter(d => d > addDays(t, -30) && Object.keys(D[d]).some(k => k !== "note" && k !== "habits")).length;      // 近 30 天记了几天：记得多才显示统计
    const act = {}; if (recent >= 7) Object.keys(D).forEach(d => { act[d] = Object.keys(D[d]).filter(k => k !== "note" && k !== "habits").length; });
    const red = openSymptoms().filter(s => s.red?.length), cks = allChecks().filter(x => x.tone !== "good" && !(x.last && x.every >= 9999)).sort((a, b) => (a.tone === "warn" ? 0 : 1) - (b.tone === "warn" ? 0 : 1)).slice(0, 5), ref = window.REFS(pro);
    const pick = [["sleep", 0, "#/r/sleep"], ["move", 0, "#/r/heart"], ["move", 2, "#/r/muscle"], ["food", 0, "#/food"]].map(([g, i, h]) => [...ref.find(x => x.id === g).items[i].slice(0, 2), h]);
    const levers = recent >= 7 ? DV.meters(window.LEVERS.map(l => { const a = leverAvg(l.id); return { label: `${l.icon} ${l.name}`, plain: l.name, value: a ? Math.round(a.v * 100) : null, tone: a ? (a.v >= 0.75 ? "" : a.v >= 0.5 ? "warn" : "bad") : "", tip: a ? `${l.name}：${Math.round(a.v * 100)} 分（${a.n} 天有记录）` : `${l.name}：近 7 天没有数据` }; }), { max: 100, noneText: "–" }) : "";
    return `
    <section class="home-hero">
      <div class="hh-text">
        <span class="eyebrow">${now.getMonth() + 1} 月 ${now.getDate()} 日，周${WD[now.getDay()]}</span>
        <h1>从头到脚，<br>先懂原理，<br>再照着做。</h1>
        <p>21 个身体部位，每个都讲清楚原理、大概做到什么程度、什么情况要看医生。不用记录，当参考看就行。</p>
        <div class="hh-btns"><a class="btn primary" href="#/body">身体地图 →</a><a class="btn" href="#/train">今天练什么</a></div>
        <div class="hh-stats hh-ref">${pick.map(([n, v, h]) => `<a href="${h}"><b>${esc(v)}</b><span>${n}</span></a>`).join("")}</div>
      </div>
      <div class="hh-3d">${stage3d({ cls: "dark" })}</div>
    </section>
    ${red.length ? `<div class="callout red"><b>⚑ 有 ${red.length} 个带红旗的症状还没处理</b>${red.map(s => `${esc(RG[s.region]?.name)}：${esc(s.desc)}`).join("；")}。红旗意味着需要尽快就医，<a href="#/symptoms">查看</a>。</div>` : ""}
    ${window.HTFIT?.card(t) || ""}
    <div class="home-cards">
      ${levers ? `<div class="panel"><div class="panel-h"><b>六个杠杆</b><span>近 7 天，满分 100</span></div>${levers}</div>` : ""}
      ${top.length ? `<div class="panel"><div class="panel-h"><b>最需要关注</b><a href="#/body">全部 →</a></div><div class="mini-rows">${top.map(x => `<a class="mini-row t-${x.s.tone}" href="#/r/${x.r.id}"><i></i><span><b>${esc(x.r.name)}</b><em>${esc(x.s.reasons[0]?.txt || "")}</em></span></a>`).join("")}</div></div>` : ""}
      <div class="panel"><div class="panel-h"><b>先做哪几件</b><a href="#/body">按部位看 →</a></div><div class="mini-rows">${[["睡够", "影响几乎每个部位，先保证它。", "#/r/brain"], ["每天走走，每周练两次力量", "对心脏、血糖、骨头都有用。", "#/train"], ["每餐有菜、有一掌心蛋白质", "先管这两样，不用算热量。", "#/food"]].map(([n, c, h]) => `<a class="mini-row" href="${h}"><i></i><span><b>${n}</b><em>${c}</em></span></a>`).join("")}</div></div>
      <div class="panel"><div class="panel-h"><b>${pro.birth ? "你这个年龄建议做的检查" : "建议做的检查"}</b><a href="#/checks">全部 →</a></div>
        <div class="mini-rows">${cks.map(x => `<a class="mini-row t-${x.tone}" href="#/checks"><i></i><span><b>${esc(x.c.n)}</b><em>${x.tone === "warn" ? `上次 ${x.last}，该再查了` : every(x)}</em></span></a>`).join("")}</div>${pro.birth ? "" : `<p class="meta"><a href="#/data">填出生年份和性别</a>，这里会更准。只用填一次。</p>`}</div>
    </div>
    ${recent >= 7 ? DV.figure({ title: "记录日历", sub: "颜色越深，那天记录的项目越多", body: DV.calendar(act, 26) }) : ""}
    <h2 class="section">七条第一性原理</h2>
    <p class="lead">每一条建议都要能追溯到其中至少一条，追溯不到的建议值得怀疑。</p>
    <div class="principles">${window.AXIOMS.map(x => `<a class="principle" href="#/principles#${x.id}"><b><span class="ax">${x.id}</span> ${esc(x.name)}</b><span>${esc(x.core)}</span></a>`).join("")}</div>`;
  }

  /* ---------- 记录表单：#/today/日期 ---------- */
  /* ---------- 今日记录 ---------- */
  const GROUPS = [
    { t: "☾ 睡眠", ks: ["sleepH", "sleepQ", "bedtime"] },
    { t: "↗ 运动", ks: ["steps", "zone2", "strength", "mobility"] },
    { t: "◐ 饮食", ks: ["protein", "veg", "water", "upf", "lateMeal"] },
    { t: "⚗ 物质", ks: ["alcohol", "caffLate", "smoke"] },
    { t: "☀ 光与环境", ks: ["outdoor", "screenBreak", "sunscreen"] },
    { t: "◎ 心理", ks: ["mood", "stress", "energy", "social"] },
    { t: "♥ 身体信号（可选）", ks: ["weight", "rhr", "hrv", "sbp", "dbp", "bowel", "pain", "skinQ"] }
  ];
  function field(k, v) {
    const m = M[k], tip = m.help ? ` <span class="help" data-tip="${esc(m.help)}">?</span>` : "";
    const t = v != null && v !== "" && !m.bool && !m.time ? window.toneOf(k, v, profile()) : null;
    const badge = t ? `<span class="pill t-${t.tone}">${esc(t.label)}</span>` : "";
    if (m.bool) return `<div class="lf lf-bool"><button type="button" class="tog ${v ? "on" : ""} ${m.badIfTrue ? "neg" : ""}" data-k="${k}" aria-pressed="${!!v}">${v ? "✓ " : ""}${esc(m.n)}</button></div>`;
    if (m.scale && m.scale <= 10) {
      const from = ZERO.has(k) ? 0 : 1;
      return `<div class="lf"><span class="lf-n">${esc(m.n)}${tip} ${badge}</span><div class="scale-row">${Array.from({ length: m.scale - from + 1 }, (_, i) => i + from).map(i => `<button type="button" class="sc ${+v === i && v !== "" && v != null ? "on" : ""}" data-k="${k}" data-v="${i}">${i}</button>`).join("")}</div></div>`;
    }
    return `<label class="lf"><span class="lf-n">${esc(m.n)}${tip} ${badge}</span><span class="lf-in"><input data-k="${k}" type="${m.time ? "time" : "number"}" ${m.step ? `step="${m.step}"` : 'step="any"'} inputmode="decimal" value="${esc(v ?? "")}"><em>${esc(m.u)}</em></span></label>`;
  }
  function todayView(d) {
    d = d || today();
    const D = days(), cur = D[d] || {};
    const habits = store.get("habits", []);
    const isToday = d === today();
    return `
    <div class="day-nav"><a href="#/today/${addDays(d, -1)}">← ${fmtD(addDays(d, -1))}</a>
      <h2 class="page-h">${isToday ? "记录今天" : d} · 周${WD[new Date(d + "T12:00").getDay()]}</h2>
      ${isToday ? "<span></span>" : `<a href="#/today/${addDays(d, 1)}">${fmtD(addDays(d, 1))} →</a>`}</div>
    <p class="lead">可选。只记你碰巧知道的，空着也没关系，改动会自动保存。<a href="#/trend">← 回到趋势</a></p>
    ${habits.length ? `<div class="tool"><h2>我的习惯</h2><div class="chips">${habits.map(h => `<button type="button" class="tog ${cur.habits?.[h.id] ? "on" : ""}" data-h="${h.id}">${cur.habits?.[h.id] ? "✓ " : ""}${esc(h.t)}</button>`).join("")}</div><p class="meta" style="margin:8px 0 0">在<a href="#/habits">习惯</a>里增删。</p></div>` : ""}
    <div class="log-grid">${GROUPS.map(g => `<div class="tool log-g"><h2>${g.t}</h2>${g.ks.map(k => field(k, cur[k])).join("")}</div>`).join("")}</div>
    <div class="tool"><h2>备注</h2><textarea id="note" rows="3" placeholder="吃了什么特别的、哪里不舒服、生病、出差、例假……这些都是解释数据的线索">${esc(cur.note || "")}</textarea></div>
    <p class="meta" id="saved"></p>`;
  }
  function bindToday(d) {
    d = d || today();
    const save = (k, v) => {
      const D = days(); D[d] = D[d] || {};
      if (v === "" || v == null || v === false) delete D[d][k]; else D[d][k] = v;
      if (!Object.keys(D[d]).length) delete D[d];
      store.set("days", D);
      const el = $("#saved"); if (el) el.textContent = "已保存 " + new Date().toLocaleTimeString();
    };
    $$("input[data-k]").forEach(el => el.addEventListener("change", () => { const m = M[el.dataset.k]; save(el.dataset.k, m.time ? el.value : el.value === "" ? "" : +el.value); render(); }));
    $$("button.sc").forEach(el => el.onclick = () => { const cur = (days()[d] || {})[el.dataset.k]; save(el.dataset.k, +cur === +el.dataset.v ? "" : +el.dataset.v); render(); });
    $$("button.tog[data-k]").forEach(el => el.onclick = () => { save(el.dataset.k, !el.classList.contains("on")); render(); });
    $$("button.tog[data-h]").forEach(el => el.onclick = () => {
      const D = days(); D[d] = D[d] || {}; D[d].habits = D[d].habits || {};
      if (D[d].habits[el.dataset.h]) delete D[d].habits[el.dataset.h]; else D[d].habits[el.dataset.h] = 1;
      store.set("days", D); render();
    });
    $("#note")?.addEventListener("change", e => save("note", e.target.value.trim()));
  }

  /* ---------- 身体总览 ---------- */
  function bodyView() {
    const lib = window.LIB || [];
    const cell = (r, l) => { const v = r.levers[l]; return `<td ${v ? DV.heat(v, 3) : ""} data-tip="${esc(`${LV[l].name} → ${r.name}：${["无直接影响", "有影响", "影响较大", "关键杠杆"][v]}`)}">${v ? "●".repeat(v) : ""}</td>`; };
    return `<h2 class="page-h">身体地图</h2>
    <p class="lead">从头到脚 21 个部位。点进去看原理、参考做法和什么时候要看医生。填过数据、检查或症状的部位会显示颜色。</p>
    ${stage3d({ list: true, actions: true, cls: "dark tall" })}
    <h2 class="section">全部部位</h2>
      <div class="region-grid">${R.map(r => { const s = regionStatus(r.id), n = lib.filter(i => i.reg.includes(r.id)).length; return `<a class="rcard t-${s.tone}" href="#/r/${r.id}"><div class="rc-h"><span class="meta">${r.zone}</span>${s.tone === "none" ? "" : `<span class="pill t-${s.tone}">${TONE_TXT[s.tone]}</span>`}</div><b>${esc(r.name)}</b><p>${esc(r.lead)}</p><span class="meta">${r.ax.map(a => `<span class="ax">${a}</span>`).join("")}${window.LIB ? ` · 库内 ${n} 篇${r.ext ? " · 库外补充" : ""}` : ""}</span></a>`; }).join("")}</div>
    <h2 class="section">杠杆 × 部位</h2>
    <p class="lead">哪个输入影响哪个部位。睡眠、饮食、运动三列几乎全黑：它们是全身性的杠杆，优先级最高。</p>
    <div class="tablewrap"><table class="matrix lvm"><tr><th>部位</th>${window.LEVERS.map(l => `<th>${l.icon} ${l.name}</th>`).join("")}</tr>
      ${R.map(r => `<tr><td><a href="#/r/${r.id}">${esc(r.name)}</a></td>${window.LEVERS.map(l => cell(r, l.id)).join("")}</tr>`).join("")}
      <tr class="tot"><td>合计</td>${window.LEVERS.map(l => `<td><b>${R.reduce((s, r) => s + r.levers[l.id], 0)}</b></td>`).join("")}</tr></table></div>`;
  }

  /* ---------- 部位页 ---------- */
  function regionView(id) {
    const r = RG[id]; if (!r) return `<div class="empty">找不到这个部位。<a href="#/body">回身体地图</a></div>`;
    const s = regionStatus(id), idx = R.indexOf(r), prev = R[idx - 1], next = R[idx + 1];
    const habits = store.get("habits", []);
    const lib = (window.LIB || []).filter(i => i.reg.includes(id)).sort((a, b) => (a.reg[0] === id ? 0 : 1) - (b.reg[0] === id ? 0 : 1) || (a.k === "protocol" ? -1 : 0));
    const syms = openSymptoms(id), D = window.DEEP?.[id] || {}, LT = window.HTLITE, RF = window.REFS(profile());
    const refs = (D.refs || []).flatMap(([g, ...k]) => k.map(n => RF.find(x => x.id === g).items[n])), moveName = a => window.BODY3D?.actions?.find(x => x.id === a)?.n;
    return `<section class="region-hero">
      <div class="rh-text">
        <div class="crumb"><a href="#/body">身体地图</a> / ${r.zone} · ${idx + 1} / ${R.length}</div>
        <h1 class="page-h big">${esc(r.name)}</h1>
        <div class="chips">${s.tone === "none" ? "" : `<span class="pill big t-${s.tone}">${TONE_TXT[s.tone]}</span>`}${r.ax.map(a => `<a class="ax big" href="#/principles#${a}" data-tip="${esc(AXM[a].name + "：" + AXM[a].core)}">${a} ${esc(AXM[a].name)}</a>`).join("")}${r.ext && window.LIB ? ' <span class="pill" data-tip="知识库对这一块覆盖较少，内容主要依据公认医学指南补充">库外补充</span>' : ""}</div>
        <p class="lead big">${esc(r.lead)}</p>
        ${s.reasons.length ? `<div class="reasons">${s.reasons.map(x => `<a class="reason t-${x.tone}" href="${x.href}"><i></i>${esc(x.txt)}</a>`).join("")}</div>` : ``}
      </div>
      <div class="rh-3d">${ACT_DEFAULT[id] ? stage3d({ focus: id, cls: "dark", actions: true, action: ACT_DEFAULT[id], mode: id === "bones" || id === "feet" ? "bone" : id === "lungs" ? "health" : "muscle" }) : stage3d({ focus: id, cls: "dark" })}</div>
    </section>
    <div class="tool"><h2>怎么做</h2>
      <ol class="dodo">${(D.do || []).map(([t, how, much, easy, ...mv], i) => `<li id="d${i}"><h3>${esc(t)}</h3><ol class="steps">${how.split(">").map(x => `<li>${esc(x)}</li>`).join("")}</ol><p class="dose"><b>做多少</b>${esc(much)}</p><p class="dose"><b>不方便时</b>${esc(easy)}</p>${mv.length ? `<div class="chips">${mv.map(a => { const n = moveName(a); return n ? `<a class="chip" href="#/train/${a}">▶ ${esc(n)}</a>` : ""; }).join("")}</div>` : ""}</li>`).join("")}</ol>
      <details class="more"><summary>还有这些，顺手做</summary><div class="practice-list">${r.practice.map((p, i) => { const hid = `${id}:${i}`, has = habits.some(h => h.id === hid); return `<div class="prac"><div><b>${esc(p.t)}</b><span class="meta">${esc(p.why)}</span></div>${LT ? "" : `<button class="small" data-habit="${hid}">${has ? "✓ 已在习惯里" : "+ 加入习惯"}</button>`}</div>`; }).join("")}</div></details>
    </div>
    ${refs.length || r.metrics.length ? `<div class="tool"><h2>大概做到什么程度</h2>${refs.length ? refList({ items: refs }) : ""}
      ${r.metrics.length ? `<h3>体检单、手环上的数字怎么看</h3><p class="meta">一般成年人的范围。碰巧有数字时，可以来对照。</p><div class="mgrid">${r.metrics.map(k => { const x = reading(k), m = M[k]; return `<a class="mcard t-${x?.tone || "none"}" href="#/trend/${k}"><span class="mc-n">${esc(m.n)}</span><b class="${x ? "" : "ref"}">${esc(x ? x.display : window.refTxt(k, profile()))}</b><span class="mc-l">${x ? `${esc(x.label || x.when)}，参考 ${esc(window.refTxt(k, profile()))}` : ""}</span>${spark(k, m.kind === "daily" ? 30 : 730)}</a>`; }).join("")}</div>` : ""}</div>` : ""}
    <div class="tool redflag"><h2>⚑ 出现这些情况，尽快就医</h2>
      <ul class="redlist">${r.red.map((x, i) => `<li>${esc(x)} <button class="small ghost" data-sym="${id}" data-red="${i}">我有这个</button></li>`).join("")}</ul>
      ${syms.length ? `<p class="meta">未处理的症状：${syms.map(x => `<a href="#/symptoms">${esc(x.desc)}</a>`).join("、")}</p>` : `<p class="meta">其他不适也可以<a href="#/symptoms/new/${id}">记一笔症状</a>。</p>`}${(p => p.length ? `<h3>常见的不舒服</h3><div class="chips">${p.map(x => `<a class="chip" href="#/symptoms/${x.id}">${esc(x.n)}</a>`).join("")}</div>` : "")((window.PAINS || []).filter(x => x.region === id))}
    </div>
    ${D.myth ? `<div class="tool"><h2>常见误区</h2><dl class="myths">${D.myth.map(([a, b], i) => `<div id="m${i}"><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      <h2>常见问题</h2>${D.qa.map(([q, a], i) => `<details class="more" id="q${i}"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>` : ""}
    ${r.checks.length ? `<div class="tool"><h2>检查与筛查</h2>${checkRows(r.checks)}</div>` : ""}
    <details class="tool"><summary><b>为什么这样做：原理和机制</b></summary>
      <p>${esc(r.principle)}</p>
      <h3>关键机制</h3><ul>${r.mech.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      <h3>哪些事影响最大</h3>
      ${DV.meters(window.LEVERS.map(l => ({ label: `${l.icon} ${l.name}`, plain: l.name, value: r.levers[l.id] || null, display: ["", "有影响", "较大", "关键"][r.levers[l.id] || 0], tip: `${l.name}对${r.name}的影响：${["无直接影响", "有影响", "影响较大", "关键"][r.levers[l.id] || 0]}` })), { max: 3, compact: true, noneText: "–" })}
    </details>
    ${D.src ? `<p class="meta srcs">对照过的公开页面：${D.src.map(([o, n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(o)}：${esc(n)}</a>`).join("、")}。文字是自己写的，不能代替医生。</p>` : ""}
    ${window.LIB ? `<h2 class="section">知识库 · ${lib.length} 篇</h2>` : ""}
    ${!window.LIB ? "" : lib.length ? `<div class="librows">${lib.slice(0, 24).map(libRow).join("")}</div>${lib.length > 24 ? `<p><a href="#/lib?r=${id}">查看全部 ${lib.length} 篇 →</a></p>` : ""}` : `<p class="meta">知识库里还没有专门讲${esc(r.name)}的条目，本页内容来自公认医学指南。</p>`}
    <div class="pager">${prev ? `<a href="#/r/${prev.id}">← ${esc(prev.name)}</a>` : "<span></span>"}${next ? `<a href="#/r/${next.id}">${esc(next.name)} →</a>` : "<span></span>"}</div>`;
  }
  const KIND = { atom: "机制", model: "模型", synthesis: "综合", protocol: "协议", care: "日常护理", axiom: "公理" };
  const libRow = i => `<a class="librow" href="#/lib/${i.id}"><span class="kind k-${i.k}">${KIND[i.k]}</span> <b>${esc(i.t)}</b>${i.tcm ? ' <span class="pill">中医</span>' : ""}${(store.get("libRead", {}))[i.id] ? ' <span class="read-dot" title="已读"></span>' : ""}<p>${esc(i.sum)}</p></a>`;

  function checkRows(ids) {
    return `<div class="checks">${ids.map(id => checkState(CK[id])).filter(Boolean).map(x => `
      <div class="ckrow t-${x.tone}"><div><b>${esc(x.c.n)}</b><span class="meta">${esc(x.c.why)}</span></div>
      <div class="ck-r"><span class="pill t-${x.tone}">${!x.last ? every(x) : x.left < 0 ? `逾期 ${-x.left} 天` : x.every >= 9999 ? "已完成" : `${x.due} 到期`}</span>
      <span class="meta">${x.last ? "上次 " + x.last : ""}${x.last && x.every < 9999 ? `，每 ${x.every >= 12 ? x.every / 12 + " 年" : x.every + " 个月"}` : ""}</span>
      <details><summary>我做过了</summary><span class="row" style="margin:4px 0 0"><input type="date" class="ckdate" data-ck="${x.c.id}" value="${today()}" max="${today()}"><button class="small" data-ckdone="${x.c.id}">记下日期</button></span></details></div></div>`).join("")}</div>`;
  }

  /* ---------- 全局事件代理 ---------- */
  document.addEventListener("click", e => {
    const h = e.target.closest("[data-habit]");
    if (h) {
      const [rid, i] = h.dataset.habit.split(":"), hs = store.get("habits", []);
      if (!hs.some(x => x.id === h.dataset.habit)) { hs.push({ id: h.dataset.habit, t: RG[rid].practice[+i].t, region: rid }); store.set("habits", hs); render(); }
      return;
    }
    const c = e.target.closest("[data-ckdone]");
    if (c) {
      const id = c.dataset.ckdone, d = $(`.ckdate[data-ck="${id}"]`)?.value || today(), L = checkLog();
      L[id] = [...new Set([...(L[id] || []), d])].sort(); store.set("checks", L); render(); return;
    }
    const s = e.target.closest("[data-sym]");
    if (s) {
      const r = RG[s.dataset.sym], red = r.red[+s.dataset.red];
      location.hash = `#/symptoms/new/${r.id}/${encodeURIComponent(red)}`;
    }
  });

  /* ---------- 路由 ---------- */
  const ROUTES = {
    "": () => home(),
    today: (a) => todayView(a[0]),
    body: () => bodyView(),
    r: (a) => regionView(a[0])
  };
  function render() {
    const h = decodeURIComponent(location.hash.slice(2));
    const [path, qs] = h.split("#")[0].split("?");
    const [k, ...rest] = path.split("/");
    const LT = window.HTLITE; if (k === "today" && !rest[0] || LT?.hide.includes(k)) return location.replace("#/");      // 「今天」页已去掉；公开版没有的页面也回首页
    const fn = ROUTES[k] || (window.HTX && window.HTX.routes[k]);
    const y = window._keepScroll ? scrollY : 0;
    app.innerHTML = fn ? fn(rest, new URLSearchParams(qs || "")) : (window.HT_BOOT?.bad.size ? (window.HT_BOOT.state === "failed" ? `<div class="empty">这个页面的文件没有加载成功：${[...window.HT_BOOT.bad].map(esc).join("、")}。<a href="" onclick="location.reload();return false">重新加载</a></div>` : `<div class="empty">正在重新加载页面文件…</div>`) : `<div class="empty">页面不存在。<a href="#/">回首页</a></div>`);
    if (k === "today") bindToday(rest[0]);
    if (LT) app.querySelectorAll(LT.hide.map(x => `a[href^="#/${x}"]`).join()).forEach(a => a.removeAttribute("href"));
    if (!$("[data-b3]")) window._b3 = null; else mount3d();
    if (window.HTX && window.HTX.bind[k]) window.HTX.bind[k](rest, new URLSearchParams(qs || ""));
    if (window._keepScroll) { scrollTo(0, y); } else if (!location.hash.includes("#", 2)) scrollTo(0, 0);
    window._keepScroll = false;
    const anchor = location.hash.split("#")[2];
    if (anchor) setTimeout(() => { const el = document.getElementById(anchor); if (!el) return; if (el.tagName === "DETAILS") el.open = true; el.scrollIntoView({ behavior: "smooth" }); }, 30);
  }
  // 同一页内重绘时保持滚动位置
  const _render = render;
  window.rerender = () => { window._keepScroll = true; _render(); };

  /* ---------- 主题 ---------- */
  const applyTheme = t => document.documentElement.dataset.theme = t;
  applyTheme(store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  $("#theme").onclick = () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; applyTheme(t); store.set("theme", t); };

  window.HT = { $, $$, esc, store, iso, today, addDays, diffDays, addMonths, fmtD, profile, days, meas, series, reading, baseline, mean, sd, r1,
    regionStatus, checkState, allChecks, checkRows, symptoms, openSymptoms, leverScore, leverAvg, lineChart, spark, bodyMap, libRow, KIND,
    RG, M, LV, AXM, CK, stage3d, goodRange, TONE_TXT, rank, WEEKLY, minToTime, timeToMin, render: () => window.rerender() };
  // 让同页操作不跳回顶部
  render = window.rerender;
  addEventListener("hashchange", () => { window._keepScroll = false; _render(); });
  addEventListener("DOMContentLoaded", () => _render());
  addEventListener("htboot", () => _render());      // 补载脚本之后重画
  addEventListener("libbody", () => { if (location.hash.startsWith("#/lib/")) _render(); });
})();
