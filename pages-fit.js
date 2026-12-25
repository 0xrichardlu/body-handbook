/* 饮食（#/food）和训练（#/train）。算法在 fit-core.js，食物在 data-food.js，模板和问答在 data-fit.js。
   存储：ht:diet 目标与活动；ht:foodlog { 日期: [{ i, f, g, m, o? }] }（o = 自定义 / 只记热量的条目自带营养值）；ht:foods 自定义食物；ht:menu 菜单偏好与换菜；ht:dtype { 日期: "t" | "r" } 手动改训练日；
   ht:tplan 我的计划；ht:sess 正在进行的训练；ht:train { plan, day, log: [{ id, d, a, sets: [[kg, 次数]] }] } */
(() => {
  const H = window.HT, F = window.FIT, C = window.FITCORE, FD = C.F, { $, $$, esc, store, today, addDays, fmtD, diffDays } = H, ACT = Object.fromEntries((window.BODY3D?.actions || []).map(a => [a.id, a.n]));
  const r0 = v => Math.round(v), r5 = v => Math.round(v / 5) * 5, r10 = v => Math.round(v / 10) * 10, num = v => v === "" || v == null || isNaN(+v) ? null : +v, kg = v => String(Math.round(v * 10) / 10);
  const seg = (name, val, opts) => `<div class="fit-seg" role="group">${opts.map(([k, n]) => { const on = Array.isArray(val) ? val.map(String).includes(String(k)) : String(val) === String(k); return `<button type="button" class="chip${on ? " on" : ""}" data-set="${name}" data-v="${k}" aria-pressed="${on}">${n}</button>`; }).join("")}</div>`;
  const tabs = (base, cur, L) => `<nav class="fx-tabs" aria-label="分区">${L.map(([k, n]) => `<a href="#/${base}${k ? "/" + k : ""}" class="${k === cur ? "on" : ""}"${k === cur ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</nav>`;
  const WDN = ["一", "二", "三", "四", "五", "六", "日"], wdOf = d => (new Date(d + "T12:00").getDay() + 6) % 7;

  /* ================= 共用：身体、目标、哪天练 ================= */
  const tplan = () => store.get("tplan", null);
  const diet = () => { const x = { goal: "keep", rate: "mid", sess: 3, lvl: 1, act: 1.35, cardioK: 0, time: "eve", ver: "safe", tgt: null, real: null, ...store.get("diet", {}) }, t = tplan(); if (t) { x.sess = t.days.length; x.lvl = t.lvl; } return x; };
  const lastOf = k => { const s = H.series(k); return s.length ? s[s.length - 1].v : null; };
  function body(x) {
    const p = H.profile(), w = lastOf("weight") ?? x.w ?? null, age = p.birth ? new Date().getFullYear() - p.birth : null, sex = p.sex || null, cm = p.height || null;
    return { sex, age, cm, w, ok: !!(sex && age && cm && w), bmi: cm && w ? w / (cm / 100) ** 2 : null };
  }
  const EVEN = { 0: [], 1: [2], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
  const liftDays = () => tplan()?.days || EVEN[diet().sess] || [];
  const isTrain = d => { const o = store.get("dtype", {})[d]; return o ? o === "t" : liftDays().includes(wdOf(d)); };
  function calc(x, b) {
    const f = b.sex === "f", bmr = 9.99 * b.w + 6.25 * b.cm - 4.92 * b.age + (f ? -161 : 5), lift = (f ? [100, 150, 200] : [150, 200, 250])[x.lvl], c = x.cardioK / 7, s = x.sess;
    if (x.ver === "sheet") {      // 表格原版：无运动消耗 = 基础代谢 ÷ 0.7；减脂 ×0.64、增肌 ×0.84；先扣脂肪，剩下的按比例分给碳水和蛋白质
      const base = bmr / 0.7 + c, k = { cut: 0.64, keep: 0.8, bulk: 0.84 }[x.goal], fat = x.goal === "cut" ? (f ? 50 : b.w > 120 ? 70 : 60) : (f ? 70 : 80), T = (base + lift) * k, R = base * k, pr = Math.max(0, (T - fat * 9) * (x.goal === "cut" ? 0.32 : 0.3) / 4);
      return { bmr, tdee: base + lift * s / 7, train: { kcal: T, p: pr, f: fat, c: (T - fat * 9 - pr * 4) / 4 }, rest: { kcal: R, p: pr, f: fat, c: (R - fat * 9 - pr * 4) / 4 }, avg: (T * s + R * (7 - s)) / 7, notes: [] };
    }
    return C.energy(x, b);
  }
  /* 不适合用这个工具的情况，统一在这里拦 */
  function gate(x, b) {
    if (!b.ok) return `<div class="tool"><h3>先填 4 项身体数据</h3><p>性别、出生年份、身高和体重。填好后，热量、菜单和额度都会自动算出来。</p><a class="btn primary" href="#/food/goal">去填写 →</a></div>`;
    if (b.age < 18) return `<div class="callout warn">未满 18 岁还在长身体，不适合按这个工具限制饮食。体重有问题请找儿科或营养科。</div>`;
    if (b.bmi < 18.5 && x.goal === "cut") return `<div class="callout warn">你的 BMI 是 ${b.bmi.toFixed(1)}，已经偏瘦，这里不提供减脂方案。如果是没想减而变瘦，或者对吃东西很焦虑，请找医生聊一聊。<br><a href="#/food/goal">改目标 →</a></div>`;
    return "";
  }
  function trend() {      // 最近 7 天平均 vs 再前 7 天平均
    const s = H.series("weight", addDays(today(), -13)), cut = addDays(today(), -6), A = s.filter(q => q.d >= cut).map(q => q.v), B = s.filter(q => q.d < cut).map(q => q.v), m = a => a.reduce((p, q) => p + q, 0) / a.length;
    return A.length >= 3 && B.length >= 3 ? { now: m(A), was: m(B), d: m(A) - m(B) } : null;
  }
  function advice(x, b, o) {
    const out = [], f = b.sex === "f", waist = lastOf("waist"), t = trend(), big = waist != null && waist > (f ? 80 : 85);
    if (x.goal === "cut") { if (b.bmi < (f ? 21 : 23)) out.push(["ok", `你的 BMI 是 ${b.bmi.toFixed(1)}，已经到了该停的范围（${f ? "女 20–21" : "男 22–23"}）。${big ? `不过腰围 ${waist} cm 仍偏大，可以再慢慢减一点。` : "再往下减容易掉肌肉，建议转为保持或增肌。"}`]); else out.push(["none", `减到 BMI ${f ? "20–21" : "22–23"}（约 ${r0((f ? 21 : 23) * (b.cm / 100) ** 2)} kg）就可以停。腰围超过 ${f ? 80 : 85} cm、有脂肪肝或 2 型糖尿病的人，可以再多减一些。`]); }
    if (x.goal === "bulk") out.push(b.bmi >= (f ? 22 : 24) ? ["warn", `BMI 已经 ${b.bmi.toFixed(1)}，继续增重多半是脂肪，可以转为减脂。`] : ["none", `增到 BMI ${f ? "21–22" : "23–24"} 左右再考虑减脂。每月增重不超过 ${f ? "0.5" : "1"} kg，再快就主要是脂肪了。`]);
    const over = x.goal === "bulk" && b.bmi >= (f ? 22 : 24);
    if (over) return out;
    if (!t) out.push(["none", "不用天天称体重。四周后看腰带松紧和衣服合不合身：没变化，就把每天的主食减（或加）小半碗。"]);
    else { const pc = t.d / t.was * 100, txt = `最近 7 天平均 ${t.now.toFixed(1)} kg，比前 7 天${t.d < 0 ? "少" : "多"} ${Math.abs(t.d).toFixed(1)} kg（${Math.abs(pc).toFixed(1)}%）。`;
      if (x.goal === "cut") out.push(pc < -1 ? ["warn", txt + "减得太快，会掉肌肉。每天加 150–200 大卡，主要加在主食上。"] : pc < -0.25 ? ["good", txt + "速度正好，不用改。"] : ["ok", txt + "几乎没动。先检查有没有漏算的饮料、水果和油，再过一周还不动，就每天减约 200 大卡，或每周多走 2–3 小时。"]);
      else if (x.goal === "bulk") out.push(pc > 0.4 ? ["warn", txt + "涨得太快，每天减 150–200 大卡。"] : pc > 0.05 ? ["good", txt + "速度正好。"] : ["ok", txt + "没有涨。每天加约 200 大卡，再看两周。"]);
      else out.push([Math.abs(pc) < 0.5 ? "good" : "ok", txt + (Math.abs(pc) < 0.5 ? "很稳定。" : "有点波动，再看一周。")]); }
    return out;
  }

  /* ================= 饮食记录 ================= */
  const MEALS = [["b", "早"], ["l", "中"], ["d", "晚"], ["s", "加餐"]], mealNow = () => { const h = new Date().getHours(); return h < 10 ? "b" : h < 15 ? "l" : h >= 17 && h < 21 ? "d" : "s"; };
  const mine = () => store.get("foods", []), foodOf = q => q.o || FD[q.f] || mine().find(f => f.id === q.f), flog = () => store.get("foodlog", {}), dayLog = d => flog()[d] || [];
  const sumOf = L => C.nut(L.map(q => ({ g: q.g, food: foodOf(q) || {} })));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const putLog = (d, L) => { const o = flog(); if (L.length) o[d] = L; else delete o[d]; store.set("foodlog", o); };
  const target = d => { const x = diet(), o = calc(x, body(x)); return isTrain(d) ? o.train : o.rest; };
  const ring = (v, t) => { const R = 52, L = 2 * Math.PI * R, k = Math.min(1, v / t); return `<svg viewBox="0 0 120 120" class="fx-ring" role="img" aria-label="已吃 ${r0(v)}，目标 ${r0(t)} 大卡"><circle cx="60" cy="60" r="${R}"/><circle cx="60" cy="60" r="${R}" class="v${v > t * 1.05 ? " over" : ""}"${v > 0 ? "" : " hidden"} stroke-dasharray="${L * k} ${L}" transform="rotate(-90 60 60)"/></svg>`; };
  const bar = (n, v, t, tip) => `<div class="fx-bar"><span>${n}</span><b>${r0(v)}<small> / ${r0(t)} g</small></b><i><u class="${v > t * 1.15 && tip !== "p" ? "over" : ""}" style="width:${Math.min(100, v / t * 100)}%"></u></i></div>`;
  const hand = t => `约 ${Math.max(2, r0((t.p - t.c * 0.1) / 22))} 掌心肉、鱼、蛋、奶、豆制品，${Math.max(1, r0((t.c - 45) / 40))} 拳头熟主食，再加每餐半盘菜、一个水果。`;
  function budget(d) {
    if (!dayLog(d).length) { const t = target(d); return `<div class="tool fx-ref"><div class="fx-type"><span class="eyebrow">${isTrain(d) ? "训练日" : "休息日"}的参考量</span><button type="button" class="small" data-dtype title="点一下切换">换成${isTrain(d) ? "休息日" : "训练日"}</button></div><p class="fit-big">约 <b>${r10(t.kcal)}</b> 大卡</p><p>${hand(t)}</p><p class="meta">蛋白质 ${r5(t.p)} g，碳水 ${r5(t.c)} g，脂肪 ${r5(t.f)} g。差一两百大卡很正常，不用算得很准。</p></div>`; }
    const t = target(d), s = sumOf(dayLog(d)), left = t.kcal - s.kcal, tr = isTrain(d);
    const hint = !dayLog(d).length ? "还没记。先从刚吃的那一餐开始，不用补全。" : left < -t.kcal * 0.05 ? `比目标多 ${r10(-left)} 大卡。不用明天少吃来补，回到正常的量就行，看一周平均。` : s.p < t.p * 0.85 && left < t.kcal * 0.35 ? `蛋白质还差 ${r5(t.p - s.p)} g，剩下的额度优先给瘦肉、鱼、蛋、奶、豆制品。` : left > 0 ? `还能吃 ${r10(left)} 大卡，约等于 ${left > 550 ? "一顿正餐" : left > 250 ? "一份加餐" : "一个水果或一杯奶"}。` : "今天的额度正好用完。";
    return `<div class="tool fx-budget"><div class="fx-ringbox">${ring(s.kcal, t.kcal)}<div><b>${left >= 0 ? r10(left) : "+" + r10(-left)}</b><span>${left >= 0 ? "大卡可吃" : "大卡超出"}</span></div></div>
      <div class="fx-bars"><div class="fx-type"><span>${r10(s.kcal)} / ${r10(t.kcal)} 大卡</span><button type="button" class="small" data-dtype title="点一下切换">${tr ? "训练日" : "休息日"} ⇄</button></div>${bar("蛋白质", s.p, t.p, "p")}${bar("碳水", s.c, t.c)}${bar("脂肪", s.f, t.f)}<p class="meta">${hint}${s.kcal ? ` 膳食纤维 ${r0(s.fib)} g（建议 25 g 以上）。` : ""}</p></div></div>`;
  }
  let fx = { d: null, m: null, q: "", mday: null, mk: false };
  const recent = () => { const n = {}, o = flog(); Object.keys(o).sort().slice(-21).forEach(d => o[d].forEach(q => { if (!q.o && foodOf(q)) { const e = n[q.f] = n[q.f] || { f: q.f, n: 0, g: q.g }; e.n++; e.g = q.g; } })); return Object.values(n).sort((a, b) => b.n - a.n).slice(0, 8); };
  const portion = (f, g) => { const k = g / f.ug; return f.ug && Math.abs(k * 2 - Math.round(k * 2)) < 0.02 && k > 0 ? `${k === 0.5 ? "半" : kg(k)}${f.un}` : ""; };
  function results() {
    const q = fx.q.trim(), all = [...mine().map(f => ({ ...f, me: true })), ...window.FOODS]; if (!q) { const R = recent(); return R.length ? `<p class="meta">最近常吃</p><div class="chips">${R.map(e => { const f = foodOf(e); return `<button type="button" class="chip" data-quick="${esc(e.f)}" data-g="${e.g}">${esc(f.n)} ${portion(f, e.g) || e.g + " g"}</button>`; }).join("")}</div>` : `<p class="meta">试试搜「米饭」「鸡胸」「牛肉面」，或按类别看：</p><div class="chips">${["主食", "肉蛋豆", "奶", "菜", "水果", "外食", "零食饮料"].map(c => `<button type="button" class="small ghost" data-cat="${c}">${c}</button>`).join("")}</div>`; }
    const L = all.filter(f => f.n.toLowerCase().includes(q.toLowerCase()) || f.cat === q).slice(0, 24);
    return L.length ? `<ul class="fx-res">${L.map(f => `<li><div><b>${esc(f.n)}</b><small>每 100 g：${r0(f.kcal)} 大卡，蛋白 ${kg(f.p)} / 碳水 ${kg(f.c)} / 脂肪 ${kg(f.f)}</small></div><label><input type="number" min="1" max="3000" value="${f.ug || 100}" aria-label="${esc(f.n)} 克数" data-gin="${esc(f.id)}"> g</label><button type="button" class="small" data-add="${esc(f.id)}">＋ ${f.ug ? "1 " + esc(f.un) : "记下"}</button>${f.me ? `<button type="button" class="small ghost" data-delfood="${esc(f.id)}" aria-label="删除自定义食物">×</button>` : ""}</li>`).join("")}</ul>` : `<p class="meta">没有「${esc(q)}」。可以在下面自己加，或只记热量。</p>`;
  }
  function logList(d) {
    const L = dayLog(d); if (!L.length) return "";
    return `<div class="tool fx-log">${MEALS.map(([k, n]) => { const M = L.filter(q => q.m === k); if (!M.length) return ""; const s = sumOf(M); return `<div class="h"><b>${{ b: "早饭", l: "午饭", d: "晚饭", s: "加餐" }[k]}</b><span>${r0(s.kcal)} 大卡，蛋白质 ${r0(s.p)} g</span></div><ul>${M.map(q => { const f = foodOf(q); if (!f) return ""; return `<li><span>${esc(f.n)}</span>${q.o ? "<i></i>" : `<label><input type="number" min="1" max="3000" value="${q.g}" data-ged="${q.i}" aria-label="${esc(f.n)} 克数"> g</label>`}<em>${r0(f.kcal * q.g / 100)}</em><button type="button" class="small ghost" data-ldel="${q.i}" aria-label="删除 ${esc(f.n)}">×</button></li>`; }).join("")}</ul>`; }).join("")}</div>`;
  }
  function foodToday(d) {
    const x = diet(), b = body(x), g = gate(x, b), t = today(); fx.d = d; fx.m = fx.m || mealNow(); if (g) return g;
    return `<div class="fx-day"><a href="#/food/day/${addDays(d, -1)}" aria-label="前一天">←</a><b>${d === t ? "今天" : fmtD(d)}</b>${d < t ? `<a href="#/food/day/${addDays(d, 1)}" aria-label="后一天">→</a>` : "<span></span>"}</div>
      <div id="fx-budget">${budget(d)}</div>
      ${d === t ? (() => { const M = menuFor(wdOf(d), isTrain(d)); return `<h2 class="section">今天可以这样吃</h2><div class="fx-menu">${M.meals.map(m => `<div class="tool"><div class="h"><h3>${m.n}</h3><span>约 ${r10(C.nut(m.items).kcal)} 大卡</span></div><ul>${m.items.filter(q => q.f !== "oil").map(q => `<li><div>${itemTxt(q)}</div></li>`).join("")}</ul></div>`).join("")}</div><p class="meta">不想吃的可以在<a href="#/food/menu">一周菜单</a>里换。</p>`; })() : ""}
      <details class="fx-opt"${dayLog(d).length || Object.keys(flog()).some(k => k > addDays(t, -7)) || d !== t ? " open" : ""}><summary>想记录吃了什么（可选）</summary>
      <div class="tool fx-add"><div class="fx-addh"><h3>记一笔</h3>${seg("meal", fx.m, MEALS)}</div><input type="search" id="fx-q" placeholder="搜食物" value="${esc(fx.q)}" aria-label="搜食物"><div id="fx-res">${results()}</div>
        <div class="row fx-tools"><button type="button" class="small" data-copy>复制前一天的这一餐</button><button type="button" class="small" data-frommenu>按菜单记这一餐</button></div>
        <details><summary>自己加食物，或只记热量</summary><form class="fit-row" data-custom><label>名称<input name="n" maxlength="30" required placeholder="食堂红烧肉"></label><label>热量（大卡）<input name="kcal" type="number" min="0" max="5000" required></label><label>蛋白质 g<input name="p" type="number" min="0" max="500" step="0.1"></label><label>碳水 g<input name="c" type="number" min="0" max="800" step="0.1"></label><label>脂肪 g<input name="f" type="number" min="0" max="400" step="0.1"></label><label>这些数字是<select name="per"><option value="one">这一份的</option><option value="100">每 100 g 的，存起来以后用</option></select></label><button class="primary">加上</button></form></details></div>
      <div id="fx-log">${logList(d)}</div>
      <p class="meta">外食和自家炒菜的油最容易漏记，误差 10–20% 很正常。</p></details>`;
  }

  /* ================= 一周菜单 ================= */
  const menuSt = () => ({ seed: 1, avoid: [], rep: 1, swaps: {}, got: {}, ...store.get("menu", {}) }), putMenu = o => store.set("menu", { ...menuSt(), ...o });
  function menuFor(wd, tr = liftDays().includes(wd)) { const x = diet(), o = calc(x, body(x)), T = F.times.find(t => t[0] === x.time) || F.times[4], m = menuSt(); return { tr, t: tr ? o.train : o.rest, ...C.menu(wd, tr ? o.train : o.rest, tr ? T[2] : F.rest, m) }; }
  const mealKey = n => /早饭/.test(n) ? "b" : /午饭/.test(n) ? "l" : /晚饭/.test(n) ? "d" : "s";
  const itemTxt = q => { const f = FD[q.f], u = portion(f, q.g); return `<b>${f.n}</b> <span>${u && f.un !== "掌心" ? u + "，" : ""}${q.g} g</span>`; };
  function menuView() {
    const x = diet(), b = body(x), g = gate(x, b); if (g) return g; if (fx.mday == null) fx.mday = wdOf(today());
    const S = menuSt(), wk = WDN.map((_, i) => menuFor(i)), M = wk[fx.mday], shop = C.shopping(wk).filter(q => q.f.id !== "oil"), cats = [...new Set(shop.map(q => q.cat))];
    const amt = q => { const f = q.f; return f.id === "egg" ? Math.ceil(q.g / 50) + " 个" : f.cat === "奶" && !["whey", "greek", "yogurt"].includes(f.id) ? (q.g / 1000).toFixed(1) + " L" : f.cat === "水果" ? `${Math.ceil(q.g / f.ug)} ${f.un}` : q.g >= 1000 ? (q.g / 1000).toFixed(1) + " kg" : r10(q.g) + " g"; };
    return `<div class="tool"><div class="fit-q"><span>不吃</span>${seg("avoid", S.avoid, [["milk", "奶"], ["egg", "蛋"], ["fish", "鱼虾"], ["beef", "牛肉"], ["pork", "猪肉"], ["meat", "所有肉"], ["soy", "豆制品"], ["wheat", "面食"], ["nut", "坚果"]])}</div><div class="fit-q"><span>换菜频率</span>${seg("rep", S.rep, [[1, "天天不同"], [2, "两天一换，做一次吃两天"]])}</div>
        <p class="meta">有食物过敏的人，还要自己看配料表，这里只按主料避开。</p></div>
      <div class="fit-days fx-week">${wk.map((m, i) => `<button type="button" class="${i === fx.mday ? "on" : ""}" data-mday="${i}"><small>周${WDN[i]}${i === wdOf(today()) ? " · 今天" : ""}</small><b>${m.tr ? "训练日" : "休息日"}</b><small>${r10(m.t.kcal)} 大卡</small></button>`).join("")}</div>
      <div class="fx-menu">${M.meals.map(m => { const s = C.nut(m.items); return `<div class="tool"><div class="h"><h3>${m.n}</h3><span>${r10(s.kcal)} 大卡，蛋白质 ${r0(s.p)} g</span></div><ul>${m.items.filter(q => q.f !== "oil").map(q => `<li><div>${itemTxt(q)}</div>${["s", "a", "v", "d", "f"].includes(q.s) ? `<button type="button" class="small ghost" data-swap="${fx.mday}-${m.mi}-${q.s}" aria-label="换掉 ${FD[q.f].n}">换</button>` : ""}</li>`).join("")}${m.items.filter(q => q.f === "oil").map(q => `<li class="oil"><div>炒菜油 ${q.g} g，约 ${q.g <= 7 ? "半勺" : q.g <= 12 ? "一汤勺" : "一勺半"}</div></li>`).join("")}</ul><button type="button" class="small" data-logmeal="${m.mi}">记到今天</button></div>`; }).join("")}</div>
      <p class="meta">这一天合计 ${r10(M.sum.kcal)} 大卡（目标 ${r10(M.t.kcal)}），蛋白质 ${r0(M.sum.p)} g，碳水 ${r0(M.sum.c)} g，脂肪 ${r0(M.sum.f)} g，纤维 ${r0(M.sum.fib)} g。除了标「干」的，都是做熟后的重量。蔬菜可以多吃，不用称。</p>
      <div class="row"><button type="button" data-reseed>换一套菜单</button>${Object.keys(S.swaps).length ? `<button type="button" class="ghost" data-unswap>撤销所有换菜</button>` : ""}</div>
      <h2 class="section">这一周要买什么</h2><div class="tool fx-shop"><div class="fx-shopg">${cats.map(c => `<div><h3>${c}</h3>${shop.filter(q => q.cat === c).sort((a, z) => z.g - a.g).map(q => `<label class="${S.got[q.n] ? "got" : ""}"><input type="checkbox" data-got="${esc(q.n)}"${S.got[q.n] ? " checked" : ""}><span>${esc(q.n)}</span><b>${amt(q)}</b></label>`).join("")}</div>`).join("")}</div><div class="row"><button type="button" class="small" data-shopcopy>复制清单</button><button type="button" class="small ghost" data-shopclr>全部取消勾选</button><span class="meta" id="fx-shopmsg"></span></div><p class="meta">已换算成买生的大概重量。周日买一次肉和主食，周三补一次蔬菜水果，比较新鲜。</p></div>`;
  }

  /* ================= 热量与目标 ================= */
  function measured() { const t = today(), x = diet(), b = body(x); if (!b.ok) return null; const o = flog(); return C.measured(H.series("weight", addDays(t, -27)).map(q => ({ d: diffDays(q.d, t), v: q.v })), Object.keys(o).map(d => ({ d: diffDays(d, t), v: sumOf(o[d]).kcal })), C.energy({ ...x, real: null }, b).bmr); }
  function chart(pr, x, b) {
    const P = pr.pts, W = 640, Hh = 190, n = P.length - 1, lo = Math.min(...P, x.tgt ?? 1e9), hi = Math.max(...P, x.tgt ?? 0), pad = Math.max(0.5, (hi - lo) * 0.12), X = i => 44 + (W - 60) * i / Math.max(1, n), Y = v => 12 + (Hh - 40) * (hi + pad - v) / (hi - lo + 2 * pad), tk = [...new Set([0, 0.25, 0.5, 0.75, 1].map(k => Math.round(n * k)))], dt = i => fmtD(addDays(today(), i * 7));
    return `<svg viewBox="0 0 ${W} ${Hh}" class="fx-chart" role="img" aria-label="体重推演，从 ${kg(P[0])} 到 ${kg(P[n])} 公斤">${[lo, (lo + hi) / 2, hi].map(v => `<line x1="44" x2="${W - 16}" y1="${Y(v)}" y2="${Y(v)}"/><text x="38" y="${Y(v) + 4}" text-anchor="end">${v.toFixed(1)}</text>`).join("")}<path d="M${P.map((v, i) => X(i).toFixed(1) + " " + Y(v).toFixed(1)).join("L")}"/>${tk.map(i => `<text x="${X(i)}" y="${Hh - 8}" text-anchor="${i === 0 ? "start" : i === n ? "end" : "middle"}">${dt(i)}</text>`).join("")}<circle cx="${X(n)}" cy="${Y(P[n])}" r="4.5"/></svg>`;
  }
  function goalOut() {
    const x = diet(), b = body(x), g = !b.ok ? `<div class="callout">填好上面 4 项身体数据，这里会算出每天该吃多少。</div>` : gate(x, b); if (g) return g;
    const o = calc(x, b), wk = (o.avg - o.tdee) * 7 / 7700, gk = o.train.p / b.w, h2 = (b.cm / 100) ** 2, low = x.ver === "sheet" && (o.avg < (b.sex === "f" ? 1200 : 1500) || x.goal === "cut" && gk < 1.4), ms = x.ver === "safe" ? measured() : null, tb = x.tgt ? x.tgt / h2 : null;
    const row = (n, t) => `<tr><td>${n}</td><td><b>${r10(t.kcal)}</b></td><td>${r5(t.p)} g</td><td>${r5(t.c)} g</td><td>${r5(t.f)} g</td></tr>`;
    const tg = x.goal === "keep" || x.ver !== "safe" ? "" : (() => { let m = ""; if (x.tgt) { if (tb < 18.5) m = `<div class="callout warn">${kg(x.tgt)} kg 对应的 BMI 是 ${tb.toFixed(1)}，偏瘦了。不低于 ${Math.ceil(18.5 * h2)} kg 比较安全。</div>`; else if (tb >= 28 && x.goal === "bulk") m = `<div class="callout warn">${kg(x.tgt)} kg 对应的 BMI 是 ${tb.toFixed(1)}，增上去的多半是脂肪。</div>`; else if (x.goal === "cut" ? x.tgt >= b.w : x.tgt <= b.w) m = `<div class="callout">目标体重应该${x.goal === "cut" ? "低" : "高"}于现在的 ${kg(b.w)} kg。已经到了的话，把目标改成「保持」。</div>`;
        else { const pr = C.project(x, b, x.tgt), big = Math.abs(x.tgt - b.w) / b.w; m = (pr.hit ? `<p class="fit-big">约 <b>${pr.weeks}</b> 周，${addDays(today(), pr.weeks * 7).replace(/-/g, " / ")} 前后到 ${kg(x.tgt)} kg</p>` : `<p>按现在的吃法，两年内到不了 ${kg(x.tgt)} kg，会停在 ${kg(pr.pts[pr.pts.length - 1])} kg 左右。换快一点的速度，或加活动量。</p>`) + chart(pr, x, b) + `<p class="meta">体重越轻消耗越少，所以越往后越慢，曲线已经算进去了。${x.goal === "cut" && big > 0.1 ? "要减的超过体重的 10%，建议每 8–12 周停下来按「保持」吃 1–2 周再继续。" : ""}真实体重会上下跳，看一周平均。</p>`; } }
      return `<h2 class="section">什么时候能到目标</h2><div class="tool"><div class="fit-row"><label>目标体重（kg）<input type="number" step="0.5" id="fx-tgt" value="${x.tgt ?? ""}" placeholder="${kg(x.goal === "cut" ? Math.max(18.5 * h2, b.w * 0.93) : b.w * 1.04)}"></label></div>${m || `<p class="meta">填一个目标，看大概要多久。</p>`}</div>`; })();
    const opt = !x.real && !ms?.ok, real = x.ver !== "safe" ? "" : `${opt ? `<details class="fx-opt"><summary>用自己的记录算得更准（可选）</summary>` : `<h2 class="section">你的真实消耗</h2>`}<div class="tool">${x.real ? `<p>现在用的是<b>按你自己数据反推的 ${r10(o.tdee)} 大卡</b>${x.realD ? `（${fmtD(x.realD)} 算的，之后体重和活动量变了会跟着调）` : ""}，公式估的是 ${r10(o.formula)}。</p>` : ""}${ms?.ok ? (() => { const off = ms.tdee - o.formula, wild = Math.abs(off) > o.formula * 0.3; return `<p>过去 ${ms.span} 天，你记了 ${ms.days} 天饮食、${ms.weights} 次体重：平均每天吃 ${r10(ms.eat)} 大卡，体重每周${ms.slope < 0 ? "降" : "升"} ${Math.abs(ms.slope).toFixed(2)} kg。</p><p class="fit-big">反推每天消耗 ≈ <b>${r10(ms.tdee)}</b> 大卡<small>误差约 ±${r10(Math.max(100, ms.err))}</small></p>${wild ? `<div class="callout warn">和公式差了 ${r10(Math.abs(off))} 大卡，多半是漏记了，或者这段时间水分变化大。先别用，再记两周。</div>` : `<div class="row"><button type="button" class="primary" data-real="${r10(ms.tdee)}">用这个数字算</button>${x.real ? `<button type="button" class="ghost" data-real="0">改回公式</button>` : ""}</div>`}`; })() : `<p>公式是人群平均，落到个人常差 10% 以上。记够饮食和体重，就能用「吃进去的 − 体重变化」反推你自己的。</p><div class="fx-need">${[["饮食", ms?.days || 0, 10, "天"], ["体重", ms?.weights || 0, 8, "次"], ["时间跨度", ms?.span || 0, 14, "天"]].map(([n, v, t, u]) => `<div><span>${n}</span><b>${v}<small> / ${t} ${u}</small></b><i><u style="width:${Math.min(100, v / t * 100)}%"></u></i></div>`).join("")}</div>${ms?.sparse && ms.days >= 10 ? `<p class="meta">这段时间记饮食的天数不到六成，算出来会偏，先连着记几天。</p>` : ""}${x.real ? `<button type="button" class="small ghost" data-real="0">改回公式</button>` : ""}`}<p class="meta">按 1 kg 体重变化 ≈ 7700 大卡估算。只看最近 28 天；记得太少（低于基础代谢六成）的日子不算。</p></div>${opt ? "</details>" : ""}`;
    return `<div class="fit-stats">
        <div><span>基础代谢</span><b>${r10(o.bmr)}</b><em>大卡，躺着不动也要花</em></div>
        <div><span>每天消耗</span><b>${r10(o.tdee)}</b><em>大卡，${x.real && x.ver === "safe" ? "按你的记录反推" : "含训练，一周平均"}</em></div>
        <div class="hot"><span>每天该吃</span><b>${r10(o.avg)}</b><em>大卡，一周平均</em></div>
        <div><span>预计变化</span><b>${Math.abs(wk) < 0.03 ? "基本不变" : (wk > 0 ? "+" : "−") + Math.abs(wk).toFixed(2) + " kg"}</b><em>${Math.abs(wk) < 0.03 ? "体重保持" : "每周，理论值"}</em></div></div>
      ${low ? `<div class="callout warn">表格原版在你的数据下热量或蛋白质偏低（平均 ${r10(o.avg)} 大卡，蛋白质 ${gk.toFixed(1)} g/kg），长期这样吃容易掉肌肉。会认真称重的人，请用稳妥版。</div>` : ""}${o.notes.map(n => `<div class="callout">${n}</div>`).join("")}
      <div class="tool tablewrap"><table class="fit-meal"><tr><th></th><th>热量</th><th>蛋白质</th><th>碳水</th><th>脂肪</th></tr>${row("训练日", o.train)}${row("休息日", o.rest)}</table><p class="meta">训练日：${liftDays().length ? "周" + liftDays().map(i => WDN[i]).join("、") : "没有安排"}。蛋白质 ${gk.toFixed(1)} g/kg。<a href="#/food/menu">看每一餐吃什么 →</a></p></div>
      ${tg}${real}
      <h2 class="section">什么时候停、什么时候改</h2><ul class="fit-adv">${advice(x, b, o).map(([t, s]) => `<li class="t-${t}"><i class="sw-${t}"></i>${s}</li>`).join("")}</ul>`;
  }
  function goalView() {
    const x = diet(), p = H.profile(), b = body(x), t = tplan();
    return `<div class="tool fit-in"><div class="fit-row">
        <label>性别<select id="fs"><option value="">选择</option><option value="m"${p.sex === "m" ? " selected" : ""}>男</option><option value="f"${p.sex === "f" ? " selected" : ""}>女</option></select></label>
        <label>出生年份<input type="number" id="fb" value="${esc(p.birth || "")}" placeholder="1995"></label>
        <label>身高（cm）<input type="number" id="fh" value="${esc(p.height || "")}" placeholder="170"></label>
        <label>体重（kg）<input type="number" step="0.1" id="fw" value="${esc(b.w || "")}" placeholder="65"></label></div>
        <div class="fit-q"><span>目标</span>${seg("goal", x.goal, [["cut", "减脂"], ["keep", "保持"], ["bulk", "增肌"]])}</div>
        <div class="fit-q" id="fx-rate"${x.goal === "keep" || x.ver !== "safe" ? " hidden" : ""}><span>速度</span>${seg("rate", x.rate, [["slow", "慢，更容易坚持"], ["mid", "标准"], ["fast", "快"]])}</div>
        <div class="fit-q"><span>平时活动</span>${seg("act", x.act, [[1.25, "久坐"], [1.35, "一般"], [1.5, "站着或常走动"]])}</div>
        <div class="fit-q"><span>力量训练</span>${t ? `<span class="fit-inl">每周 ${t.days.length} 次，来自<a href="#/train/plan">训练计划</a></span>` : `<div>${seg("sess", x.sess, [0, 2, 3, 4, 5].map(n => [n, n ? n + " 次" : "不练"]))}<p class="meta">做了<a href="#/train/plan">训练计划</a>后，会自动按计划里的日子算。</p></div>`}</div>
        ${t ? "" : `<div class="fit-q"><span>训练水平</span>${seg("lvl", x.lvl, [[0, "新手"], [1, "有基础"], [2, "老手"]])}</div>`}
        <div class="fit-q"><span>几点练</span>${seg("time", x.time, F.times.map(t => [t[0], t[1]]))}</div>
        <div class="fit-q"><span>每周有氧消耗</span><label class="fit-inl"><input type="number" id="fc" value="${x.cardioK}" min="0" max="6000" step="50"> 大卡，不知道就用下面的计算器</label></div>
        ${LT ? "" : `<div class="fit-q"><span>算法</span>${seg("ver", x.ver, [["safe", "稳妥版"], ["sheet", "表格原版"]])}</div>`}
        <p class="meta">体重填个大概就行，变化大了再来改。孕期、哺乳期、18 岁以下、肾病、糖尿病用药中、有过进食障碍的人，不要照这个吃，先问医生或营养师。</p></div>
      <div id="fit-out">${goalOut()}</div>
      <h2 class="section">有氧消耗多少</h2>
      <div class="fit-two"><div class="tool"><h3>用心率估算</h3><div id="fit-cardio">${cardioTool()}</div><p class="meta">心率比静息高多少，大致就花多少力气。戴手环的人用这个更准。</p></div>
        ${LT ? "" : `<div class="tool"><h3>按项目估算（每小时）</h3><div class="fit-list" id="fit-items">${items()}</div><p class="meta">已扣掉静坐本来就要花的部分。球类等项目强度差别大，只能参考。</p></div>`}</div>`;
  }
  const pick = { carb: 0 };
  const LT = window.HTLITE;      // 公开版：不带表格整理来的对照表
  const foodRows = L => `<table class="fd-t"><tr><th>每 100 g</th><th>热量<small>大卡</small></th><th>蛋白质<small>g</small></th><th>碳水<small>g</small></th><th>脂肪<small>g</small></th><th>纤维<small>g</small></th></tr>${L.map(f => `<tr><td><b>${esc(f.n)}</b>${f.ug ? `<small> 一${f.un}约 ${f.ug} g</small>` : ""}</td><td>${r0(f.kcal)}</td><td>${kg(f.p)}</td><td>${kg(f.c)}</td><td>${kg(f.f)}</td><td>${kg(f.fib)}</td></tr>`).join("")}</table>`;
  function foodTable(q = "") {
    if (LT) { const L = Object.values(FD).filter(f => !q || (f.n + (f.cat || "")).includes(q)); return L.length ? foodRows(L) : `<p class="meta">没有找到「${esc(q)}」。</p>`; }
    const L = F.carbs.map((f, i) => [f, i]).filter(([f]) => !q || (f[0] + f[1] + f[3] + (f[4] || "")).includes(q));
    return L.length ? `<table class="fit-food"><tr><th>食物</th><th>碳水</th><th>GI</th><th>50 g 碳水 =</th><th>提醒</th><th></th></tr>${L.map(([f, i]) => `<tr class="${i === pick.carb ? "on" : ""}"><td><b>${esc(f[1])}</b><small>${f[0]}</small></td><td>${f[2]}%</td><td><span class="gi gi-${{ 高: "h", 中: "m", 低: "l" }[f[3]]}">${f[3]}</span></td><td>${r5(5000 / f[2])} g</td><td class="tip">${esc(f[4] || "")}</td><td>${f[0] === "水果" ? "" : `<button type="button" class="small" data-food="${i}">${i === pick.carb ? "正在用" : "用它换算"}</button>`}</td></tr>`).join("")}</table>` : `<p class="meta">没有找到「${esc(q)}」。</p>`;
  }
  function cardioTool() {
    const w = body(diet()).w || 65, h = store.get("cardio", { rest: Math.round(lastOf("rhr") || 65), hr: 125, min: 30 });
    const k = Math.max(0, h.hr / h.rest * 6.4 - 6.2);
    return `<div class="fit-row"><label>静息心率<input type="number" id="ch0" value="${h.rest}" min="35" max="110"></label><label>运动时平均心率<input type="number" id="ch1" value="${h.hr}" min="80" max="210"></label><label>时长（分钟）<input type="number" id="ch2" value="${h.min}" min="5" max="300"></label></div>
      <p class="fit-big" id="ch-out">≈ <b>${r10(k * w * h.min / 60)}</b> 大卡</p>`;
  }
  const items = () => { const w = body(diet()).w || 65; return F.cardio.map(([n, k]) => `<div><span>${n}</span><b>${r10(k * w)}</b></div>`).join(""); };
  const foodHit = q => { const L = Object.values(FD).filter(f => f.n.includes(q)).slice(0, 8); return L.length ? `<h2 class="section">${esc(q)}</h2><div class="tool tablewrap">${foodRows(L)}</div>` : ""; };
  const refView = (q = "") => `${q && foodHit(q)}<h2 class="section">${LT ? "食物营养" : "主食换算表"}</h2>
      <div class="tool"><input type="search" id="fq" placeholder="搜食物，例如：米饭、燕麦" aria-label="搜索食物"><div class="tablewrap" id="fit-food">${foodTable()}</div>
        ${LT ? "" : `<h3>蛋白质</h3><div class="fit-prot">${F.prot.map(q => `<div><b>${q[0]}</b><span>${q[1]}</span><small>${q[2]}</small></div>`).join("")}</div>`}
        <p class="meta">水果的糖约一半是果糖，每天半斤左右就好，别拿它长期代替主食。GI 是单独吃这种食物时的大概分级，和菜、肉一起吃时血糖会平缓很多。</p></div>
      <h2 class="section">常见问题</h2><div class="fit-qa">${F.qa.map(([q, a]) => `<details class="tool"><summary>${q}</summary><p>${a}</p></details>`).join("")}</div>
      <p class="meta">${LT ? "食物数值取常见食物成分表的约值，外食误差可到 ±25%。算法：" : "框架、食物营养率、有氧消耗和分餐比例整理自 B 站 UP 主「好人松松」的《健身Excel超级套表》，文字为重新撰写。「稳妥版」是本站的修正："}蛋白质按 <a href="https://pubmed.ncbi.nlm.nih.gov/28698222/" target="_blank" rel="noopener">约 1.6 g/kg 之后收益变小</a>、<a href="https://pubmed.ncbi.nlm.nih.gov/29182451/" target="_blank" rel="noopener">减重期 1.6–2.4 g/kg</a> 来定；减脂速度参考 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8471721" target="_blank" rel="noopener">每周 0.5–1% 体重</a>；热量下限女 1200、男 1500 大卡参考 <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889/table/T4" target="_blank" rel="noopener">美国减重指南</a>。这些研究多数来自运动员，只能作参考。</p>`;

  window.HTX.routes.food = ([k, d], qs) => { const t = today(), cur = ["menu", "goal", "ref"].includes(k) ? k : "", dd = k === "day" && /^\d{4}-\d{2}-\d{2}$/.test(d || "") && d <= t ? d : t;
    return `<div id="fx-food"><h2 class="page-h">饮食</h2>${tabs("food", cur, [["", "今天吃"], ["menu", "一周菜单"], ["goal", "热量与目标"], ["ref", "查表与问答"]])}${cur === "menu" ? menuView() : cur === "goal" ? goalView() : cur === "ref" ? refView(qs?.get("q") || "") : foodToday(dd)}</div>`; };
  window.HTX.bind.food = ([k]) => {
    const app = $("#app"), put = o => store.set("diet", { ...diet(), ...o }), out = () => { $("#fit-out").innerHTML = goalOut(); }, redo = () => H.render();
    const add = L => { putLog(fx.d, [...dayLog(fx.d), ...L.map(q => ({ i: uid(), m: fx.m, ...q }))]); part(); }, part = () => { $("#fx-budget").innerHTML = budget(fx.d); $("#fx-log").innerHTML = logList(fx.d); $("#fx-res").innerHTML = results(); };
    app.onclick = e => { if (!$("#fx-food")) return; const b = e.target.closest("button"); if (!b) return; const s = b.dataset;
      if (s.set) { const v = isNaN(+s.v) ? s.v : +s.v;
        if (s.set === "meal") { fx.m = s.v; b.parentNode.querySelectorAll("button").forEach(q => { q.classList.toggle("on", q === b); q.setAttribute("aria-pressed", q === b); }); }
        else if (s.set === "avoid") { const a = menuSt().avoid; putMenu({ avoid: a.includes(s.v) ? a.filter(q => q !== s.v) : [...a, s.v], swaps: {} }); redo(); } else if (s.set === "rep") { putMenu({ rep: v, swaps: {} }); redo(); }
        else { put({ [s.set]: v, ...(s.set === "goal" ? { tgt: null } : {}) }); b.parentNode.querySelectorAll("button").forEach(q => { q.classList.toggle("on", q === b); q.setAttribute("aria-pressed", q === b); }); const x = diet(); $("#fx-rate").hidden = x.goal === "keep" || x.ver !== "safe"; out(); } }
      else if (s.dtype != null) { const o = store.get("dtype", {}); o[fx.d] = isTrain(fx.d) ? "r" : "t"; store.set("dtype", o); part(); }
      else if (s.cat) { fx.q = s.cat; $("#fx-q").value = s.cat; $("#fx-res").innerHTML = results(); }
      else if (s.add) { const g = num($(`[data-gin="${CSS.escape(s.add)}"]`).value); if (g > 0 && g <= 3000) { fx.q = ""; $("#fx-q").value = ""; add([{ f: s.add, g }]); } }
      else if (s.quick) add([{ f: s.quick, g: +s.g }]);
      else if (s.delfood) { const f = mine().find(q => q.id === s.delfood), o = flog(); for (const d in o) o[d] = o[d].map(q => q.f === s.delfood ? { ...q, o: f } : q); store.set("foodlog", o); store.set("foods", mine().filter(q => q.id !== s.delfood)); part(); }
      else if (s.ldel) { putLog(fx.d, dayLog(fx.d).filter(q => q.i !== s.ldel)); part(); }
      else if (s.copy != null) { const L = dayLog(addDays(fx.d, -1)).filter(q => q.m === fx.m); if (L.length) add(L.map(({ i, ...q }) => q)); else flash(b, "前一天这餐没记"); }
      else if (s.frommenu != null) { const M = menuFor(wdOf(fx.d), isTrain(fx.d)), L = M.meals.filter(m => mealKey(m.n) === fx.m).flatMap(m => m.items); if (L.length) add(L.map(q => ({ f: q.f, g: q.g }))); }
      else if (s.logmeal) { const m = menuFor(fx.mday).meals.find(q => q.mi === +s.logmeal), t = today(); putLog(t, [...dayLog(t), ...m.items.map(q => ({ i: uid(), m: mealKey(m.n), f: q.f, g: q.g }))]); flash(b, "已记到今天 ✓"); }
      else if (s.mday) { fx.mday = +s.mday; redo(); }
      else if (s.swap) { const w = menuSt().swaps; putMenu({ swaps: { ...w, [s.swap]: (w[s.swap] || 0) + 1 } }); redo(); }
      else if (s.reseed != null) { putMenu({ seed: menuSt().seed + 1, swaps: {}, got: {} }); redo(); } else if (s.unswap != null) { putMenu({ swaps: {} }); redo(); }
      else if (s.shopclr != null) { putMenu({ got: {} }); redo(); }
      else if (s.shopcopy != null) { const t = $$(".fx-shopg > div").map(d => d.querySelector("h3").textContent + "\n" + [...d.querySelectorAll("label")].map(l => "- " + l.querySelector("span").textContent + " " + l.querySelector("b").textContent).join("\n")).join("\n\n"); copy(t).then(ok => { $("#fx-shopmsg").textContent = ok ? "已复制" : "复制失败，请手动选择"; }); }
      else if (s.real) { put({ real: +s.real || null, realF: +s.real ? C.energy({ ...diet(), real: null }, body(diet())).formula : null, realD: +s.real ? today() : null }); out(); }
      else if (s.food) { pick.carb = +s.food; $("#fit-food").innerHTML = foodTable($("#fq").value.trim()); } };
    app.onchange = e => { if (!$("#fx-food")) return; const t = e.target, s = t.dataset; if (s.ged) { const g = num(t.value); if (g > 0 && g <= 3000) putLog(fx.d, dayLog(fx.d).map(q => q.i === s.ged ? { ...q, g } : q)); part(); } else if (s.got) { putMenu({ got: { ...menuSt().got, [s.got]: t.checked ? 1 : 0 } }); t.closest("label").classList.toggle("got", t.checked); } else if (t.id === "fx-tgt") { const v = num(t.value); put({ tgt: v && v >= 30 && v <= 300 ? v : null }); out(); } };
    app.onsubmit = e => { const f = e.target.closest("[data-custom]"); if (!f) return; e.preventDefault(); const v = Object.fromEntries(["kcal", "p", "c", "f"].map(q => [q, +f.elements[q].value || 0])), n = f.elements.n.value.trim(); if (!n) return; if (f.elements.per.value === "100") { const id = "u" + uid(); store.set("foods", [...mine(), { id, cat: "自己加的", n, ...v, fib: 0, un: "", ug: 0, tags: [] }]); fx.q = n; $("#fx-q").value = n; part(); } else add([{ g: 100, o: { n, ...v, fib: 0 } }]); f.reset(); };
    const q = $("#fx-q"); if (q) q.oninput = () => { fx.q = q.value; $("#fx-res").innerHTML = results(); };
    if ($("#fq")) $("#fq").oninput = () => { $("#fit-food").innerHTML = foodTable($("#fq").value.trim()); };
    if (!$("#fs")) return;
    const prof = () => { store.set("profile", { ...H.profile(), sex: $("#fs").value || null, birth: num($("#fb").value), height: num($("#fh").value) }); out(); };
    for (const s of ["#fs", "#fb", "#fh"]) $(s).onchange = prof;
    $("#fw").onchange = () => { const v = num($("#fw").value); if (!v || v < 25 || v > 300) return; const D = H.days(), t = today(); (D[t] = D[t] || {}).weight = v; store.set("days", D); put({ w: v }); out(); if ($("#fit-items")) $("#fit-items").innerHTML = items(); hr(); };
    $("#fc").onchange = () => { put({ cardioK: Math.max(0, Math.min(6000, num($("#fc").value) || 0)) }); out(); };
    const hr = () => { const h = { rest: num($("#ch0").value), hr: num($("#ch1").value), min: num($("#ch2").value) }; if (!(h.rest > 30 && h.hr >= h.rest && h.min > 0)) { $("#ch-out").textContent = "运动心率要高于静息心率"; return; } store.set("cardio", h); $("#ch-out").innerHTML = `≈ <b>${r10(Math.max(0, h.hr / h.rest * 6.4 - 6.2) * (body(diet()).w || 65) * h.min / 60)}</b> 大卡`; };
    for (const s of ["#ch0", "#ch1", "#ch2"]) $(s).oninput = hr;
  };
  const flash = (b, t) => { const o = b.textContent; b.textContent = t; setTimeout(() => { if (b.isConnected) b.textContent = o; }, 1600); };
  const copy = async t => { try { await navigator.clipboard.writeText(t); return true; } catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } };

  /* ================= 训练：计划 ================= */
  const tr = () => ({ plan: "s3", day: 0, log: [], ...store.get("train", {}) }), putT = o => store.set("train", { ...tr(), ...o });
  let cur = "benchpress";
  const one = (w, r) => { const v = F.rm.map(f => f[1](w, r)).filter(z => z > 0 && isFinite(z)).sort((a, b) => a - b); return { lo: v[1], mid: v[v.length >> 1], hi: v[v.length - 2] }; };
  const has = id => ACT[id], links = ids => ids.filter(has).map(id => `<button type="button" class="chip${id === cur ? " on" : ""}" data-go="${id}">${ACT[id]}</button>`).join("");
  const logs = id => tr().log.filter(l => l.a === id).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : b.id - a.id);
  function planOut() {
    const x = tr(), p = F.plans.find(q => q.id === x.plan) || F.plans[0], di = Math.min(x.day, p.days.length - 1), d = p.days[di], sum = d.g.reduce((s, g) => s + parseInt(g[1], 10), 0);
    return `<div class="chips">${F.plans.map(q => `<button type="button" class="chip${q === p ? " on" : ""}" data-plan="${q.id}">${q.n}</button>`).join("")}</div><p class="meta">${p.sub}。两次练同一块肌肉之间，隔开 2 天左右。</p>
      <div class="fit-days">${p.days.map((q, i) => `<button type="button" class="${i === di ? "on" : ""}" data-day="${i}"><small>第 ${i + 1} 天</small><b>${q.n}</b></button>`).join("")}</div>
      ${d.why ? `<p>${d.why}</p>` : ""}<div class="fit-plan">${d.g.map(([n, s, ids]) => `<div><div class="h"><b>${n}</b><span>${s} 组</span></div><div class="chips">${links(ids)}</div></div>`).join("")}</div>
      <p class="meta">这一天约 ${sum} 组起。每个部位挑 1–2 个动作做满组数，不用全做。组数是上限附近的量，新手先做一半。</p>`;
  }
  const MV = window.MOVES || {}, ref = s => esc(s).replace(/@(\w+)/g, (m, id) => ACT[id] ? ` <a href="#/train/${id}">${ACT[id]}</a>` : "");
  function moveInfo(id, head = true) {
    const m = MV[id], t = (window.BODY_TIPS?.[id]?.tips || []), wrong = t.filter(q => q[3] === "!"), key = t.filter(q => q[3] !== "!"), o = { eq: "gym", lvl: 2, days: [], sore: [] }, sw = C.alts(id, o).filter(has);
    return `<div class="mv">${head ? `<h2>${ACT[id] || id}</h2>` : ""}${m ? `<p class="mv-feel"><b>该累的地方：</b>${m.feel}</p><h3>准备</h3><p>${m.set}</p><h3>怎么做</h3><ol>${m.do.map(q => `<li>${q}</li>`).join("")}</ol>` : ""}
      ${wrong.length ? `<h3>最要注意</h3><ul>${wrong.map(q => `<li><b>${q[1]}</b>${q[2]}</li>`).join("")}</ul>` : ""}${key.length ? `<h3>做得更好</h3><ul>${key.map(q => `<li><b>${q[1]}</b>${q[2]}</li>`).join("")}</ul>` : ""}
      ${m ? `<h3>调难度</h3><p>太难：${ref(m.easy)}。<br>太简单：${ref(m.hard)}。</p>` : ""}${sw.length ? `<h3>可以换成</h3><div class="chips">${sw.map(q => `<button type="button" class="chip" data-go="${q}">${ACT[q]}</button>`).join("")}</div>` : ""}</div>`;
  }
  function logOut() {
    const L = logs(cur).slice(0, 6), last = L[0], best = l => l.sets.reduce((m, [w, r]) => r <= 12 && w > 0 ? Math.max(m, one(w, r).mid) : m, 0), tip = (() => { if (!last) return "先选一个能做 8–12 次、最后还剩 1–2 次余力的重量。"; const ok = last.sets.length >= 3 && last.sets.every(s => s[1] >= 12); return ok ? `上次每组都做到了 12 次，这次可以加一点重量（大约 ${last.sets[0][0] ? (last.sets[0][0] * 1.05).toFixed(1).replace(/\.0$/, "") + " kg" : "5%"}），次数会先回到 8 次左右。` : "用同样的重量，争取比上次多做 1–2 次。每组都到 12 次后再加重量。"; })();
    return `${moveInfo(cur)}<details class="fx-opt" id="tr-rec"><summary>想记重量的话</summary><p class="cc-verdict">${tip}</p>
      <form class="cc-form" data-trform><label>日期<input type="date" name="d" value="${today()}" max="${today()}" required></label>
        ${[0, 1, 2, 3].map(i => `<div class="fit-set"><span>${i + 1}</span><input type="number" step="0.5" min="0" max="500" name="w${i}" aria-label="第 ${i + 1} 组重量" placeholder="${last?.sets[i]?.[0] ?? "kg"}"><input type="number" min="1" max="100" name="r${i}" aria-label="第 ${i + 1} 组次数" placeholder="${last?.sets[i]?.[1] ?? "次数"}"></div>`).join("")}
        <button class="primary">记下这次</button></form>
      ${L.length ? `<ul class="cc-log">${L.map(l => `<li><span>${fmtD(l.d)}</span><b>${l.sets.map(([w, r]) => (w ? w + "×" : "") + r).join("，")}</b><em>${best(l) ? "约 " + r0(best(l)) + " kg" : ""}</em><button type="button" class="small ghost" data-trdel="${l.id}" aria-label="删除 ${l.d} 的记录">×</button></li>`).join("")}</ul><p class="meta">右侧是估算的最大力量，看它有没有慢慢上升。</p>` : ""}</details>`;
  }
  function rmOut(w, r) {
    if (!(w > 0 && r >= 1 && r <= 15)) return `<p class="meta">填重量和做到力竭的次数（1–15 次，越少越准）。</p>`; const o = r === 1 ? { lo: w, mid: w, hi: w } : one(w, r);
    return `<p class="fit-big">≈ <b>${o.mid.toFixed(0)}</b> kg${r === 1 ? "" : `<small>九个公式多数落在 ${o.lo.toFixed(0)}–${o.hi.toFixed(0)}</small>`}</p><div class="fit-list">${[[1, 100], [3, 93], [5, 87], [8, 80], [10, 75], [12, 70], [15, 65]].map(([n, k]) => `<div><span>做 ${n} 次</span><b>${(Math.round(o.mid * k / 100 * 2) / 2).toFixed(1).replace(/\.0$/, "")} kg</b></div>`).join("")}</div>`;
  }

  const PD = { goal: "size", cyc: "cs", days: [0, 1, 3, 4], eq: "gym", lvl: 0, min: 60, sore: [], focus: "", swaps: {} };
  const myPlan = () => { const o = tplan(); return o && { o, W: C.plan(o), wk: C.week(o.start, today()), light: C.deload(C.week(o.start, today()), o.lvl) }; };
  const GN = { size: "增肌", str: "力量", fit: "减脂 / 健康" }, restTxt = s => s >= 120 ? (s / 60).toFixed(s % 60 ? 1 : 0) + " 分钟" : s + " 秒";
  const setsOf = (e, light) => light ? Math.max(1, Math.ceil(e.sets / 2)) : e.sets, histOf = id => logs(id).filter(l => !l.auto).map(l => ({ d: l.d, sets: l.sets }));
  const planForm = o => `<div class="tool fit-in" id="tp-form">
      <div class="fit-q"><span>目标</span>${seg("goal", o.goal, Object.entries(GN))}</div>
      <div class="fit-q"><span>哪几天练</span>${seg("days", o.days, WDN.map((n, i) => [i, "周" + n]))}</div>
      ${o.days.length === 4 ? `<div class="fit-q"><span>怎么循环</span>${seg("cyc", o.cyc || "cs", [["cs", "胸 + 深蹲 / 背 + 肩，两轮"], ["same", "上肢 / 下肢，两轮"], ["alt", "四天都不同"]])}</div>` : ""}
      <div class="fit-q"><span>器械</span>${seg("eq", o.eq, Object.entries(C.EQN))}</div>
      <div class="fit-q"><span>水平</span>${seg("lvl", o.lvl, [[0, "新手，不到半年"], [1, "有基础"], [2, "老手，两年以上"]])}</div>
      <div class="fit-q"><span>每次多久</span>${seg("min", o.min, [30, 45, 60, 75].map(n => [n, n + " 分钟"]))}</div>
      <div class="fit-q"><span>多练一点</span>${seg("focus", o.focus, [["", "均衡"], ["chest", "胸"], ["back", "背"], ["sd", "肩"], ["glu", "臀"], ["arm", "手臂"]])}</div>
      <div class="fit-q"><span>哪里不舒服</span>${seg("sore", o.sore, [["knee", "膝"], ["back", "腰"], ["shoulder", "肩"], ["wrist", "手腕"]])}</div>
      ${o.sore.length ? `<p class="meta">已经避开容易刺激这些部位的动作。剩下的动作只要疼就停。疼超过两周、夜里疼醒，或者有麻木、无力、肿胀，先去看医生。</p>` : ""}</div>`;
  const SHARE = { goal: ["size", "str", "fit"], cyc: ["cs", "same", "alt"], eq: Object.keys(C.EQ), lvl: [0, 1, 2], min: [30, 45, 60, 75], focus: ["", "chest", "back", "sd", "glu", "arm"] };
  const packPlan = o => btoa(JSON.stringify(Object.fromEntries([...Object.keys(SHARE), "days", "swaps", "start"].map(k => [k, o[k]])))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  function readPlan(s) {      // 链接里的内容不可信：每一项都要在允许的范围里
    try {
      const x = JSON.parse(atob(String(s).replace(/-/g, "+").replace(/_/g, "/"))), o = { sore: [], swaps: {}, start: today() };
      for (const [k, L] of Object.entries(SHARE)) { if (!L.includes(x[k])) return null; o[k] = x[k]; }
      if (!Array.isArray(x.days) || !x.days.length || x.days.length > 6 || new Set(x.days).size !== x.days.length || x.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return null; o.days = x.days.slice().sort((a, b) => a - b);
      for (const [k, v] of Object.entries(x.swaps || {})) if (/^\d-\d{1,2}$/.test(k) && Number.isInteger(v) && v >= 0 && v < 100) o.swaps[k] = v;
      if (/^\d{4}-\d{2}-\d{2}$/.test(x.start || "") && x.start <= today() && !isNaN(new Date(x.start))) o.start = x.start; return o;
    } catch { return null; }
  }
  const web = /^https?:$/.test(location.protocol);
  let inPlan = null;
  const importBox = q => { inPlan = readPlan(q); if (!inPlan) return `<div class="callout warn">这个计划链接不完整，没有导入任何东西。</div>`; const W = C.plan(inPlan); return `<div class="callout"><b>要用链接里的计划吗？</b>每周 ${W.length} 次：${[...new Set(W.map(d => d.name))].join("、")}。${tplan() ? "会替换这台设备上现在的计划，训练记录不变。" : ""}<div class="row"><button type="button" class="primary" data-imp="1">用这个计划</button><button type="button" data-imp="0">不用</button></div></div>`; };
  function planView(q) {
    const P = myPlan(), o = P?.o || PD, W = P?.W || C.plan(PD), v = C.volume(W.flatMap(d => d.ex.map(e => [e.id, e.sets]))), lowM = Object.keys(C.MUS).filter(m => v[m] < C.goalSets(m, o.lvl)[0] * 0.75), seq = o.days.length > 1 && o.days.length < 4 && o.days.some((d, i) => i && d - o.days[i - 1] === 1), hours = W.reduce((s, d) => s + d.min, 0);
    return `${q ? importBox(q) : ""}${P ? "" : `<div class="callout">这是一份默认计划。改好下面几项，再点「就用这个计划」。</div>`}${planForm(o)}
      ${P ? "" : `<div class="row"><button type="button" class="primary" data-start>就用这个计划</button></div>`}
      ${seq ? `<div class="callout">连着两天都练全身，肌肉来不及恢复。能隔开一天更好，比如周一、三、五。</div>` : ""}
      ${W.some(d => d.fill) ? `<div class="callout">${o.sore.length ? "避开不舒服的部位后" : "只用现有的器械"}，${W.filter(d => d.fill).map(d => "周" + WDN[d.wd]).join("、")}能做的动作不多，已经用核心、肩后束和臀的动作补上。${o.sore.length ? "等不疼了再选回来。" : ""}</div>` : ""}
      ${W[0].round ? `<div class="callout">${o.cyc === "same" ? "上肢、下肢" : "胸 + 深蹲、背 + 肩"}各一天为一组，一周练两轮。中间休一天最好，比如周一、二练，周三休，周四、五练。两轮动作一样，第二轮重量照第一轮来，觉得轻松再加。${o.cyc === "same" ? "" : "卧推和深蹲都很累，中间多歇一会儿；深蹲记得放好保险杠。"}</div>` : ""}
      <h2 class="section">每周 ${W.length} 次，共约 ${Math.round(hours / 6) / 10} 小时</h2>${P ? `<p class="lead">第 ${P.wk + 1} 周${P.light ? "，减量周：组数减半，重量不变，让身体恢复" : o.lvl ? `，第 ${P.wk + 1 + (5 - P.wk % 6)} 周减量` : ""}。</p>` : ""}
      <div class="tp-week">${(W[0].round ? W.slice(0, 2) : W).map((d, di) => `<div class="tool"><div class="h"><div><small>${d.round ? `第 ${di + 1} 天，周${WDN[d.wd]}和周${WDN[W[di + 2].wd]}` : `周${WDN[d.wd]}`}</small><h3>${d.name}</h3></div><span>约 ${d.min} 分钟</span></div><ol>${d.ex.map(e => `<li><a href="#/train/${e.id}">${ACT[e.id] || e.id}</a><span>${e.sets} × ${e.lo}–${e.hi} ${e.unit}</span>${e.n > 1 && P ? `<button type="button" class="small ghost" data-exswap="${di}-${e.slot}" aria-label="换掉${ACT[e.id]}">换</button>` : "<i></i>"}</li>`).join("")}</ol></div>`).join("")}</div>
      <h2 class="section">每块肌肉一周几组</h2><div class="tool">${volBars(v, o.lvl)}<p class="meta">浅色带是建议范围。主要发力的肌肉算 1 组，帮忙的算半组。${lowM.length ? `现在偏少：${lowM.map(m => C.MUS[m]).join("、")}。${o.eq === "body" ? "徒手很难练到其中一些，有一对哑铃会好很多。" : "想补就加天数或时长。"}` : ""}</p></div>
      ${o.goal === "fit" ? `<div class="callout">减脂和心肺还需要有氧：每周 150 分钟左右，快走、骑车、慢跑都行，放在力量训练之后或另外一天。</div>` : ""}
      ${LT ? "" : `<details class="tool"><summary>现成的分化模板</summary><div id="tr-plan">${planOut()}</div></details>`}
      ${P && web ? `<div class="row"><button type="button" class="small" data-share>把计划带到手机</button><span class="meta" id="tp-share" aria-live="polite"></span></div>` : ""}
      ${P ? `<div class="row"><button type="button" class="small ghost" data-restart>从今天重新算第 1 周</button>${Object.keys(o.swaps || {}).length ? `<button type="button" class="small ghost" data-exunswap>撤销换动作</button>` : ""}</div>` : ""}`;
  }
  const volBars = (v, lvl, mx = 24) => `<div class="tp-vol">${Object.entries(C.MUS).map(([m, n]) => { const [a, b] = C.goalSets(m, lvl), s = v[m]; return `<div><span>${n}</span><i><s style="left:${a / mx * 100}%;width:${(b - a) / mx * 100}%"></s><u class="${s < a ? "low" : ""}" style="width:${Math.min(100, s / mx * 100)}%"></u></i><b>${kg(s)}</b></div>`; }).join("")}</div>`;

  /* ================= 训练：今天 ================= */
  const sess = () => store.get("sess", null), putS = o => store.set("sess", o);
  function startSess(di) { const P = myPlan(), D = P.W[di]; putS({ d: today(), di, t0: Date.now(), name: D.name, ex: D.ex.map(e => { const g = C.suggest(e, histOf(e.id)); return { id: e.id, pat: e.pat, lo: e.lo, hi: e.hi, unit: e.unit, rest: e.rest, inc: C.EX[e.id][4], why: g.why, k: g.k, sets: Array.from({ length: setsOf(e, P.light) }, () => ({ w: g.w, r: g.r, ok: false })) }; }) }); }
  const syncLog = (S, ex) => { const done = ex.sets.filter(s => s.ok && s.r > 0).map(s => [s.w || 0, s.r]), L = tr().log.filter(l => !(l.s === S.t0 && l.a === ex.id)); if (done.length) L.push({ id: ex.lid = ex.lid || Date.now() + Math.floor(Math.random() * 1000), s: S.t0, d: S.d, a: ex.id, sets: done, ...(ex.sets.some(s => s.ok && (s.e || s.w > 0)) ? {} : { auto: 1 }) }); /* auto：只点了完成、没填数字，不拿来推算下次重量 */ putT({ log: L }); };
  function trainToday() {
    const P = myPlan(), t = today(); let S = sess(); if (S && S.d !== t && !S.ex.some(x => x.sets.some(s => s.ok))) { S = null; }
    if (!P) return `<div class="tool tp-hello"><h3>还没有训练计划</h3><p>选好目标、哪几天练、有什么器械，半分钟就能排出一周的动作、组数和休息时间。</p><a class="btn primary" href="#/train/plan">做一份计划 →</a> <a class="btn" href="#/train/moves">先随便看看动作</a></div>`;
    if (S && !S.fin) return S.all ? sessView(S) : stepView(S);
    const wd = wdOf(t), di = P.o.days.indexOf(wd), doneToday = S && S.fin && S.d === t, nxt = P.o.days.map((d, i) => [(d - wd + 7) % 7 || 7, i]).sort((a, b) => a[0] - b[0])[0], show = di >= 0 && !doneToday && P.W[di] ? di : nxt[1], D = P.W[show] || P.W[0], week = tr().log.filter(l => l.d > addDays(t, -7)), n = new Set(week.map(l => l.d)).size;
    return `${doneToday ? sumView(S) : ""}<div class="tool tp-next"><span class="eyebrow">${di >= 0 && !doneToday ? "今天" : `今天${doneToday ? "练完了" : "休息"}，下一次是周${WDN[P.o.days[show]]}`}</span><h2>${D.name}</h2><p class="meta">${D.round ? `这周第 ${D.round} 轮，` : ""}约 ${D.min} 分钟，${D.ex.length} 个动作${P.light ? "。这周是减量周，组数减半" : ""}。${n ? `最近 7 天练了 ${n} 天。` : ""}照着做就行，不用记录。重量选每组做完还能再做 1–2 次的。</p>
        <ol class="tp-list">${D.ex.map(e => { const g = C.suggest(e, histOf(e.id)); return `<li><a href="#/train/${e.id}">${ACT[e.id]}</a><span>${setsOf(e, P.light)} × ${e.lo}–${e.hi} ${e.unit}${g.w ? `，${kg(g.w)} kg` : ""}，歇 ${restTxt(e.rest)}</span></li>`; }).join("")}</ol>
        <div class="row"><button type="button" class="${di >= 0 && !doneToday ? "primary" : ""}" data-go-sess="${show}">${di >= 0 && !doneToday ? "跟着练，带休息计时" : "今天就练它"}</button>${P.W.length > 1 ? `<label class="fit-inl">换成 <select id="tp-pick">${P.W.map((d, i) => `<option value="${i}"${i === show ? " selected" : ""}>周${WDN[P.o.days[i]]} ${d.name}${d.round ? `（第 ${d.round} 轮）` : ""}</option>`).join("")}</select></label>` : ""}</div></div>
      ${di < 0 && !doneToday ? `<div class="callout">休息日也别整天坐着：走路 7000 步以上，或 20–40 分钟能说话的轻松有氧，恢复得更快。</div>` : ""}`;
  }
  const exCard = (x, i) => { const dn = x.sets.filter(s => s.ok).length; return `<div class="tool tp-ex${dn === x.sets.length ? " done" : ""}" data-ex="${i}"><div class="h"><div><h3>${ACT[x.id]}</h3><small>${x.id in C.EXTRA ? "自重，kg 填额外加的重量。" : ""}${x.sets.length} 组，每组 ${x.lo}–${x.hi} ${x.unit}，休息 ${restTxt(x.rest)}</small></div><a href="#/train/${x.id}" class="btnlink small">看动作</a></div><p class="tp-why k-${x.k}">${x.why}</p>
      <div class="tp-sets">${x.sets.map((s, j) => `<div class="${s.ok ? "ok" : ""}"><span>${j + 1}</span>${x.inc ? `<label><input type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${s.w ?? ""}" placeholder="–" data-sw="${i}-${j}" aria-label="第 ${j + 1} 组${x.id in C.EXTRA ? "额外加的重量" : "重量"}"> kg</label>` : `<em>自重</em>`}<label><input type="number" inputmode="numeric" min="1" max="600" value="${s.r ?? ""}" data-sr="${i}-${j}" aria-label="第 ${j + 1} 组${x.unit === "秒" ? "秒数" : "次数"}"> ${x.unit}</label><button type="button" data-ok="${i}-${j}" aria-pressed="${s.ok}" aria-label="第 ${j + 1} 组完成">${s.ok ? "✓" : "完成"}</button></div>`).join("")}</div><button type="button" class="small ghost" data-addset="${i}">加一组</button></div>`; };
  const prog = S => { const a = S.ex.reduce((s, x) => s + x.sets.length, 0), b = S.ex.reduce((s, x) => s + x.sets.filter(q => q.ok).length, 0); return `<div class="tp-prog"><b>${b} / ${a} 组</b><i><u style="width:${b / a * 100}%"></u></i></div>`; };
  const WARM = "先热身 5–8 分钟：快走、骑车或跳绳，再活动一下今天要用的关节。关节刺痛、胸闷、头晕就停。";
  const small = () => matchMedia("(max-width: 1100px)").matches;
  /* 一次一个动作：S.cur 是当前动作，S.all 是「全部动作」视图 */
  const left = x => x.sets.findIndex(s => !s.ok), nextEx = (S, from) => { for (let k = 0; k < S.ex.length; k++) { const i = (from + k) % S.ex.length; if (left(S.ex[i]) >= 0) return i; } return -1; };
  const curEx = S => { const c = S.cur ?? 0; return S.ex[c] && left(S.ex[c]) >= 0 ? c : nextEx(S, c); };
  function stepCard(S) {
    const i = curEx(S), dots = `<div class="tp-dots" role="group" aria-label="今天的动作">${S.ex.map((x, k) => `<button type="button" data-cur="${k}" class="${k === i ? "on" : ""}${left(x) < 0 ? " ok" : ""}"${left(x) < 0 ? " disabled" : ""}${k === i ? ` aria-current="step"` : ""}>${left(x) < 0 ? "✓ " : ""}${ACT[x.id]}</button>`).join("")}</div>`, undo = S.last ? `<button type="button" class="small ghost" data-undo>撤销上一组</button>` : "";
    if (i < 0) return `${dots}<div class="tp-now"><h2>全部做完了</h2><p>慢走几分钟，让心跳降下来。</p></div><button type="button" class="primary tp-big" data-fin>结束训练</button><div class="row">${undo}</div>`;
    const x = S.ex[i], j = left(x), s = x.sets[j], w = j === 0 ? C.warmup(x.id, s.w, i === 0) : [], others = S.ex.some((q, k) => k !== i && left(q) >= 0), sw = S.sw === i ? C.alts(x.id, { ...PD, ...tplan() }, S.ex.map(q => q.id)).filter(has) : null;
    return `${S.ex.some(q => q.sets.some(z => z.ok)) ? "" : `<p class="meta tp-w0">${WARM}</p>`}${dots}<div class="tp-now"><span>第 ${j + 1} 组，共 ${x.sets.length} 组</span><h2>${ACT[x.id]}</h2><b>${s.w ? `${kg(s.w)} kg，` : ""}${x.lo}–${x.hi} ${x.unit}</b><p>${C.EX[x.id] && ["lunge", "sidelunge", "sldl", "slbridge", "donkey", "cc_s8", "cc_s9", "row", "kickback", "sideplank"].includes(x.id) ? "两边各做这么多。" : ""}${j ? "做到还剩 1–2 " + (x.unit === "秒" ? "成" : "次") + "余力就停。" : x.why}</p></div>
      ${w.length ? `<div class="tp-warm"><b>先做热身组</b>${w.map(([a, r]) => `<span>${a} × ${r}</span>`).join("")}<small>每组之间歇 1 分钟，不算在正式组里。</small></div>` : ""}
      <button type="button" class="primary tp-big" data-done="${i}-${j}">这组做完了</button>
      <div class="row"><button type="button" class="small" data-swx="${i}" aria-expanded="${!!sw}">器械被占，换一个</button>${others ? `<button type="button" class="small" data-later="${i}">先做后面的</button>` : ""}${undo}</div>
      ${sw ? `<div class="tp-sw"><p class="meta">只换今天这一次，计划不变。</p><div class="chips">${sw.map(q => `<button type="button" class="chip" data-swto="${q}">${ACT[q]}</button>`).join("") || "没有合适的替代动作，可以先做后面的。"}</div></div>` : ""}
      <details class="fx-opt" id="tp-fill"${S.fill ? " open" : ""}><summary>想记就填</summary><div class="tp-sets"><div>${`<span>${j + 1}</span>${x.inc ? `<label><input type="number" inputmode="decimal" min="0" max="500" step="0.5" value="${s.w ?? ""}" placeholder="–" data-sw="${i}-${j}" aria-label="重量"> kg</label>` : `<em>自重</em>`}<label><input type="number" inputmode="numeric" min="1" max="600" value="${s.r ?? ""}" data-sr="${i}-${j}" aria-label="${x.unit === "秒" ? "秒数" : "次数"}"> ${x.unit}</label>`}</div></div><p class="meta">先填好，再点「这组做完了」。哑铃填单只的重量。</p></details>
      <details class="fx-opt" id="tp-how"${S.how ? " open" : ""}><summary>怎么做</summary>${moveInfo(x.id, false)}</details>`;
  }
  const stepView = S => { const i = curEx(S), show = !small() || S.d3, id = S.ex[Math.max(0, i)].id;
    return `<div class="tp-top"><div><span class="eyebrow">${S.d === today() ? "正在练" : fmtD(S.d) + " 没结束的训练"}</span><h2>${S.name}</h2></div><div id="tp-prog">${prog(S)}</div></div>
      <div class="cc-main tp-one"><div class="cc-stage">${show ? H.stage3d({ actions: true, cc: "-", action: id, mode: "muscle", cls: "dark tall b3-cc" }) : `<button type="button" data-d3>看 3D 演示</button>`}</div><div id="tp-step" class="tool">${stepCard(S)}</div></div>
      <div class="row"><button type="button" class="small" data-sall="1">看全部动作</button><button type="button" class="small ghost" data-fin>提前结束</button><button type="button" class="small ghost" data-abort>不练了，收起来</button></div>`; };
  /* 训练时不让屏幕熄灭；浏览器不支持就算了 */
  let lock = null; const awake = async on => { try { if (on && !lock && document.visibilityState === "visible") { lock = await navigator.wakeLock?.request("screen"); lock?.addEventListener("release", () => { lock = null; }); } else if (!on) { await lock?.release(); lock = null; } } catch { lock = null; } };
  document.addEventListener("visibilitychange", () => { const S = sess(); if (document.visibilityState === "visible" && S && !S.fin && S.d === today() && $("#tp-step, .tp-exs")) awake(true); });
  const sessView = S => `<div class="tp-top"><div><span class="eyebrow">${S.d === today() ? "正在练" : fmtD(S.d) + " 没结束的训练"}</span><h2>${S.name}</h2></div><div id="tp-prog">${prog(S)}</div></div>
      <div class="callout">${WARM}</div>
      <p><button type="button" class="small" data-sall="0">一次只看一个动作</button></p><div class="tp-exs">${S.ex.map(exCard).join("")}</div><div class="row"><button type="button" class="primary" data-fin>练完了</button><button type="button" class="ghost" data-abort>不练了，收起来</button></div><p class="meta">重量可以不填，只用它计时也行。填的话，下次会建议该加还是该减；哑铃填单只的重量。</p>`;
  const bwOn = d => { const s = H.series("weight"), q = s.filter(z => z.d <= d); return (q[q.length - 1] || s[0])?.v || 0; };
  const e1 = l => { const b = C.EXTRA[l.a] ? bwOn(l.d) : 0; if (C.EXTRA[l.a] && !b) return 0; return l.sets.reduce((m, [w, r]) => w + b > 0 && r <= 15 ? Math.max(m, C.rmax(w + b, r)) : m, 0); };
  function sumView(S) { const dn = S.ex.map(x => [x, x.sets.filter(s => s.ok)]).filter(q => q[1].length), ton = dn.reduce((s, [x, L]) => s + L.reduce((a, q) => a + (q.w || 0) * (x.unit === "秒" ? 0 : q.r), 0), 0), pr = dn.filter(([x]) => { const L = logs(x.id), me = L.find(l => l.s === S.t0), old = L.filter(l => l.s !== S.t0 && l.d <= S.d); return me && old.length && e1(me) > Math.max(...old.map(e1)) + 0.01 && e1(me) > 0; });
    return `<div class="callout green tp-sum"><b>${S.name}，完成</b>${S.fin} 分钟，${dn.reduce((s, q) => s + q[1].length, 0)} 组${ton ? `，总重量 ${r0(ton)} kg` : ""}。${pr.length ? `新纪录：${pr.map(([x]) => ACT[x.id]).join("、")}。` : ""}<br>接下来几小时内正常吃一顿，<a href="#/food">看看今天还能吃多少 →</a></div>${coolDown(S)}`; }
  /* 练后拉伸：按今天练到的肌肉挑 3 个，不计入进度 */
  const STRETCH = [["st_chest", ["chest", "fd"]], ["st_quad", ["quad"]], ["st_ham", ["ham", "glu"]], ["st_calf", ["calf"]], ["st_lat", ["back"]], ["st_rear", ["rd", "sd", "back"]]];
  function coolDown(S) { const v = C.volume(S.ex.map(x => [x.id, x.sets.filter(s => s.ok).length])), L = STRETCH.map(([id, ms], i) => [id, Math.max(...ms.map(m => v[m] || 0)) - i / 100]).filter(q => has(q[0]) && q[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3); return L.length ? `<div class="tool tp-cool"><h3>想放松一下就拉伸，约 4 分钟</h3><ol class="tp-list">${L.map(([id]) => `<li><a href="#/train/${id}">${ACT[id]}</a><span>每边 30 秒，做 2 次</span></li>`).join("")}</ol><p class="meta">拉到有点紧就停，不要疼。不做也不影响增肌。</p></div>` : ""; }

  /* 组间休息计时：页面切换后仍在底部显示 */
  let T = null, tick = null, ac = null;
  const beep = () => { try { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.6); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.6); } catch { } navigator.vibrate?.(300); };
  function timer(sec) {
    let el = $("#tp-timer"); if (!sec) { T = null; clearInterval(tick); el?.remove(); return; } try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { }
    if (!el) { el = document.createElement("div"); el.id = "tp-timer"; el.setAttribute("role", "timer"); document.body.append(el); el.onclick = e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.t === "x") timer(0); else { T.end += +b.dataset.t * 1000; T.rang = T.end <= Date.now(); draw(); } }; }
    T = { end: Date.now() + sec * 1000, rang: false }; const draw = () => { if (!T) return; const s = Math.ceil((T.end - Date.now()) / 1000); if (s <= 0 && !T.rang) { T.rang = true; beep(); } if (s < -60) return timer(0); el.className = s <= 0 ? "up" : ""; el.innerHTML = `<span>${s > 0 ? "休息" : "可以开始下一组了"}</span>${s > 0 ? `<b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</b><button type="button" class="small" data-t="-15">−15</button><button type="button" class="small" data-t="30">+30</button>` : ""}<button type="button" class="small" data-t="x" aria-label="关闭计时">×</button>`; };
    clearInterval(tick); tick = setInterval(draw, 250); draw();
  }

  /* ================= 训练：进度 ================= */
  let pw = 0;
  function progView() {
    const L = tr().log, t = today(), mon = addDays(t, -wdOf(t)), lvl = tplan()?.lvl ?? diet().lvl; if (!L.length) return `<div class="empty">这一页是给想记录训练的人看的，不记也不影响用计划。<a href="#/train">看今天练什么 →</a></div>`;
    const a = addDays(mon, -7 * pw), b = addDays(a, 6), W = L.filter(l => l.d >= a && l.d <= b), v = C.volume(W.map(l => [l.a, l.sets.length])), cnt = {}; L.forEach(l => { cnt[l.d] = (cnt[l.d] || 0) + l.sets.length; });
    const by = {}; L.forEach(l => { if (e1(l) > 0) (by[l.a] = by[l.a] || []).push(l); }); const tops = Object.entries(by).map(([id, q]) => [id, q.sort((x, y) => x.d < y.d ? -1 : 1)]).filter(q => q[1].length > 1).sort((x, y) => y[1].length - x[1].length).slice(0, 8), wks = 12, from = addDays(mon, -7 * (wks - 1));
    const sp = q => { const P = q.slice(-12).map(e1), lo = Math.min(...P), hi = Math.max(...P), n = P.length - 1; return `<svg viewBox="0 0 120 34" class="tp-sp" aria-hidden="true"><path d="M${P.map((y, i) => (4 + 112 * i / n).toFixed(1) + " " + (hi === lo ? 17 : 29 - 24 * (y - lo) / (hi - lo)).toFixed(1)).join("L")}"/></svg>`; };
    return `<h2 class="section">练了哪几天</h2><div class="tool"><div class="tp-cal">${Array.from({ length: wks }, (_, w) => `<div>${WDN.map((_, i) => { const d = addDays(from, w * 7 + i), n = cnt[d] || 0; return `<i class="${d > t ? "off" : n > 15 ? "l3" : n > 7 ? "l2" : n ? "l1" : ""}" title="${d}：${n ? n + " 组" : "没练"}"></i>`; }).join("")}</div>`).join("")}</div><p class="meta">最近 ${wks} 周，每列一周，从周一到周日。颜色越深组数越多。</p></div>
      <h2 class="section">每块肌肉练了几组</h2><div class="tool"><div class="fx-day"><button type="button" class="small ghost" data-pw="1" aria-label="前一周">←</button><b>${pw ? `${fmtD(a)} – ${fmtD(b)}` : "这周"}</b>${pw ? `<button type="button" class="small ghost" data-pw="-1" aria-label="后一周">→</button>` : "<span></span>"}</div>${volBars(v, lvl)}<p class="meta">浅色带是建议范围。</p></div>
      <h2 class="section">力量有没有涨</h2>${tops.length ? `<div class="tool tp-lifts">${tops.map(([id, q]) => { const x = e1(q[0]), y = e1(q[q.length - 1]), best = Math.max(...q.map(e1)); return `<a href="#/train/${id}"><b>${ACT[id] || id}</b>${sp(q)}<span>${r0(y)} kg</span><em class="${y > x * 1.01 ? "up" : y < x * 0.97 ? "down" : ""}">${y >= x ? "+" : "−"}${Math.abs((y / x - 1) * 100).toFixed(0)}%</em><small>最好 ${r0(best)} kg，共 ${q.length} 次</small></a>`; }).join("")}</div><p class="meta">数字是按重量和次数估算的最大力量，不用真的去试。引体和双杠把体重也算进去了。</p>` : `<p class="meta">同一个动作记录两次以上，这里会画出变化。</p>`}`;
  }
  const movesView = () => `<div class="cc-main fit-main" id="tr-main"><div class="cc-stage">${H.stage3d({ actions: true, action: cur, mode: "muscle", cls: "dark tall b3-cc" })}</div><div id="tr-log" class="tool">${logOut()}</div></div>
      ${LT ? "" : `<h2 class="section">想练哪里，就让哪个关节动</h2>
      <p class="lead">肌肉只做一件事：跨过关节缩短，把骨头拉过去。先想清楚关节往哪边动，就知道练的是哪块肌肉。</p>
      <div class="tool tablewrap"><table class="fit-joint"><tr><th>关节活动</th><th>怎么动</th><th>主要肌肉</th><th>看演示</th></tr>${F.joints.map(([j, m, s, u, ids]) => `<tr><td><b>${j}${m}</b></td><td>${s}</td><td>${u}</td><td><div class="chips">${links(ids)}</div></td></tr>`).join("")}</table></div>`}
      <h2 class="section">最大力量估算</h2>
      <div class="tool"><div class="fit-row"><label>重量（kg）<input type="number" step="0.5" id="rw" placeholder="50"></label><label>做到力竭的次数<input type="number" id="rr" min="1" max="15" placeholder="8"></label></div><div id="rm-out">${rmOut()}</div><p class="meta">公式来自卧推和深蹲的数据，别的动作只供参考。不需要真的去试一次最大重量。</p></div>
      <h2 class="section">怎么练</h2>
      <div class="cc-rules">
        <div class="tool"><h3>一周几次</h3><p>每周 3 次就能进步，4–5 次接近上限。每块肌肉一周练到 1–2 次，总共 10 组左右就有不错的效果。</p></div>
        <div class="tool"><h3>多重</h3><p>选做 8–12 次就吃力的重量。新手和刚学动作时用 10–15 次的重量，先把动作做稳。</p></div>
        <div class="tool"><h3>练到什么程度</h3><p>剩 1–2 次余力就停，效果和力竭差不多，但恢复快。深蹲、卧推这类杠铃动作不要练到完全失败，除非有人保护。</p></div>
        <div class="tool"><h3>休息多久</h3><p>深蹲、硬拉、卧推这类大动作休息 2–3 分钟，弯举、侧平举这类小动作 1–1.5 分钟。</p></div>
        <div class="tool"><h3>怎么进步</h3><p>重量不变，次数慢慢加到每组 12 次，然后加一点重量，从 8 次重新开始。</p></div>
        <div class="tool"><h3>什么时候停</h3><p>肌肉酸是正常的，关节刺痛、手脚发麻、胸闷头晕都要马上停。有心脏病、高血压没控制好、近期手术的人，先问医生。</p></div>
      </div>
      <p class="meta">${LT ? "" : "分化计划、动作清单和关节活动对照整理自 B 站 UP 主「好人松松」的《健身Excel超级套表》，文字为重新撰写；"}3D 动作和肌肉发力由本站的模型计算。每周组数和余力的建议参考常见训练研究。</p>`;
  const T4 = [["", "今天练"], ["plan", "我的计划"], ["moves", "动作大全"], ["log", "进度"]];
  window.HTX.routes.train = ([a], qs) => { if (ACT[a]) cur = a; const k = ACT[a] || a === "moves" ? "moves" : ["plan", "log"].includes(a) ? a : ""; return `<div id="fx-train"><h2 class="page-h">训练</h2>${tabs("train", k, T4)}${k === "moves" ? movesView() : k === "plan" ? planView(qs?.get("p")) : k === "log" ? progView() : trainToday()}</div>`; };
  window.HTX.bind.train = () => {
    const app = $("#app"), side = () => { const op = $("#tr-rec")?.open; $("#tr-log").innerHTML = logOut(); $("#tr-rec").open = !!op; }, plan = () => { $("#tr-plan").innerHTML = planOut(); }, mark = () => $$("[data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === cur)), redo = () => H.render();
    const card = (S, i) => { $("#tp-prog").innerHTML = prog(S); if (!$("#tp-step")) { $(`[data-ex="${i}"]`).outerHTML = exCard(S.ex[i], i); return; } step(S); };
    const step = S => { const f = $("#tp-fill"), h = $("#tp-how"), was = $("#tp-step").dataset.id, i = curEx(S), id = S.ex[Math.max(0, i)].id; if (f) S.fill = f.open; if (h) S.how = h.open; putS(S); $("#tp-step").innerHTML = stepCard(S); $("#tp-prog").innerHTML = prog(S); if (was !== id) { $("#tp-step").dataset.id = id; if ($("#app [data-b3]")) window.BODY3D?.play(id); } };
    if ($("#tp-step")) { const S0 = sess(); $("#tp-step").dataset.id = S0.ex[Math.max(0, curEx(S0))].id; awake(true); } else if ($(".tp-exs")) awake(true);
    app.onchange = e => { if (!$("#fx-train")) return; const d = e.target.dataset, k = d.sw || d.sr; if (e.target.id === "tp-pick") { $("[data-go-sess]").dataset.goSess = e.target.value; const D = myPlan().W[+e.target.value]; $(".tp-next h2").textContent = D.name; $(".tp-list").innerHTML = D.ex.map(q => `<li><a href="#/train/${q.id}">${ACT[q.id]}</a><span>${q.sets} × ${q.lo}–${q.hi} ${q.unit}</span></li>`).join(""); return; }
      if (!k) return; const [i, j] = k.split("-").map(Number), S = sess(), x = S.ex[i], v = num(e.target.value), f = d.sw ? "w" : "r"; x.sets[j][f] = v == null || v < 0 ? null : v; x.sets[j].e = 1; x.sets.slice(j + 1).forEach(s => { if (!s.ok && f === "w") s.w = x.sets[j].w; }); if ($("#tp-step")) { putS(S); $(".tp-now b").textContent = (x.sets[j].w ? kg(x.sets[j].w) + " kg，" : "") + `${x.lo}–${x.hi} ${x.unit}`; return; }      // 单动作视图不整块重画，免得按钮在手指下移位
      if (x.sets[j].ok) syncLog(S, x); putS(S); card(S, i); };
    app.onclick = e => { if (!$("#fx-train")) return; const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.set) { const o = { ...PD, ...(tplan() || store.get("tdraft", {})) }, v = d.v === "" || isNaN(+d.v) ? d.v : +d.v; if (d.set === "days") { const s = o.days.includes(v) ? o.days.filter(q => q !== v) : [...o.days, v].sort((x, y) => x - y); if (!s.length || s.length > 6) return flash(b, s.length ? "至少休一天" : "至少选一天"); o.days = s; } else if (d.set === "sore") o.sore = o.sore.includes(v) ? o.sore.filter(q => q !== v) : [...o.sore, v]; else o[d.set] = v; o.swaps = {}; if (tplan()) store.set("tplan", o); else { store.set("tdraft", o); Object.assign(PD, o); } redo(); }
      else if (d.start != null) { store.set("tplan", { ...PD, swaps: {}, start: today() }); location.hash = "#/train"; }
      else if (d.imp) { if (d.imp === "1" && inPlan) store.set("tplan", inPlan); inPlan = null; history.replaceState(null, "", "#/train/plan"); redo(); }
      else if (d.share != null) { const u = location.href.split("#")[0] + "#/train/plan?p=" + packPlan(tplan()), m = $("#tp-share"), note = "只含训练安排，不含体重和不舒服的部位。"; if (matchMedia("(pointer: coarse)").matches && navigator.share) navigator.share({ title: "我的训练计划", url: u }).catch(() => { }); else (navigator.clipboard?.writeText(u) || Promise.reject()).then(() => { m.textContent = "链接已复制，发给自己，在手机上打开。" + note; }, () => { m.innerHTML = `<input readonly value="${esc(u)}" aria-label="计划链接"> ${note}`; $("input", m).select(); }); }
      else if (d.restart != null) { store.set("tplan", { ...tplan(), start: today() }); redo(); }
      else if (d.exswap) { const o = tplan(); o.swaps = { ...o.swaps, [d.exswap]: (o.swaps?.[d.exswap] || 0) + 1 }; store.set("tplan", o); redo(); } else if (d.exunswap != null) { store.set("tplan", { ...tplan(), swaps: {} }); redo(); }
      else if (d.goSess) { startSess(+d.goSess); H.render(); scrollTo(0, 0); }
      else if (d.ok) { const [i, j] = d.ok.split("-").map(Number), S = sess(), x = S.ex[i], s = x.sets[j]; if (!s.ok && !(s.r > 0)) { $(`[data-sr="${i}-${j}"]`).focus(); return; } s.ok = !s.ok; syncLog(S, x); putS(S); card(S, i); const left = S.ex.some(q => q.sets.some(z => !z.ok)); timer(s.ok && left ? x.rest : 0); }
      else if (d.done) { const [i, j] = d.done.split("-").map(Number), S = sess(), x = S.ex[i], s = x.sets[j]; if (!(s.r > 0)) s.r = x.lo; s.ok = true; S.last = [i, j]; S.sw = null; S.cur = left(x) >= 0 ? i : Math.max(0, nextEx(S, i)); syncLog(S, x); step(S); timer(nextEx(S, 0) >= 0 ? x.rest : 0); awake(true); ($("[data-done]") || $("[data-fin]")).focus({ preventScroll: true }); }
      else if (d.undo != null) { const S = sess(); if (!S.last) return; const [i, j] = S.last, x = S.ex[i]; x.sets[j].ok = false; S.cur = i; S.last = null; syncLog(S, x); step(S); timer(0); }
      else if (d.cur) { const S = sess(); S.cur = +d.cur; S.sw = null; step(S); }
      else if (d.later) { const S = sess(), i = +d.later; for (let k = 1; k < S.ex.length; k++) { const q = (i + k) % S.ex.length; if (left(S.ex[q]) >= 0) { S.cur = q; break; } } S.sw = null; step(S); }
      else if (d.swx) { const S = sess(); S.cur = +d.swx; S.sw = S.sw === +d.swx ? null : +d.swx; step(S); }
      else if (d.swto) { const S = sess(), i = curEx(S), x = S.ex[i], n = x.sets.filter(s => !s.ok).length, p = { id: d.swto, pat: x.pat, ...C.presc(d.swto, tplan()?.goal || PD.goal, i < 2), sets: n }, g = C.suggest(p, histOf(d.swto)), nx = { id: p.id, pat: p.pat, lo: p.lo, hi: p.hi, unit: p.unit, rest: p.rest, inc: C.EX[p.id][4], why: g.why, k: g.k, sets: Array.from({ length: n }, () => ({ w: g.w, r: g.r, ok: false })) };
        if (n === x.sets.length) S.ex[i] = nx; else { x.sets = x.sets.filter(s => s.ok); S.ex.splice(i + 1, 0, nx); S.cur = i + 1; } S.sw = null; S.last = null; step(S); }
      else if (d.sall) { const S = sess(); S.all = d.sall === "1"; putS(S); H.render(); }
      else if (d.d3 != null) { const S = sess(); S.d3 = true; putS(S); H.render(); }
      else if (d.addset) { const S = sess(), x = S.ex[+d.addset], l = x.sets[x.sets.length - 1]; if (x.sets.length < 10) x.sets.push({ w: l.w, r: l.r, ok: false }); putS(S); card(S, +d.addset); }
      else if (d.fin != null) { const S = sess(), n = S.ex.some(x => x.sets.some(s => s.ok)); timer(0); if (!n) { flash(b, "还没有完成任何一组"); return; } awake(false); S.fin = S.d === today() ? Math.max(5, Math.min(240, r0((Date.now() - S.t0) / 6e4))) : 45; putS(S); const D = H.days(); (D[S.d] = D[S.d] || {}).strength = Math.max(D[S.d].strength || 0, S.fin); store.set("days", D); if (!isTrain(S.d)) { const o = store.get("dtype", {}); o[S.d] = "t"; store.set("dtype", o); } H.render(); scrollTo(0, 0); }
      else if (d.abort != null) { const S = sess(); timer(0); awake(false); store.set("sess", S.ex.some(x => x.sets.some(s => s.ok)) ? { ...S, fin: Math.max(5, Math.min(240, r0((Date.now() - S.t0) / 6e4))) } : null); H.render(); }
      else if (d.pw) { pw = Math.max(0, pw + +d.pw); redo(); }
      else if (d.plan) { putT({ plan: d.plan, day: 0 }); plan(); } else if (d.day) { putT({ day: +d.day }); plan(); }
      else if (d.go) { if (!$("#tr-main")) { location.hash = "#/train/" + d.go; return; } cur = d.go; history.replaceState(null, "", "#/train/" + cur); window.BODY3D?.play(cur); side(); mark(); $("#tr-main").scrollIntoView({ behavior: "smooth", block: "nearest" }); }
      else if (d.trdel) { putT({ log: tr().log.filter(l => l.id !== +d.trdel) }); side(); } };
    app.onsubmit = e => { const f = e.target.closest("[data-trform]"); if (!f) return; e.preventDefault(); const sets = [0, 1, 2, 3].map(i => [+f["w" + i].value || 0, +f["r" + i].value || 0]).filter(s => s[1] > 0); if (!sets.length) { f.r0.focus(); return; } putT({ log: [...tr().log, { id: Date.now(), d: f.d.value || today(), a: cur, sets }] }); side(); };
    if ($("#rw")) $("#rw").oninput = $("#rr").oninput = () => { $("#rm-out").innerHTML = rmOut(num($("#rw").value), num($("#rr").value)); };
  };
  addEventListener("b3action", e => { if ($("#tr-main") && ACT[e.detail] && e.detail !== cur && e.detail !== "idle") { cur = e.detail; history.replaceState(null, "", "#/train/" + cur); const op = $("#tr-rec")?.open; $("#tr-log").innerHTML = logOut(); $("#tr-rec").open = !!op; $$("[data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === cur)); } });

  /* 「今天」页和首页的小卡片 */
  const planOrDraft = () => tplan() || { ...PD, ...store.get("tdraft", {}) };
  window.HTFIT = { moves: () => C.plan(planOrDraft()).flatMap(d => d.ex.map(e => e.id)), sore: () => planOrDraft().sore || [], hasPlan: () => !!tplan(), toggleSore: v => { const o = planOrDraft(), L = o.sore || []; o.sore = L.includes(v) ? L.filter(q => q !== v) : [...L, v]; o.swaps = {}; store.set(tplan() ? "tplan" : "tdraft", o); if (!tplan()) Object.assign(PD, o); }, card: d => { const x = diet(), b = body(x), P = myPlan(), ok = b.ok && !gate(x, b); if (!ok && !P) return `<div class="tool fx-mini"><div><h3>饮食和训练计划</h3><p class="meta">性别、年龄、身高、体重填一次，就能给出每天的参考量、一周菜单和训练安排。</p></div><a class="btn" href="#/food/goal">算热量</a><a class="btn" href="#/train/plan">排训练</a></div>`;
    const di = P ? P.o.days.indexOf(wdOf(d)) : -1, n = new Set(tr().log.filter(l => l.d === d).map(l => l.a)).size, s = ok ? sumOf(dayLog(d)) : null, t = ok ? target(d) : null;
    return `<div class="fx-minis">${ok ? `<a class="tool" href="#/food${d === today() ? "" : "/day/" + d}"><small>饮食，${isTrain(d) ? "训练日" : "休息日"}</small>${s.kcal ? `<b>${r10(s.kcal)} / ${r10(t.kcal)} 大卡</b><span>蛋白质 ${r0(s.p)} / ${r0(t.p)} g</span>` : `<b>约 ${r10(t.kcal)} 大卡</b><span>${hand(t)}</span>`}</a>` : `<a class="tool" href="#/food/goal"><small>饮食</small><b>先算每天该吃多少</b><span>填 4 项身体数据</span></a>`}${P ? `<a class="tool" href="#/train"><small>训练，第 ${P.wk + 1} 周</small><b>${n ? `练了 ${n} 个动作` : di >= 0 ? P.W[di].name : "休息日"}</b><span>${n ? "看记录" : di >= 0 ? `约 ${P.W[di].min} 分钟` : "散步或轻松有氧"}</span></a>` : `<a class="tool" href="#/train/plan"><small>训练</small><b>排一份训练计划</b><span>半分钟</span></a>`}</div>`; } };
})();
