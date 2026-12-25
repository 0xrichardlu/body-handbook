/* 身体手册 · 其余页面 */
(() => {
  const H = window.HT, { $, $$, esc, store, today, addDays, diffDays, fmtD, M, RG, LV, AXM, TONE_TXT } = H;
  const R = window.REGIONS;
  const routes = {}, bind = {};
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);


  /* ---------- 化验与测量 ---------- */
  routes.labs = () => {
    const L = H.meas(), ks = window.METRICS.filter(m => m.kind !== "daily");
    const groups = [["身体测量", ks.filter(m => m.kind === "measure")], ["化验", ks.filter(m => m.kind === "lab")]];
    return `<h2 class="page-h">化验与测量</h2>
    <p class="lead">体检报告拿到后，把关键数字抄进来。不同医院的单位可能不同，请换算到这里写的单位。</p>
    <div class="tool"><h2>录入</h2><div class="form-grid">
      <label>日期<input type="date" id="ld" value="${today()}" max="${today()}"></label>
      <label class="wide">一次录多项：在对应的框里填数字，空着的不保存</label>
      ${ks.map(m => `<label>${esc(m.n)} <span class="meta">${esc(m.u)}</span><input type="number" step="any" data-lk="${m.k}"></label>`).join("")}
    </div><div class="row"><button class="primary" id="lsave">保存</button><span class="meta" id="lmsg"></span></div></div>
    ${groups.map(([t, arr]) => `<h2 class="section">${t}</h2><div class="mgrid">${arr.map(m => { const x = H.reading(m.k), n = L.filter(y => y.k === m.k).length; return `<a class="mcard t-${x?.tone || "none"}" href="#/trend/${m.k}"><span class="mc-n">${esc(m.n)}</span><b>${x ? esc(x.display) : "–"}</b><span class="mc-l">${x ? esc(x.label) + " · " + x.when : "未记录"}${n > 1 ? ` · ${n} 次` : ""}</span>${H.spark(m.k, 1460)}</a>`; }).join("")}</div>`).join("")}
    <h2 class="section">全部记录</h2>
    ${L.length ? `<div class="tablewrap"><table><tr><th>日期</th><th>项目</th><th>数值</th><th>判读</th><th></th></tr>${L.slice().sort((a, b) => a.date < b.date ? 1 : -1).map(y => { const t = window.toneOf(y.k, y.v, H.profile()); return `<tr><td>${y.date}</td><td>${esc(M[y.k]?.n)}</td><td>${esc(y.v)} ${esc(M[y.k]?.u)}</td><td>${t ? `<span class="pill t-${t.tone}">${esc(t.label)}</span>` : ""}</td><td><button class="small ghost" data-ldel="${y.id}">删除</button></td></tr>`; }).join("")}</table></div>` : `<div class="empty">还没有记录。</div>`}`;
  };
  bind.labs = () => {
    $("#lsave").onclick = () => {
      const d = $("#ld").value || today(), L = H.meas(); let n = 0;
      $$("[data-lk]").forEach(el => { if (el.value !== "") { L.push({ id: uid(), date: d, k: el.dataset.lk, v: +el.value }); n++; } });
      if (!n) { $("#lmsg").textContent = "没有填任何数字。"; return; }
      store.set("meas", L); H.render();
    };
    $$("[data-ldel]").forEach(b => b.onclick = () => { store.set("meas", H.meas().filter(y => y.id !== b.dataset.ldel)); H.render(); });
  };

  /* ---------- 检查 ---------- */
  routes.checks = () => {
    const all = H.allChecks(), p = H.profile();
    const order = { warn: 0, none: 1, ok: 2, good: 3 };
    all.sort((a, b) => order[a.tone] - order[b.tone] || (a.left ?? 0) - (b.left ?? 0));
    const skipped = window.CHECKS.filter(c => c.when && !c.when(p));
    return `<h2 class="page-h">检查与筛查</h2>
    <p class="lead">筛查的意义是在<b>还没有症状</b>的时候发现问题（H3：代偿期身体不会报警）。间隔按常见成人指南设定，会随年龄、性别自动调整，具体以医生建议为准。</p>
    ${!p.birth || !p.sex ? `<div class="callout">还没填出生年份和性别，部分筛查无法判断是否适用。<a href="#/data">去填写 →</a></div>` : ""}
    ${!all.some(x => x.last) ? "" : DV.tiles([{ l: "该再查了", v: all.filter(x => x.tone === "warn").length, tone: all.some(x => x.tone === "warn") ? "warn" : "" }, { l: "没填日期", v: all.filter(x => x.tone === "none").length }, { l: "30 天内到期", v: all.filter(x => x.tone === "ok").length }, { l: "有效期内", v: all.filter(x => x.tone === "good").length, tone: "good" }])}
    ${H.checkRows(all.map(x => x.c.id))}
    ${skipped.length ? `<p class="meta">按你的资料暂不适用：${skipped.map(c => esc(c.n)).join("、")}</p>` : ""}`;
  };

  /* ---------- 症状 ---------- */
  routes.symptoms = (a) => {
    const S = H.symptoms().slice().sort((x, y) => x.date < y.date ? 1 : -1);
    const pre = a[0] === "new" ? { region: a[1], red: a[2] ? decodeURIComponent(a[2]) : "" } : {};
    const r = pre.region ? RG[pre.region] : null;
    const pain = (window.PAINS || []).find(p => p.id === a[0]); if (pain) return painView(pain);
    const zones = [...new Set((window.PAINS || []).map(p => p.z))], opened = a[0] === "new" || S.some(s => !s.resolved);
    return `<h2 class="page-h">哪里不舒服</h2>
    <p class="lead">选一个最像的。先看要不要马上就医，再看常见原因和这几天怎么做。</p>
    <div class="callout red"><b>先排除急事</b>胸口被压住一样疼、喘不上气、突然半边没力气或说话不清、晕倒、大出血：现在就打急救电话。${SOS}</div>
    ${zones.map(z => `<h2 class="section">${z}</h2><div class="pn-grid">${window.PAINS.filter(p => p.z === z).map(p => `<a href="#/symptoms/${p.id}"><b>${esc(p.n)}</b><span>${esc(p.lead)}</span></a>`).join("")}</div>`).join("")}
    <details class="fx-opt pn-rec"${opened ? " open" : ""}><summary>记一笔，看医生时用得上</summary>
    ${pre.red ? `<div class="callout red"><b>⚑ 这是红旗症状</b>${esc(pre.red)}。请尽快就医或拨打急救电话，记录可以之后再补。</div>` : ""}
    <div class="tool"><h2>记一笔</h2><div class="form-grid">
      <label>日期<input type="date" id="sd" value="${today()}" max="${today()}"></label>
      <label>部位<select id="sr">${R.map(x => `<option value="${x.id}" ${x.id === pre.region ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <label>严重程度（0–10）<input type="number" id="ss" min="0" max="10" value="${pre.red ? 7 : 3}"></label>
      <label class="wide">描述<input id="sdesc" value="${esc(pre.red ? pre.red.split("（")[0] : "")}" placeholder="例如：右膝下楼梯时痛，第 3 天"></label>
      <div class="wide" id="sredbox">${redBox(r || R[0], pre.red)}</div>
    </div><div class="row"><button class="primary" id="ssave">保存</button></div></div>
    <h2 class="section">记录</h2>
    ${S.length ? `<div class="librows">${S.map(s => `<div class="librow ${s.resolved ? "dim" : ""} t-${s.red?.length || s.sev >= 7 ? "bad" : "warn"}"><b>${esc(s.desc)}</b> <span class="meta">${s.date} · <a href="#/r/${s.region}">${esc(RG[s.region]?.name)}</a> · 严重度 ${s.sev}${s.resolved ? " · 已解决 " + s.resolved : ""}</span>${s.red?.length ? `<p class="red-t">⚑ ${s.red.map(esc).join("；")}</p>` : ""}<div class="row">${s.resolved ? "" : `<button class="small" data-sres="${s.id}">标记已解决</button>`}<button class="small ghost" data-sdel="${s.id}">删除</button></div></div>`).join("")}</div>` : `<div class="empty">没有症状记录。</div>`}</details>`;
  };
  const SOS = "中国打 120，德国和欧盟其他国家打 112。";
  function painView(p) {
    const r = RG[p.region], on = p.sore && window.HTFIT?.sore().includes(p.sore), li = L => `<ul>${L.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    return `<div class="crumb"><a href="#/symptoms">哪里不舒服</a> / ${p.z}</div><h1 class="page-h">${esc(p.n)}</h1><p class="lead">${esc(p.lead)}</p>
      <div class="callout red pn-now"><b>有这些情况，马上就医</b>${li(p.now)}<p class="meta">急救电话：${SOS}</p></div>
      <div class="fit-two"><div class="tool"><h3>这几天怎么做</h3>${li(p.do)}${p.no.length ? `<h3>先别做</h3>${li(p.no)}` : ""}</div>
        <div class="tool"><h3>训练怎么调整</h3><p>${esc(p.train)}</p>${p.sore ? `<button type="button" data-sore="${p.sore}" aria-pressed="${on}">${on ? "好了，恢复原来的动作" : "训练计划先避开这里"}</button><p class="meta" id="pn-s" aria-live="polite">${on ? "计划已经避开会刺激这里的动作。" : ""}</p>` : ""}
          <h3>什么时候看医生</h3><p>${esc(p.doc)}</p></div></div>
      <h2 class="section">常见原因</h2><div class="tool tablewrap"><table class="pn-why"><tr><th>你的感觉</th><th>常见原因</th></tr>${p.why.map(([x, y]) => `<tr><td>${esc(x)}</td><td>${esc(y)}</td></tr>`).join("")}</table></div>
      <p class="meta">这里只列常见情况，不能代替医生的诊断。整理自：${p.src.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join("、")}。${r ? `想了解原理，看<a href="#/r/${p.region}">${esc(r.name)}</a>。` : ""}</p>`;
  }
  const redBox = (r, pick) => `<span class="meta">${esc(r.name)}的红旗（符合就勾上）：</span><div class="checklist">${r.red.map(x => `<label class="chk"><input type="checkbox" class="sred" value="${esc(x)}" ${x === pick ? "checked" : ""}> ${esc(x)}</label>`).join("")}</div>`;
  bind.symptoms = () => {
    const sb = $("[data-sore]"); if (sb) sb.onclick = () => { window.HTFIT.toggleSore(sb.dataset.sore); H.render(); };
    if (!$("#sr")) return;
    $("#sr").onchange = e => { $("#sredbox").innerHTML = redBox(RG[e.target.value]); };
    $("#ssave").onclick = () => {
      const desc = $("#sdesc").value.trim(); if (!desc) { $("#sdesc").focus(); return; }
      const S = H.symptoms(); S.push({ id: uid(), date: $("#sd").value || today(), region: $("#sr").value, sev: +$("#ss").value || 0, desc, red: $$(".sred:checked").map(x => x.value) });
      store.set("symptoms", S); location.hash = "#/symptoms";
    };
    $$("[data-sres]").forEach(b => b.onclick = () => { store.set("symptoms", H.symptoms().map(s => s.id === b.dataset.sres ? { ...s, resolved: today() } : s)); H.render(); });
    $$("[data-sdel]").forEach(b => b.onclick = () => { store.set("symptoms", H.symptoms().filter(s => s.id !== b.dataset.sdel)); H.render(); });
  };



  /* ---------- 原理 ---------- */
  routes.principles = () => {
    const lib = window.LIB || [];
    return `<h2 class="page-h">第一性原理</h2>
    <p class="lead">任何一条健康建议都应该能追溯到其中至少一条；追溯不到的，值得怀疑。</p>
    ${!window.LIB ? "" : DV.figure({ title: "每条原理支撑了多少部位和文章", body: DV.meters(window.AXIOMS.map(a => ({ label: `<span class="ax">${a.id}</span> ${esc(a.name)}`, plain: a.name, value: lib.filter(i => i.ax.includes(a.id)).length, tip: `${a.name}：${R.filter(r => r.ax.includes(a.id)).length} 个部位，${lib.filter(i => i.ax.includes(a.id)).length} 篇库文章` }))) })}
    ${window.AXIOMS.map(a => `<div class="tool axiom" id="${a.id}"><h2><span class="ax big">${a.id}</span> ${esc(a.name)}</h2>
      <p><b>${esc(a.core)}</b></p><p>${esc(a.detail)}</p>
      <h3>推论：所以要</h3><ul>${a.implies.map(x => `<li>${esc(x)}</li>`).join("")}</ul>
      ${(x => x ? `<p class="meta">来源：${esc(x)}</p>` : "")(window.LIB ? a.source : a.source.replace(/；?库内.*$/, ""))}
      <div class="chips">${R.filter(r => r.ax.includes(a.id)).map(r => `<a class="chip" href="#/r/${r.id}">${esc(r.name)}</a>`).join("")}</div>
      ${window.LIB ? `<p style="margin:10px 0 0"><a href="#/lib?ax=${a.id}">知识库里的 ${lib.filter(i => i.ax.includes(a.id)).length} 篇 →</a></p>` : ""}</div>`).join("")}`;
  };


  /* ---------- 数据与资料 ---------- */
  routes.data = () => {
    const p = H.profile(), keys = Object.keys(localStorage).filter(k => k.startsWith("ht:"));
    const size = keys.reduce((s, k) => s + localStorage.getItem(k).length, 0);
    return `<h2 class="page-h">资料与数据</h2>
    <div class="tool"><h2>基本资料</h2><p class="meta">用于判断筛查是否适用、选择参考范围（男女不同）和计算腰高比。只存在本机浏览器。</p>
      <div class="form-grid">
        <label>出生年份<input type="number" id="pb" value="${esc(p.birth || "")}" placeholder="1995"></label>
        <label>性别<select id="ps"><option value="">未填</option><option value="m" ${p.sex === "m" ? "selected" : ""}>男</option><option value="f" ${p.sex === "f" ? "selected" : ""}>女</option></select></label>
        <label>身高（cm）<input type="number" id="ph" value="${esc(p.height || "")}"></label>
        <label class="chk"><input type="checkbox" id="psm" ${p.smoker ? "checked" : ""}> 吸烟或曾经长期吸烟（≥ 20 包年）</label>
        <label class="chk"><input type="checkbox" id="pbr" ${p.boneRisk ? "checked" : ""}> 有骨质疏松风险因素（长期激素、低体重、骨折史）</label>
      </div><div class="row"><button class="primary" id="psave">保存</button><span class="meta" id="pmsg"></span></div></div>
    <div class="tool"><h2>备份</h2>
      <p>所有记录只保存在这台电脑的浏览器里，换浏览器或清除缓存会丢失。建议每月导出一次。当前 ${keys.length} 项，约 ${Math.round(size / 1024)} KB。</p>
      <div class="row"><button id="dexp">导出 JSON</button><label class="btnlink"><input type="file" id="dimp" accept=".json" hidden><span class="chip">导入 JSON…</span></label><span class="meta" id="dmsg"></span></div>
      <h3>导入每日 CSV</h3>
      <p class="meta">第一行是表头：date 加任意指标键（例如 <code>date,sleepH,steps,weight,rhr,hrv</code>），可以从手环 App 或「健康」导出后整理。已有的值会被覆盖。</p>
      <p class="meta">可用的键：${window.METRICS.filter(m => m.kind === "daily").map(m => `<code data-tip="${esc(m.n)}">${m.k}</code>`).join(" ")}</p>
      <div class="row"><label class="btnlink"><input type="file" id="dcsv" accept=".csv,text/csv" hidden><span class="chip">选择 CSV…</span></label></div>
    </div>
    <div class="tool"><h2>示例数据</h2><p>想先看看图表长什么样？可以生成 60 天的模拟数据。<b>会覆盖现有记录</b>，建议只在空白时使用。</p>
      <div class="row"><button id="ddemo">生成示例数据</button><button id="dclr" class="ghost">清空全部记录</button></div></div>`;
  };
  bind.data = () => {
    const msg = t => $("#dmsg").textContent = t;
    $("#psave").onclick = () => { store.set("profile", { birth: +$("#pb").value || null, sex: $("#ps").value || null, height: +$("#ph").value || null, smoker: $("#psm").checked, boneRisk: $("#pbr").checked }); $("#pmsg").textContent = "已保存"; };
    $("#dexp").onclick = () => {
      const o = {}; Object.keys(localStorage).filter(k => k.startsWith("ht:")).forEach(k => o[k] = JSON.parse(localStorage.getItem(k)));
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: "application/json" })); a.download = `body-manual-${today()}.json`; a.click();
    };
    $("#dimp").onchange = async e => {
      try { const o = JSON.parse(await e.target.files[0].text()); let n = 0; for (const [k, v] of Object.entries(o)) if (k.startsWith("ht:")) { localStorage.setItem(k, JSON.stringify(v)); n++; } msg(`导入了 ${n} 项`); }
      catch (err) { msg("导入失败：" + err.message); }
    };
    $("#dcsv").onchange = async e => {
      const lines = (await e.target.files[0].text()).trim().split(/\r?\n/), head = lines[0].split(",").map(x => x.trim());
      const di = head.indexOf("date"); if (di < 0) { msg("缺少 date 列"); return; }
      const D = H.days(); let n = 0;
      for (const l of lines.slice(1)) {
        const c = l.split(","), d = (c[di] || "").trim().slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
        head.forEach((h, i) => { if (i === di || !M[h] || M[h].kind !== "daily" || c[i] == null || c[i].trim() === "") return; const v = c[i].trim(); D[d] = D[d] || {}; D[d][h] = M[h].time ? v : M[h].bool ? v === "1" || v === "true" : +v; n++; });
      }
      store.set("days", D); msg(`导入了 ${n} 个数值`);
    };
    $("#ddemo").onclick = () => { demo(); msg("已生成 60 天示例数据"); };
    $("#dclr").onclick = () => { if (!confirm("确定清空所有记录？资料、习惯、实验都会删除。")) return; Object.keys(localStorage).filter(k => k.startsWith("ht:") && k !== "ht:theme").forEach(k => localStorage.removeItem(k)); msg("已清空"); };
  };
  function demo() {
    const D = {}, rnd = (a, b) => a + Math.random() * (b - a), pick = p => Math.random() < p;
    for (let i = 59; i >= 0; i--) {
      const d = addDays(today(), -i), late = pick(0.3), caf = pick(0.3), alc = pick(0.15) ? Math.round(rnd(1, 4)) : 0;
      const sleepH = +(rnd(6.4, 8.2) - (late ? 0.6 : 0) - (caf ? 0.4 : 0)).toFixed(2), q = Math.max(1, Math.min(5, Math.round(3.6 + (sleepH - 7) - (alc ? 1 : 0) - (caf ? 0.5 : 0) + rnd(-0.6, 0.6))));
      const str = pick(0.35) ? Math.round(rnd(35, 60)) : 0;
      D[d] = { sleepH, sleepQ: q, bedtime: late ? "00:" + String(Math.round(rnd(10, 55))).padStart(2, "0") : "23:" + String(Math.round(rnd(0, 40))).padStart(2, "0"),
        steps: Math.round(rnd(3500, 12000)), zone2: pick(0.4) ? Math.round(rnd(20, 45)) : 0, strength: str, protein: Math.round(rnd(2, 6)), veg: Math.round(rnd(2, 7)), water: +rnd(1, 2.5).toFixed(1),
        upf: Math.round(rnd(0, 3)), alcohol: alc, caffLate: caf, outdoor: Math.round(rnd(10, 90)), mood: Math.max(1, Math.min(5, Math.round(q * 0.5 + rnd(1, 2.5)))),
        stress: Math.round(rnd(1, 5)), energy: Math.max(1, Math.min(5, Math.round(q * 0.6 + rnd(0.5, 2)))), weight: +(72 - i * 0.02 + rnd(-0.5, 0.5)).toFixed(1),
        rhr: Math.round(60 + (alc ? 5 : 0) + rnd(-3, 3)), hrv: Math.round(55 - (alc ? 12 : 0) + rnd(-8, 8)), bowel: Math.round(rnd(3, 5)) };
      if (pick(0.2)) Object.assign(D[d], { sbp: Math.round(rnd(112, 132)), dbp: Math.round(rnd(70, 85)) });
    }
    store.set("days", D);
    if (!store.get("meas", []).length) store.set("meas", [["waist", 84], ["bodyfat", 21], ["glu", 5.3], ["hba1c", 5.4], ["ldl", 3.2], ["hdl", 1.3], ["tg", 1.4], ["alt", 28], ["ua", 440], ["vitd", 18], ["ferritin", 80], ["hb", 148], ["tsh", 2.1], ["egfr", 102], ["crp", 1.2]].map(([k, v]) => ({ id: uid(), date: addDays(today(), -200), k, v })));
  }

  window.HTX = { routes, bind };
})();
