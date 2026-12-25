/* 皮肤跟随肌肉：每个皮肤顶点记住它下面最近的几块肌肉（和落在肌腹的哪一段），
   每帧读取 body-physics.js 算出的肌腹半径变化，推动皮肤并更新法线。绑定姿势下预计算，第一次用到皮肤时才建。 */
(function () {
  "use strict";
  const K = 4, R = 0.036, SOFT = 0.007, FAT = 0.028, MAX = 0.013;
  function create(T, skin, muscle, phys) {
    const P = skin.attributes.position.array, N = skin.attributes.normal.array, ix = skin.index.array, nv = P.length / 3;
    const Q = muscle.attributes.position.array, A = muscle.attributes.muA.array, nq = Q.length / 3, NP = phys.data.length / 4 / phys.mus.length - 1;      // 每行 NB 段 + 1
    // 空间网格
    const c = 0.018, grid = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
    for (let i = 0; i < nq; i++) { if (A[i * 3] < 0 || A[i * 3 + 2] < 0.0015 || phys.mus[A[i * 3]].still) continue; const k = key(Math.floor(Q[i * 3] / c), Math.floor(Q[i * 3 + 1] / c), Math.floor(Q[i * 3 + 2] / c)); let g = grid.get(k); if (!g) grid.set(k, g = []); g.push(i); }
    const id = new Int32Array(nv * K).fill(-1), fr = new Float32Array(nv * K), wt = new Float32Array(nv * K), m = Math.ceil(R / c), near = new Map();
    const one = v => {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], a = Math.floor(x / c), b = Math.floor(y / c), d = Math.floor(z / c); near.clear(); let dm = 1;
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) for (let k = -m; k <= m; k++) { const g = grid.get(key(a + i, b + j, d + k)); if (!g) continue;
        for (const q of g) { const dx = Q[q * 3] - x, dy = Q[q * 3 + 1] - y, dz = Q[q * 3 + 2] - z, r = Math.hypot(dx, dy, dz); if (r > R || dx * nx + dy * ny + dz * nz > 0.25 * r) continue;      // 只认皮肤里侧的肌肉（手垂在大腿旁时不会串过去）
          const row = A[q * 3], e = near.get(row); if (!e || r < e[0]) near.set(row, [r, A[q * 3 + 1], A[q * 3 + 2]]); if (r < dm) dm = r; } }
      if (!near.size) return;
      const l = [...near].map(([row, e]) => [Math.exp(-(e[0] * e[0] - dm * dm) / (2 * SOFT * SOFT)), row, e[1], e[2]]).sort((p, q) => q[0] - p[0]), cut = l[K] ? l[K][0] : 0; let s = 0; for (let k = 0; k < K && l[k]; k++) s += l[k][0] - cut; if (!(s > 0)) return;
      const at = Math.exp(-dm / FAT) * Math.min(1, (R - dm) / 0.01);
      for (let k = 0; k < K && l[k]; k++) { const f = l[k][2] * (NP - 1), i = Math.min(NP - 2, Math.floor(f)); id[v * K + k] = (l[k][1] * (NP + 1) + i) * 4 + 3; fr[v * K + k] = f - i; wt[v * K + k] = at * (l[k][0] - cut) / s * l[k][3]; }
    };
    let done = 0; const step = ms => { if (done >= nv) return true; const t = performance.now(); while (done < nv && performance.now() - t < ms) for (let e = Math.min(nv, done + 200); done < e; done++) one(done); if (done >= nv) grid.clear(); return done >= nv; };      // 分帧预计算，不卡界面
    // 平滑用的邻接 + 每个三角形的梯度系数
    const deg = new Float32Array(nv), nt = ix.length / 3, G = new Float32Array(nt * 9), ar = new Float32Array(nv);
    for (let t = 0; t < nt; t++) { const v = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]], p = v.map(i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]), e = (a, b) => [p[b][0] - p[a][0], p[b][1] - p[a][1], p[b][2] - p[a][2]], X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n = X(e(0, 1), e(0, 2)), A2 = Math.hypot(...n) || 1e-12;
      [[1, 2], [2, 0], [0, 1]].forEach(([a, b], k) => { const g = X(n, e(a, b)); for (let d = 0; d < 3; d++) G[t * 9 + k * 3 + d] = g[d] / A2; ar[v[k]] += A2; deg[v[k]] += 2; }); }      // 已乘 2 × 面积
    const D = new Float32Array(nv * 4), attr = new T.BufferAttribute(D, 4); attr.setUsage(T.DynamicDrawUsage); skin.setAttribute("skD", attr);
    return { step, id, fr, wt, ix, nv, nt, G, ar, deg, D, attr, h: new Float32Array(nv), h2: new Float32Array(nv), max: 0 };
  }
  function update(s, phys) {
    const { id, fr, wt, ix, nv, nt, G, ar, deg, D } = s, W = phys.data; let h = s.h, q = s.h2;
    for (let v = 0; v < nv; v++) { let a = 0; for (let k = v * K, e = k + K; k < e; k++) { const i = id[k]; if (i < 0) break; const x = W[i]; a += wt[k] * (x + (W[i + 4] - x) * fr[k]); } h[v] = a; }
    for (let it = 0; it < 3; it++) { q.set(h); for (let i = 0; i < nv; i++) q[i] *= 2;
      for (let t = 0; t < nt * 3; t += 3) { const a = ix[t], b = ix[t + 1], c = ix[t + 2]; q[a] += h[b] + h[c]; q[b] += h[a] + h[c]; q[c] += h[a] + h[b]; }
      for (let i = 0; i < nv; i++) q[i] /= deg[i] + 2; const x = h; h = q; q = x; }
    D.fill(0); let mx = 0;
    for (let t = 0, g = 0; t < nt * 3; t += 3, g += 9) { const a = ix[t], b = ix[t + 1], c = ix[t + 2], ha = h[a], hb = h[b], hc = h[c]; if (ha === hb && hb === hc) continue;
      for (let d = 0; d < 3; d++) { const x = G[g + d] * ha + G[g + 3 + d] * hb + G[g + 6 + d] * hc; D[a * 4 + 1 + d] -= x; D[b * 4 + 1 + d] -= x; D[c * 4 + 1 + d] -= x; } }
    for (let i = 0; i < nv; i++) { const r = ar[i] || 1, x = Math.max(-MAX, Math.min(MAX, h[i])); D[i * 4] = x; D[i * 4 + 1] /= r; D[i * 4 + 2] /= r; D[i * 4 + 3] /= r; if (Math.abs(x) > mx) mx = Math.abs(x); }
    s.max = mx; s.attr.needsUpdate = true;
  }
  window.BODYSKIN = { create, update };
})();
