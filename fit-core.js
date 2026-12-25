/* 热量、菜单、训练计划的计算核心（window.FITCORE）。不碰页面和存储，可以在 node 里直接测试。 */
window.FITCORE = (() => {
  const F = Object.fromEntries(window.FOODS.map(f => [f.id, f])), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (v, s) => Math.round(v / s) * s;
  const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 13; h = Math.imul(h, 1540483477); return (h ^ h >>> 15) >>> 0; };

  /* ---------- 热量 ---------- */
  const RATE = { cut: { slow: 0.88, mid: 0.8, fast: 0.75 }, keep: { slow: 1, mid: 1, fast: 1 }, bulk: { slow: 1.04, mid: 1.07, fast: 1.1 } };
  const bmr = b => 9.99 * b.w + 6.25 * b.cm - 4.92 * b.age + (b.sex === "f" ? -161 : 5);      // Mifflin-St Jeor
  const liftK = (b, lvl) => (b.sex === "f" ? [100, 150, 200] : [150, 200, 250])[lvl];
  /* x: { goal, rate, act, cardioK, sess, lvl, real } b: { sex, age, cm, w } */
  function energy(x, b) {
    const f = b.sex === "f", m = bmr(b), lift = liftK(b, x.lvl), c = (x.cardioK || 0) / 7, s = Math.min(7, x.sess), formula = m * x.act + c + lift * s / 7, tdee = x.real ? x.real + (x.realF ? formula - x.realF : 0) : formula, notes = [], floor = f ? 1200 : 1500;
    let avg = tdee * RATE[x.goal][x.rate || "mid"]; if (x.goal === "cut" && avg < floor) { avg = Math.min(tdee, floor); notes.push(`已经按每天不低于 ${floor} 大卡托底。想减得快一点，加活动量，不要再少吃。`); }
    const h2 = (b.cm / 100) ** 2, ideal = 25 * h2, ref = b.w > ideal ? ideal + 0.25 * (b.w - ideal) : b.w;      // 超重时用校正体重算蛋白质，免得高得离谱
    const p = ref * { cut: 1.8, keep: 1.6, bulk: 1.7 }[x.goal], fat = Math.max(0.8 * ref, avg * 0.22 / 9), d = s && s < 7 ? lift * 0.8 : 0, T = avg + d * (7 - s) / 7, R = avg - d * s / 7, mk = K => ({ kcal: K, p, f: fat, c: Math.max(0, (K - p * 4 - fat * 9) / 4) });      // 训练日多吃的正好由休息日少吃的抵掉，一周总量不变
    const o = { bmr: m, formula, tdee, avg, train: mk(T), rest: mk(R), notes }; if (o.rest.c < 100) notes.push("休息日的碳水偏低。如果头晕、乏力或睡不好，就把缺口调小一点。"); return o;
  }
  /* 按周推演体重：越轻消耗越少，所以越到后面越慢 */
  function project(x, b, target, weeks = 104) {
    const k = x.real ? energy(x, b).tdee / energy({ ...x, real: null }, b).tdee : 1, pts = [b.w]; let w = b.w;
    for (let i = 1; i <= weeks; i++) { const q = { ...b, w }, t = energy({ ...x, real: null }, q).tdee * k, o = energy({ ...x, real: t, realF: null }, q); w += (o.avg - o.tdee) * 7 / 7700; pts.push(w); if (target && (x.goal === "cut" ? w <= target : w >= target)) return { pts, weeks: i, hit: true }; }
    return { pts, weeks: null, hit: false };
  }
  /* 真实消耗 = 平均吃进去的 − 体重变化 × 7700。weights / foods：[{ d: 天序号, v }]，天序号越大越近，今天 = 0 之前为负 */
  function measured(weights, foods, m) {
    const W = weights.filter(q => q.d >= -27 && q.d <= 0), need = { days: 10, weights: 8, span: 14 }; if (!W.length) return { ok: false, need, days: 0, weights: 0, span: 0 };
    const a = Math.min(...W.map(q => q.d)), z = Math.max(...W.map(q => q.d)), span = z - a + 1, E = foods.filter(q => q.d >= a && q.d <= z && q.d < 0 && q.v >= m * 0.6), st = { need, days: E.length, weights: W.length, span };
    if (span < need.span || W.length < need.weights || E.length < need.days || E.length < span * 0.6) return { ok: false, ...st, sparse: E.length < span * 0.6 };
    const n = W.length, mx = W.reduce((s, q) => s + q.d, 0) / n, my = W.reduce((s, q) => s + q.v, 0) / n, sxx = W.reduce((s, q) => s + (q.d - mx) ** 2, 0), k = W.reduce((s, q) => s + (q.d - mx) * (q.v - my), 0) / sxx, se = Math.sqrt(W.reduce((s, q) => s + (q.v - my - k * (q.d - mx)) ** 2, 0) / Math.max(1, n - 2) / sxx), eat = E.reduce((s, q) => s + q.v, 0) / E.length;
    return { ok: true, ...st, eat, slope: k * 7, tdee: eat - k * 7700, err: 2 * se * 7700 };
  }

  /* ---------- 菜单 ---------- */
  const POOL = {
    main: ["rice", "mixrice", "pasta", "potato", "noodle", "sweetpot", "mantou", "rice"], morning: ["oats", "bread", "corn", "mantou", "sweetpot", "toast"], pre: ["banana", "toast", "riceball", "sweetpot"],
    prot: ["chickenbr", "beef", "fish", "pork", "shrimp", "chickenleg", "tofu", "salmon"], add: ["chickenbr", "shrimp", "drytofu", "beef", "eggwhite"], drink: ["milk", "soymilk", "yogurt"], snack: ["greek", "whey", "milk", "drytofu", "edamame", "tuna"],
    veg: ["veg", "broccoli", "tomato", "cabbage", "mushroom", "pepper", "greenbean", "carrot", "cucumber"], fruit: ["apple", "orange", "berry", "kiwi", "banana", "pear", "grape"]
  };
  const CAP = { rice: 350, mixrice: 350, pasta: 320, noodle: 400, potato: 400, sweetpot: 350, mantou: 200, oats: 90, bread: 160, corn: 300, toast: 140, banana: 220, riceball: 330 }, STEP = { oats: 5, whey: 5 };
  const nut = L => L.reduce((s, q) => { const f = q.food || F[q.f]; if (f) for (const k of ["kcal", "p", "c", "f", "fib"]) s[k] += (f[k] || 0) * q.g / 100; return s; }, { kcal: 0, p: 0, c: 0, f: 0, fib: 0 });
  /* rows：[餐名, 碳水 %, 蛋白质 %]；o：{ seed, avoid: [标签], rep: 1 | 2（几天一换）, swaps: { "天-餐-槽": 次数 } } */
  function menu(day, T, rows, o = {}) {
    const avoid = new Set(o.avoid || []), blk = Math.floor(day / (o.rep || 1)), used = {}, okf = id => !F[id].tags.some(t => avoid.has(t)), slots = {};
    const pick = (pool, mi, slot, flt) => { let L = POOL[pool].filter(okf); if (flt) { const q = L.filter(flt); if (q.length) L = q; } if (!L.length) return null; const n = o.swaps?.[`${day}-${mi}-${slot}`] || 0, base = hash((o.seed || 1) + pool) % L.length, u = used[pool] = used[pool] || new Set(); let i = base + blk * (pool === "main" || pool === "prot" || pool === "veg" ? 2 : 1) + (slots[pool] = (slots[pool] ?? -1) + 1) + n, id = L[i % L.length]; for (let k = 0; !n && u.has(id) && k < L.length; k++) id = L[++i % L.length]; u.add(id); return id; };
    const lean = id => T.f >= 60 || F[id].f <= 9, meals = rows.map(([name, cp, pp], mi) => {
      const am = /早饭/.test(name), snack = name === "零食", pre = name === "练前小餐", post = name === "练后餐", fix = [], m = { n: name, cp, pp, mi, fix };
      if (am) { const d = pick("drink", mi, "d"); if (d) fix.push({ f: d, g: F[d].ug, s: "d" }); m.egg = okf("egg"); m.A = pick("add", mi, "a", id => id !== "eggwhite" || m.egg); m.S = pick("morning", mi, "s"); }
      else if (snack) { m.A = pick("snack", mi, "a"); const u = pick("fruit", mi, "f"); m.S = u; m.fruit = true; }
      else if (pre) m.S = pick("pre", mi, "s");
      else { m.S = pick("main", mi, "s"); m.A = pick("prot", mi, "a", lean); if (!post) { const v = pick("veg", mi, "v"); if (v) fix.push({ f: v, g: 200, s: "v" }); m.cook = true; } else m.post = true; }
      return m; });
    let C = T.c, P = T.p, out, sum;
    for (let it = 0; it < 6; it++) {
      out = meals.map(m => {
        const items = m.fix.map(q => ({ ...q })); let n = nut(items), c = C * m.cp / 100 - n.c, p = P * m.pp / 100 - n.p; const add = (f, g, s) => { if (g > 0) items.push({ f, g, s }); };
        if (m.egg) { const s0 = F[m.S], sg = Math.max(0, c) / s0.c * 100, k = clamp(Math.round((p - sg * s0.p / 100) / 6.3), 1, 2); add("egg", k * 50, "e"); p -= k * 6.3; c -= k * 0.55; }
        const S = F[m.S], A = m.A && F[m.A]; let sg, ag = 0;
        if (A) { const det = S.c * A.p - A.c * S.p; sg = 100 * (c * A.p - A.c * p) / det; ag = 100 * (S.c * p - S.p * c) / det; if (ag < 0) { ag = 0; sg = c / S.c * 100; } if (sg < 0) { sg = 0; ag = Math.max(0, p / A.p * 100); } } else sg = c / S.c * 100;
        if (m.fruit) sg = clamp(sg, 100, 300);
        const cap = CAP[S.id] || 400; let over = 0; if (sg > cap) { over = (sg - cap) * S.c / 100; sg = cap; }
        const st = STEP[S.id] || (S.un === "片" ? S.ug : 10); sg = rnd(Math.max(0, sg), st); if (sg || !A) add(S.id, Math.max(sg, st), m.fruit ? "f" : "s");
        if (over > 6) { const L = (m.fruit ? ["riceball", "banana"] : ["rice", "banana", "potato", "grape"]).filter(k => k !== S.id), e = F[L[0]]; add(e.id, rnd(Math.min(over / e.c * 100, 400), 10), "s2"); }
        if (A) { const big = ["milk"].includes(A.id) ? 500 : A.id === "whey" ? 45 : ["tofu", "greek", "edamame"].includes(A.id) ? 350 : 280, as = STEP[A.id] || 10; let g = Math.min(ag, big); if (g < (am(m) ? 25 : 10)) g = 0; if (g) add(A.id, rnd(g, as), "a");
          const miss = (ag - big) * A.p / 100; if (miss > 6) { const e = ["chickenbr", "shrimp", "tofu", "egg"].filter(okf).find(k => k !== A.id); if (e) add(e, rnd(Math.min(miss / F[e].p * 100, 200), e === "egg" ? 50 : 10), "a2"); } }
        return { n: m.n, mi: m.mi, cook: !!m.cook, items }; });
      const ck = out.filter(m => m.cook), have = nut(out.flatMap(m => m.items)); let oil = ck.length ? clamp((T.f - have.f) / ck.length, 5, 18) : 0; oil = rnd(oil, 1); ck.forEach(m => m.items.push({ f: "oil", g: oil, s: "o" }));
      const lack = T.f - have.f - oil * ck.length; if (lack > 9 && okf("nuts")) { const m = out.find(q => q.n === "零食") || out[0]; m.items.push({ f: "nuts", g: rnd(Math.min(lack / 0.52, 50), 5), s: "n" }); }
      sum = nut(out.flatMap(m => m.items)); const dp = T.p - sum.p, dk = T.kcal - sum.kcal; if (Math.abs(dk) < T.kcal * 0.02 && Math.abs(dp) < 5) break; P += dp * 0.7; C += (dk - dp * 4 * 0.7) / 4 * 0.8; C = Math.max(20, C); P = Math.max(20, P);
    }
    return { meals: out, sum };
  }
  const am = m => /早饭/.test(m.n);
  const shopping = menus => { const o = {}; menus.flatMap(m => m.meals).flatMap(m => m.items).forEach(q => { const f = F[q.f], k = f.buy; o[k] = o[k] || { n: k, cat: f.cat, g: 0, f }; o[k].g += q.g * f.raw; }); return Object.values(o); };

  /* ---------- 训练计划 ---------- */
  const MUS = { chest: "胸", back: "背", fd: "肩前束", sd: "肩中束", rd: "肩后束", bi: "二头", tri: "三头", quad: "股四头", ham: "腘绳肌", glu: "臀", calf: "小腿", abs: "腹", ere: "竖脊肌" };
  /* 动作：[类型, 器械 g 健身房 d 哑铃 r 单杠 t 桌子或门框 b 徒手, 最低水平, c 复合 i 单关节 h 计时, 每次加重 kg, { 肌肉: 每组算几组 }, 哪里疼要避开] */
  const EX = {
    backsquat: ["squat", "g", 1, "c", 5, { quad: 1, glu: 1, ere: .5 }, "knee back"], goblet: ["squat", "d", 0, "c", 2, { quad: 1, glu: 1 }, "knee"], legpress: ["squat", "g", 0, "c", 10, { quad: 1, glu: .5 }, "knee"], cc_s8: ["squat", "b", 1, "c", 0, { quad: 1, glu: 1 }, "knee"], squat: ["squat", "b", 0, "c", 0, { quad: 1, glu: 1 }, ""], cc_s4: ["squat", "b", 0, "c", 0, { quad: 1, glu: .5 }, ""],
    hinge: ["hinge", "d", 0, "c", 2.5, { ham: 1, glu: 1, ere: .5 }, "back"], deadlift: ["hinge", "g", 1, "c", 5, { ham: 1, glu: 1, ere: 1 }, "back"], sldl: ["hinge", "d", 1, "c", 2, { ham: 1, glu: 1 }, "back"], slbridge: ["glute", "b", 0, "c", 0, { glu: 1, ham: .5 }, ""], bridge: ["glute", "b", 0, "c", 0, { glu: 1, ham: .5 }, ""], hipthrust: ["glute", "g", 0, "c", 5, { glu: 1, ham: .5 }, ""], donkey: ["glute", "b", 0, "i", 0, { glu: 1 }, "wrist"],
    lunge: ["lunge", "b", 0, "c", 2, { quad: 1, glu: 1 }, "knee"], sidelunge: ["lunge", "b", 0, "c", 2, { quad: 1, glu: .5 }, "knee"], cc_s9: ["lunge", "b", 2, "c", 0, { quad: 1, glu: 1 }, "knee"],
     
    legext: ["quad", "g", 0, "i", 2.5, { quad: 1 }, "knee"], legcurl: ["ham", "g", 0, "i", 2.5, { ham: 1 }, ""], calf: ["calf", "b", 0, "i", 5, { calf: 1 }, ""],
    
    benchpress: ["hpush", "g", 0, "c", 2.5, { chest: 1, tri: .5, fd: .5 }, "shoulder"], floorpress: ["hpush", "d", 0, "c", 2, { chest: 1, tri: .5 }, ""], pushup: ["hpush", "b", 0, "c", 0, { chest: 1, tri: .5, fd: .5 }, "wrist"], cc_p2: ["hpush", "b", 0, "c", 0, { chest: 1, tri: .5 }, "wrist"], inclinepress: ["ipush", "g", 0, "c", 2.5, { chest: 1, fd: .5, tri: .5 }, "shoulder"], dips: ["ipush", "g", 1, "c", 2.5, { chest: 1, tri: 1 }, "shoulder"], cc_p6: ["tri", "b", 0, "c", 0, { tri: 1, chest: .5 }, "wrist"], cablefly: ["fly", "g", 0, "i", 2.5, { chest: 1 }, "shoulder"], cableflylow: ["fly", "g", 0, "i", 2.5, { chest: 1 }, "shoulder"],
    seatedrow: ["hpull", "g", 0, "c", 2.5, { back: 1, bi: .5, rd: .5 }, ""], bbrow: ["hpull", "g", 1, "c", 2.5, { back: 1, bi: .5, rd: .5, ere: .5 }, "back"], row: ["hpull", "d", 0, "c", 2, { back: 1, bi: .5, rd: .5 }, "back"], cc_u2: ["hpull", "t", 0, "c", 0, { back: 1, bi: .5, rd: .5 }, ""],
    latpulldown: ["vpull", "g", 0, "c", 2.5, { back: 1, bi: .5 }, ""], pronepullup: ["vpull", "r", 1, "c", 2.5, { back: 1, bi: .5 }, "shoulder"], pullup: ["vpull", "r", 1, "c", 2.5, { back: 1, bi: 1 }, "shoulder"], cc_u4: ["vpull", "r", 0, "c", 0, { back: 1, bi: .5 }, "shoulder"], cc_u3: ["vpull", "r", 0, "c", 0, { back: 1, bi: .5 }, ""], pullover: ["vpull", "d", 0, "i", 2, { back: 1 }, "shoulder"], cc_u1: ["vpull", "t", 0, "c", 0, { back: 1, bi: .5 }, ""], straightarm: ["lat", "g", 0, "i", 2.5, { back: 1 }, ""],
    press: ["vpush", "d", 0, "c", 2, { fd: 1, sd: .5, tri: .5 }, "shoulder"], cc_h4: ["vpush", "b", 2, "c", 0, { fd: 1, tri: .5, sd: .5 }, "shoulder wrist"], cc_h3: ["vpush", "b", 1, "h", 0, { fd: 1, tri: .5 }, "shoulder wrist"], frontraise: ["front", "d", 0, "i", 1, { fd: 1 }, "shoulder"], raise: ["side", "d", 0, "i", 1, { sd: 1 }, "shoulder"], uprightrow: ["side", "g", 1, "i", 2.5, { sd: 1 }, "shoulder wrist"], reversefly: ["rear", "d", 0, "i", 1, { rd: 1 }, ""],
    curl: ["bi", "d", 0, "i", 1, { bi: 1 }, ""], bbcurl: ["bi", "g", 0, "i", 2.5, { bi: 1 }, "wrist"], preacher: ["bi", "g", 0, "i", 2.5, { bi: 1 }, ""], hammer: ["bi", "d", 0, "i", 1, { bi: 1 }, ""], pushdown: ["tri", "g", 0, "i", 2.5, { tri: 1 }, ""], skullcrusher: ["tri", "g", 1, "i", 2.5, { tri: 1 }, ""], triext: ["tri", "d", 0, "i", 1, { tri: 1 }, "shoulder"], kickback: ["tri", "d", 0, "i", 1, { tri: 1 }, ""],
    hangraise: ["abs", "r", 1, "i", 0, { abs: 1 }, "shoulder"], revcrunch: ["abs", "b", 0, "i", 0, { abs: 1 }, ""], crunch: ["abs", "b", 0, "i", 0, { abs: 1 }, "back"], deadbug: ["abs", "b", 0, "i", 0, { abs: 1 }, ""], bicycle: ["abs", "b", 0, "i", 0, { abs: 1 }, "back"], plank: ["core", "b", 0, "h", 0, { abs: 1 }, ""], sideplank: ["core", "b", 0, "h", 0, { abs: 1 }, "shoulder"], birddog: ["core", "b", 0, "i", 0, { ere: 1, abs: .5 }, ""], superman: ["ere", "b", 0, "i", 0, { ere: 1, rd: .5 }, ""],
    /* 后加的动作放最后：默认先选上面的，点「换一个」才轮到 */
    seatedcalf: ["calf", "g", 0, "i", 2.5, { calf: 1 }, ""], chestpress: ["hpush", "g", 0, "c", 2.5, { chest: 1, tri: .5, fd: .5 }, ""], facepull: ["rear", "g", 0, "i", 2.5, { rd: 1 }, ""], cableraise: ["side", "g", 0, "i", 1, { sd: 1 }, ""], splitsquat: ["lunge", "d", 1, "c", 2, { quad: 1, glu: 1 }, "knee"], hacksquat: ["squat", "g", 1, "c", 5, { quad: 1, glu: .5 }, "knee"]
  };
  const EQ = { gym: "gdrtb", bar: "drtb", dumb: "dtb", body: "tb" }, EQN = { gym: "健身房", bar: "哑铃 + 单杠", dumb: "只有哑铃", body: "徒手" };
  const TPL = {
    A: ["全身 A", ["squat", "hpush", "hpull", "glute", "side", "abs", "bi", "tri"]], B: ["全身 B", ["hinge", "vpush", "vpull", "lunge", "ipush", "core", "rear", "calf"]], C: ["全身 C", ["squat", "hpull", "hpush", "hinge", "vpull", "abs", "side", "tri"]],
    CS: ["胸 + 深蹲", ["hpush", "squat", "ipush", "tri", "ham", "calf", "abs"]], BS: ["背 + 肩 + 二头", ["vpull", "hpull", "vpush", "side", "bi", "rear"]],
    U: ["上肢", ["hpush", "vpull", "ipush", "hpull", "side", "tri", "bi", "rear"]], L: ["下肢", ["squat", "hinge", "lunge", "ham", "abs", "calf"]],
    U1: ["上肢 · 推重", ["hpush", "hpull", "vpush", "vpull", "side", "tri", "bi"]], U2: ["上肢 · 拉重", ["vpull", "ipush", "hpull", "hpush", "side", "rear", "bi", "tri"]], L1: ["下肢 · 蹲重", ["squat", "hinge", "lunge", "ham", "calf", "abs"]], L2: ["下肢 · 髋重", ["hinge", "squat", "glute", "quad", "ham", "core"]],
    P: ["推：胸肩三头", ["hpush", "vpush", "ipush", "side", "tri", "fly"]], Q: ["拉：背二头", ["vpull", "hpull", "lat", "rear", "bi", "ere"]], G: ["腿臀", ["squat", "hinge", "lunge", "glute", "ham", "quad", "calf", "abs"]]
  };
  const SPLIT = { 1: ["A"], 2: ["A", "B"], 3: ["A", "B", "C"], 4: ["U1", "L1", "U2", "L2"], 5: ["U1", "L1", "P", "Q", "G"], 6: ["P", "Q", "G", "P", "Q", "G"] };
  const FOCUS = { chest: ["fly", ["hpush", "ipush"]], back: ["lat", ["hpull", "vpull"]], sd: ["side", ["vpush", "side"]], glu: ["glute", ["squat", "hinge"]], arm: ["bi", ["tri", "bi", "hpull", "hpush"]] };
  const MORE = { CS: ["quad", "fly"], BS: ["ere", "lat"], U: ["fly"], L: ["glute", "quad"], A: ["calf", "rear"], B: ["abs", "tri"], C: ["calf", "bi"], U1: ["rear"], U2: ["lat"], L1: ["quad", "glute"], L2: ["calf", "abs"], P: ["front"], Q: ["core"], G: ["core"] };      // 时间很宽裕时多加的动作
  const EXTRA = { pullup: 1, pronepullup: 1, dips: 1, lunge: 0, sidelunge: 0, calf: 0 };      // 自重动作，加重可选；1 = 估算最大力量时要加上体重
  const FILL = ["core", "rear", "glute", "abs", "ere"];      // 避开伤处后动作不够 3 个的日子，用这些补到 4 个
  const presc = (id, goal, main) => { const [, eq, , t, inc] = EX[id]; if (t === "h") return { lo: 20, hi: 60, rest: 60, unit: "秒" };
    if (!inc) return t === "c" ? { lo: 6, hi: 15, rest: goal === "fit" ? 75 : 105, unit: "次" } : { lo: 10, hi: 20, rest: 60, unit: "次" };
    return { ...(goal === "str" ? (t === "c" && main ? { lo: 4, hi: 6, rest: 180 } : t === "c" ? { lo: 6, hi: 10, rest: 120 } : { lo: 8, hi: 12, rest: 75 }) : goal === "fit" ? (t === "c" ? { lo: 10, hi: 15, rest: 75 } : { lo: 12, hi: 15, rest: 60 }) : t === "c" ? { lo: 8, hi: 12, rest: 120 } : { lo: 10, hi: 15, rest: 75 }), unit: "次" }; };
  const secs = e => e.sets * ((e.unit === "秒" ? 45 : 40) + e.rest) + 45;
  const bad = (id, sore) => EX[id][6].split(" ").some(j => j && sore.includes(j));
  const cands = (pat, o) => { const ok = EQ[o.eq], sore = o.sore || []; let L = Object.keys(EX).filter(id => EX[id][0] === pat && ok.includes(EX[id][1]) && (EX[id][2] <= o.lvl || id === "backsquat" && o.days?.length === 4 && !["same", "alt"].includes(o.cyc)) && !bad(id, sore)); const w = L.filter(id => "gdr".includes(EX[id][1]) || EX[id][4]); if (w.length && o.eq !== "body" && !(pat === "hpush" && w.length < 2)) L = w; if (o.lvl && L.length > 1) { const h = L.filter(id => EX[id][1] !== "b" || EX[id][2] >= 1 || EX[id][4]); if (h.length) L = h; } return L; };
  /* o：{ goal: size | str | fit, days: [周一 = 0 …], eq, lvl, min, sore: [], focus, swaps: { "第几天-第几个": 次数 } } */
  function plan(o) {
    const n = clamp(o.days.length, 1, 6), two = n === 4 && o.cyc !== "alt", ids = two ? (o.cyc === "same" ? ["U", "L"] : ["CS", "BS"]) : SPLIT[n], rep = two ? 2 : 1,      // two：两天一组，一周循环两轮，动作相同
       cnt = {}, fc = FOCUS[o.focus], base = [3, 3, 4][o.lvl], total = (o.min - 7) * 60;
    const W = ids.map((k, di) => { const [name, pats] = TPL[k], L = pats.slice(), seen = new Set(), ex = []; if (fc && fc[1].some(p => L.includes(p))) { const at = L.indexOf(fc[0]); if (at > 2) L.splice(at, 1); if (at < 0 || at > 2) L.splice(2, 0, fc[0]); }
      let left = total, slot = 0, own = 0, hold = k === "CS" && o.min >= 55 ? 285 : 0;      /* 给小腿留 2 组的时间 */ left -= hold; for (let [z, pat] of [...L, ...FILL].entries()) { if (z === L.length) { own = ex.length; if (own >= 3) break; } if (z >= L.length && ex.length >= 4) break; let C = cands(pat, o); if (!C.length && pat === "ipush") C = cands(pat = "hpush", o); if (!C.length) continue; const sw = o.swaps?.[`${di}-${slot}`] || 0; let i = (cnt[pat] = (cnt[pat] ?? -1) + 1) + sw, id = C[i % C.length]; for (let q = 0; seen.has(id) && q < C.length; q++) id = C[++i % C.length]; if (seen.has(id)) continue;
        if (pat === "calf" && hold) { left += hold; hold = 0; } const e = { id, pat, slot, n: C.length, ...presc(id, o.goal, ex.length < 2) }; e.sets = EX[id][3] === "c" ? base : Math.max(2, base - (o.lvl ? 0 : 1)); if (fc && pat === fc[0]) e.sets++; while (e.sets > 2 && secs(e) > left) e.sets--; if (secs(e) > left + 30 && ex.length >= 3) continue; left -= secs(e); seen.add(id); ex.push(e); slot++; }
      left += hold; return { k, name: own || ex.length === 0 ? name : "核心与臀", wd: o.days[di], ex, left, fill: ex.length > own && own < 3 }; });
    /* 还有空余时间的日子，把组数补给周组数最不够的肌肉 */
    for (let q = 0; q < 40; q++) { const v = volume(W.flatMap(d => d.ex.map(e => [e.id, e.sets * rep]))), need = Object.keys(MUS).map(m => [m, v[m] / goalSets(m, o.lvl)[0]]).filter(x => x[1] < 1).sort((a, b) => a[1] - b[1]); let done = false;
      for (const [m] of need) { const c = W.flatMap(d => d.ex.map(e => [d, e])).filter(([d, e]) => EX[e.id][5][m] === 1 && e.sets < 5 && (secs(e) - 45) / e.sets <= d.left + 20).sort((a, b) => a[1].sets - b[1].sets || b[0].left - a[0].left)[0]; if (c) { c[0].left -= (secs(c[1]) - 45) / c[1].sets; c[1].sets++; done = true; break; } }
      if (!done) break; }
    /* 时间还多：每周组数不超过建议上限的前提下，先给大动作加组，再多加一两个动作 */
    const vol = () => volume(W.flatMap(d => d.ex.map(e => [e.id, e.sets * rep]))), room = (id, s) => { const v = vol(); return Object.entries(EX[id][5]).every(([m, k]) => v[m] + k * s * rep <= goalSets(m, o.lvl)[1] + (k < 1 ? 2 : 0)); };
    for (const d of W) { if (d.name === "核心与臀" || !d.ex.length) continue; const one = e => (secs(e) - 45) / e.sets, grow = () => { for (let q = 0; q < 12; q++) { const e = d.ex.filter(e => EX[e.id][3] === "c" && e.sets < (o.lvl ? 5 : 4) && one(e) <= d.left && room(e.id, 1)).sort((a, b) => a.sets - b.sets)[0]; if (!e) break; d.left -= one(e); e.sets++; } };
      grow(); if (o.min >= 75) for (const pat of MORE[d.k] || []) { const id = cands(pat, o).find(i => !d.ex.some(e => e.id === i) && room(i, 2)); if (!id) continue; const e = { id, pat, slot: d.ex.length, n: 1, ...presc(id, o.goal, false), sets: 2 }; for (let q = 0; q < 1 && secs({ ...e, sets: 3 }) <= d.left && room(id, 3); q++) e.sets = 3; if (secs(e) <= d.left) { d.left -= secs(e); d.ex.push(e); } } }
    const out = W.map((d, i) => ({ ...d, src: i, min: Math.round((total - d.left) / 60 + 7) })); return two ? o.days.slice(0, 4).map((wd, i) => ({ ...out[i % 2], wd, round: i < 2 ? 1 : 2 })) : out;
  }
  const volume = L => { const v = Object.fromEntries(Object.keys(MUS).map(k => [k, 0])); L.forEach(([id, sets]) => { if (EX[id]) for (const [m, k] of Object.entries(EX[id][5])) v[m] += k * sets; }); return v; };
  const goalSets = (m, lvl) => { const a = [[6, 12], [10, 18], [12, 22]][lvl]; return ["calf", "abs", "ere", "fd", "rd"].includes(m) ? [Math.round(a[0] / 2), a[1]] : a; };
  const week = (start, today) => Math.max(0, Math.floor(Math.round((new Date(today + "T12:00") - new Date(start + "T12:00")) / 864e5) / 7));
  const deload = (w, lvl) => lvl > 0 && w % 6 === 5;
  /* 这次用多重：同一重量每组都到次数上限 → 加重；连续两次够不到下限 → 减 10% */
  function suggest(e, L) {      // L：该动作的历史，新的在前 [{ d, sets: [[kg, 次]] }]
    const inc = EX[e.id]?.[4] || 0, last = L[0], ext = e.id in EXTRA; if (!last || !last.sets.length) return { w: ext ? 0 : null, r: e.lo, why: ext ? `先用自重，做到还剩 1–2 次余力。做不满 ${e.lo} 次也没关系，照实填。` : inc ? `选一个能做 ${e.lo}–${e.hi} 次、最后还剩 1–2 次余力的重量。` : `先做到还剩 1–2 ${e.unit === "秒" ? "成" : "次"}余力为止。`, k: "new" };
    const w = Math.max(...last.sets.map(s => s[0])), top = last.sets.filter(s => s[0] === w), min = Math.min(...top.map(s => s[1])), low = l => { const q = Math.max(...l.sets.map(s => s[0])); return Math.max(...l.sets.filter(s => s[0] === q).map(s => s[1])) < e.lo; };
    if (ext && !w && min >= e.hi && last.sets.length >= Math.min(3, e.sets)) return { w: inc, r: e.lo, why: `自重每组都到了 ${e.hi} 次，可以加 ${inc} kg。`, k: "up" };
    if (!inc || !w) return min >= e.hi && last.sets.length >= Math.min(3, e.sets) ? { w: w || null, r: e.hi, why: `每组都到了 ${e.hi} ${e.unit}，可以换更难的动作，或者放慢到 3 秒下放。`, k: "up" } : { w: ext ? 0 : w || null, r: Math.min(e.hi, min + (e.unit === "秒" ? 5 : 1)), why: `上次最少的一组是 ${min} ${e.unit}，这次每组多 ${e.unit === "秒" ? "5 秒" : "1 次"}。`, k: "same" };
    if (min >= e.hi && top.length >= Math.min(3, e.sets)) return { w: rnd(w + Math.min(inc, Math.max(0.5, w * 0.1)), 0.5), r: e.lo, why: `上次 ${w} kg 每组都到了 ${e.hi} 次，加一点重量。`, k: "up" };
    if (L[1] && low(last) && low(L[1])) return { w: rnd(w * 0.9, 0.5), r: e.lo, why: `连续两次不到 ${e.lo} 次，先减 10%，把动作做扎实。`, k: "down" };
    return { w, r: Math.min(e.hi, min + 1), why: `重量不变，争取每组比上次多 1 次。`, k: "same" };
  }
  /* 同类可替换的动作：先找同一类型，不够再找练同一块肌肉的相近类型 */
  const NEAR = { ham: ["hinge", "glute"], ipush: ["hpush", "fly"], hpush: ["ipush", "fly"], fly: ["hpush"], vpull: ["lat", "hpull"], lat: ["vpull"], hpull: ["vpull"], side: ["vpush"], vpush: ["side"], front: ["vpush"], rear: ["hpull"], abs: ["core"], core: ["abs"], ere: ["core"], quad: ["squat"], squat: ["lunge"], lunge: ["squat"], hinge: ["glute", "ham"], glute: ["hinge"], tri: [], bi: [], calf: [] };
  function alts(id, o, skip = []) {
    const pat = EX[id]?.[0]; if (!pat) return []; const ok = i => i !== id && !skip.includes(i), L = [...new Set([...cands(pat, o), ...Object.keys(EX).filter(i => EX[i][0] === pat && EQ[o.eq].includes(EX[i][1]) && EX[i][2] <= o.lvl && !bad(i, o.sore || []))])].filter(ok);
    for (const p of NEAR[pat] || []) if (L.length < 3) L.push(...cands(p, o).filter(i => ok(i) && !L.includes(i)));
    return L.slice(0, 6);
  }
  /* 大动作的热身组：[写法, 次数]。w = 今天的正式重量，不知道就给大概比例；first = 是不是当天第一个动作 */
  const BAR = { backsquat: 20, benchpress: 20, deadlift: 0, bbrow: 20, hipthrust: 20 };
  function warmup(id, w, first) {
    const e = EX[id], b = BAR[id]; if (!e || e[3] !== "c" || !e[4] || id in EXTRA || (b == null && !first)) return [];
    if (!(w > 0)) return b == null ? [["约一半重量", 8]] : [[b ? "空杆" : "很轻的重量", 10], ["约一半重量", 5], ["约七成重量", 3]];
    const step = b == null ? 1 : 2.5, L = b ? [["空杆 20 kg", 10, 20]] : []; for (const [k, r] of b == null ? [[0.5, 8]] : [...(b ? [] : [[0.4, 8]]), [0.5, 5], [0.7, 3], ...(w >= 80 ? [[0.85, 1]] : [])]) { const v = rnd(w * k, step); if (v < w * 0.95 && v > (L.length ? L[L.length - 1][2] + 1 : 0)) L.push([kgs(v) + " kg", r, v]); }
    return L.filter(q => q[2] < w * 0.95).map(q => q.slice(0, 2));
  }
  const kgs = v => String(Math.round(v * 10) / 10);
  const rmax = (w, r) => r <= 1 ? w : w * (1 + r / 30);      // Epley，只用来看趋势
  return { F, RATE, energy, project, measured, menu, shopping, nut, POOL, MUS, EX, EQ, EQN, plan, volume, goalSets, week, deload, suggest, rmax, EXTRA, cands, alts, warmup, presc, clamp, rnd };
})();
