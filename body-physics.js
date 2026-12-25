/* 人体物理层（body3d.js 调用）
   1) 肌肉-肌腱力学：每块肌肉沿长轴切成 12 段，每帧求各段质心的真实位置 → 当前路径长度。
      肌腱近似刚性，长度变化几乎都由肌腹承担；肌腹按体积守恒变粗 / 变细（半径 ∝ 1/√长度），并沿路径滑动；再叠加弹簧-阻尼的惯性晃动。
   2) 全身逆动力学：体段质量用 de Leva / Dempster 系数，由动作的加速度求地面（或单杠）反力，再求每个关节的力矩。
   3) 静态优化：力臂 = 肌肉长度对关节角的导数（肌腱位移法），最大力 = 生理横截面积 × 35 N/cm²，
      求「激活平方和最小」且满足关节力矩的一组激活。红色深浅、鼓起幅度都来自它，而不是手写的数值。
   模型是示意性的：没有考虑韧带被动力、拮抗肌主动共收缩和个体差异。 */
(function () {
  "use strict";
  const NB = 12, G = 9.81, NP = 32;
  const NODEF = /intercostal|orbicularis|sphincter|interossei|lumbrical|platysma|levatores|rotator|interspinal|intertransvers|multifidus (colli|thoracis)|aponeurosis|linea alba|tract|pharyng|frontal|occipital|nasal|procerus|diaphragm|tendinous arch/;
  function eig3(c) {      // 对称 3×3 的特征值（升序）和特征向量，Jacobi 迭代
    const a = c.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let s = 0; s < 24; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), co = 1 / Math.sqrt(t * t + 1), si = t * co;
      for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = co * x - si * y; a[k][q] = si * x + co * y; }
      for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = co * x - si * y; a[q][k] = si * x + co * y; }
      for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = co * x - si * y; v[k][q] = si * x + co * y; }
    }
    return [0, 1, 2].map(i => [a[i][i], [v[0][i], v[1][i], v[2][i]]]).sort((x, y) => x[0] - y[0]);
  }

  /* ---------- 建立肌肉模型 ---------- */
  function create(T, M, geo, partRange, nBones, o = {}) {
    const P = geo.attributes.position.array, si = geo.userData.si0 || geo.attributes.skinIndex.array, sw = geo.userData.sw0 || geo.attributes.skinWeight.array, td = geo.attributes.tendA.array, ix = geo.index.array;
    const nv = P.length / 3, muA = new Float32Array(nv * 3).fill(-1), vol = new Float64Array(M.parts.length), pid = geo.userData.pid;
    for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      vol[pid[ix[i]]] += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; }
    const mus = [];
    for (const [k, [L, o, n]] of Object.entries(partRange)) {
      if (L !== "muscle" || n < 8) continue;
      const part = M.parts[k], row = mus.length, c = [0, 0, 0];
      for (let v = o; v < o + n; v++) for (let d = 0; d < 3; d++) c[d] += P[v * 3 + d] / n;
      const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let v = o; v < o + n; v++) for (let d = 0; d < 3; d++) for (let e = 0; e < 3; e++) C[d][e] += (P[v * 3 + d] - c[d]) * (P[v * 3 + e] - c[e]) / n;
      const E = eig3(C), ax = E[2][1], elong = Math.sqrt(E[2][0] / Math.max(E[1][0], 1e-12)), thick = 2 * Math.sqrt(Math.max(E[0][0], 1e-9));
      let lo = 1e9, hi = -1e9; const pr = new Float32Array(n);
      for (let v = 0; v < n; v++) { const q = (P[(o + v) * 3] - c[0]) * ax[0] + (P[(o + v) * 3 + 1] - c[1]) * ax[1] + (P[(o + v) * 3 + 2] - c[2]) * ax[2]; pr[v] = q; if (q < lo) lo = q; if (q > hi) hi = q; }
      const bins = Array.from({ length: NB }, () => ({ n: 0, m: new Map(), t: 0, c: [0, 0, 0] }));
      for (let v = 0; v < n; v++) {
        const u = (pr[v] - lo) / (hi - lo || 1), b = bins[Math.max(0, Math.min(NB - 1, Math.floor(u * NB)))], g = o + v; b.n++; b.t += td[g] / 255;
        for (let d = 0; d < 3; d++) b.c[d] += P[g * 3 + d];
        for (let j = 0; j < 4; j++) { const w = sw[g * 4 + j] / 255; if (!w) continue; const bi = si[g * 4 + j]; let e = b.m.get(bi); if (!e) b.m.set(bi, e = [0, 0, 0, 0]);
          e[0] += w * P[g * 3]; e[1] += w * P[g * 3 + 1]; e[2] += w * P[g * 3 + 2]; e[3] += w; }
      }
      const ok = !NODEF.test(part.n) && bins.every(b => b.n > 0);
      const B = ok ? bins.map(b => ({ bn: Uint8Array.from(b.m.keys()), v: Float64Array.from([...b.m.values()].flatMap(e => e.map(x => x / b.n))), c: b.c.map(x => x / b.n), t: b.t / b.n })) : null;
      const m = { k: +k, row, part, g: part.g, ok, B, vol: Math.abs(vol[k]), side: /\bleft\b/.test(part.n) ? "L" : /\bright\b/.test(part.n) ? "R" : "", act: 0, ax: [0, 0, 0], ve: [0, 0, 0], pm: null, pv: null, slide: Math.min(1, Math.max(0, (elong - 1.6) / 1.4)) };
      if (ok) {
        m.l0 = []; m.L0 = 0; m.kc = []; let kl = 0;
        for (let i = 0; i < NB - 1; i++) { const d = Math.hypot(...[0, 1, 2].map(q => B[i + 1].c[q] - B[i].c[q])); m.l0.push(d); m.L0 += d; const kk = Math.max(0.03, 1 - (B[i].t + B[i + 1].t) / 2); m.kc.push(kk); kl += kk * d; }
        m.kl = kl; m.belly = Math.max(kl, 0.15 * m.L0);
        // 生理横截面积：体积 / 纤维长度。羽状肌的纤维比肌腹短得多
        const pen = /soleus/.test(part.n) ? 0.16 : /iliocostalis|longissimus|spinalis|quadratus lumborum|deltoid|latissimus/.test(part.n) ? 0.25 : /trapezius|serratus/.test(part.n) ? 0.6 : /gastrocnemius|vastus|rectus femoris/.test(part.n) ? 0.3 : /gluteus|tibialis|semimembranosus|biceps femoris/.test(part.n) ? 0.42 : /subscapularis|infraspinatus|supraspinatus|flexor|extensor|fibularis/.test(part.n) ? 0.35 : 0.7;
        m.F0 = 600000 * m.vol / Math.max(0.02, m.belly * pen); if (/obturator externus/.test(part.n)) m.F0 *= 4.54 * 60 / 154; m.bones = [...new Set(B.flatMap(b => [...b.bn]))];      // 闭孔外肌 4.54 cm²（Parvaresh 等 2019，10 具标本），网格体积估得偏小
      }
      for (let v = 0; v < n; v++) {
        const g = (o + v) * 3, u = Math.min(1, Math.max(0, ((pr[v] - lo) / (hi - lo || 1) * NB - 0.5) / (NB - 1))); let r = 0;
        if (ok) { const f = u * (NB - 1), i = Math.min(NB - 2, Math.floor(f)), w = f - i, a = B[i].c, b = B[i + 1].c;
          r = Math.min(Math.hypot(...[0, 1, 2].map(d => P[g + d] - a[d] - (b[d] - a[d]) * w)), thick, 0.045) * (1 - td[o + v] / 255) * Math.min(1, 6 * u, 6 * (1 - u)); }
        muA[g] = row; muA[g + 1] = u; muA[g + 2] = r;
      }
      if (ok && /^(left|right) serratus anterior$/.test(part.n)) {      // 前锯肌是扇形薄片，主轴（竖直）不是纤维方向：分上、中、下三束，起点取肋骨侧（最靠前）、止点取肩胛骨内侧缘（最靠后）
        const V = []; let y0 = 9, y1 = -9; for (let v = o; v < o + n; v++) { const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; V.push(p); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
        const avg = l => [0, 1, 2].map(d => l.reduce((q, p) => q + p[d], 0) / l.length), pick = (f0, f1, dir) => { const l = V.filter(p => p[1] >= y0 + f0 * (y1 - y0) && p[1] <= y0 + f1 * (y1 - y0)).sort((p, q) => dir * (p[2] - q[2])); return avg(l.slice(0, Math.max(3, Math.round(l.length * 0.06)))); };
        m.lines = [[0.7, 1, 0.2], [0.35, 0.75, 0.35], [0, 0.45, 0.45]].map(([f0, f1, w]) => ({ o: pick(f0, f1, -1), i: pick(Math.max(0.35, f0), Math.max(0.6, f1), 1), w }));
      }
      mus.push(m);
    }
    // 路径延长：小腿三头肌接跟腱到跟骨；股四头肌经髌骨、髌韧带到胫骨粗隆（肌腹网格本身没画到止点）
    const J = M.joints, bi = n => M.bones.findIndex(b => b.n === n), pt = (b, c) => ({ bn: [bi(b)], c });
    for (const m of mus) if (m.ok && m.side) {
      const s = m.side; let ex = null;
      if (/gastrocnemius|soleus/.test(m.part.n)) { const t = mus.find(x => x.ok && x.side === s && /calcaneal tendon/.test(x.part.n)); if (t) { const B = t.B[0].c[1] < t.B[NB - 1].c[1] ? t.B[0].c : t.B[NB - 1].c; ex = [pt("foot" + s, B)]; } }
      if (/vastus|rectus femoris/.test(m.part.n) && bi("pat" + s) >= 0) ex = [pt("pat" + s, J["patc" + s]), pt("shin" + s, [J["patc" + s][0], J["knee" + s][1] - 0.055, J["knee" + s][2] + 0.032])];
      if (ex) { m.ext = ex; m.exEnd = m.B[0].c[1] < m.B[NB - 1].c[1] ? 0 : NB - 1; m.bones = [...new Set([...m.bones, ...ex.map(e => e.bn[0])])]; }
    }
    // 斜方肌：网格没连到肩胛骨 / 锁骨外端。按解剖止点补成直线：上束 → 锁骨外 1/3，中束 → 肩峰，下束 → 肩胛冈内侧
    for (const m of mus) if (m.ok && m.side && /part of trapezius/.test(m.part.n)) {
      const cl = bi("clav" + m.side), w = m.B.map(b => { let q = 0; b.bn.forEach((x, j) => { if (x === cl) q = b.v[j * 4 + 3]; }); return q; }), O = m.B[w.indexOf(Math.min(...w))], S = J["shoulder" + m.side], k = m.side === "L" ? 1 : -1; let t = 0; O.bn.forEach((x, j) => { if (O.v[j * 4 + 3] > O.v[t * 4 + 3]) t = j; });
      const off = /descending/.test(m.part.n) ? [-0.02, 0.045, -0.01] : /transverse/.test(m.part.n) ? [-0.01, 0.04, -0.03] : [-0.075, 0.02, -0.07];
      m.bow = [{ b: O.bn[t], c: [k * Math.min(0.02, Math.abs(O.c[0])), O.c[1], O.c[2]] }, { b: cl, c: [S[0] + k * off[0], S[1] + off[1], S[2] + off[2]] }]; }
    for (const m of mus) if (m.ok && m.side && /biceps brachii|(^| )brachialis|brachioradialis|biceps femoris|semitendinosus|semimembranosus|levator scapulae|rhomboid|serratus anterior|pectoralis minor/.test(m.part.n)) {
      const far = /trapezius|levator|rhomboid|serratus|pectoralis/.test(m.part.n) ? /^clav/ : /femoris|semi/.test(m.part.n) ? /^shin/ : /^(forearm|radius)/, dist = m.B.map(b => { let w = 0; b.bn.forEach((q, j) => { if (far.test(M.bones[q].n)) w += b.v[j * 4 + 3]; }); return w; });
      const dom = b => { let k = 0; b.bn.forEach((q, j) => { if (b.v[j * 4 + 3] > b.v[k * 4 + 3]) k = j; }); return b.bn[k]; };
      const keep = m.B.map((b, i) => ({ b: dom(b), c: b.c, w: dist[i] })).filter(q => q.w < 0.08 || q.w > 0.75); if (/biceps brachii|brachialis/.test(m.part.n) && !keep.some(q => q.w > 0.75)) {      // 网格没画到止点：补上桡骨粗隆 / 尺骨粗隆（肘下约 4.5 cm、骨面前方）
        const E = J["elbow" + m.side], Wr = J["wrist" + m.side], L = Math.hypot(...E.map((x, d) => Wr[d] - x)), pt = { b: bi("forearm" + m.side), c: E.map((x, d) => x + (Wr[d] - x) / L * (/biceps/.test(m.part.n) ? 0.045 : 0.03) + (d === 2 && /biceps/.test(m.part.n) ? 0.012 : 0)), w: 1 };
        if (m.B[0].c[1] < m.B[NB - 1].c[1]) keep.unshift(pt); else keep.push(pt); }
      if (keep.some(q => q.w < 0.08) && keep.some(q => q.w > 0.75)) m.bow = keep; }
    // 有实测曲线的肌肉：长度和力臂改用标准肌骨模型（body-mech.js），不再从网格估算
    const dist = (a, b) => Math.hypot(...J[a].map((x, d) => J[b][d] - x)), sLeg = (dist("hipL", "kneeL") + dist("kneeL", "ankleL")) / 0.808, sArm = (dist("shoulderL", "elbowL") + dist("elbowL", "wristL")) / 0.545, sTr = dist("root", "neck") / 0.6;
    const units = []; for (const s of "LR") {
      const w = s === "L" ? "left " : "right ", R_ = s === "R", D3 = [0, 1, 2].map(d => J["elbow" + s][d] - J["shoulder" + s][d]), l = Math.hypot(...D3), u = D3.map(x => x / l), z = [R_ ? 0.042 : -0.042, -0.999, 0.021], c = cross(z, u), k = 1 / (1 + z[0] * u[0] + z[1] * u[1] + z[2] * u[2]), co = 1 / k - 1;
      const Rb = [co + c[0] * c[0] * k, c[0] * c[1] * k - c[2], c[0] * c[2] * k + c[1], c[1] * c[0] * k + c[2], co + c[1] * c[1] * k, c[1] * c[2] * k - c[0], c[2] * c[0] * k - c[1], c[2] * c[1] * k + c[0], co + c[2] * c[2] * k];
      const f = [0, 1, 2].map(d => J["wrist" + s][d] - J["elbow" + s][d]), e0 = Math.atan2(f[2], -f[1]) - Math.atan2(D3[2], -D3[1]);
      const geo = { R: R_, Rb, e0, b: Object.fromEntries([["pelvis", "pelvis"], ["tr", "spine2"], ["chest", "chest"], ["ua", "upperarm" + s], ["fa", "forearm" + s], ["rad", "radius" + s], ["th", "thigh" + s], ["sh", "shin" + s], ["ft", "foot" + s]].map(([a, b]) => [a, bi(b)])) };
      for (const q of window.BODYMECH) { const m = mus.find(x => x.part.n === w + q.n); if (!m || (!m.B && q.id !== "tfl")) continue;
        const joints = q.k === "trunk" ? ["spine", "spine2"] : q.k === "arm" ? [...(q.ex ? ["upperarm" + s] : []), ...(q.ex2 ? ["forearm" + s] : [])] : [...(q.dof.some(d => d < 3) ? ["thigh" + s] : []), ...(q.dof.includes(3) ? ["shin" + s] : []), ...(q.dof.includes(4) ? ["foot" + s] : [])];
        const un = { q, m, s, geo, joints, sc: q.k === "leg" ? sLeg : q.k === "arm" ? sArm : sTr, F: q.F * (o.str || 1) }; units.push(un); if (q.id !== "tfl") (m.units || (m.units = [])).push(un); }
    }
    for (const m of mus) { if (m.units) { m.F0 = m.units.reduce((a, u) => a + u.F, 0); } if (/multifidus/.test(m.part.n)) m.still = true; }
    const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], id = M.bones.map(() => I4), q = new Float64Array(NB * 3);
    for (const m of mus) if (m.ok) m.S0 = span(m, id, q);
    geo.setAttribute("muA", new T.BufferAttribute(muA, 3));
    const W = NB + 1, data = new Float32Array(W * mus.length * 4), tex = new T.DataTexture(data, W, mus.length, T.RGBAFormat, T.FloatType);
    tex.minFilter = tex.magFilter = T.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    return { mus, units, data, tex, size: new T.Vector2(1 / W, 1 / mus.length), bm: Array.from({ length: nBones }, () => new Float64Array(16)), dyn: {} };
  }
  const GLSL_ATTR = `attribute vec3 muA; uniform sampler2D muT; uniform vec2 muS;`;
  const GLSL_ACT = `a_ = texture2D(muT, vec2(${NB}.5 * muS.x, (muA.x + 0.5) * muS.y)).x;`;
  const GLSL_DEF = `
    { float my_ = (muA.x + 0.5) * muS.y, mf_ = clamp(muA.y, 0.0, 1.0) * ${NB - 1}.0, mi_ = min(floor(mf_), ${NB - 2}.0);
      vec4 md_ = mix(texture2D(muT, vec2((mi_ + 0.5) * muS.x, my_)), texture2D(muT, vec2((mi_ + 1.5) * muS.x, my_)), mf_ - mi_);
      transformed += md_.xyz + normalize(objectNormal) * muA.z * md_.w; }`;

  const tmpS = new Float64Array(NB * 3), pts = new Float64Array(NB * 3), cum = new Float64Array(NB), tgt = new Float64Array(NB), seg = new Float64Array(NB);
  function path(m, bm, out) {
    for (let i = 0; i < NB; i++) { const { bn, v } = m.B[i]; let X = 0, Y = 0, Z = 0;
      for (let j = 0; j < bn.length; j++) { const e = bm[bn[j]], x = v[j * 4], y = v[j * 4 + 1], z = v[j * 4 + 2], w = v[j * 4 + 3];
        X += e[0] * x + e[4] * y + e[8] * z + e[12] * w; Y += e[1] * x + e[5] * y + e[9] * z + e[13] * w; Z += e[2] * x + e[6] * y + e[10] * z + e[14] * w; }
      out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z; }
    let L = 0; for (let i = 1; i < NB; i++) L += Math.hypot(out[i * 3] - out[i * 3 - 3], out[i * 3 + 1] - out[i * 3 - 2], out[i * 3 + 2] - out[i * 3 - 1]);
    return L;
  }
  /* 关节角 → 肌肉-肌腱全长。左侧镜像成右侧再查曲线；超出曲线范围的部分按边界斜率外推 */
  /* 膝只用到 120°（2.09）：拟合多项式在 120-150° 边缘失真（股外侧肌力臂翻成反向 6 cm、腓肠肌内侧头 9 cm），超过后力臂保持 120° 的值 */
  const LEGR = [[-0.52, 2.35], [-0.78, 0.52], [-0.7, 0.7], [-0.05, 2.09], [-0.87, 0.52]], TRR = [[-1.3, 0.7], [-0.44, 0.44], [-0.7, 0.7]], ELR = [[-0.08, 2.61], [-1.57, 1.57]];
  const rel = (a, b) => { const r = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a[i * 4] * b[j * 4] + a[i * 4 + 1] * b[j * 4 + 1] + a[i * 4 + 2] * b[j * 4 + 2]); return r; };      // aᵀb，行优先
  const toP = (r, R_) => { const k = R_ ? -1 : 1, M = [[r[8], r[7], k * r[6]], [r[5], r[4], k * r[3]], [k * r[2], k * r[1], r[0]]]; return M; };      // 本站坐标 → 解剖坐标（x 前、y 上、z 外）
  const eul = Q => [Math.atan2(-Q[0][1], Q[1][1]), Math.asin(Math.max(-1, Math.min(1, Q[2][1]))), Math.atan2(-Q[2][0], Q[2][2])];
  function angles(u, bm) {
    const key = u.q.k + u.s, C = bm.ac || (bm.ac = {}); if (C[key]) return C[key]; const g = u.geo, b = g.b; let r;
    if (u.q.k === "trunk") r = { a: eul(toP(rel(bm[b.pelvis], bm[b.tr]), g.R)), lim: TRR };
    else if (u.q.k === "leg") { const h = eul(toP(rel(bm[b.pelvis], bm[b.th]), g.R)), k = rel(bm[b.th], bm[b.sh]), f = rel(bm[b.sh], bm[b.ft]); r = { a: [...h, Math.atan2(k[7], k[4]), -Math.atan2(f[7], f[4])], lim: LEGR }; }
    else { const t = rel(bm[b.chest], bm[b.ua]), T = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) T.push(t[i * 3] * g.Rb[j] + t[i * 3 + 1] * g.Rb[3 + j] + t[i * 3 + 2] * g.Rb[6 + j]);
      const Q = toP(T, g.R), e = rel(bm[b.ua], bm[b.fa]), p = rel(bm[b.fa], bm[b.rad]); r = { a: [Q[0][0], Q[1][0], Q[2][0], Q[0][1], Q[1][1], Q[2][1]], e: [-Math.atan2(e[7], e[4]) + g.e0, Math.acos(Math.max(-1, Math.min(1, (p[0] + p[4] + p[8] - 1) / 2))) - Math.PI / 2] }; }
    r.pw = {}; return C[key] = r;
  }
  function polyL(ex, c, x, lim, cache, key) {
    let B = cache[key]; if (!B) { const n = x.length, cl = lim ? x.map((v, d) => Math.max(lim[d][0], Math.min(lim[d][1], v))) : x, mono = v => ex.map(e => { let p = 1; for (let d = 0; d < n; d++) for (let k = 0; k < e[d]; k++) p *= v[d]; return p; });
      B = mono(cl); if (lim) for (let d = 0; d < n; d++) if (x[d] !== cl[d]) { const v = cl.slice(), h = x[d] > cl[d] ? -0.01 : 0.01; v[d] += h; const M = mono(v), k = (x[d] - cl[d]) / -h, B0 = mono(cl); B = B.map((q, i) => q + (B0[i] - M[i]) * k); } cache[key] = B; }
    let L = 0; for (let i = 0; i < c.length; i++) L += c[i] * B[i]; return L;
  }
  /* 深屈髋修正：通用模型的伸髋肌在深屈时会穿过骨盆，力臂假性变小。Catelli 等 2018（deep squat 模型，加了包裹面）：
     臀大肌的伸髋力臂在屈髋 20° 以后不再下降，腘绳肌、大收肌从约 85° 起保持平台。这里只改屈伸方向，外展 / 旋转力臂不动。
     只用于力臂；纤维长度仍按原曲线算，因为肌腱松弛长度是按原路径标定的，一起改会让被动张力虚高 */
  const HOLD = q => /^glmax/.test(q.id) ? 20 : /^(bflh|semimem|semiten|addmag)/.test(q.id) ? 85 : 0;
  function deepHip(q, f) {
    if (q.hold === undefined) { const h = HOLD(q) * Math.PI / 180; q.hold = h; if (h) { const at = x => polyL(q.ex, q.c, q.dof.map(d => d ? 0 : x), q.dof.map(d => LEGR[d]), {}, "h"), L0 = at(h), k = (at(h + 0.01) - at(h - 0.01)) / 0.02; q.tab = []; let c = 0, p = L0; for (let i = 0; i <= 100; i++) { const x = h + i * 0.022, L = at(x); if (i) c += Math.max(0, k * 0.022 - (L - p)); p = L; q.tab.push(c); } } }
    if (!q.hold || f <= q.hold) return 0; const x = Math.min(99.999, (f - q.hold) / 0.022), i = Math.floor(x); return q.tab[i] + (q.tab[i + 1] - q.tab[i]) * (x - i);
  }
  /* 肘部力臂修正：标准模型的三头肌力臂在深屈时掉得太快（90° 1.6 cm、120° 1.0 cm、130° 0.75 cm），肱二头肌峰值只有 4.1 cm。
     Murray 等 2002（J Biomech 35:19，图 5，10 具标本）实测均值：三头肌 30-60° 约 2.2、90° 约 1.95、120° 约 1.7 cm；肱二头肌峰值约 4.7 cm（4.2-5.4）。
     三头肌抬到实测均值，肱二头肌乘 1.15；同样只改力臂，不改纤维长度 */
  const TRIR = [[0, 0.021], [30, 0.022], [60, 0.0215], [90, 0.0195], [120, 0.017], [155, 0.014]];
  function elbowFix(u, bm) {
    const q = u.q, e = angles(u, bm).e, at = x => polyL(q.ex2, q.c2, [x, 0], null, {}, "e"); if (/^BIC/.test(q.id)) return 0.15 * (polyL(q.ex2, q.c2, e, ELR, {}, "e") - polyL(q.ex2, q.c2, [0, e[1]], ELR, {}, "e"));
    if (!q.etab) { q.etab = [0]; let k = 0; for (let i = 0; i < 160; i++) { const d = i + 0.5; while (k < TRIR.length - 2 && d > TRIR[k + 1][0]) k++; const [a, ra] = TRIR[k], [b, rb] = TRIR[k + 1], r = ra + (rb - ra) * (d - a) / (b - a), h = Math.PI / 180, m = (at((i + 1) * h) - at(i * h)) / h; q.etab.push(q.etab[i] + Math.max(0, r - m) * h); } }
    const x = Math.max(0, Math.min(159.99, e[0] * 180 / Math.PI)), i = Math.floor(x); return q.etab[i] + (q.etab[i + 1] - q.etab[i]) * (x - i);
  }
  const wrapLen = (u, bm) => u.q.k === "leg" && u.q.hold !== 0 ? deepHip(u.q, angles(u, bm).a[0]) * u.sc : u.q.ex2 && /^(TRI|BIC)/.test(u.q.id) ? elbowFix(u, bm) * u.sc : 0;
  function unitLen(u, bm) {
    const A = angles(u, bm), q = u.q; if (q.k === "leg") return polyL(q.ex, q.c, q.dof.map(d => A.a[d]), q.dof.map(d => LEGR[d]), A.pw, q.dof.join() + q.ex.length); if (q.k === "trunk") return polyL(q.ex, q.c, A.a, TRR, A.pw, "t");
    return (q.ex ? polyL(q.ex, q.c, A.a, null, A.pw, "s") : 0) + (q.ex2 ? polyL(q.ex2, q.c2, A.e, ELR, A.pw, "e") : 0);
  }
  /* 伸髋肌的被动张力按人体实测放软：Chen & Franklin 2025（J Biomech 183:112621，图 2）汇总的健康青年数据，膝伸直、屈髋 80-100° 时约 0.25-0.4 N·m/(kg·m)，70 kg 的人约 30-50 N·m；
     原参数算出 97-117 N·m，直腿俯身、举腿时缝匠肌和股直肌会被迫拉满去对抗。这里加宽被动曲线的应变范围。
     比目鱼肌同理（同文图 4）：屈膝、踝背屈约 40° 时实测约 0.15-0.2 N·m/(kg·m)，即 18-25 N·m，原参数为 38 N·m */
  const SOFT = q => q.soft ?? (q.soft = /^(bflh|semimem|semiten)$/.test(q.id) ? 0.45 : /^(glmax|addmag|glmed3|piri)/.test(q.id) ? 0.35 : q.id === "soleus" ? 0.3 : 0);
  /* Hill 型肌肉：主动力随纤维长度、收缩速度变化，拉长时有被动张力，肌腱受力时伸长 */
  const fLen = x => Math.exp(-((x - 1) ** 2) / 0.45), fPas = (q, x) => { const [a, b0] = q.e || [0, 0.7], b = b0 + SOFT(q), u = (x - 1 - a) / (b - a); return u > 0 ? Math.min(1.5, (Math.exp(3 * u) - 1) / (Math.E ** 3 - 1)) : 0; };
  function fibre(q, L, a) {      // 二分求纤维长度：纤维力（主动 + 被动）= 肌腱力（应变 4.9% 时达到最大肌力）
    const c = Math.cos(q.pen); let lo = 0.3, hi = 1.9; for (let k = 0; k < 14; k++) { const x = (lo + hi) / 2, e = (L - x * q.lo * c) / q.lt - 1, ft = e > 0 ? (e / 0.049) ** 2 : 0; if ((a * fLen(x) + fPas(q, x)) * c > ft) hi = x; else lo = x; } return (lo + hi) / 2;
  }
  const fVel = v => v < 0 ? Math.max(0, (1 + v) / (1 - v / 0.25)) : (1 + 1.4 * v / 0.08) / (1 + v / 0.08);      // v：每秒缩短多少个最大速度（10 倍纤维长/秒）；离心可到等长的 1.4 倍
  function span(m, bm, out) {
    if (m.units) { let L = 0, w = 0; for (const u of m.units) { L += unitLen(u, bm) * u.sc * u.F; w += u.F; } return L / w; }
    if (m.bow) {      // 肘屈肌、腘绳肌：跨关节那一段是绷直的肌腱，从肌腹末端直接拉到止点（蒙皮插值会把它压到关节轴上，力臂偏小）
      let L = 0, px, py, pz; for (let k = 0; k < m.bow.length; k++) { const { b, c } = m.bow[k], e = bm[b], x = e[0] * c[0] + e[4] * c[1] + e[8] * c[2] + e[12], y = e[1] * c[0] + e[5] * c[1] + e[9] * c[2] + e[13], z = e[2] * c[0] + e[6] * c[1] + e[10] * c[2] + e[14];
        if (k) L += Math.hypot(x - px, y - py, z - pz); px = x; py = y; pz = z; } return L; }      // 起点到止点的全长（含延长段），用于力臂和力-长度关系
    let L = path(m, bm, out); if (!m.ext) return L; let p = [out[m.exEnd * 3], out[m.exEnd * 3 + 1], out[m.exEnd * 3 + 2]];
    for (const e of m.ext) { const b = bm[e.bn[0]], c = e.c, r = [b[0] * c[0] + b[4] * c[1] + b[8] * c[2] + b[12], b[1] * c[0] + b[5] * c[1] + b[9] * c[2] + b[13], b[2] * c[0] + b[6] * c[1] + b[10] * c[2] + b[14]]; L += Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]); p = r; }
    return L;
  }
  const lenS = (m, S) => Math.min(1.6, Math.max(0.5, 1 + (S - m.S0) / m.belly));
  const lenRatio = (m, L) => Math.min(1.6, Math.max(0.5, 1 + (L - m.L0) / m.belly));      // 肌腹长度比：肌腱不变形

  /* ---------- 每帧：长度 → 变形 ---------- */
  function update(ph, dt, gain) {
    const { mus, data, bm } = ph, W = NB + 1; bm.ac = null;
    for (const m of mus) {
      const r0 = m.row * W * 4, act = Math.min(1, m.act);
      data[r0 + NB * 4] = Math.min(1, act * gain); if (!m.ok) continue;
      const L = path(m, bm, pts), ratio = m.units ? lenS(m, span(m, bm, tmpS) - 0.049 * m.units[0].q.lt * m.units[0].sc * Math.sqrt(act)) : m.ext || m.bow ? lenS(m, span(m, bm, pts)) : lenRatio(m, L); if (dt > 0) { m.rate = (m.rate || 0) * 0.85 + 0.15 * (ratio - (m.ratio ?? ratio)) / dt; } m.ratio = ratio; if (m.still) continue;
      cum[0] = tgt[0] = 0; const dB = (ratio - 1) * m.belly; let sum = 0, tw = 0;      // 肌腹按算出的比例缩短 / 拉长，肌腱段补足剩余的路径
      for (let i = 0; i < NB - 1; i++) { cum[i + 1] = cum[i] + Math.hypot(pts[i * 3 + 3] - pts[i * 3], pts[i * 3 + 4] - pts[i * 3 + 1], pts[i * 3 + 5] - pts[i * 3 + 2]); seg[i] = Math.max(0.3 * m.l0[i], m.l0[i] * (1 + dB * m.kc[i] / m.kl)); sum += seg[i]; tw += (1.03 - m.kc[i]) * m.l0[i]; }
      for (let i = 0; i < NB - 1; i++) { seg[i] = Math.max(0.25 * m.l0[i], seg[i] + (L - sum) * (1.03 - m.kc[i]) * m.l0[i] / tw); }
      let s2 = 0; for (let i = 0; i < NB - 1; i++) s2 += seg[i]; for (let i = 0; i < NB - 1; i++) tgt[i + 1] = tgt[i] + seg[i] * L / s2;
      // 惯性晃动：肌腹质心相对骨骼滞后，放松时软、收缩时硬
      const mid = (NB >> 1) * 3, now = [pts[mid], pts[mid + 1], pts[mid + 2]], w0 = 2 * Math.PI * (5 + 7 * act);
      if (dt > 0 && dt < 0.06 && m.pm && m.vol > 3e-5) {
        const v = now.map((x, d) => (x - m.pm[d]) / dt), acc = v.map((x, d) => m.pv ? Math.max(-40, Math.min(40, (x - m.pv[d]) / dt)) : 0); m.pv = v;
        for (let s = 0; s < 3; s++) for (let d = 0; d < 3; d++) { m.ve[d] += (-w0 * w0 * m.ax[d] - 2 * 0.28 * w0 * m.ve[d] - acc[d] * 0.8) * dt / 3; m.ax[d] += m.ve[d] * dt / 3; }
        const a = Math.hypot(...m.ax), lim = 0.008; if (a > lim) for (let d = 0; d < 3; d++) { m.ax[d] *= lim / a; m.ve[d] *= lim / a; }
      } else if (!(dt > 0)) { m.ax.fill(0); m.ve.fill(0); m.pv = null; }
      m.pm = now;
      for (let i = 0, j = 0; i < NB; i++) {
        while (j < NB - 2 && cum[j + 1] < tgt[i]) j++;
        const u = (tgt[i] - cum[j]) / (cum[j + 1] - cum[j] || 1), pf = 4 * (i / (NB - 1)) * (1 - i / (NB - 1)), bel = 1 - m.B[i].t, r = r0 + i * 4;
        for (let d = 0; d < 3; d++) data[r + d] = Math.max(-0.05, Math.min(0.05, (pts[j * 3 + d] + (pts[j * 3 + 3 + d] - pts[j * 3 + d]) * u - pts[i * 3 + d]) * m.slide)) + m.ax[d] * pf * bel;
        data[r + 3] = Math.min(0.5, Math.max(-0.28, (1 / Math.sqrt(ratio) - 1) + (m.units ? 0 : 0.05) * act * gain * pf));       // 体积守恒 + 主动收缩的张力隆起
      }
    }
    ph.tex.needsUpdate = true;
  }

  /* ---------- 逆动力学 + 静态优化 ---------- */
  // 体段：[骨, 质量比例, 质心：起点关节, 终点关节, 位置]
  const SEGS = [["pelvis", 0.142, "root", "lumbar", 0.35], ["spine", 0.139, "lumbar", "thoracic", 0.5], ["chest", 0.216, "thoracic", "neck", 0.55], ["head", 0.081, "head", "headtop", 0.4]];
  for (const s of "LR") SEGS.push(["upperarm" + s, 0.028, "shoulder" + s, "elbow" + s, 0.436], ["forearm" + s, 0.016, "elbow" + s, "wrist" + s, 0.43], ["hand" + s, 0.006, "wrist" + s, "fingertip" + s, 0.4],
    ["thigh" + s, 0.1, "hip" + s, "knee" + s, 0.433], ["shin" + s, 0.0465, "knee" + s, "ankle" + s, 0.433], ["foot" + s, 0.0145, "ankle" + s, "toe" + s, 0.5]);
  const JOINTS = ["spine", "spine2", "neck", "clavL", "clavR", "upperarmL", "upperarmR", "forearmL", "forearmR", "handL", "handR", "thighL", "thighR", "shinL", "shinR", "footL", "footR"];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ap = (e, p) => [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]];
  const smoothLoop = (arr, it) => { for (let k = 0; k < it; k++) { const s = arr.map(x => x.slice()), n = arr.length; for (let i = 0; i < n; i++) for (let d = 0; d < arr[i].length; d++) arr[i][d] = (s[(i + n - 1) % n][d] + 2 * s[i][d] + s[(i + 1) % n][d]) / 4; } return arr; };

  /* samples[i] = { bm: 每根骨的矩阵, contacts: [{p, bone}], loads: [{p, m, bone}], ext: [{p, f, bone}], joint: {骨: 世界坐标} }
     ext = 器械作用在身体上的已知外力（N）：绳索沿滑轮方向的拉力、腿部器械推小腿或脚底的力。它们不是重力，所以单独算 */
  function balance(ctx, samples, dur) {      // 重心、所需总反力和零力矩点
    const n = samples.length, h = dur / n, J = ctx.M.joints, segs = SEGS.map(([b, f, p, q, u]) => ({ b: ctx.BI[b], m: f * ctx.mass, c: J[p].map((x, d) => x + (J[q][d] - x) * u) }));
    const pos = segs.map(s => smoothLoop(samples.map(S => ap(S.bm[s.b], s.c)), 3));
    const nl = samples[0].loads.length; for (let l = 0; l < nl; l++) { segs.push({ b: samples[0].loads[l].bone, m: samples[0].loads[l].m, load: true }); pos.push(smoothLoop(samples.map(S => S.loads[l].p.slice()), 3)); }
    const acc = pos.map(P => P.map((x, i) => x.map((v, d) => (P[(i + 1) % n][d] - 2 * v + P[(i + n - 1) % n][d]) / (h * h))));
    const out = samples.map((S, i) => {
      let mt = 0; const com = [0, 0, 0], F = [0, 0, 0], Mo = [0, 0, 0];
      segs.forEach((s, k) => { mt += s.m; const p = pos[k][i], f = [s.m * acc[k][i][0], s.m * (acc[k][i][1] + G), s.m * acc[k][i][2]], t = cross(p, f); for (let d = 0; d < 3; d++) { com[d] += s.m * p[d]; F[d] += f[d]; Mo[d] += t[d]; } });
      for (const e of S.ext || []) { const t = cross(e.p, e.f); for (let d = 0; d < 3; d++) { F[d] -= e.f[d]; Mo[d] -= t[d]; } }      // 支撑面要提供的力 = 惯性 + 重力 − 器械已经给的力
      return { com: com.map(x => x / mt), F, Mo, zmp: F[1] > 0.1 * mt * G ? [Mo[2] / F[1], 0, -Mo[0] / F[1]] : null };
    });
    return { segs, pos, acc, out };
  }
  function contactForces(cs, F, Mo, c0, J, MB) {      // 非负、带摩擦锥的接触力，使合力与合力矩匹配（投影梯度）
    if (!cs.length) return { f: [], res: 0 };
    const n = cs.length, f = cs.map(c => c.n && !c.grip ? [0, 0, 0] : [F[0] / n, Math.max(0, F[1]) / n, F[2] / n].map(x => x * (c.w || 1))), r = cs.map(c => c.p.map((x, d) => x - c0[d])), M0 = Mo.map((x, d) => x - cross(c0, F)[d]), k2 = 8;
    const lr = 0.9 / (n * (1 + k2 * Math.max(...r.map(x => x[0] ** 2 + x[1] ** 2 + x[2] ** 2)))); let e, em;
    for (let it = 0; it < 900; it++) {
      e = [-F[0], -F[1], -F[2]]; em = M0.map(x => -x);
      for (let i = 0; i < n; i++) { const t = cross(r[i], f[i]); for (let d = 0; d < 3; d++) { e[d] += f[i][d]; em[d] += t[d]; } }
      for (let i = 0; i < n; i++) { const g = cross(em, r[i]); for (let d = 0; d < 3; d++) f[i][d] -= lr * (cs[i].w || 1) * (e[d] + k2 * g[d]);
        if (cs[i].n && !cs[i].grip) {      // 墙面：沿法线只能推、不能拉，切向受摩擦限制
          const N = cs[i].n, q = f[i], fn = Math.max(0, q[0] * N[0] + q[1] * N[1] + q[2] * N[2]), k = q[0] * N[0] + q[1] * N[1] + q[2] * N[2], t = q.map((x, d) => x - k * N[d]), h = Math.hypot(...t), mx = (cs[i].mu || 0.6) * fn, g = h > mx ? mx / (h || 1) : 1; for (let d = 0; d < 3; d++) q[d] = fn * N[d] + g * t[d]; continue; }
        if (!cs[i].two) f[i][1] = Math.max(0, f[i][1]); if (!cs[i].grip) { const t = Math.hypot(f[i][0], f[i][2]), mx = 0.8 * f[i][1]; if (t > mx) { f[i][0] *= mx / (t || 1); f[i][2] *= mx / (t || 1); } } }
    }
    // 手脚同时撑地：手掌和脚之间的水平摩擦内力不影响整体平衡，人会用它让地面反力指向肘、肩，关节力矩最小（摩擦系数 0.7 以内）
    const hand = cs.map(c => c.two || c.n ? "" : (/^(hand|th|fi|fm|fr|fl)\d?([LR])$/.exec(MB?.[c.bone]?.n || "") || [])[2] || ""), rest = cs.map((c, i) => i).filter(i => !hand[i] && !cs[i].n && !cs[i].grip), fr = rest.reduce((a, i) => a + f[i][1], 0);
    if (J && fr > 20) for (const s of "LR") {
      const id = cs.map((c, i) => i).filter(i => hand[i] === s), fy = id.reduce((a, i) => a + f[i][1], 0); if (fy < 5) continue;
      const P = [0, 1, 2].map(d => id.reduce((a, i) => a + cs[i].p[d] * f[i][1], 0) / fy), S = [0, 1, 2].map(d => id.reduce((a, i) => a + f[i][d], 0)); let a = 1e-6, b = 0, c = 1e-6, gx = 0, gz = 0;
      for (const [n, w] of [["forearm", 1], ["upperarm", 0.5]]) { const q = P.map((x, d) => x - J[n + s][d]), X = cross(q, [1, 0, 0]), Z = cross(q, [0, 0, 1]), t = cross(q, S); for (let d = 0; d < 3; d++) { a += w * X[d] * X[d]; b += w * X[d] * Z[d]; c += w * Z[d] * Z[d]; gx -= w * X[d] * t[d]; gz -= w * Z[d] * t[d]; } }
      const D = a * c - b * b; let hx = S[0] + (c * gx - b * gz) / D, hz = S[2] + (a * gz - b * gx) / D; const h = Math.hypot(hx, hz), mx = (id.some(i => cs[i].grip) ? 0.6 : 1) * Math.min(0.7 * fy, 0.6 * fr); if (h > mx) { hx *= mx / h; hz *= mx / h; }
      const tx = hx - S[0], tz = hz - S[2]; for (const i of id) { f[i][0] += tx * f[i][1] / fy; f[i][2] += tz * f[i][1] / fy; } for (const i of rest) { f[i][0] -= tx * f[i][1] / fr; f[i][2] -= tz * f[i][1] / fr; }
    }
    // 双手握杠，或只有双手撑地（倒立）：两手之间一对大小相等、方向相反的横向力（把杠往外掰 / 往里夹）不影响整体平衡，取使肘、肩力矩最小的值；握杠不超过竖直力的 0.5 倍，撑地受摩擦限制
    const HQ = {}; for (const s of "LR") { const id = cs.map((c, i) => i).filter(i => !cs[i].n && !cs[i].two && new RegExp("^(hand|th|fi|fm|fr|fl)\\d?" + s + "$").test(MB?.[cs[i].bone]?.n || "")), fy = id.reduce((a, i) => a + f[i][1], 0); if (fy > 20) HQ[s] = { id, fy, grip: id.some(i => cs[i].grip), P: [0, 1, 2].map(d => id.reduce((a, i) => a + cs[i].p[d] * f[i][1], 0) / fy), S: [0, 1, 2].map(d => id.reduce((a, i) => a + f[i][d], 0)) }; }
    if (J && HQ.L && HQ.R && (HQ.L.grip && HQ.R.grip || fr <= 20)) {
      let num = 0, den = 1e-6; for (const [s, k] of [["L", 1], ["R", -1]]) for (const n of ["hand", "forearm", "upperarm"]) { const q = HQ[s], r = q.P.map((x, d) => x - J[n + s][d]), X = cross(r, [k, 0, 0]), t = cross(r, q.S); for (let d = 0; d < 3; d++) { num -= X[d] * t[d]; den += X[d] * X[d]; } }
      const mx = (HQ.L.grip ? 0.5 : 0.4) * Math.min(HQ.L.fy, HQ.R.fy), t = Math.max(-mx, Math.min(mx, num / den)); for (const [s, k] of [["L", 1], ["R", -1]]) for (const i of HQ[s].id) f[i][0] += k * t * f[i][1] / HQ[s].fy; }
    // 双脚站立：两脚之间一对大小相等、方向相反的摩擦力（「把地面撑开」）不影响整体平衡，却让反力指向膝和髋。取使髋、膝力矩最小的值，不超过各脚竖直力的 0.25 倍
    let pair = null; const foot = cs.map(c => c.n ? "" : (/^(?:foot|toes)([LR])$/.exec(MB?.[c.bone]?.n || "") || [])[1] || ""), Q = {}; for (const s of "LR") { const id = foot.map((x, i) => i).filter(i => foot[i] === s), fy = id.reduce((a, i) => a + f[i][1], 0); if (fy > 20) Q[s] = { id, fy, P: [0, 2].map(d => id.reduce((a, i) => a + cs[i].p[d] * f[i][1], 0) / fy), S: [0, 2].map(d => id.reduce((a, i) => a + f[i][d], 0)) }; }
    if (J && Q.L && Q.R) for (const d of [0, 1]) {
      let num = 0, den = 1e-6; for (const [s, k] of [["L", 1], ["R", -1]]) for (const [n, w] of [["thigh", 1], ["shin", 0.6]]) { const q = Q[s], o = J[n + s], r = q.P[d] - o[d * 2], h = o[1]; num -= w * k * h * (r * q.fy + h * q.S[d]); den += w * h * h; }      // 力矩 = r·Fy + h·Fx（关节高度 h）
      const mx = 0.25 * Math.min(Q.L.fy, Q.R.fy), t = Math.max(-mx, Math.min(mx, num / den)); for (const [s, k] of [["L", 1], ["R", -1]]) for (const i of Q[s].id) f[i][d * 2] += k * t * f[i][1] / Q[s].fy;
      if (!d && Math.abs(Q.L.P[1] - Q.R.P[1]) < 0.12) pair = { L: Q.L, R: Q.R, t, mx }; }      // 左右对称着地时，横向这一对力留给肌肉求解时再调整
    return { f, pair, res: Math.hypot(...em) / Math.max(1, F[1]) };
  }
  /* 肩胛带：前锯肌三束（肋骨 → 肩胛骨内侧缘），以及胸廓对肩胛骨的支撑。支撑只能推、不能拉，作用在肩胛骨内侧缘中部和下角，方向沿胸廓后壁的法线（向后偏外） */
  /* 背阔肌、胸大肌（胸骨头、腹部头）从躯干直接拉肱骨，绕过肩胛骨，所以也跨过胸锁关节：对肩胛带的力矩 = 对盂肱关节的力矩 + (盂肱 − 胸锁) × 拉力方向。
     胸大肌锁骨头起于锁骨，不跨胸锁关节，不算。下面是绕过胸廓后的有效起点（男性静立坐标，按肩关节位置缩放） */
  const CROSS = { LAT1: [0.11, 1.25, -0.07], LAT2: [0.12, 1.15, -0.06], LAT3: [0.12, 1.05, -0.04], PECM2: [0.015, 1.33, 0.075], PECM3: [0.04, 1.24, 0.09] };
  const lineLen = (l, bm) => { const a = ap(bm[l.b0], l.p0), b = ap(bm[l.b1], l.p1); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  function girdle(ph, ctx) {
    const out = []; for (const m of ph.mus) if (m.lines) {
      const c = ctx.BI.chest, k = ctx.BI["clav" + m.side], sx = m.side === "L" ? 1 : -1; const add = (p0, p1, F0, row, push) => { const L = Math.hypot(...p0.map((v, d) => v - p1[d])); out.push({ ln: { b0: c, p0, b1: k, p1 }, bones: [c, k], row, F0, push, S0: L, belly: L * 0.8 }); };
      for (const l of m.lines) add(l.o, l.i, m.F0 * l.w, m.row);
      for (const p of [m.lines[1].i, m.lines[2].i.map((v, d) => d === 1 ? v - 0.06 : v)]) add([p[0] - 0.4 * sx * 0.1, p[1], p[2] + 0.092], p, 1500, -1, true);
    } return out;
  }
  function solve(ph, ctx, samples, dur) {
    const B = balance(ctx, samples, dur), n = samples.length, act = [], stat = [], par = ctx.M.bones.map(b => b.p);
    const plate = S => {      // 腿举：双脚踩在踏板上，踏板面同样能给横向摩擦力
      const o = { L: [], R: [], t: 0, mx: 0, ext: true }, F = { L: 0, R: 0 }; for (const e of S.ext || []) { const m = /^(?:foot|toes)([LR])$/.exec(ctx.M.bones[e.bone]?.n || ""); if (m) { const f = Math.hypot(...e.f); o[m[1]].push([e, f]); F[m[1]] += f; } }
      if (F.L < 20 || F.R < 20) return null; for (const k of "LR") for (const x of o[k]) x[1] /= F[k]; o.mx = 0.25 * Math.min(F.L, F.R); return o; };
    const isDesc = (b, a) => { while (b >= 0) { if (b === a) return true; b = par[b]; } return false; };
    const joints = JOINTS.map(j => ({ j, b: ctx.BI[j], ds: ctx.M.bones.map((_, i) => isDesc(i, ctx.BI[j])) }));
    const mus = [...ph.units.map(u => ({ u, m: u.m, row: u.q.id === "tfl" ? -1 : u.m.row, F0: u.F * (ctx.str || 1), cj: u.joints.map(j => JOINTS.indexOf(j)) })), ...ph.mus.filter(m => m.ok && !m.units && m.F0 > 5 && !/calcaneal tendon|inguinal/.test(m.part.n) && !m.lines).map(m => (ctx.str || 1) === 1 ? m : Object.assign(Object.create(m), { F0: m.F0 * ctx.str, src: m })), ...girdle(ph, ctx)]; const lenOf = (m, bm) => m.ln ? lineLen(m.ln, bm) : m.u ? unitLen(m.u, bm) * m.u.sc : span(m, bm, tmp);
    mus.forEach(m => m.u || (m.cj = joints.map((J, k) => k).filter(k => { const a = m.bones.map(b => joints[k].ds[b]); return a.some(x => x) && a.some(x => !x); })));
    let a = mus.map(() => 0.02); const tmp = new Float64Array(NB * 3), eps = 0.02, h_ = dur / n; const Ls = samples.map(S => mus.map(m => lenOf(m, S.bm)));
    samples.forEach((S, i) => {
      const Wi = mus.map(m => m.u ? wrapLen(m.u, S.bm) : 0), Li = Ls[i], Lp = Ls[(i + n - 1) % n], Lq = Ls[(i + 1) % n];
      const { F, Mo, com } = B.out[i], cf = contactForces(S.contacts, F, Mo, com, S.joint, ctx.M.bones), D = joints.length * 3, tau = new Float64Array(D), R = mus.map(() => []);
      joints.forEach((J, jk) => {
        const o = S.joint[J.j], t = [0, 0, 0];
        B.segs.forEach((s, k) => { if (!J.ds[s.b]) return; const p = B.pos[k][i], A = B.acc[k][i], x = cross(p.map((v, d) => v - o[d]), [s.m * A[0], s.m * (A[1] + G), s.m * A[2]]); for (let d = 0; d < 3; d++) t[d] += x[d]; });
        S.contacts.forEach((c, k) => { if (!J.ds[c.bone]) return; const x = cross(c.p.map((v, d) => v - o[d]), cf.f[k]); for (let d = 0; d < 3; d++) t[d] -= x[d]; });
        for (const e of S.ext || []) if (J.ds[e.bone]) { const x = cross(e.p.map((v, d) => v - o[d]), e.f); for (let d = 0; d < 3; d++) t[d] -= x[d]; }
        for (let d = 0; d < 3; d++) tau[jk * 3 + d] = t[d];
        // 数值求力臂：绕关节转 eps 弧度，看肌肉缩短多少
        for (let d = 0; d < 3; d++) {
          const pat = /^shin/.test(J.j) ? ctx.BI["pat" + J.j.slice(-1)] : -1, p = (d + 1) % 3, q = (d + 2) % 3;
          const bm = S.bm.map((e, bi) => { if (!J.ds[bi] && bi !== pat) return e; const an = bi === pat ? eps * 0.55 : eps, c = Math.cos(an), s = Math.sin(an), r = e.slice(); for (let col = 0; col < 4; col++) { const y = e[col * 4 + p] - (col === 3 ? o[p] : 0), z = e[col * 4 + q] - (col === 3 ? o[q] : 0); r[col * 4 + p] = c * y - s * z + (col === 3 ? o[p] : 0); r[col * 4 + q] = s * y + c * z + (col === 3 ? o[q] : 0); } return r; });
          mus.forEach((m, mk) => { if (m.cj.includes(jk)) R[mk].push([jk * 3 + d, -(lenOf(m, bm) - Li[mk] + (m.u ? wrapLen(m.u, bm) - Wi[mk] : 0)) / eps * (m.push ? -1 : 1)]); });
        }
      });
      mus.forEach((m, mk) => { const c = m.u && CROSS[m.u.q.id]; if (!c) return; const s = m.u.s, sx = s === "L" ? 1 : -1, J0 = ctx.M.joints["shoulder" + s], kx = Math.abs(J0[0]) / 0.169, ky = J0[1] / 1.394;
        const ua = joints.findIndex(J => J.j === "upperarm" + s), cl = joints.findIndex(J => J.j === "clav" + s), h = ap(S.bm[ctx.BI["upperarm" + s]], [J0[0], J0[1] - 0.06 * ky, J0[2]]), o = ap(S.bm[ctx.BI.chest], [sx * c[0] * kx, c[1] * ky, c[2] * kx]), L = Math.hypot(...o.map((v, d) => v - h[d]));
        const x = cross(S.joint["upperarm" + s].map((v, d) => v - S.joint["clav" + s][d]), o.map((v, d) => (v - h[d]) / L)), g = [0, 0, 0]; for (const [i, v] of R[mk]) if (Math.floor(i / 3) === ua) g[i % 3] = v; for (let d = 0; d < 3; d++) R[mk].push([cl * 3 + d, g[d] + x[d]]); });
      /* 前三角肌、胸大肌锁骨头的屈肩力臂：标准模型在前屈超过 90° 后迅速变小、120° 起变成反向（缠绕面穿模），而 Ackland 等 2008（J Anat 213:383，8 具标本，前屈 2.5-120°）测得
         它们在整个前屈范围内都是主要屈肌。这里规定屈肩力臂的下限：前三角肌 2.5 cm，120° 以上（没有实测）线性降到 70%；手臂越偏离矢状面，下限按比例减小。
         锁骨头：同文实测峰值 53.7 ± 2.1 mm（前屈 71°），标准模型只有 1.4 cm。绷直的肌肉绕关节转时力臂按余弦变化，所以取 53.7·cos(θ − 71°) mm，另保留 1.5 cm 的旧下限 */
      mus.forEach((m, mk) => { const lim = m.u && { DELT1: 0.025, PECM1: 0.015 }[m.u.q.id], pc = m.u?.q.id === "PECM1"; if (!lim) return; const ua = joints.findIndex(J => J.j === "upperarm" + m.u.s), ch = S.bm[ctx.BI.chest], h = S.joint["upperarm" + m.u.s], e = S.joint["forearm" + m.u.s], v = e.map((x, d) => x - h[d]), L = Math.hypot(...v), dot = c => (ch[c * 4] * v[0] + ch[c * 4 + 1] * v[1] + ch[c * 4 + 2] * v[2]) / L, y = dot(1), z = dot(2);
        let th = Math.atan2(z, -y) * 180 / Math.PI; if (th < -120) th += 360; if (th < (pc ? 0 : 45)) return; const r = R[mk].filter(x => Math.floor(x[0] / 3) === ua); if (r.length < 3) return;
        const want = Math.hypot(y, z) * Math.max(pc ? 0.0537 * Math.cos((th - 71) * Math.PI / 180) : 0, lim * Math.max(0, Math.min(1, (th - 45) / 30)) * (th > 120 ? 1 - 0.3 * Math.min(1, (th - 120) / 60) : 1)), cur = -(r[0][1] * ch[0] + r[1][1] * ch[1] + r[2][1] * ch[2]); if (cur < want) for (let d = 0; d < 3; d++) r[d][1] -= (want - cur) * ch[d]; });
      /* 肱三头肌长头起自盂下结节，离肱骨头中心约 3 cm，力臂不可能超过这个距离；标准模型在手臂后伸时外推到 5 cm，这里封顶 */
      mus.forEach((m, mk) => { if (m.u?.q.id !== "TRIlong") return; const ua = joints.findIndex(J => J.j === "upperarm" + m.u.s), r = R[mk].filter(x => Math.floor(x[0] / 3) === ua), L = Math.hypot(...r.map(x => x[1])); if (L > 0.03) for (const x of r) x[1] *= 0.03 / L; });
      /* 腕部肌腱被支持带固定在骨面上，屈伸、侧偏时力臂基本不变（Horii 等 1993，肌腱位移法）。手背伸 90° 时网格会塌陷、力臂假性变小，所以取中立位的力臂，随前臂末端一起转 */
      joints.forEach((J, jk) => { if (!/^hand/.test(J.j)) return; const pb = S.bm[par[J.b]]; mus.forEach((m, mk) => { if (m.u || m.ln || !m.cj.includes(jk)) return; const C = m.src || m;
        if (!C.r0) { const o = ctx.M.joints["wrist" + J.j.slice(-1)], I = ctx.M.bones.map(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), L0 = lenOf(m, I); C.r0 = [0, 1, 2].map(d => { const p = (d + 1) % 3, q = (d + 2) % 3, c = Math.cos(eps), s = Math.sin(eps), T = new Array(16).fill(0); T[15] = 1; T[d * 5] = 1; T[p * 4 + p] = c; T[p * 4 + q] = s; T[q * 4 + p] = -s; T[q * 4 + q] = c; T[12 + p] = o[p] - c * o[p] + s * o[q]; T[12 + q] = o[q] - s * o[p] - c * o[q]; return -(lenOf(m, I.map((e, b) => J.ds[b] ? T : e)) - L0) / eps; }); }
        const r = R[mk].filter(x => Math.floor(x[0] / 3) === jk), v = C.r0; for (let d = 0; d < 3; d++) r[d][1] = pb[d] * v[0] + pb[4 + d] * v[1] + pb[8 + d] * v[2]; }); });
      /* 脚下的横向摩擦力和肌肉一起求解：臀大肌伸髋时带出的外旋力矩，由踩住地面的双脚顶住。把这对力当成一个可正可负的「肌肉」，上限仍是各脚竖直力的 0.25 倍 */
      const pr = cf.pair && cf.pair.mx > 5 ? cf.pair : plate(S), PK = mus.length; if (pr) { const r = []; joints.forEach((J, jk) => { if (!/^(thigh|shin|foot)/.test(J.j)) return; const s = J.j.slice(-1), k = s === "L" ? 1 : -1, o = S.joint[J.j], t = [0, 0, 0];
        for (const [c, w] of pr.ext ? pr[s] : pr[s].id.map(i => [S.contacts[i], cf.f[i][1] / pr[s].fy])) { if (!J.ds[c.bone]) continue; const x = cross(c.p.map((v, d) => v - o[d]), [k * pr.mx * w, 0, 0]); for (let d = 0; d < 3; d++) t[d] += x[d]; } for (let d = 0; d < 3; d++) r.push([jk * 3 + d, t[d]]); }); R.push(r); }
      // 膝、肘是铰链，只要求主轴方向的力矩，其余由骨和韧带承担
      const wt = new Float64Array(D).fill(1);
      joints.forEach((J, jk) => { const o = S.joint[J.j]; let hx = null; if (/shin|foot/.test(J.j)) hx = S.bm[ctx.BI["thigh" + J.j.slice(-1)]]; if (/forearm/.test(J.j)) hx = S.bm[ctx.BI["upperarm" + J.j.slice(-1)]];
        if (hx) { const ax = [hx[0], hx[1], hx[2]], t = tau[jk * 3] * ax[0] + tau[jk * 3 + 1] * ax[1] + tau[jk * 3 + 2] * ax[2]; tau[jk * 3] = t; tau[jk * 3 + 1] = tau[jk * 3 + 2] = 0; wt[jk * 3 + 1] = wt[jk * 3 + 2] = 0;
          R.forEach(L => { const r = L.filter(x => Math.floor(x[0] / 3) === jk); if (r.length) { const v = r[0][1] * ax[0] + r[1][1] * ax[1] + r[2][1] * ax[2]; r[0][1] = v; r[1][1] = r[2][1] = 0; } }); }
        if (/^shin/.test(J.j)) {      // 深蹲到底时小腿后侧顶住大腿后侧，替股四头肌分担一部分伸膝力矩：约 130° 开始接触，155° 时每条腿约 0.34 倍体重，作用点离膝不超过 17 cm（Zelle 等 2007 的测量）
          const k = rel(S.bm[ctx.BI["thigh" + J.j.slice(-1)]], S.bm[J.b]), fl = Math.atan2(k[7], k[4]) * 180 / Math.PI, m = 0.34 * ctx.mass * G * Math.max(0, Math.min(1, (fl - 130) / 25)) * 0.16; if (tau[jk * 3] < 0) tau[jk * 3] = Math.min(0, tau[jk * 3] + m); else tau[jk * 3] += m; }
        if (/^thigh/.test(J.j)) {      // 换到大腿自己的坐标：0 屈伸、1 沿股骨的旋转、2 收展（深蹲时大腿是横的，旋转轴不再竖直）
          const M = S.bm[J.b], ly = Math.hypot(M[4], M[5], M[6]), l = [M[4] / ly, M[5] / ly, M[6] / ly], u = [1 - l[0] * l[0], -l[0] * l[1], -l[0] * l[2]], lu = Math.hypot(...u), U = [u.map(x => x / lu), l]; U.push(cross(U[0], l));
          const T = v => U.map(q => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]), t = T([tau[jk * 3], tau[jk * 3 + 1], tau[jk * 3 + 2]]); for (let d = 0; d < 3; d++) tau[jk * 3 + d] = t[d];
          for (const L of R) { const r = L.filter(x => Math.floor(x[0] / 3) === jk); if (r.length === 3) { const v = T([r[0][1], r[1][1], r[2][1]]); r.forEach((x, d) => x[1] = v[d]); } } }
        if (/^thigh/.test(J.j)) wt[jk * 3 + 1] = 0.8;      // 髋的旋转力矩大部分由关节囊和髂股韧带承担
        if (/hand|neck|clav/.test(J.j)) for (let d = 0; d < 3; d++) wt[jk * 3 + d] = /hand/.test(J.j) ? 0.6 : /clav|neck/.test(J.j) ? 0.5 : 0.15;
        if (/spine/.test(J.j)) for (let d = 0; d < 3; d++) wt[jk * 3 + d] = 0.5; });
      /* 腹内压：憋气、收腹时腹腔像一个充气柱，把胸廓和骨盆撑开，帮竖脊肌分担伸腰力矩。压力随前屈力矩上升：150 N·m 时 9 kPa，上限 13.2 kPa（99 mmHg，次最大负重蹲举实测）；
         膈面积 250 cm²（按体重缩放）、力臂 5 cm（Daggfeldt & Thorstensson 参数，转引自 Arjmand 等）。腹肌协同收缩的代价没有计入 */
      let iap = 0; { const jk = joints.findIndex(J => J.j === "spine"), bx = S.bm[joints[jk].b], ax = [bx[0], bx[1], bx[2]], dot = k => tau[k * 3] * ax[0] + tau[k * 3 + 1] * ax[1] + tau[k * 3 + 2] * ax[2], M0 = dot(jk);
        if (M0 < 0) { iap = Math.min(13.2, 0.06 * Math.abs(M0)); const m = iap * 25 * (ctx.mass / 75) ** (2 / 3) * 0.05;
          joints.forEach((J, k) => { if (!/^spine/.test(J.j)) return; const t = dot(k), c = Math.sign(M0) * Math.min(m, Math.max(0, t * Math.sign(M0))); for (let d = 0; d < 3; d++) tau[k * 3 + d] -= c * ax[d]; }); } }
      /* 躯干肌的标准模型只有一个腰部关节，对 spine、spine2 两节的力矩必然相同，不能同时满足两个不同的需求：由需求大的那节决定肌力，另一节的差额由跨单节的深层短肌承担 */
      { const a = joints.findIndex(J => J.j === "spine"), b = joints.findIndex(J => J.j === "spine2"), n = k => Math.hypot(tau[k * 3], tau[k * 3 + 1], tau[k * 3 + 2]); if (a >= 0 && b >= 0) { const k = n(a) >= n(b) ? b : a; wt[k * 3] = wt[k * 3 + 1] = wt[k * 3 + 2] = 0; } }
      const e = Float64Array.from(tau, x => -x), LM = 0.02; let px = 0;
      R.forEach((r, mk) => { if (mk === PK) return; const m = mus[mk]; let fl, fp = 0; if (m.u) { const q = m.u.q, c = Math.cos(q.pen), x = fibre(q, Li[mk] / m.u.sc, a[mk]), v = (Lq[mk] - Lp[mk]) / m.u.sc / (2 * h_) / (10 * q.lo); fl = fLen(x) * fVel(Math.max(-0.9, Math.min(1, v))) * c; fp = fPas(q, x) * c; } else if (m.push) fl = 1; else { const l = lenS(m, Li[mk]); fl = 0.25 + 0.75 * Math.exp(-(((l - 1) / 0.5) ** 2)); }
        for (const x of r) { if (fp) e[x[0]] += Math.max(-0.12, Math.min(0.12, x[1])) * m.F0 / (ctx.str || 1) * fp; x[1] = Math.max(-0.12, Math.min(0.12, x[1])) * m.F0 * fl; e[x[0]] += x[1] * a[mk]; } });
      for (let it = 0; it < 220; it++) for (let mk = 0; mk < mus.length; mk++) { let g = a[mk], h = 1; for (const [d, v] of R[mk]) { g += LM * wt[d] * v * e[d]; h += LM * wt[d] * v * v; }
        const na = Math.min(1, Math.max(0.01, a[mk] - g / h)), da = na - a[mk]; if (da) { a[mk] = na; for (const [d, v] of R[mk]) e[d] += v * da; } if (pr && mk === PK - 1) { let g = 0.05 * px, h = 0.05; for (const [d, v] of R[PK]) { g += LM * wt[d] * v * e[d]; h += LM * wt[d] * v * v; } const nx = Math.max(-1 - pr.t / pr.mx, Math.min(1 - pr.t / pr.mx, px - g / h)), dx = nx - px; if (dx) { px = nx; for (const [d, v] of R[PK]) e[d] += v * dx; } } }
      if (pr && !pr.ext) for (const [s, k] of [["L", 1], ["R", -1]]) for (const i of pr[s].id) cf.f[i][0] += k * px * pr.mx * cf.f[i][1] / pr[s].fy;
      ctx.log?.push({ mus, R: R.map(r => r.map(x => x.slice())), a: a.slice(), tau: tau.slice(), e: e.slice(), wt: wt.slice() });      // 只在调试时记录每块肌肉的力臂 × 肌力
      act.push(a.slice()); const tn = {}; joints.forEach((J, jk) => tn[J.j] = [Math.hypot(tau[jk * 3], tau[jk * 3 + 1], tau[jk * 3 + 2]), Math.hypot(...[0, 1, 2].map(d => e[jk * 3 + d] * (wt[jk * 3 + d] ? 1 : 0)))]);
      stat.push({ iap, vec: Object.fromEntries(joints.map((J, jk) => [J.j, [0, 1, 2].map(d => [tau[jk * 3 + d], e[jk * 3 + d]])])), cf: S.contacts.map((c, k) => [c.bone, c.p, cf.f[k]]), grf: F[1], com, zmp: B.out[i].zmp, res: cf.res, tau: tn, nc: S.contacts.length });
    });
    smoothLoop(act, 2);
    const rows = [...new Set(mus.map(m => m.row))].filter(r => r >= 0), at = rows.map(r => mus.map((m, k) => k).filter(k => mus[k].row === r));      // 同一块肌肉的几束按肌力加权平均
    return { act: act.map(a => at.map(l => { let s = 0, w = 0; for (const k of l) { s += a[k] * mus[k].F0; w += mus[k].F0; } return s / w; })), rows, stat };
  }

  /* ---------- 正向动力学：关节角由力矩积分得到 ----------
     动作定义只提供「目标姿势」。骨盆的运动给定，其余约 35 个自由度解 M(q)·q̈ + h(q,q̇) = τ肌肉 + Jᵀf接触 + τ韧带：
     M、h 来自各体段（和器械）的质量与转动惯量，所以大臂一动，前臂会因惯性滞后、再甩出去；
     τ肌肉 = 抗重力 + 朝目标的弹簧-阻尼（牵张反射），经过激活延迟，并受肌肉最大力矩限制。连续算几个周期，取稳定后的最后一个。 */
  const LIM = { forearm: [[-150, 2]], shin: [[-2, 150]], hand: [[-70, 90], [-1, 1], [-25, 35]], thigh: [[-135, 30], [-45, 45], [-30, 50]], neck: [[-45, 45], [-50, 50], [-35, 35]], head: [[-30, 30], [-45, 45], [-25, 25]] };
  function simulate(ctx, sm, dur, o) {
    const MB = ctx.M.bones, J0 = ctx.M.joints, D = Math.PI / 180, nodes = [], NI = {}, dofs = [], n32 = sm.length;
    MB.forEach((b, i) => { if (/^(th|fi|fm|fr|fl)\d|^pat/.test(b.n)) return; const p = b.p >= 0 ? NI[b.p] : -1; NI[i] = nodes.length;
      nodes.push({ n: b.n, base: b.n.replace(/[LR]$/, ""), i, p, w: b.w, off: p < 0 ? [0, 0, 0] : b.w.map((x, d) => x - MB[b.p].w[d]), R: new Float64Array(9), x: [0, 0, 0], om: [0, 0, 0], al: [0, 0, 0], a: [0, 0, 0], dof: [], order: o.order(b.n), anc: [], pre: null }); });
    const free = { spine: 3, spine2: 3, chest: 3, neck: 3, head: 3, upperarm: 3, forearm: 1, hand: 3, thigh: 3, shin: 1 };
    const g0 = o.goal(0), g5 = o.goal(0.5);
    nodes.forEach((nd, k) => { const f = free[nd.base]; let ax = f ? (f === 3 ? [0, 1, 2] : [0]) : [];
      if (nd.base === "hand") ax = [0, 2]; if (nd.base === "upperarm" && Math.max(Math.abs(g0[nd.n]?.[1] || 0), Math.abs(g5[nd.n]?.[1] || 0)) > 60) ax = [1, 2];      // 接近万向锁时去掉重合的那个轴
      if (/^(spine2?|chest|neck|head)$/.test(nd.base) && [0, 1, 2, 3, 4, 5, 6, 7].every(i => { const g = o.goal(i / 8)[nd.n]; return !g || (Math.abs(g[1]) < 0.5 && Math.abs(g[2]) < 0.5); })) ax = [0];      // 左右对称的动作：脊柱只在矢状面内活动
      nd.anc = nd.p < 0 ? [] : nodes[nd.p].anc.slice(); for (const d of ax) { const l = LIM[nd.base]?.[d]; nd.anc.push(dofs.length); nd.dof[d] = dofs.length; dofs.push({ k, d, ax: [0, 0, 0], o: null, lo: l ? (/R$/.test(nd.n) && d ? -l[1] : l[0]) * D : -9, hi: l ? (/R$/.test(nd.n) && d ? -l[0] : l[1]) * D : 9, hz: o.stiff(nd.base) }); } });
    const nd = dofs.length, segs = SEGS.map(([b, f, p, q, u]) => { const N = nodes[NI[ctx.BI[b]]], L = Math.hypot(...J0[p].map((x, d) => J0[q][d] - x)), m = f * ctx.mass; return { N, m, I: m * (0.3 * L) ** 2, c: J0[p].map((x, d) => x + (J0[q][d] - x) * u - N.w[d]), p: [0, 0, 0] }; });
    for (const l of sm[0].loads) { const e = sm[0].bm[l.bone], v = l.p.map((x, d) => x - e[12 + d]), N = nodes[NI[l.bone]]; segs.push({ N, m: l.m, I: l.m * 0.0025, c: [0, 1, 2].map(r => e[r * 4] * v[0] + e[r * 4 + 1] * v[1] + e[r * 4 + 2] * v[2] - N.w[r]), p: [0, 0, 0] }); }
    // 骨盆加速度（给定运动）
    const base = smoothLoop(sm.map(s => s.joint.pelvis.slice()), 3), hh = dur / n32, bacc = base.map((x, i) => x.map((v, d) => (base[(i + 1) % n32][d] - 2 * v + base[(i + n32 - 1) % n32][d]) / (hh * hh)));
    const lerp = (A, t) => { const f = ((t % 1) + 1) % 1 * A.length, i = Math.floor(f) % A.length, w = f - Math.floor(f), B = A[(i + 1) % A.length]; return A[i].map((v, d) => v + (B[d] - v) * w); };
    const lerp1 = (A, t, k) => { const f = ((t % 1) + 1) % 1 * A.length, i = Math.floor(f) % A.length; return A[i][k] + (A[(i + 1) % A.length][k] - A[i][k]) * (f - Math.floor(f)); };
    const Rt = [new Float64Array(9), new Float64Array(9)];
    const rotAx = (R, d, a, out) => { const c = Math.cos(a), s = Math.sin(a), p = (d + 1) % 3, q = (d + 2) % 3; for (let r = 0; r < 3; r++) { const x = R[r * 3 + p], y = R[r * 3 + q]; out[r * 3 + d] = R[r * 3 + d]; out[r * 3 + p] = c * x + s * y; out[r * 3 + q] = -s * x + c * y; } };
    const q = new Float64Array(nd), v = new Float64Array(nd), act = new Float64Array(nd), h = new Float64Array(nd), Mm = new Float64Array(nd * nd), rhs = new Float64Array(nd), I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    function fkin(goal, dq, ba, wantVel) {
      for (const N of nodes) {
        const P = N.p < 0 ? null : nodes[N.p]; let R = P ? P.R : I3, om = P && wantVel ? P.om.slice() : [0, 0, 0], al = P && wantVel ? P.al.slice() : [0, 0, 0];
        if (P) { const r = [0, 1, 2].map(i => R[i * 3] * N.off[0] + R[i * 3 + 1] * N.off[1] + R[i * 3 + 2] * N.off[2]); for (let i = 0; i < 3; i++) N.x[i] = P.x[i] + r[i]; if (wantVel) { const w = cross(P.om, r), ww = cross(P.om, w), ar = cross(P.al, r); for (let i = 0; i < 3; i++) N.a[i] = P.a[i] + ar[i] + ww[i]; } }
        else { N.x = [0, 0, 0]; N.a = ba.slice(); }
        const g = goal[N.n] || [0, 0, 0];
        if (/^forearm[23]|^radius/.test(N.n)) { const a = (g[1] || 0) * D, u = o.axis(N.i), c = Math.cos(a), s = Math.sin(a), K = [c + u[0] * u[0] * (1 - c), u[0] * u[1] * (1 - c) - u[2] * s, u[0] * u[2] * (1 - c) + u[1] * s, u[1] * u[0] * (1 - c) + u[2] * s, c + u[1] * u[1] * (1 - c), u[1] * u[2] * (1 - c) - u[0] * s, u[2] * u[0] * (1 - c) - u[1] * s, u[2] * u[1] * (1 - c) + u[0] * s, c + u[2] * u[2] * (1 - c)];
          for (let r = 0; r < 3; r++) for (let c2 = 0; c2 < 3; c2++) N.R[r * 3 + c2] = R[r * 3] * K[c2] + R[r * 3 + 1] * K[3 + c2] + R[r * 3 + 2] * K[6 + c2]; }
        else { let cur = R, w = 0; for (const d of N.order) { const id = N.dof[d], a = id == null ? (g[d] || 0) * D : q[id], out = Rt[w]; w ^= 1;
            if (id != null) { const A = dofs[id].ax; A[0] = cur[d]; A[1] = cur[3 + d]; A[2] = cur[6 + d]; dofs[id].o = N.x; if (wantVel) { const u = [A[0] * dq[id], A[1] * dq[id], A[2] * dq[id]], cr = cross(om, u); for (let i = 0; i < 3; i++) { al[i] += cr[i]; om[i] += u[i]; } } }
            rotAx(cur, d, a, out); cur = out; }
          N.R.set(cur); }
        N.om = om; N.al = al;
      }
      for (const s of segs) { const R = s.N.R; for (let i = 0; i < 3; i++) s.p[i] = s.N.x[i] + R[i * 3] * s.c[0] + R[i * 3 + 1] * s.c[1] + R[i * 3 + 2] * s.c[2]; }
    }
    const hG = new Float64Array(nd), u_ = new Float64Array(nd), arm = dofs.map(d => /arm|hand/.test(nodes[d.k].base)), loose = sm[0].loads.length || sm[0].ext?.some(e => /^hand/.test(MB[e.bone].n)) || o.fixedHands ? 0 : 0.3;
    function bias(out) {      // h(q, q̇)：重力 + 科氏力 / 离心力 + 骨盆加速度引起的惯性力
      out.fill(0); hG.fill(0); for (const s of segs) { const N = s.N, r = s.p.map((x, i) => x - N.x[i]), ww = cross(N.om, cross(N.om, r)), ar = cross(N.al, r), f = [0, 1, 2].map(i => s.m * (N.a[i] + ar[i] + ww[i] + (i === 1 ? G : 0)));
        for (const id of N.anc) { const d = dofs[id], t = cross(s.p.map((x, i) => x - d.o[i]), f); hG[id] += s.m * G * (d.ax[2] * (s.p[0] - d.o[0]) - d.ax[0] * (s.p[2] - d.o[2])); out[id] += d.ax[0] * (t[0] + s.I * N.al[0]) + d.ax[1] * (t[1] + s.I * N.al[1]) + d.ax[2] * (t[2] + s.I * N.al[2]); } }
    }
    const cols = Array.from({ length: nd }, () => [0, 0, 0]);
    function mass() {
      Mm.fill(0); for (const s of segs) { const A = s.N.anc; for (const id of A) { const d = dofs[id], x = s.p[0] - d.o[0], y = s.p[1] - d.o[1], z = s.p[2] - d.o[2], c = cols[id]; c[0] = d.ax[1] * z - d.ax[2] * y; c[1] = d.ax[2] * x - d.ax[0] * z; c[2] = d.ax[0] * y - d.ax[1] * x; }
        for (let i = 0; i < A.length; i++) for (let j = 0; j <= i; j++) { const a = A[i], b = A[j], ca = cols[a], cb = cols[b], u = dofs[a].ax, w = dofs[b].ax; Mm[a * nd + b] += s.m * (ca[0] * cb[0] + ca[1] * cb[1] + ca[2] * cb[2]) + s.I * (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]); } }
    }
    function chol(b) { for (let i = 0; i < nd; i++) { for (let j = 0; j <= i; j++) { let s = Mm[i * nd + j]; for (let k = 0; k < j; k++) s -= Mm[i * nd + k] * Mm[j * nd + k]; Mm[i * nd + j] = i === j ? Math.sqrt(Math.max(s, 1e-7)) : s / Mm[j * nd + j]; } }
      for (let i = 0; i < nd; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= Mm[i * nd + k] * b[k]; b[i] = s / Mm[i * nd + i]; } for (let i = nd - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < nd; k++) s -= Mm[k * nd + i] * b[k]; b[i] = s / Mm[i * nd + i]; } }
    // 接触力 → 各自由度的广义力（按参考姿势算，32 个相位）
    const B = balance(ctx, sm, dur), zero = new Float64Array(nd), setQ = g => dofs.forEach((d, i) => q[i] = (g[nodes[d.k].n]?.[d.d] || 0) * D), Qc = [], refT = [];
    const jf = (Q, bone, p, f, org) => { const N = nodes[NI[bone]] || nodes[NI[ctx.BI["hand" + MB[bone].n.slice(-1)]]]; if (!N) return; for (const id of N.anc) { const d = dofs[id], t = cross(p.map((x, j) => x - org[j] - d.o[j]), f); Q[id] += d.ax[0] * t[0] + d.ax[1] * t[1] + d.ax[2] * t[2]; } };
    sm.forEach((s, i) => { const g = o.goal(i / n32), { F, Mo, com } = B.out[i], cf = contactForces(s.contacts, F, Mo, com, s.joint, MB), Q = new Array(nd).fill(0), org = s.joint.pelvis; setQ(g); fkin(g, zero, bacc[i], true); bias(h);
      s.contacts.forEach((c, k) => jf(Q, c.bone, c.p, cf.f[k], org)); for (const e of s.ext || []) jf(Q, e.bone, e.p, e.f, org);
      Qc.push(Q); refT.push(Array.from(h, (x, k) => x - Q[k])); });
    smoothLoop(Qc, 2); const cap = dofs.map((d, k) => Math.max(o.cap(nodes[d.k].base, d.d), 1.4 * Math.max(...refT.map(t => Math.abs(t[k])))));
    // 目标表（含一次「练习」修正：上一轮没到位的部分补进目标，相当于动作学习）
    const K = 64, tab = Array.from({ length: K }, (_, i) => { const g = o.goal(i / K); return dofs.map(d => (g[nodes[d.k].n]?.[d.d] || 0) * D); }), want = tab.map(r => r.slice()), out = tab.map(r => r.slice());
    const dt = Math.min(0.004, dur / 200), steps = Math.round(dur / dt), H = dur / steps; let err = 0, peak = 0;
    setQ(o.goal(0)); v.fill(0); refT[0].forEach((t, i) => act[i] = t);
    const PASS = 3; for (let pass = 0; pass < PASS; pass++) {
      for (let s = 0; s < steps; s++) {
        const t = s / steps, g = o.goal(t); o.couple(g, q, dofs, nodes, D); fkin(g, v, lerp(bacc, t), true); bias(h); mass(); const qc = lerp(Qc, t);
        for (let i = 0; i < nd; i++) { const w = 2 * Math.PI * dofs[i].hz, lead = 1.7 / w + 0.02; u_[i] = w * w * (lerp1(want, t + lead / dur, i) - q[i]) - 1.7 * w * v[i]; }
        for (let i = 0; i < nd; i++) {      // 反馈按质量矩阵分配到各关节；徒手时手臂的一部分惯性耦合不补偿，前臂因此会自然滞后、甩动
          const d = dofs[i]; let fb = 0; for (let j = 0; j < nd; j++) { const m = i >= j ? Mm[i * nd + j] : Mm[j * nd + i]; if (m) fb += m * u_[j] * (i !== j && arm[i] && arm[j] ? 1 - loose : 1); }
          const cmd = Math.max(-cap[i], Math.min(cap[i], hG[i] + (h[i] - hG[i]) * (arm[i] ? 1 - loose : 1) - qc[i] + fb));
          act[i] += (cmd - act[i]) * H / (Math.abs(cmd) > Math.abs(act[i]) ? 0.012 : 0.02);      // 激活快、去激活慢
          peak = Math.max(peak, Math.abs(act[i]));
        }
        for (let i = 0; i < nd; i++) {
          const d = dofs[i], In = Mm[i * nd + i] + 0.002, over = q[i] < d.lo ? d.lo - q[i] : q[i] > d.hi ? d.hi - q[i] : 0, kl = over ? In * 1500 : 0, c = In * 1.0;
          rhs[i] = act[i] + qc[i] - h[i] + kl * (over - H * v[i]) - c * v[i]; Mm[i * nd + i] = In + H * c + H * H * kl;
        }
        if (pass === PASS - 1 || pass < PASS - 1) { const k = Math.round(t * K); if (k < K && Math.abs(t * K - k) < 0.5 * K / steps + 1e-9) out[k] = Array.from(q); }
        chol(rhs); for (let i = 0; i < nd; i++) { v[i] = Math.max(-25, Math.min(25, v[i] + rhs[i] * H)); q[i] += v[i] * H; }
      }
      if (pass < PASS - 1) for (let k = 0; k < K; k++) for (let i = 0; i < nd; i++) want[k][i] += 0.6 * (tab[k][i] - out[k][i]);
    }
    const gap = out[0].map((x, i) => q[i] - x); for (let k = 0; k < K; k++) for (let i = 0; i < nd; i++) out[k][i] += gap[i] * (0.5 - k / K);      // 首尾接上
    for (const r of out) for (const x of r) if (!Number.isFinite(x)) return null;
    let e2 = 0, worst = ''; for (let k = 0; k < K; k++) for (let i = 0; i < nd; i++) { if (Math.abs(out[k][i] - tab[k][i]) > err) { err = Math.abs(out[k][i] - tab[k][i]); worst = nodes[dofs[i].k].n + dofs[i].d + '@' + (k / K).toFixed(2); } e2 += (out[k][i] - tab[k][i]) ** 2; }
    const keys = {}; dofs.forEach((d, i) => { const b = nodes[d.k].n; (keys[b] || (keys[b] = Array.from({ length: K }, (_, k) => (o.goal(k / K)[b] || [0, 0, 0]).slice(0, 3)))).forEach((r, k) => r[d.d] = out[k][i] / D); });
    return { keys, K, nd, steps: steps * PASS, worst, maxDev: err / D, rms: Math.sqrt(e2 / K / nd) / D, peak };
  }
  window.BODYPHYS = { JOINTS, span, unitLen, simulate, create, update, path, solve, balance, GLSL_ATTR, GLSL_ACT, GLSL_DEF, NP, SEGS };
})();
