/* 身体手册 · 3D 解剖人体
   数据：Z-Anatomy（CC BY-SA 4.0）+ BodyParts3D 皮肤（© DBCLS，CC BY 4.0），约 2500 个结构；骨架 62 节，蒙皮权重与环境光遮蔽在构建时算好
   （tools/anatomy_stage1.py + anatomy_stage2.py）；女性模型 body-anatomy-f.js 由 anatomy_female.py 生成（体表来自 MakeHuman，CC0）。
   显示：健康（半透明皮肤 + 器官按状态着色）/ 肌肉 / 骨骼 / 皮肤
   动作：关键帧 + 锚点（手脚固定）+ 两骨 IK + 贴地；发力的肌群变橙、鼓起；读数是真实的关节夹角。 */
(() => {
  if (!window.THREE) return;
  const T = window.THREE, D2R = Math.PI / 180;

  /* ---------- 懒加载 body-anatomy.js（gzip + base64） ---------- */
  // 男 body-anatomy.js / 女 body-anatomy-f.js，两份都设置 window.ANATOMY_META / ANATOMY_GZ，所以一次只加载一份，取到后立刻收进缓存
  const FILES = { m: "body-anatomy.js", f: "body-anatomy-f.js", m2: "body-anatomy-m2.js" }, cache = {}; for (const k of ["m", "f", "m2"]) FILES[k + "-vn"] = FILES[k].replace(".js", "-vn.js");      // -vn：血管和神经，切到那个模式才下载
  let chain = Promise.resolve(), onStage = null;
  function loadData(sex) {
    if (cache[sex]) return cache[sex];
    cache[sex] = chain = chain.catch(() => { }).then(() => new Promise((res, rej) => {
      const go = async () => {
        try {
          const vn = sex.endsWith("-vn"), meta = vn ? window.ANATOMY_VN_META : window.ANATOMY_META, gz = vn ? window.ANATOMY_VN_GZ : window.ANATOMY_GZ; window[vn ? "ANATOMY_VN_GZ" : "ANATOMY_GZ"] = null;
          if (!vn) onStage?.("正在解压解剖数据…"); await new Promise(r => setTimeout(r, 30));
          const bin = Uint8Array.from(atob(gz), c => c.charCodeAt(0));
          const buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
          res({ meta, buf });
        } catch (e) { rej(e); }
      };
      const s = document.createElement("script"); s.src = FILES[sex]; s.onload = () => { s.remove(); go(); };
      s.onerror = () => { delete cache[sex]; rej(new Error(FILES[sex] + " 加载失败")); };
      document.head.appendChild(s);
    }));
    return cache[sex];
  }
  /* 还原 tools/anatomy_pack.py 的存法：按分量拆开、存差值、高低字节分开 */
  function unpack(buf, info) {
    const B = new Uint8Array(buf), { nv, ni } = info, nt = ni / 3; let o = info.at;
    const plane = n => { const a = o, b = a + n, c = b + n; o = c + n; return i => { const u = B[a + i] | B[b + i] << 8 | B[c + i] << 16; return u & 1 ? -(u + 1) / 2 : u / 2; }; };
    const pos = new Float32Array(nv * 3); for (let k = 0; k < 3; k++) { const d = plane(nv), add = k === 1 ? 0.85 : 0; let v = 0; for (let i = 0; i < nv; i++) { v += d(i); pos[i * 3 + k] = v / 32767 * 0.9 + add; } }
    const dA = plane(nt), dB = plane(nt), dC = plane(nt), idx = new Uint32Array(ni), pid = new Uint16Array(nv); let a = 0, j = 0, base = 0;
    for (const [k, pnv, pni] of info.parts) { for (const e = j + pni / 3; j < e; j++) { a += dA(j); idx[j * 3] = a + base; idx[j * 3 + 1] = a + dB(j) + base; idx[j * 3 + 2] = a + dC(j) + base; } pid.fill(k, base, base + pnv); base += pnv; }
    const four = () => { const q = new Uint8Array(nv * 4); for (let c = 0; c < 4; c++, o += nv) for (let i = 0; i < nv; i++) q[i * 4 + c] = B[o + i]; return q; }, si = four(), sw = four();
    const ao = B.slice(o, o += nv), tend = B.slice(o, o += nv), fib = new Int8Array(nv * 3); base = 0;
    for (const [, pnv] of info.parts) { const x = B[o] << 24 >> 24, y = B[o + 1] << 24 >> 24, z = B[o + 2] << 24 >> 24; o += 3; for (let i = base; i < base + pnv; i++) { fib[i * 3] = x; fib[i * 3 + 1] = y; fib[i * 3 + 2] = z; } base += pnv; }
    return { pos, idx, pid, si, sw, ao, tend, fib };
  }
  /* 力学只认 clav：把画面用的锁骨 / 肩胛骨权重合回 clav，按权重从大到小排 */
  function mergeClav(si, sw, BI) {
    const to = { [BI.claL]: BI.clavL, [BI.scapL]: BI.clavL, [BI.claR]: BI.clavR, [BI.scapR]: BI.clavR, [BI.sccL]: BI.chest, [BI.sccR]: BI.chest, [BI.scsL]: BI.spine2, [BI.scsR]: BI.spine2 }, a = si.slice(), w = sw.slice();
    for (let v = 0; v < a.length; v += 4) { let hit = false; for (let k = 0; k < 4; k++) if (w[v + k] && to[a[v + k]] != null) { a[v + k] = to[a[v + k]]; hit = true; } if (!hit) continue;
      const L = []; for (let k = 0; k < 4; k++) if (w[v + k]) { const e = L.find(q => q[0] === a[v + k]); if (e) e[1] += w[v + k]; else L.push([a[v + k], w[v + k]]); } L.sort((p, q) => q[1] - p[1]); for (let k = 0; k < 4; k++) { a[v + k] = L[k]?.[0] || 0; w[v + k] = L[k]?.[1] || 0; } }
    return [a, w];
  }
  const SEX_KEY = "ht:b3sex", SKIN_KEY = "ht:b3skin2";      // 男性默认用 MakeHuman 体表（body-anatomy-m2.js），SKIN_KEY = "old" 时用旧皮肤；两份的肌肉骨骼器官相同
  const wantBody = sex => { let n = null; try { n = localStorage.getItem(SKIN_KEY); } catch { } return sex === "m" && n !== "old" ? "m2" : sex; };
  function wantSex(opt) {
    if (opt.sex === "m" || opt.sex === "f") return opt.sex;
    try { const v = JSON.parse(localStorage.getItem(SEX_KEY)); if (v === "m" || v === "f") return v; } catch { }
    try { const p = JSON.parse(localStorage.getItem("ht:profile")); if (p?.sex === "f") return "f"; } catch { }
    return "m";
  }

  /* ---------- 部位映射 ---------- */
  const KIND_REGION = { brain: "brain", eyes: "eyes", mouth: "mouth", thyroid: "thyroid", heart: "heart", lungs: "lungs", liver: "liver", gut: "gut",
    metabolism: "metabolism", immune: "immune", kidney: "kidney", repro: "repro", muscle: "muscle", skin: "skin", artery: "heart", vein: "heart", nerve: "brain", lymph: "immune", ligament: "bones", ear: "ears" };
  const REAL = { brain: 0xd9aaa2, eyes: 0xf2efe9, mouth: 0xf3ecdc, thyroid: 0xc9a04a, heart: 0x9e2a2e, lungs: 0xdf9c98, liver: 0x6e2a22, gut: 0xd99a86,
    metabolism: 0xe2b56e, immune: 0x6b2236, kidney: 0x8a2f2c, repro: 0xc98a85, bone: 0xe8dcc2, artery: 0xc0242c, vein: 0x2c4f9c, nerve: 0xf0c93a, lymph: 0x7dbb5e, ligament: 0xdfe3e2, ear: 0xe6cdb8 };
  const KIND_CN = { brain: "脑", eyes: "眼球", mouth: "牙齿与牙龈", thyroid: "肾上腺", heart: "心脏与大血管", lungs: "肺与气道", liver: "肝胆", gut: "消化道",
    metabolism: "胰腺", immune: "脾", kidney: "肾与泌尿", repro: "生殖器官", bone: "骨骼", skin: "皮肤", muscle: "肌肉", artery: "动脉", vein: "静脉", nerve: "神经", lymph: "淋巴", ligament: "韧带与关节软骨", ear: "耳" };
  function regionOfPart(p) {
    if (p.k === "bone") { const n = p.n.toLowerCase(); if (/cervical|axis|atlas|hyoid|thyroid cartilage|cricoid/.test(n)) return "neck"; if (/talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|toe/.test(n)) return "feet"; return "bones"; }
    return KIND_REGION[p.k] || "skin";
  }

  /* ---------- 动作 ----------
     角度（度），局部轴 = 绑定姿势的世界轴：x 指向身体左侧、y 向上、z 向前。"名*" 自动展开成左右两侧（右侧 y、z 取反）。
     屈曲：肩/肘/髋 = −x，膝 = +x，踝背屈 = −x；躯干/颈前屈 = +x，左转 = +y，右侧屈 = +z；左臂外展 = +z，左臂外旋 = +y（上臂按 ZYX 顺序）。
     前臂、前臂远端、手的 y 是绕骨段自身轴的旋前（左侧为负）；手先屈伸再旋转。
     anchor：这些关节保持第 0 帧的位置；ik：这些肢体末端锁定在第 0 帧；ground:"frame" 每帧贴地；root：整体位移；center：躺姿居中；
     props：db 哑铃 / bb 杠铃 / bar 单杠；view：[水平角, 距离, 目标高度]；read：[名称, 类型, 骨, 参照骨] */
  const expand = pose => { const o = {}; for (const [k, v] of Object.entries(pose)) { if (k.endsWith("*")) { const b = k.slice(0, -1); o[b + "L"] = v; o[b + "R"] = [v[0], -(v[1] || 0), -(v[2] || 0)]; } else o[k] = v; } return o; };
  function seq(base, frames) {
    const poses = frames.map(([t, d]) => [t, expand({ ...base, ...d })]);
    const bones = new Set(poses.flatMap(([, p]) => Object.keys(p))), keys = {};
    for (const b of bones) keys[b] = poses.map(([t, p]) => [t, ...(p[b] || [0, 0, 0])]);
    return keys;
  }
  const rep = (base, peak, a = 0.45, b = 0.55) => seq(base, [[0, {}], [a, peak], [b, peak], [1, {}]]);
  const pk = (lo, hi, at = 0.45, hold = 0.12) => [[0, lo], [at, hi], [Math.min(0.99, at + hold), hi * 0.9], [1, lo]];
  const flat = v => [[0, v], [1, v]];
  const FEET = ["footL", "footR"];
  const NEUTRAL = { "forearm*": [0, 30, 0], "forearm2*": [0, 30, 0], "hand*": [0, 30, 0] };       // 对握：掌心相对
  const PRONE = { "forearm*": [0, 60, 0], "forearm2*": [0, 60, 0], "hand*": [0, 60, 0] };          // 正握：掌心向后
  const SUPINE = { pelvis: [-90, 0, 0], "thigh*": [-50, 0, 4], "shin*": [112, 0, 0], "foot*": [30, 0, 0] };  // 仰卧屈膝

  // 正常步态的关节角（步态周期每 5% 一个点，从脚跟着地开始；曲线形状参照临床步态分析的典型值）：髋屈、膝屈、踝背屈
  const GAIT = {
    walk: { hip: [30, 29, 27, 23, 19, 14, 9, 4, 0, -4, -8, -10, -8, -1, 9, 18, 25, 30, 33, 32], knee: [5, 10, 16, 18, 16, 12, 8, 5, 4, 6, 11, 21, 36, 51, 60, 61, 53, 37, 18, 6], ank: [0, -5, -4, 0, 3, 5, 7, 8, 9, 10, 8, 0, -12, -18, -10, -4, 0, 1, 1, 0] },
    run: { hip: [35, 34, 31, 25, 17, 8, 0, -6, -9, -7, 0, 10, 22, 33, 42, 47, 48, 46, 42, 38], knee: [15, 25, 36, 40, 37, 30, 22, 16, 16, 24, 40, 60, 78, 90, 92, 83, 65, 43, 24, 15], ank: [-12, -2, 11, 21, 23, 18, 6, -10, -20, -18, -10, -4, 0, 2, 3, 3, 1, -3, -8, -12] }
  };
  const loopAt = (A, u) => { const n = A.length, f = ((u % 1) + 1) % 1 * n, i = Math.floor(f) % n, w = f - Math.floor(f), p = A[(i + n - 1) % n], a = A[i], b = A[(i + 1) % n], c = A[(i + 2) % n]; return a + 0.5 * w * (b - p + w * (2 * p - 5 * a + 4 * b - c + w * (3 * (a - b) + c - p))); };      // 周期 Catmull-Rom
  function gait(N, o) {
    const k = {}, a = {}, f = fn => Array.from({ length: N + 1 }, (_, i) => [i / N, fn(i / N)]);
    for (const [s, ph] of [["L", 0], ["R", 0.5]]) {
      ["thigh", "shin", "foot", "upperarm", "forearm"].forEach(b => k[b + s] = []);
      for (let i = 0; i <= N; i++) {
        const t = i / N, u = (t + ph) % 1, c = Math.cos(u * 2 * Math.PI);
        const w = 2 * Math.PI * t, G = GAIT[o.g];
        k["thigh" + s].push([t, -loopAt(G.hip, u) - o.lean, -o.prot * Math.sin(w), -o.list * Math.sin(w)]);      // 骨盆的旋转和侧倾在髋关节抵消，脚尖始终朝前
        k["shin" + s].push([t, loopAt(G.knee, u), 0, 0]); k["foot" + s].push([t, -loopAt(G.ank, u), 0, 0]);
        k["upperarm" + s].push([t, o.arm * c, 0, s === "L" ? 5 : -5]); k["forearm" + s].push([t, -o.elbow + o.eSwing * c, s === "L" ? 80 : -80, 0]);      // 掌心朝内
       
      }
    }
    k.pelvis = f(() => 0).map(([t]) => [t, o.lean, o.prot * Math.sin(t * 2 * Math.PI), o.list * Math.sin(t * 2 * Math.PI)]);
    k.chest = f(() => 0).map(([t]) => [t, 0, -o.rot * Math.sin(t * 2 * Math.PI), -o.list * Math.sin(t * 2 * Math.PI)]);
    const both = g => t => Math.max(g(t), g((t + 0.5) % 1)), s = o.int;
    a.gmax = f(both(u => u < 0.15 ? 0.8 * s : u < 0.3 ? 0.35 * s : 0.05)); a.hams = f(both(u => u > 0.85 || u < 0.08 ? 0.8 * s : 0.05));
    a.quads = f(both(u => u < 0.2 ? 0.8 * s : u < 0.3 ? 0.4 * s : 0.05)); a.gastroc = f(both(u => u > 0.3 && u < o.st ? 0.9 * s : 0.05));
    a.soleus = f(both(u => u > 0.25 && u < o.st ? 0.8 * s : 0.05)); a.tibant = f(both(u => u > o.st + 0.05 || u < 0.1 ? 0.7 * s : 0.05));
    a.iliopsoas = f(both(u => u > o.st && u < o.st + 0.2 ? 0.7 * s : 0.05)); a.gmed = f(both(u => u < 0.4 ? 0.6 * s : 0.05)); a.erector = flat(0.25 * s);
    if (o.armsAct) { a.deltoid = flat(0.35); a.lats = flat(0.25); }
    return { k, a };
  }
  const WALK = gait(40, { g: "walk", prot: 5, list: 3.5, eSwing: 7, hip: 25, hipOff: 5, st: 0.55, k0: 6, k1: 12, k2: 56, dor: 9, pf: 18, arm: 18, elbow: 16, lean: 2, rot: 9, int: 1 });
  const RUN = gait(40, { g: "run", prot: 7, list: 4, eSwing: 10, hip: 38, hipOff: 2, st: 0.36, k0: 18, k1: 22, k2: 95, dor: 14, pf: 25, arm: 38, elbow: 85, lean: 8, rot: 14, int: 1.15, armsAct: true });

  const LT = window.HTLITE;      // 公开版：只留训练计划会用到的徒手动作，归到上肢 / 下肢
  const CATS = [["daily", "日常"], ["legs", "下肢"], ["arms", "上肢"], ["core", "核心"], ["flex", "拉伸"], ["gym", "器械"], ...(LT ? [] : [["cc", "六艺"]])];
  const ACTIONS = [
    // ———— 日常 ————
    { id: "idle", c: "daily", n: "站立", dur: 4, note: "",
      keys: seq({ "upperarm*": [0, 0, 3] }, [[0, {}], [0.5, { chest: [-2, 0, 0] }], [1, {}]]), act: {}, read: [] },
    { id: "walk", c: "daily", n: "走路", dur: 1.15, loopy: true, ground: "frame", view: [1.0, 4.3, 0.9], keys: WALK.k, act: WALK.a,
      note: "一个步态周期：脚跟着地时，臀大肌和腘绳肌负责减速；支撑期股四头肌稳住膝盖，臀中肌稳住骨盆；蹬地靠小腿三头肌；摆动期胫骨前肌把脚尖勾起来。每天走 7000–9000 步，全因死亡风险的下降最明显。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["左膝", "j", "shinL", "thighL"]] },
    { id: "run", c: "daily", n: "跑步", dur: 0.72, loopy: true, ground: "frame", view: [1.1, 4.3, 0.9], keys: RUN.k, act: RUN.a,
      note: "跑步每一步都有腾空期，着地冲击约为体重的 2–3 倍。跟腱和足弓像弹簧一样储存弹性势能，小腿三头肌和臀大肌负责推进。轻松跑（能说话的强度）属于 Zone 2，是有氧基础的主要来源。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["左膝", "j", "shinL", "thighL"], ["左肘", "j", "forearmL", "upperarmL"]] },
    { id: "breathe", c: "daily", n: "深呼吸", dur: 6, keepMode: true, view: [0.5, 2.6, 1.15],
      keys: rep({ "upperarm*": [0, 0, 3] }, { spine2: [-3, 0, 0], chest: [-4, 0, 0], "clav*": [0, 0, 4], neck: [-3, 0, 0] }, 0.42, 0.52),
      scale: { chest: [[0, 1, 1, 1], [0.42, 1.05, 1.02, 1.08], [0.52, 1.05, 1.02, 1.08], [1, 1, 1, 1]] },
      act: { diaphragm: [[0, 0.1], [0.32, 1], [0.48, 0.3], [1, 0.05]], intercostal: [[0, 0.1], [0.4, 0.8], [0.55, 0.15], [1, 0.05]], scalene: [[0, 0], [0.38, 0.55], [0.52, 0.05], [1, 0]],
        sternocleido: [[0, 0], [0.42, 0.3], [0.55, 0], [1, 0]], abs: [[0, 0], [0.62, 0], [0.88, 0.35], [1, 0]], obliques: [[0, 0], [0.62, 0], [0.88, 0.3], [1, 0]] },
      note: "吸气靠膈肌下沉和肋间外肌把肋骨抬起，胸腔变大，肺跟着扩张；平静呼气是被动回弹，用力呼气才会用到腹肌。每分钟 5–6 次的慢呼吸能提高 HRV，让副交感神经占上风（H3 稳态）。",
      read: [["胸廓扩张", "scale", "chest"]] },
    { id: "neck", c: "daily", n: "颈部活动", dur: 7, view: [0.8, 2.2, 1.45],
      keys: seq({ "upperarm*": [0, 0, 3] }, [[0, {}], [0.12, { neck: [22, 0, 0], head: [18, 0, 0] }], [0.24, {}], [0.36, { neck: [-20, 0, 0], head: [-18, 0, 0] }], [0.48, {}],
        [0.6, { neck: [0, 32, 0], head: [0, 32, 0] }], [0.72, {}], [0.84, { neck: [0, 0, 16], head: [0, 0, 16] }], [1, {}]]),
      act: { sternocleido: [[0, 0.05], [0.12, 0.7], [0.24, 0.05], [0.6, 0.8], [0.72, 0.05], [0.84, 0.5], [1, 0.05]], splenius: [[0, 0.05], [0.36, 0.9], [0.48, 0.05], [0.6, 0.6], [0.72, 0.05], [1, 0.05]],
        trapezius: [[0, 0.05], [0.36, 0.6], [0.48, 0.05], [0.84, 0.5], [1, 0.05]], scalene: [[0, 0], [0.12, 0.4], [0.24, 0], [0.84, 0.7], [1, 0]], levator: [[0, 0], [0.84, 0.5], [1, 0]] },
      note: "依次是低头、仰头、转头、侧屈。低头 60° 时，颈椎承受的负荷相当于 27 kg。长时间看手机，后侧的头夹肌、斜方肌一直被拉长做功，这是「颈部前伸」的来源。每 30–60 分钟活动一次就够了。",
      read: [["头颈角度", "j", "head", "chest"]] },
    { id: "jacks", c: "daily", n: "开合跳", dur: 0.95, loopy: true, ground: "frame", view: [0.2, 4.6, 0.95],
      keys: seq({ "upperarm*": [0, 0, 4] }, [[0, { "shin*": [14, 0, 0], "thigh*": [-8, 0, 0] }], [0.25, { "thigh*": [0, 0, 8], "upperarm*": [0, 0, 90], "clav*": [0, 0, 8] }], [0.5, { "thigh*": [-8, 0, 15], "shin*": [14, 0, 0], "upperarm*": [0, 0, 160], "clav*": [0, 0, 22] }],
        [0.75, { "thigh*": [0, 0, 8], "upperarm*": [0, 0, 90], "clav*": [0, 0, 8] }], [1, { "shin*": [14, 0, 0], "thigh*": [-8, 0, 0] }]]),
      root: [[0, 0, 0, 0], [0.25, 0, 0.08, 0], [0.47, 0, 0, 0], [0.53, 0, 0, 0], [0.75, 0, 0.08, 0], [0.97, 0, 0, 0], [1, 0, 0, 0]],
      act: { deltoid: [[0, 0.2], [0.4, 0.9], [0.5, 0.6], [0.6, 0.3], [1, 0.2]], rotcuff: flat(0.3), lats: [[0, 0.2], [0.6, 0.2], [0.9, 0.7], [1, 0.2]], gmed: [[0, 0.1], [0.4, 0.8], [0.55, 0.2], [1, 0.1]],
        adductors: [[0, 0.5], [0.5, 0.1], [0.9, 0.8], [1, 0.5]], gastroc: [[0, 0.8], [0.12, 0.9], [0.3, 0.1], [0.5, 0.8], [0.62, 0.9], [0.8, 0.1], [1, 0.8]], soleus: flat(0.5), quads: [[0, 0.6], [0.25, 0.2], [0.5, 0.6], [0.75, 0.2], [1, 0.6]] },
      note: "全身性的有氧动作：髋外展靠臀中肌，并腿靠内收肌；手臂上举靠三角肌，下放靠背阔肌；每次落地，小腿三头肌和股四头肌都在离心缓冲。是很好的热身动作。",
      read: [["肩外展", "jn", "upperarmL", "spine2"], ["髋外展", "jn", "thighL", "pelvis"]] },
    // ———— 下肢 ————
    { id: "squat", c: "legs", n: "深蹲", dur: 3.4, anchor: FEET, view: [1.05, 4.2, 0.8],
      keys: rep({ "upperarm*": [0, 0, 3] }, { pelvis: [46, 0, 0], spine: [-6, 0, 0], "thigh*": [-138, 0, 6], "shin*": [116, 0, 0], "foot*": [-24, 0, 0], "upperarm*": [-112, 0, 0] }),
      act: { quads: [[0, 0.15], [0.45, 0.7], [0.6, 1], [1, 0.15]], gmax: [[0, 0.05], [0.45, 0.5], [0.62, 1], [1, 0.05]], adductors: [[0, 0.05], [0.5, 0.6], [0.62, 0.8], [1, 0.05]],
        hams: pk(0, 0.35, 0.55), erector: pk(0.2, 0.7, 0.5), abs: pk(0.1, 0.4, 0.5), soleus: pk(0.1, 0.3, 0.5), deltoid: pk(0, 0.3) },
      note: "髋、膝、踝三个关节一起屈曲。股四头肌负责伸膝，臀大肌和内收肌负责伸髋，竖脊肌让脊柱保持中立。起身的前半段最吃力。对应 H2 超量恢复。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"], ["踝背屈", "ank", "footL", "shinL"]] },
    { id: "lunge", c: "legs", n: "弓步蹲", dur: 3.2, ik: ["legL", "legR"], view: [1.45, 4.2, 0.75],
      keys: rep({ thighL: [-28, 0, 0], shinL: [4, 0, 0], footL: [24, 0, 0], thighR: [22, 0, 0], shinR: [8, 0, 0], footR: [12, 0, 0], toesR: [-42, 0, 0], "upperarm*": [0, 0, 3] },
        { thighL: [-85, 0, 0], shinL: [90, 0, 0], footL: [-5, 0, 0], thighR: [5, 0, 0], shinR: [95, 0, 0], footR: [10, 0, 0], toesR: [-60, 0, 0], spine: [-3, 0, 0] }),
      root: [[0, 0, 0, 0], [0.45, 0, -0.33, 0.03], [0.55, 0, -0.33, 0.03], [1, 0, 0, 0]],
      act: { quads: [[0, 0.2], [0.45, 0.8], [0.6, 1], [1, 0.2]], gmax: [[0, 0.1], [0.5, 0.7], [0.62, 0.95], [1, 0.1]], adductors: pk(0.1, 0.6, 0.5), gmed: pk(0.2, 0.7, 0.5), hams: pk(0.05, 0.3, 0.55), soleus: pk(0.2, 0.4) },
      note: "单侧下肢训练：前腿的股四头肌和臀大肌是主力，臀中肌和内收肌负责稳住骨盆，防止膝盖内扣。能暴露左右两侧的力量差，也比双腿深蹲更接近走路和爬楼梯的真实场景。",
      read: [["前膝屈曲", "j", "shinL", "thighL"], ["后膝屈曲", "j", "shinR", "thighR"]] },
    { id: "hinge", c: "legs", n: "罗马尼亚硬拉", dur: 3.4, anchor: FEET, props: ["db"], view: [1.3, 4.2, 0.8],
      keys: rep(NEUTRAL, { pelvis: [60, 0, 0], "thigh*": [-70, 0, 0], "shin*": [32, 0, 0], "foot*": [-22, 0, 0], "upperarm*": [-60, 0, 0], neck: [-18, 0, 0] }),
      act: { hams: [[0, 0.1], [0.45, 0.8], [0.6, 1], [1, 0.1]], gmax: [[0, 0.05], [0.5, 0.6], [0.62, 1], [1, 0.05]], erector: pk(0.2, 0.9, 0.5), lats: pk(0.05, 0.4, 0.5),
        forearmflex: pk(0.3, 0.5, 0.5), trapezius: pk(0.1, 0.4, 0.5) },
      note: "髋铰链的动作模式：髋往后推，躯干前倾，脊柱保持中立。腘绳肌和臀大肌一边被拉长一边发力，竖脊肌做等长收缩。学会这个模式，弯腰搬重物时腰椎更安全。",
      read: [["躯干前倾", "w", "spine2"], ["膝屈曲", "j", "shinL", "thighL"]] },
    { id: "deadlift", c: "legs", n: "传统硬拉", dur: 6, anchor: FEET, ik: ["legL", "legR"], props: ["bb"], view: [1.25, 4.3, 0.8],
      keys: rep({ ...PRONE, "thigh*": [0, 0, 5], "upperarm*": [-4, 0, 1] }, { pelvis: [73, 0, 0], spine: [-4, 0, 0], spine2: [-3, 0, 0], "thigh*": [-133, 0, 5], "shin*": [100, 0, 0], "foot*": [-38, 0, 0], "upperarm*": [-65, 0, 1], neck: [-28, 0, 0] }),
      act: { gmax: [[0, 0.1], [0.5, 0.6], [0.62, 1], [1, 0.1]], hams: pk(0.1, 0.9, 0.55), quads: pk(0.1, 0.7, 0.55), erector: pk(0.3, 1, 0.5), trapezius: pk(0.3, 0.7, 0.55),
        lats: pk(0.1, 0.6, 0.5), forearmflex: pk(0.5, 0.9, 0.5), adductors: pk(0.05, 0.5, 0.55) },
      note: "从地面拉起杠铃，几乎全身的后侧链都在工作：臀大肌、腘绳肌伸髋，股四头肌伸膝，竖脊肌维持脊柱中立，背阔肌把杠铃贴紧身体，斜方肌和前臂负责握住。是负荷最大的复合动作之一。演示重量：男 40 kg，女 25 kg。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"]] },
    { id: "bridge", c: "legs", n: "臀桥", dur: 3, center: true, anchor: ["chest"], ik: ["legL", "legR"], sup: "foot|toes|spine2|chest|head", view: [1.3, 4.0, 0.25],
      keys: rep({ ...SUPINE, "upperarm*": [0, 0, 8] }, { pelvis: [-113, 0, 0], spine2: [4, 0, 0], chest: [7, 0, 0], neck: [18, 0, 0], "thigh*": [-8, 0, 4], "shin*": [100, 0, 0], "foot*": [30, 0, 0] }),
      act: { gmax: [[0, 0.1], [0.4, 1], [0.6, 0.9], [1, 0.1]], hams: pk(0.05, 0.55), erector: pk(0.05, 0.5), gmed: pk(0.05, 0.4), adductors: pk(0, 0.25) },
      note: "仰卧伸髋，臀大肌是主力，腘绳肌协助。久坐会让臀肌「失忆」、髋屈肌变紧，臀桥是最简单的激活方法，对下背痛的康复也常用。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"]] },
    { id: "calf", c: "legs", n: "提踵", dur: 2.2, anchor: ["toesL", "toesR"], view: [1.1, 4.0, 0.8],
      keys: rep({}, { "foot*": [38, 0, 0], "toes*": [-38, 0, 0] }),
      act: { gastroc: [[0, 0.1], [0.4, 1], [0.55, 0.9], [1, 0.1]], soleus: [[0, 0.1], [0.4, 0.9], [1, 0.1]], calf_tendon: [[0, 0.1], [0.4, 0.9], [1, 0.1]], fibularis: pk(0.05, 0.4, 0.4) },
      note: "踝关节跖屈，以前脚掌为支点把身体顶起来。腓肠肌和比目鱼肌通过跟腱发力。小腿肌肉也是「第二心脏」，每次收缩都会把下肢静脉血往回泵。",
      read: [["踝跖屈", "ank", "footL", "shinL"]] },
    // ———— 上肢 ————
    { id: "curl", c: "arms", n: "弯举", dur: 2.6, anchor: FEET, props: ["db"], view: [0.75, 4.0, 0.95],
      keys: rep({}, { "forearm*": [-138, 0, 0], "upperarm*": [-12, 0, 0] }),
      act: { biceps: [[0, 0.2], [0.4, 1], [0.55, 0.8], [1, 0.2]], brachialis: [[0, 0.2], [0.4, 1], [0.55, 0.8], [1, 0.2]], brachiorad: pk(0.1, 0.7, 0.4), forearmflex: pk(0.2, 0.45, 0.4), deltoid: pk(0, 0.2) },
      note: "肘关节屈曲。肱二头肌、肱肌和肱桡肌向心收缩，把前臂拉起来；放下时它们离心收缩，控制下落速度。离心阶段放慢，肌肥大的刺激更强。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "raise", c: "arms", n: "侧平举", dur: 2.8, anchor: FEET, props: ["db"], view: [0.15, 4.4, 0.95],
      keys: rep(NEUTRAL, { "upperarm*": [0, 0, 86], "forearm*": [-12, 30, 0], "clav*": [0, 0, 10] }),
      act: { deltoid: [[0, 0.1], [0.45, 1], [0.55, 0.85], [1, 0.1]], rotcuff: [[0, 0.2], [0.2, 0.9], [0.5, 0.6], [1, 0.2]], trapezius: pk(0.1, 0.7, 0.5), serratus: pk(0.05, 0.5, 0.5) },
      note: "肩关节外展到水平。主力是三角肌中束；冈上肌负责启动的前 15°；斜方肌和前锯肌让肩胛骨一起向上旋转（肩肱节律约 2:1）。",
      read: [["肩外展", "jn", "upperarmL", "spine2"]] },
    { id: "press", c: "arms", n: "推举", dur: 3, anchor: FEET, props: ["db"], view: [0.35, 4.4, 1.0],
      keys: seq({ "upperarm*": [0, 90, 85], "forearm*": [-100, 80, 0] }, [[0, {}], [0.45, { "upperarm*": [0, 90, 148], "forearm*": [-8, 80, 0], "clav*": [0, 0, 24] }], [0.55, { "upperarm*": [0, 90, 148], "forearm*": [-8, 80, 0], "clav*": [0, 0, 24] }], [1, {}]]),
      act: { deltoid: [[0, 0.4], [0.3, 1], [0.5, 0.7], [1, 0.4]], triceps: [[0, 0.2], [0.4, 0.9], [0.55, 0.6], [1, 0.2]], trapezius: pk(0.2, 0.7, 0.45), serratus: pk(0.2, 0.7, 0.45),
        rotcuff: flat(0.4), abs: flat(0.25), erector: flat(0.25) },
      note: "把重量推过头顶：三角肌（前束、中束）和肱三头肌是主力；上举到顶时，斜方肌和前锯肌让肩胛骨上回旋，给肩关节腾出空间。核心要绷紧，防止腰椎过伸。",
      read: [["肩外展", "jn", "upperarmL", "spine2"], ["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "row", c: "arms", n: "俯身划船", dur: 2.8, anchor: FEET, props: ["db"], view: [1.35, 4.2, 0.85],
      keys: rep({ ...NEUTRAL, pelvis: [50, 0, 0], "thigh*": [-58, 0, 0], "shin*": [22, 0, 0], "foot*": [-14, 0, 0], "upperarm*": [-50, 0, -10], neck: [-25, 0, 0] },
        { "upperarm*": [18, 0, -8], "forearm*": [-95, 30, 0], "clav*": [0, 14, 0] }),
      act: { lats: [[0, 0.15], [0.4, 1], [0.55, 0.8], [1, 0.15]], rhomboid: pk(0.1, 0.9, 0.42), trapezius: pk(0.15, 0.8, 0.42), teres: pk(0.1, 0.7, 0.42), deltoid: pk(0.05, 0.5, 0.42),
        biceps: pk(0.1, 0.6, 0.42), brachialis: pk(0.1, 0.6, 0.42), erector: flat(0.6), hams: flat(0.35), gmax: flat(0.25) },
      note: "俯身保持髋铰链姿势，把哑铃拉向腰侧：背阔肌、大圆肌把上臂往后拉，菱形肌和斜方肌中束让肩胛骨后缩。和推的动作做量相当，可以平衡久坐带来的圆肩。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["躯干前倾", "w", "spine2"]] },
    { id: "pushup", c: "arms", n: "俯卧撑", dur: 2.6, center: true, anchor: ["toesL", "toesR"], ik: ["armL", "armR"], grip: 0, sup: "hand|toes|foot|^[tf][himrl]\\d", view: [1.15, 4.3, 0.3],
      keys: rep({ ...PRONE, pelvis: [70, 0, 0], "foot*": [12, 0, 0], "toes*": [-75, 0, 0], "upperarm*": [-70, 0, 10], "hand*": [90, 60, 0], neck: [-10, 0, 0] },
        { pelvis: [86, 0, 0], "upperarm*": [-15, 0, 40], "forearm*": [-85, 60, 0] }),
      act: { pectoralis: [[0, 0.3], [0.45, 0.8], [0.6, 1], [1, 0.3]], triceps: [[0, 0.3], [0.5, 0.6], [0.7, 1], [1, 0.3]], deltoid: pk(0.3, 0.7, 0.55), serratus: pk(0.3, 0.6, 0.6),
        pecminor: pk(0.1, 0.3), abs: flat(0.55), obliques: flat(0.4), quads: flat(0.3), gmax: flat(0.25) },
      note: "像一块会动的平板：胸大肌、三角肌前束、肱三头肌负责推起身体，前锯肌让肩胛骨贴住胸廓，腹肌和臀肌让身体保持一条直线。连续能做的俯卧撑次数，和中年男性的心血管事件风险负相关。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["身体倾角", "w", "spine2"]] },
    { id: "pullup", c: "arms", n: "引体向上", dur: 3, anchor: ["handL", "handR"], lift: 0.25, props: ["bar"], view: [0.55, 5.6, 1.5],
      keys: rep({ "upperarm*": [-165, 0, -18], "clav*": [0, 0, 22], "thigh*": [-12, 0, 0], "shin*": [25, 0, 0], "foot*": [15, 0, 0] },
        { "upperarm*": [-30, 0, 22], "clav*": [0, -6, 0], "forearm*": [-130, 0, 0], neck: [-10, 0, 0], "thigh*": [-20, 0, 0], "shin*": [35, 0, 0] }),
      act: { lats: [[0, 0.3], [0.4, 1], [0.55, 0.8], [1, 0.3]], biceps: pk(0.2, 0.9, 0.42), brachialis: pk(0.2, 0.9, 0.42), teres: pk(0.2, 0.7, 0.42), rhomboid: pk(0.1, 0.6, 0.45),
        trapezius: pk(0.1, 0.5, 0.45), forearmflex: flat(0.8), brachiorad: pk(0.2, 0.6, 0.42), abs: flat(0.3), pecminor: pk(0, 0.25) },
      note: "反手引体（掌心朝向自己）：背阔肌和大圆肌把上臂往下拉，肱二头肌和肱肌屈肘，前臂屈肌一直在握紧。能拉起自己的体重，说明相对力量足够。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["肩屈曲", "jn", "upperarmL", "spine2"]] },
    // ———— 核心 ————
    { id: "crunch", c: "core", n: "卷腹", dur: 2.6, center: true, anchor: ["pelvis"], view: [1.3, 3.8, 0.25],
      keys: rep({ ...SUPINE, "upperarm*": [-20, 0, 8], neck: [8, 0, 0] }, { spine: [8, 0, 0], spine2: [11, 0, 0], chest: [13, 0, 0], neck: [22, 0, 0], "upperarm*": [-38, 0, 8] }),
      act: { abs: [[0, 0.1], [0.4, 1], [0.55, 0.85], [1, 0.1]], obliques: pk(0.05, 0.6, 0.42), iliopsoas: pk(0, 0.2), sternocleido: pk(0.05, 0.4) },
      note: "腹直肌把胸廓拉向骨盆，脊柱一节节屈曲。只需要抬起肩胛骨，不用坐起来；完全坐起来时，主力会换成髂腰肌，对腰椎的压力也更大。",
      read: [["躯干屈曲", "j", "chest", "pelvis"]] },
    { id: "plank", c: "core", n: "平板支撑", dur: 4, center: true, anchor: ["forearmL", "forearmR"], grip: 0.1, sup: "forearm|radius|hand|toes|foot", view: [1.15, 4.3, 0.3],
      keys: seq({ ...NEUTRAL, pelvis: [78, 0, 0], "foot*": [10, 0, 0], "toes*": [-75, 0, 0], "upperarm*": [-78, 0, 6], "forearm*": [-90, 30, 0], neck: [-12, 0, 0] },
        [[0, {}], [0.25, { thighL: [18, 0, 0] }], [0.5, {}], [0.75, { thighR: [18, 0, 0] }], [1, {}]]),
      act: { abs: flat(0.8), obliques: flat(0.7), serratus: flat(0.5), deltoid: flat(0.45), quads: flat(0.4), erector: flat(0.3), gmax: [[0, 0.3], [0.25, 0.95], [0.5, 0.3], [0.75, 0.95], [1, 0.3]] },
      note: "抗伸展的核心训练：腹直肌、腹横肌和腹斜肌一起对抗重力，不让腰塌下去。交替抬腿时，骨盆还要对抗旋转。比卷腹对腰椎更友好。",
      read: [["身体倾角", "w", "spine2"]] },
    { id: "twist", c: "core", n: "站姿转体", dur: 3.2, anchor: FEET, view: [0.6, 3.6, 1.15],
      keys: seq({ "upperarm*": [-22, -41, -4], "forearm*": [-96, 40, 0], "hand*": [0, -20, 0] }, [[0, {}], [0.25, { spine: [0, 10, 0], spine2: [0, 14, 0], chest: [0, 14, 0], neck: [0, 8, 0] }], [0.5, {}],
        [0.75, { spine: [0, -10, 0], spine2: [0, -14, 0], chest: [0, -14, 0], neck: [0, -8, 0] }], [1, {}]]),
      act: { obliques: [[0, 0.1], [0.25, 0.9], [0.5, 0.1], [0.75, 0.9], [1, 0.1]], erector: flat(0.3), ql: flat(0.25), deltoid: flat(0.35) },
      note: "胸椎旋转：一侧的腹外斜肌和对侧的腹内斜肌一起发力。腰椎本身几乎不能旋转（每节只有 1–2°），所以旋转主要应该来自胸椎和髋。",
      read: [["躯干旋转", "yaw", "chest"]] },
    // ———— 参考常见健身动作清单补充，角度自行编写 ————
    { id: "highknees", c: "daily", n: "高抬腿", dur: 0.8, loopy: true, ground: "frame", view: [1.1, 4.3, 0.9],
      keys: (() => { const N = 32, k = {}, P = 2 * Math.PI; for (const [s, ph] of [["L", 0], ["R", 0.5]]) for (const b of ["thigh", "shin", "foot", "upperarm", "forearm"]) k[b + s] = Array.from({ length: N + 1 }, (_, i) => { const t = i / N, u = Math.max(0, Math.sin((t + ph) * P)) ** 1.3, w = Math.sin((t + ph) * P);
        return b === "thigh" ? [t, -6 - 82 * u, 0, 0] : b === "shin" ? [t, 12 + 84 * u, 0, 0] : b === "foot" ? [t, -6 + 6 * u, 0, 0] : b === "upperarm" ? [t, 34 * w, 0, s === "L" ? 5 : -5] : [t, -88, s === "L" ? 80 : -80, 0]; }); return k; })(), act: {},
      note: "原地跑的强化版：髂腰肌和股直肌把大腿抬到水平，支撑腿的臀中肌稳住骨盆，小腿三头肌负责弹起。心率上得很快，适合热身或间歇。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["左膝", "j", "shinL", "thighL"]] },
    { id: "jumpsquat", c: "legs", n: "跳跃深蹲", dur: 2.2, ground: "frame", air: [0.46, 0.65], view: [1.1, 4.8, 1.0],
      keys: seq({ "upperarm*": [0, 0, 5], "forearm*": [-12, 80, 0] }, [[0, {}], [0.28, { pelvis: [40, 0, 0], "thigh*": [-104, 0, 6], "shin*": [92, 0, 0], "foot*": [-28, 0, 0], "upperarm*": [38, 0, 6] }], [0.34, { pelvis: [40, 0, 0], "thigh*": [-104, 0, 6], "shin*": [92, 0, 0], "foot*": [-28, 0, 0], "upperarm*": [34, 0, 6] }],
        [0.46, { pelvis: [4, 0, 0], "thigh*": [-4, 0, 3], "shin*": [4, 0, 0], "foot*": [36, 0, 0], "toes*": [-30, 0, 0], "upperarm*": [-125, 0, 6] }], [0.56, { pelvis: [4, 0, 0], "thigh*": [-12, 0, 3], "shin*": [18, 0, 0], "foot*": [30, 0, 0], "upperarm*": [-135, 0, 8] }],
        [0.65, { pelvis: [8, 0, 0], "thigh*": [-24, 0, 4], "shin*": [28, 0, 0], "foot*": [8, 0, 0], "upperarm*": [-80, 0, 8] }], [0.77, { pelvis: [34, 0, 0], "thigh*": [-84, 0, 6], "shin*": [78, 0, 0], "foot*": [-28, 0, 0], "upperarm*": [-20, 0, 6] }], [1, {}]]), act: {},
      note: "先下蹲蓄力，再用臀大肌、股四头肌和小腿三头肌在不到 0.3 秒内一起蹬地。离地后重心只受重力，走的是抛物线。落地时屈髋屈膝缓冲，膝盖不内扣；膝或跟腱不舒服时先别做。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"], ["踝", "ank", "footL", "shinL"]] },
    { id: "sidelunge", c: "legs", n: "侧弓步", dur: 3.4, ik: ["legL", "legR"], view: [0.25, 4.4, 0.8],
      keys: rep({ thighL: [0, 0, 24], thighR: [0, 0, -24], footL: [0, 0, -24], footR: [0, 0, 24], "upperarm*": [-20, 0, 4], "forearm*": [-60, 80, 0] },
        { pelvis: [34, 0, 0], spine: [-4, 0, 0], thighL: [-100, 0, 30], shinL: [88, 0, 0], thighR: [-34, 0, -42], shinR: [0, 0, 0], "upperarm*": [-68, 0, 4], "forearm*": [-50, 80, 0] }), root: [[0, 0, 0, 0], [0.45, 0.24, -0.21, -0.15], [0.55, 0.24, -0.21, -0.15], [1, 0, 0, 0]], act: {},
      note: "侧向的单腿深蹲：屈膝那条腿的股四头肌、臀大肌出力，伸直那条腿的内收肌被拉长并控制回程。能补上日常几乎没有的左右方向力量。",
      read: [["左髋屈曲", "jn", "thighL", "pelvis"], ["左膝屈曲", "j", "shinL", "thighL"]] },
    { id: "frontraise", c: "arms", n: "前平举", dur: 2.8, anchor: FEET, props: ["db"], view: [1.05, 3.6, 1.1],
      keys: rep({ ...PRONE, "upperarm*": [-4, 0, 6], "forearm*": [-8, 60, 0] }, { "upperarm*": [-88, 0, 4] }), act: {},
      note: "三角肌前束和胸大肌锁骨部把手臂向前抬起，前锯肌和斜方肌让肩胛骨跟着上旋。抬到与肩同高就够。演示重量每只 5 kg。",
      read: [["肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "triext", c: "arms", n: "颈后臂屈伸", dur: 2.8, anchor: FEET, props: ["db"], view: [1.2, 3.8, 1.3],
      keys: rep({ ...NEUTRAL, "upperarm*": [-168, 0, -6], "forearm*": [-12, 30, 0] }, { "upperarm*": [-160, 0, 0], "forearm*": [-112, 30, 0] }), act: {},
      note: "手臂举过头顶时，肱三头肌长头被充分拉长，在拉长状态下发力，对它的刺激比下压更大。上臂保持不动，只有肘在动。演示重量每只 5 kg。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "reversefly", c: "arms", n: "俯身飞鸟", dur: 2.8, anchor: FEET, props: ["db"], view: [0.7, 4, 0.95],
      keys: (() => { const lean = { pelvis: [64, 0, 0], spine: [-2, 0, 0], "thigh*": [-76, 0, 3], "shin*": [32, 0, 0], "foot*": [-20, 0, 0], neck: [-14, 0, 0], ...NEUTRAL }; return seq(lean, [[0, { "upperarm*": [-72, 4, 0], "forearm*": [-14, 30, 0] }], [0.45, { "upperarm*": [-82, 78, 0], "forearm*": [-14, 30, 0] }], [0.55, { "upperarm*": [-82, 78, 0], "forearm*": [-14, 30, 0] }], [1, { "upperarm*": [-72, 4, 0], "forearm*": [-14, 30, 0] }]]); })(), act: {},
      note: "三角肌后束、菱形肌和斜方肌中束把手臂向两侧打开。久坐含胸的人这一块最弱，重量要轻，别用腰甩。演示重量每只 4 kg。",
      read: [["躯干前倾", "w", "spine2"], ["手臂离躯干", "jn", "upperarmL", "spine2"]] },
    { id: "legraise", c: "core", n: "仰卧举腿", dur: 3.2, center: true, anchor: ["chest"], sup: "pelvis|spine|chest|head|arm|hand|radius", view: [1.3, 3.8, 0.3],
      keys: rep({ pelvis: [-90, 0, 0], "thigh*": [-12, 0, 1], "shin*": [6, 0, 0], "foot*": [30, 0, 0], "upperarm*": [6, 0, 12], ...PRONE }, { "thigh*": [-80, 0, 1], "shin*": [20, 0, 0] }), act: {},
      note: "髂腰肌和股直肌把腿抬起来，腹直肌的任务是压住骨盆、不让腰离地。腰拱起来就说明腹肌顶不住了，可以屈膝做。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"]] },
    { id: "superman", c: "core", n: "俯卧挺身", dur: 3, center: true, anchor: ["pelvis"], sup: "pelvis|spine", view: [1.3, 3.8, 0.3],
      keys: rep({ pelvis: [90, 0, 0], "foot*": [45, 0, 0], "upperarm*": [-160, 0, -10], "forearm*": [-6, 110, 0], neck: [-8, 0, 0] }, { spine: [-8, 0, 0], spine2: [-10, 0, 0], chest: [-10, 0, 0], neck: [-12, 0, 0], "thigh*": [16, 0, 3], "upperarm*": [-172, 0, -10] }), act: {},
      note: "竖脊肌、多裂肌把上身抬起，臀大肌和腘绳肌把腿抬起，整条后侧链同时工作。幅度不用大，抬起来停一秒。",
      read: [["躯干倾角", "w", "chest"]] },
    { id: "climber", c: "core", n: "登山跑", dur: 1.7, center: true, anchor: ["handL", "handR"], grip: 0, sup: "hand|toes|foot|^[tf][himrl]\\d", view: [1.15, 4.3, 0.35],
      keys: seq({ ...PRONE, pelvis: [85, 0, 0], "thigh*": [-23, 0, 0], "foot*": [16, 0, 0], "toes*": [-75, 0, 0], "upperarm*": [-85, 0, 8], "hand*": [90, 60, 0], neck: [-12, 0, 0] },
        [[0, {}], [0.13, { thighL: [-54, 0, 0], shinL: [116, 0, 0], footL: [24, 0, 0], toesL: [0, 0, 0] }], [0.25, { thighL: [-122, 0, 0], shinL: [140, 0, 0], footL: [-6, 0, 0], toesL: [0, 0, 0] }], [0.37, { thighL: [-54, 0, 0], shinL: [116, 0, 0], footL: [24, 0, 0], toesL: [0, 0, 0] }],
          [0.5, {}], [0.63, { thighR: [-54, 0, 0], shinR: [116, 0, 0], footR: [24, 0, 0], toesR: [0, 0, 0] }], [0.75, { thighR: [-122, 0, 0], shinR: [140, 0, 0], footR: [-6, 0, 0], toesR: [0, 0, 0] }], [0.87, { thighR: [-54, 0, 0], shinR: [116, 0, 0], footR: [24, 0, 0], toesR: [0, 0, 0] }], [1, {}]]), act: {},
      note: "在俯卧撑的起始姿势上交替提膝。腹肌和前锯肌稳住躯干，髂腰肌负责把腿拉上来，心率升得很快。臀部别翘高，腰别塌。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["左膝", "j", "shinL", "thighL"]] },
    { id: "sideplank", c: "core", n: "侧平板", dur: 3.6, center: true, anchor: ["footL"], grip: 0.1, sup: "forearmL|radiusL|handL|footL|toesL", view: [0.2, 4.2, 0.35],
      keys: rep({ pelvis: [0, 0, -75], spine: [0, 0, 0], thighR: [0, 0, 2], upperarmL: [0, 0, 76], forearmL: [-90, 90, 0], forearmR: [0, -80, 0], upperarmR: [0, 0, -10], neck: [0, 0, 6] }, { pelvis: [0, 0, -76], spine: [0, 0, 1.5], spine2: [0, 0, 1.5], upperarmL: [0, 0, 75] }), act: {},
      note: "身体侧撑成一条直线，靠下方那一侧的腹斜肌、腰方肌和臀中肌不让骨盆掉下去。对腰椎压力小，是麦吉尔（McGill）护腰三件套之一。",
      read: [["身体倾角", "w", "spine2"]] },
    { id: "russian", c: "core", n: "俄罗斯转体", dur: 2.8, center: true, anchor: ["pelvis"], sup: "pelvis|foot|toes", view: [0.9, 3.9, 0.45],
      keys: seq({ ...NEUTRAL, pelvis: [-38, 0, 0], spine: [6, 0, 0], spine2: [8, 0, 0], neck: [8, 0, 0], "thigh*": [-94, 0, 4], "shin*": [118, 0, 0], "foot*": [16, 0, 0], "upperarm*": [-46, 0, -6], "forearm*": [-62, 30, 0] },
        [[0, {}], [0.25, { spine: [6, 9, 0], spine2: [8, 14, 0], chest: [0, 14, 0] }], [0.5, {}], [0.75, { spine: [6, -9, 0], spine2: [8, -14, 0], chest: [0, -14, 0] }], [1, {}]]), act: {},
      note: "坐姿后仰，靠腹直肌撑住躯干，腹内外斜肌轮流把胸廓转向两侧。转动主要来自胸椎，腰椎每节只能转一两度，所以别用甩的。",
      read: [["躯干后仰", "w", "spine2"]] },
    { id: "situp", c: "core", n: "仰卧起坐", dur: 3, center: true, anchor: ["pelvis"], ik: ["legL", "legR"], sup: "pelvis|spine|chest|head|foot|toes", view: [1.3, 3.9, 0.4],
      keys: rep({ ...SUPINE, "upperarm*": [-30, 0, 8], "forearm*": [-20, 80, 0], neck: [8, 0, 0] }, { pelvis: [-32, 0, 0], spine: [12, 0, 0], spine2: [12, 0, 0], chest: [8, 0, 0], neck: [10, 0, 0], "thigh*": [-108, 0, 4], "upperarm*": [-62, 0, 8] }), act: {},
      note: "前半程和卷腹一样由腹直肌卷起上身，肩胛离地以后主要靠髂腰肌屈髋。髂腰肌连着腰椎，做的时候腰会受到明显的压力；腰不舒服的人改做卷腹或平板支撑。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["躯干屈曲", "j", "chest", "pelvis"]] },
    { id: "catcow", c: "flex", n: "猫牛式", dur: 5, center: true, anchor: ["shinL", "shinR"], ik: ["armL", "armR"], grip: 0, sup: "hand|shin|foot|toes|^[tf][himrl]\\d", view: [1.3, 3.9, 0.4],
      keys: seq({ ...PRONE, pelvis: [90, 0, 0], "thigh*": [-90, 0, 0], "shin*": [90, 0, 0], "foot*": [48, 0, 0], "upperarm*": [-88, 0, 6], "hand*": [90, 60, 0] },
        [[0, {}], [0.25, { pelvis: [74, 0, 0], "thigh*": [-74, 0, 0], spine: [14, 0, 0], spine2: [16, 0, 0], chest: [12, 0, 0], neck: [20, 0, 0], "upperarm*": [-112, 0, 6] }], [0.5, {}], [0.75, { pelvis: [103, 0, 0], "thigh*": [-103, 0, 0], spine: [-10, 0, 0], spine2: [-10, 0, 0], chest: [-8, 0, 0], neck: [-26, 0, 0], "upperarm*": [-78, 0, 6] }], [1, {}]]), act: {},
      note: "跪撑，配合呼吸让脊柱一节节屈曲再伸展：呼气拱背，吸气塌腰抬头。力量要求很低，适合早起、久坐之后活动腰背。",
      read: [["脊柱屈伸", "j", "chest", "pelvis"]] },
    { id: "cobra", c: "flex", n: "眼镜蛇式", dur: 4.6, center: true, anchor: ["shinL", "shinR"], ik: ["armL", "armR"], grip: 0, sup: "hand|pelvis|thigh|shin|foot|^[tf][himrl]\\d", view: [1.3, 3.9, 0.35],
      keys: rep({ ...PRONE, pelvis: [90, 0, 0], "foot*": [50, 0, 0], "upperarm*": [32, 0, 10], "forearm*": [-122, 60, 0], "hand*": [86, 60, 0], neck: [-6, 0, 0] }, { pelvis: [82, 0, 0], "thigh*": [8, 0, 0], spine: [-14, 0, 0], spine2: [-15, 0, 0], chest: [-12, 0, 0], neck: [-14, 0, 0], "upperarm*": [-10, 0, 10], "forearm*": [-60, 60, 0] }), act: {},
      note: "趴着把胸口抬起来，拉长腹直肌和髋屈肌，竖脊肌轻轻用力，手只是辅助。骨盆前侧留在地面，感觉腰挤压就降低高度。",
      read: [["脊柱后伸", "j", "chest", "pelvis"], ["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "downdog", c: "flex", n: "下犬式", dur: 5, center: true, anchor: ["toesL", "toesR"], ik: ["armL", "armR"], grip: 0, sup: "hand|toes|foot|^[tf][himrl]\\d", view: [1.3, 4.4, 0.5],
      keys: rep({ ...PRONE, pelvis: [70, 0, 0], "foot*": [12, 0, 0], "toes*": [-75, 0, 0], "upperarm*": [-70, 0, 10], "hand*": [90, 60, 0], neck: [-10, 0, 0] }, { pelvis: [124, 0, 0], "thigh*": [-97, 0, 0], "shin*": [32, 0, 0], "foot*": [-20, 0, 0], "toes*": [-34, 0, 0], "upperarm*": [-166, 0, 8], neck: [4, 0, 0] }, 0.4, 0.65), act: {},
      note: "从平板把臀部向后上方推，身体成倒 V 形。拉长腘绳肌、小腿三头肌和背阔肌，三角肌和前锯肌撑住肩膀。腿后侧紧就微屈膝，先保证背是直的。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "warrior", c: "flex", n: "战士一式", dur: 5, ik: ["legL", "legR"], view: [1.3, 4.5, 0.95],
      keys: rep({ thighL: [-38, 0, 0], shinL: [6, 0, 0], footL: [32, 0, 0], thighR: [30, 0, 0], shinR: [6, 0, 0], footR: [8, 0, 0], toesR: [-42, 0, 0], ...NEUTRAL, "upperarm*": [-20, 0, 6] },
        { thighL: [-76, 0, 0], shinL: [74, 0, 0], footL: [2, 0, 0], thighR: [30, 0, 0], shinR: [8, 0, 0], footR: [0, 0, 0], toesR: [-52, 0, 0], spine: [-4, 0, 0], spine2: [-5, 0, 0], chest: [-4, 0, 0], neck: [-6, 0, 0], "upperarm*": [-170, 0, -1.5] }, 0.4, 0.68),
      root: [[0, 0, 0, 0], [0.4, 0, -0.13, 0.14], [0.68, 0, -0.13, 0.14], [1, 0, 0, 0]], act: {},
      note: "前腿屈膝承重，后腿尽量伸直，双臂上举。前腿股四头肌和臀大肌做等长收缩，后腿的髂腰肌被拉长，正好对付久坐变紧的髋前侧。",
      read: [["前膝屈曲", "j", "shinL", "thighL"], ["肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "triangle", c: "flex", n: "三角式", dur: 5, ik: ["legL", "legR"], view: [0.2, 4.6, 0.85],
      keys: rep({ thighL: [0, 0, 25], thighR: [0, 0, -25], footL: [0, 0, -25], footR: [0, 0, 25], ...NEUTRAL, "upperarm*": [0, 0, 84] },
        { pelvis: [0, 0, -22], thighL: [0, 0, 47], thighR: [0, 0, -3], spine: [0, 0, -8], spine2: [0, 0, -11], chest: [0, 0, -9], neck: [0, 0, 6], "upperarm*": [0, 0, 86] }, 0.4, 0.65), root: [[0, 0, 0, 0], [0.4, -0.05, -0.012, 0], [0.65, -0.05, -0.012, 0], [1, 0, 0, 0]], act: {},
      note: "双腿分开站稳，躯干向一侧侧屈，两臂成一条直线。上方那侧的腹斜肌和腰方肌一边拉长一边控制下放，撑地腿的内收肌和腘绳肌也被拉长。",
      read: [["躯干倾角", "w", "chest"], ["左髋外展", "jn", "thighL", "pelvis"]] },
    // ———— v8.0 新增 ————
    { id: "farmer", c: "daily", n: "农夫行走", dur: 1.15, loopy: true, ground: "frame", props: ["db"], view: [1.0, 4.3, 0.9],
      keys: { ...WALK.k, upperarmL: [[0, 0, 0, 7], [1, 0, 0, 7]], upperarmR: [[0, 0, 0, -7], [1, 0, 0, -7]], forearmL: [[0, -8, 85, 0], [1, -8, 85, 0]], forearmR: [[0, -8, -85, 0], [1, -8, -85, 0]] }, act: {},
      note: "两手提重物走路，和拎菜、提行李是同一个动作。前臂屈肌负责握住，斜方肌托住肩膀，腹斜肌和臀中肌不让身体左右晃。演示重量：每只 16 kg（女 10 kg）。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["左膝", "j", "shinL", "thighL"]] },
    { id: "sumosquat", c: "legs", n: "相扑深蹲", dur: 3.6, ik: ["legL", "legR"], view: [0.35, 4.4, 0.8],
      keys: rep({ "thigh*": [0, 26, 24], "foot*": [0, 0, -24], "upperarm*": [-10, 0, 4], "forearm*": [-20, 80, 0] }, { pelvis: [24, 0, 0], "thigh*": [-74, 24, 30], "shin*": [92, 0, 0], "upperarm*": [-75, 0, -4], "forearm*": [-20, 80, 0] }),
      root: [[0, 0, 0, 0], [0.45, 0, -0.3, -0.1], [0.55, 0, -0.3, -0.1], [1, 0, 0, 0]], act: {},
      note: "双脚站得比肩宽、脚尖朝外。比起普通深蹲，躯干更直，大腿内侧的内收肌要多出力。下蹲时膝盖朝脚尖的方向打开，不要往里扣。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"]] },
    { id: "sldl", c: "legs", n: "单腿硬拉", dur: 3.8, anchor: ["footL"], props: ["db"], view: [1.25, 4.4, 0.8],
      keys: rep({ ...NEUTRAL, thighL: [-8, 0, -6], shinL: [14, 0, 0], footL: [-6, 0, 6], thighR: [-6, 0, 0], shinR: [24, 0, 0] }, { pelvis: [68, 0, 0], thighL: [-84, 0, -6], shinL: [26, 0, 0], footL: [-10, 0, 6], thighR: [2, 0, 0], shinR: [8, 0, 0], "upperarm*": [-68, 0, 0], neck: [-16, 0, 0] }), act: {},
      note: "一条腿站稳，身体像跷跷板一样前倾，另一条腿向后伸。支撑腿的臀大肌和腘绳肌负责拉起身体，臀中肌不让骨盆歪掉。同时练力量和平衡，对预防跌倒有帮助。演示重量：每只 6 kg（女 4 kg）。",
      read: [["躯干前倾", "w", "spine2"], ["支撑膝屈曲", "j", "shinL", "thighL"]] },
    { id: "slbridge", c: "legs", n: "单腿臀桥", dur: 3.2, center: true, anchor: ["chest"], ik: ["legL"], sup: "footL|toesL|spine2|chest|head", view: [1.3, 4.0, 0.25],
      keys: rep({ ...SUPINE, "upperarm*": [0, 0, 8], thighR: [-50, 0, -4], shinR: [14, 0, 0] }, { pelvis: [-113, 0, 0], spine2: [4, 0, 0], chest: [7, 0, 0], neck: [18, 0, 0], thighL: [-8, 0, 4], shinL: [100, 0, 0], footL: [30, 0, 0], thighR: [-12, 0, -4], shinR: [10, 0, 0] }), act: {},
      note: "一条腿撑地，另一条腿伸直抬起。所有重量落在一侧的臀大肌和腘绳肌上，力量要求约是双腿臀桥的两倍。抬起时两边骨盆要一样高。",
      read: [["支撑髋屈曲", "jn", "thighL", "pelvis"]] },
    { id: "donkey", c: "legs", n: "驴式后踢", dur: 2.8, center: true, anchor: ["shinL"], ik: ["armL", "armR"], grip: 0, sup: "hand|shinL|footL|toesL|^[tf][himrl]\\d", view: [-1.3, 3.9, 0.4],
      keys: rep({ ...PRONE, pelvis: [90, 0, 0], "thigh*": [-90, 0, 0], "shin*": [90, 0, 0], "foot*": [48, 0, 0], "upperarm*": [-88, 0, 6], "hand*": [90, 60, 0] }, { thighR: [4, 0, 0], shinR: [88, 0, 0], footR: [10, 0, 0] }), act: {},
      note: "四足跪姿，一条腿屈膝向后上方踢。膝盖弯着时腘绳肌变短、使不上劲，伸髋主要靠臀大肌。腰不要跟着塌下去，抬到大腿和背平齐就够。",
      read: [["右髋屈曲", "jn", "thighR", "pelvis"]] },
    { id: "sideleg", c: "legs", n: "侧卧抬腿", dur: 2.8, center: true, anchor: ["pelvis"], sup: "pelvis|thighL|shinL|footL|spine|chest|upperarmL|head", view: [0.15, 4.0, 0.25],
      keys: rep({ pelvis: [0, 0, -90], thighL: [-25, 0, 0], shinL: [45, 0, 0], thighR: [0, 0, 2], footR: [6, 0, 0], upperarmL: [-165, 0, 0], forearmL: [-20, 80, 0], upperarmR: [-40, 0, 6], forearmR: [-60, -80, 0], neck: [0, 0, 6] }, { thighR: [0, 0, -36] }), act: {},
      note: "侧躺，把上面那条腿抬起来。这是练臀中肌最直接的动作，走路和单脚站时靠它稳住骨盆。脚尖朝前、不要朝天，抬到 30-40 度就够。",
      read: [["髋外展", "jn", "thighR", "pelvis"]] },
    { id: "hammer", c: "arms", n: "锤式弯举", dur: 2.6, anchor: FEET, props: ["db"], view: [0.75, 4.0, 0.95],
      keys: rep(NEUTRAL, { "forearm*": [-134, 30, 0], "upperarm*": [-12, 0, 0] }), act: {},
      note: "掌心相对的弯举。这个握法让肱二头肌的优势变小，肱肌和肱桡肌承担更多，手腕也更舒服。演示重量每只 8 kg。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "bbcurl", c: "arms", n: "杠铃弯举", dur: 2.8, anchor: FEET, props: ["bb"], view: [0.85, 4.2, 0.95],
      keys: rep({ "upperarm*": [0, 0, 3], "forearm*": [-6, 0, 0] }, { "forearm*": [-128, 0, 0], "upperarm*": [-14, 0, 3] }), act: {},
      note: "双手反握同一根杠，肱二头肌和肱肌一起屈肘。大臂贴着身体不动，身体不要往后仰借力。演示重量：男 20 kg，女 10 kg。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "bbrow", c: "arms", n: "杠铃划船", dur: 2.8, anchor: FEET, props: ["bb"], view: [1.25, 4.3, 0.85],
      keys: rep({ ...PRONE, pelvis: [54, 0, 0], "thigh*": [-64, 0, 0], "shin*": [26, 0, 0], "foot*": [-16, 0, 0], "upperarm*": [-58, 0, 2], neck: [-25, 0, 0] }, { "upperarm*": [8, 0, 16], "forearm*": [-88, 60, 0], "clav*": [0, 14, 0] }), act: {},
      note: "俯身把杠铃拉向肚子。背阔肌、大圆肌和三角肌后束把大臂往后拉，菱形肌和斜方肌中部夹紧肩胛骨，竖脊肌全程撑住腰背。演示重量：男 25 kg，女 12 kg。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["躯干前倾", "w", "spine2"]] },
    { id: "shrug", c: "arms", n: "耸肩", dur: 2.2, anchor: FEET, props: ["db"], view: [2.7, 3.4, 1.15],
      keys: rep(NEUTRAL, { "clav*": [0, 0, 15], "upperarm*": [0, 0, -13] }), act: {},
      note: "手臂伸直，只把肩膀往耳朵方向提。主要练斜方肌上部和肩胛提肌。肩颈总是紧绷的人往往不是太弱，而是一直没放松，先学会把肩膀沉下去。演示重量：每只 16 kg（女 10 kg）。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "kickback", c: "arms", n: "俯身臂屈伸", dur: 2.6, anchor: FEET, props: ["db"], view: [1.35, 4.0, 0.95],
      keys: rep({ ...NEUTRAL, pelvis: [60, 0, 0], spine: [-2, 0, 0], "thigh*": [-72, 0, 3], "shin*": [32, 0, 0], "foot*": [-20, 0, 0], neck: [-14, 0, 0], "upperarm*": [6, 0, 3], "forearm*": [-92, 30, 0] }, { "forearm*": [-6, 30, 0], "upperarm*": [10, 0, 3] }), act: {},
      note: "俯身，大臂贴着身体不动，把前臂往后伸直。伸直那一刻肱三头肌最吃力，适合用轻重量慢慢做。演示重量每只 4 kg。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "kneepushup", c: "arms", n: "跪姿俯卧撑", dur: 2.6, center: true, anchor: ["shinL", "shinR"], ik: ["armL", "armR"], grip: 0, sup: "hand|shin|foot|toes|^[tf][himrl]\\d", view: [1.15, 4.1, 0.3],
      keys: rep({ ...PRONE, pelvis: [56, 0, 0], "shin*": [34, 0, 0], "foot*": [48, 0, 0], "upperarm*": [-58, 0, 12], "hand*": [90, 60, 0], neck: [-8, 0, 0] }, { pelvis: [82, 0, 0], "shin*": [8, 0, 0], "upperarm*": [-15, 0, 40], "forearm*": [-85, 60, 0] }), act: {},
      note: "膝盖着地的俯卧撑，手上承受的重量比标准俯卧撑小，适合刚开始练的人。从头到膝盖保持一条直线，屁股不要撅起来。能连续做 15 个左右，就可以试标准俯卧撑。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["身体倾角", "w", "spine2"]] },
    { id: "floorpress", c: "arms", n: "地板卧推", dur: 2.8, center: true, anchor: ["pelvis"], props: ["db"], sup: "foot|toes|pelvis|spine|chest|head", view: [0.95, 4.0, 0.4],
      keys: rep({ ...SUPINE, ...PRONE, "upperarm*": [-88, 0, 4], "forearm*": [-6, 60, 0] }, { "upperarm*": [-16, 0, 52], "forearm*": [-84, 60, 0] }), act: {},
      note: "躺在地上推哑铃，不需要卧推凳。胸大肌、三角肌前束和肱三头肌一起发力。地板挡住手肘，肩膀不会被拉得太开，对肩比较友好。演示重量：每只 12 kg（女 8 kg）。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"]] },
    { id: "pullover", c: "arms", n: "仰卧上拉", dur: 3.2, center: true, anchor: ["pelvis"], props: ["db"], sup: "foot|toes|pelvis|spine|chest|head", view: [1.3, 4.0, 0.4],
      keys: rep({ ...SUPINE, ...NEUTRAL, "upperarm*": [-88, 0, -4], "forearm*": [-14, 30, 0] }, { "upperarm*": [-152, 0, -4], "forearm*": [-18, 30, 0] }), act: {},
      note: "躺着把哑铃从胸口上方放到头顶方向，再拉回来。背阔肌、大圆肌和胸大肌一起把手臂拉回。放下时腰不要拱起来。演示重量每只 5 kg。",
      read: [["肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "pronepullup", c: "arms", n: "正手引体", wide: 2, dur: 4, anchor: ["handL", "handR"], lift: 0.25, props: ["bar"], view: [2.6, 5.6, 1.5],
      keys: rep({ "upperarm*": [0, 90, 126], "forearm*": [-14, 90, 0], "clav*": [0, 0, 24], "thigh*": [-12, 0, 0], "shin*": [25, 0, 0], "foot*": [15, 0, 0] }, { "upperarm*": [0, 90, 48], "clav*": [0, -6, 4], "forearm*": [-100, 90, 0], neck: [-10, 0, 0], "thigh*": [-20, 0, 0], "shin*": [35, 0, 0] }), act: {},
      note: "掌心朝前，握得比肩宽。和反手引体相比，肱二头肌更使不上劲，背阔肌和肱肌、肱桡肌承担更多，所以通常更难。先把肩膀沉下去，再把手肘往下拉。",
      read: [["肘屈曲", "j", "forearmL", "upperarmL"], ["肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "birddog", c: "core", n: "鸟狗式", dur: 4, center: true, anchor: ["shinL"], ik: ["armR"], grip: 0, sup: "handR|shinL|footL|toesL|^[tf][himrl]\\dR", view: [-1.3, 4.1, 0.45],
      keys: rep({ ...PRONE, pelvis: [90, 0, 0], "thigh*": [-90, 0, 0], "shin*": [90, 0, 0], "foot*": [48, 0, 0], "upperarm*": [-88, 0, 6], "hand*": [90, 60, 0], forearmL: [-44, 0, 0] }, { upperarmL: [-168, 0, 4], forearmL: [-4, 0, 0], handL: [10, 60, 0], thighR: [-4, 0, 0], shinR: [6, 0, 0], footR: [20, 0, 0] }, 0.35, 0.65), act: {},
      note: "四足跪姿，伸出一只手和对侧的腿。竖脊肌、臀大肌和腹斜肌合作，不让身体扭转或塌腰。腰椎受压小，是麦吉尔（McGill）护腰三件套之一。",
      read: [["右髋屈曲", "jn", "thighR", "pelvis"], ["左肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "deadbug", c: "core", n: "死虫式", dur: 5, center: true, anchor: ["pelvis"], sup: "pelvis|spine|chest|head", view: [1.2, 4.0, 0.35],
      keys: seq({ ...NEUTRAL, pelvis: [-90, 0, 0], "thigh*": [-90, 0, 0], "shin*": [90, 0, 0], "upperarm*": [-90, 0, 0] }, [[0, {}], [0.22, { upperarmL: [-158, 0, 0], thighR: [-22, 0, 0], shinR: [14, 0, 0] }], [0.28, { upperarmL: [-158, 0, 0], thighR: [-22, 0, 0], shinR: [14, 0, 0] }], [0.5, {}], [0.72, { upperarmR: [-158, 0, 0], thighL: [-22, 0, 0], shinL: [14, 0, 0] }], [0.78, { upperarmR: [-158, 0, 0], thighL: [-22, 0, 0], shinL: [14, 0, 0] }], [1, {}]]), act: {},
      note: "仰卧，对侧的手和脚慢慢放低再收回。难点不在手脚，而在腹肌要一直压住腰，不让它离开地面。腰一拱起来，就说明放得太低了。",
      read: [["右髋屈曲", "jn", "thighR", "pelvis"], ["左肩屈曲", "jn", "upperarmL", "spine2"]] },
    { id: "revcrunch", c: "core", n: "反向卷腹", dur: 3, center: true, anchor: ["chest"], sup: "chest|spine2|head|arm|hand|radius", view: [1.3, 3.8, 0.35],
      keys: rep({ ...PRONE, pelvis: [-90, 0, 0], "thigh*": [-88, 0, 2], "shin*": [88, 0, 0], "upperarm*": [6, 0, 12] }, { pelvis: [-122, 0, 0], spine: [18, 0, 0], spine2: [14, 0, 0], "thigh*": [-112, 0, 2], "shin*": [96, 0, 0] }), act: {},
      note: "上半身不动，用腹肌把骨盆卷离地面。关键是骨盆往上卷，而不是甩腿；放下时慢一点。脖子不用力，颈椎不舒服的人可以用它代替普通卷腹。",
      read: [["躯干屈曲", "j", "chest", "pelvis"], ["髋屈曲", "jn", "thighL", "pelvis"]] },
    { id: "bicycle", c: "core", n: "自行车卷腹", dur: 3.4, center: true, anchor: ["pelvis"], sup: "pelvis|spine|chest", view: [1.2, 3.9, 0.35],
      keys: seq({ pelvis: [-93, 0, 0], spine: [3, 0, 0], spine2: [5, 0, 0], chest: [7, 0, 0], neck: [18, 0, 0], "upperarm*": [-40, 90, 96], "forearm*": [-138, 0, 0], "thigh*": [-57, 0, 2], "shin*": [56, 0, 0] }, [[0, {}], [0.25, { spine: [3, 4, 0], spine2: [5, 5, 0], chest: [7, 12, 0], thighL: [-99, 0, 2], shinL: [104, 0, 0], thighR: [-45, 0, -2], shinR: [10, 0, 0] }], [0.5, {}], [0.75, { spine: [3, -4, 0], spine2: [5, -5, 0], chest: [7, -12, 0], thighR: [-99, 0, -2], shinR: [104, 0, 0], thighL: [-45, 0, 2], shinL: [10, 0, 0] }], [1, {}]]), act: {},
      note: "一边卷腹一边转体，肩膀去找对侧的膝盖。腹直肌负责卷起，腹斜肌负责转。手轻轻扶在头旁边就好，不要拉脖子。",
      read: [["左髋", "jn", "thighL", "pelvis"], ["躯干旋转", "yaw", "chest"]] },
    { id: "hangraise", c: "core", n: "悬垂举腿", dur: 3.2, anchor: ["handL", "handR"], lift: 0.25, props: ["bar"], view: [1.1, 5.6, 1.4],
      keys: rep({ "upperarm*": [-165, 0, -18], "forearm*": [-14, 165, 0], "clav*": [0, 0, 22], "thigh*": [-6, 0, 0], "shin*": [12, 0, 0], "foot*": [20, 0, 0] }, { pelvis: [-14, 0, 0], spine: [8, 0, 0], spine2: [6, 0, 0], "thigh*": [-84, 0, 0], "shin*": [26, 0, 0] }), act: {},
      note: "吊在单杠上把腿抬起来。前半段主要是髂腰肌在抬腿，抬过水平、骨盆往上卷的时候，腹直肌才真正用力。屈膝做会轻松很多。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["躯干屈曲", "j", "chest", "pelvis"]] },
    { id: "childpose", c: "flex", n: "婴儿式", dur: 6, center: true, anchor: ["shinL", "shinR"], ik: ["armL", "armR"], grip: 0, sup: "hand|shin|foot|toes|^[tf][himrl]\\d", view: [1.3, 3.9, 0.35],
      keys: rep({ ...PRONE, pelvis: [90, 0, 0], "thigh*": [-90, 0, 0], "shin*": [90, 0, 0], "foot*": [48, 0, 0], "upperarm*": [-88, 0, 6], "hand*": [90, 60, 0] }, { pelvis: [88, 0, 0], "thigh*": [-146, 0, 6], "shin*": [148, 0, 0], spine: [8, 0, 0], spine2: [8, 0, 0], neck: [4, 0, 0], "upperarm*": [-165, 0, 4] }, 0.4, 0.68), act: {},
      note: "从跪姿往后坐到脚跟上，手留在前面。背阔肌、竖脊肌和臀大肌被温和地拉长。适合训练后或睡前放松，配合慢呼吸。膝盖不舒服就在大腿和小腿之间垫个枕头。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"]] },
    { id: "forwardfold", c: "flex", n: "站姿体前屈", dur: 6, anchor: FEET, view: [1.4, 4.2, 0.8],
      keys: rep({ ...NEUTRAL }, { pelvis: [82, 0, 0], "thigh*": [-92, 0, 0], "shin*": [14, 0, 0], "foot*": [-4, 0, 0], spine: [12, 0, 0], spine2: [12, 0, 0], chest: [8, 0, 0], neck: [12, 0, 0], "upperarm*": [-116, 0, 0] }, 0.42, 0.66), act: {},
      note: "站着往前弯，让上半身自然垂下。主要拉伸腘绳肌和小腿后侧。膝盖可以微弯，重点是从髋部折叠，而不是把腰弯成弓。有腰椎间盘问题的人不要勉强。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["躯干屈曲", "j", "chest", "pelvis"]] },
    { id: "seatedfold", c: "flex", n: "坐姿体前屈", dur: 6, center: true, anchor: ["pelvis"], sup: "pelvis|thigh|shin|foot", view: [1.3, 3.9, 0.35],
      keys: rep({ ...NEUTRAL, pelvis: [-6, 0, 0], "thigh*": [-84, 0, 3], "shin*": [4, 0, 0], "upperarm*": [-30, 0, 2], "forearm*": [-20, 30, 0] }, { pelvis: [10, 0, 0], "thigh*": [-100, 0, 3], spine: [14, 0, 0], spine2: [14, 0, 0], chest: [10, 0, 0], neck: [6, 0, 0], "upperarm*": [-104, 0, 0], "forearm*": [-10, 30, 0] }, 0.42, 0.66), act: {},
      note: "坐着伸直腿往前够脚尖，就是体测里的柔韧性项目。拉伸腘绳肌和竖脊肌。够不到脚尖很正常，每次保持 20-30 秒，几周后会明显进步。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["躯干屈曲", "j", "chest", "pelvis"]] },
    { id: "hipflexor", c: "flex", n: "跪姿髋屈肌拉伸", dur: 6, center: true, anchor: ["shinR"], ik: ["legL"], view: [1.4, 4.2, 0.65],
      keys: rep({ ...NEUTRAL, thighL: [-88, 0, 2], shinL: [84, 0, 0], footL: [4, 0, 0], thighR: [4, 0, 0], shinR: [86, 0, 0], footR: [48, 0, 0] }, { thighL: [-104, 0, 2], shinL: [104, 0, 0], footL: [0, 0, 0], thighR: [24, 0, 0], shinR: [66, 0, 0], "upperarm*": [-165, 0, -4] }, 0.42, 0.66), act: {},
      note: "后腿膝盖着地，把骨盆往前送，拉伸后腿一侧的髂腰肌和股直肌。久坐的人这两块肌肉长期处在缩短的位置。做的时候夹紧臀部，不要靠塌腰来凑幅度。",
      read: [["后髋屈曲", "jn", "thighR", "pelvis"], ["前膝屈曲", "j", "shinL", "thighL"]] },
    { id: "tree", c: "flex", n: "树式", dur: 6, anchor: ["footL"], view: [0.2, 4.5, 0.95],
      keys: rep({ ...NEUTRAL, thighL: [0, 0, -6], footL: [0, 0, 6], thighR: [-77.4, -37.3, -82.3], shinR: [140, 0, 0], footR: [30, 0, 0], "upperarm*": [-20, 0, 30] }, { "upperarm*": [-172, 0, -8] }, 0.4, 0.68), act: {},
      note: "单脚站立，另一只脚踩在大腿内侧。踝周围的小肌肉和臀中肌不停微调来保持平衡。脚不要踩在膝盖侧面。50 岁以后，单脚站的时间是衡量跌倒风险的简单指标。",
      read: [["左踝", "ank", "footL", "shinL"], ["肩屈曲", "jn", "upperarmL", "spine2"]] },
  ];
  /* 动捕目标：真人动作捕捉重定向来的关节角（body-motion.js），替换手写的关键帧。仍然只是目标，最终角度由正向动力学算出 */
  const MO = window.BODYMOTION || {}, moDur = { squat: 2.8, pushup: 2.2, jacks: 1.07 };
  for (const a of ACTIONS) if (MO[a.id]) { a.keys = MO[a.id].keys; a.mo = true; a.dur = moDur[a.id] || a.dur; }
  /* 没有动捕数据时（公开版）用的杠铃后蹲：角度自己写，手臂由反向运动学跟着杠走 */
  const HAND_BS = rep({ pelvis: [4, 0, 0], neck: [-6, 0, 0], "thigh*": [-6, 0, 8], "shin*": [6, 0, 0], "upperarm*": [38, 0, 34], "forearm*": [-128, 0, 0] },
    { pelvis: [34, 0, 0], spine: [2, 0, 0], neck: [-20, 0, 0], "thigh*": [-128, 0, 15], "shin*": [116, 0, 0], "foot*": [-25, 0, 0], "upperarm*": [38, 0, 34], "forearm*": [-128, 0, 0] });
  ACTIONS.splice(ACTIONS.findIndex(a => a.id === "squat") + 1, 0,
    { id: "backsquat", c: "legs", n: "杠铃后蹲", dur: 3.2, mo: !!MO.backsquat, anchor: FEET, props: ["bb"], barBack: true, view: [1.05, 4.4, 0.85], keys: MO.backsquat?.keys || HAND_BS, act: {},
      note: "杠铃压在斜方肌上，重心要始终落在足弓上方。比徒手深蹲多出来的负荷，主要由股四头肌、臀大肌和竖脊肌承担：越往前倾，腰和髋的力矩越大；上身越直，膝的力矩越大。演示重量：男 50 kg，女 40 kg。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"], ["踝背屈", "ank", "footL", "shinL"]] },
    ...(MO.ohsquat ? [{ id: "ohsquat", c: "legs", n: "过头深蹲", dur: 3.2, mo: true, anchor: FEET, props: ["bb"], view: [1.05, 4.6, 1.05], keys: MO.ohsquat.keys, act: {},
      note: "杠铃举过头顶深蹲，对肩、胸椎和脚踝的活动度要求都很高。三角肌、斜方肌和前锯肌要一直顶住肩胛骨，躯干必须更直。蹲不下去时，通常是脚踝或胸椎先受限。演示重量 20 kg。",
      read: [["髋屈曲", "jn", "thighL", "pelvis"], ["膝屈曲", "j", "shinL", "thighL"], ["肩屈曲", "jn", "upperarmL", "spine2"]] }] : []));
  // 节奏：发力（向心）快一点，下放（离心）慢一点，顶端或底部停一下。UP = 先发力后下放，DOWN = 先下放后发力；动捕动作用自己的节奏
  const TEMPO = { UP: [0.33, 0.44, 1.18], DOWN: [0.53, 0.61, 1.1] };
  const warp = (a, [A, B, k]) => {
    const f = t => t <= 0.45 ? t / 0.45 * A : t <= 0.55 ? A + (t - 0.45) / 0.1 * (B - A) : B + (t - 0.55) / 0.45 * (1 - B), fix = ks => ks.map(v => [f(v[0]), ...v.slice(1)]);
    for (const K of [a.keys, a.act]) if (K) for (const b in K) K[b] = fix(K[b]); if (a.root) a.root = fix(a.root); a.dur = +(a.dur * k).toFixed(2);
  };
  for (const a of ACTIONS) {
    if (MO[a.id]) continue;
    if (/^(bridge|slbridge|calf|curl|hammer|bbcurl|raise|frontraise|reversefly|press|row|bbrow|shrug|kickback|pullup|pronepullup|crunch|situp|legraise|revcrunch|superman|hangraise|donkey|sideleg)$/.test(a.id)) warp(a, TEMPO.UP);
    else if (/^(lunge|sidelunge|sumosquat|hinge|deadlift|sldl|triext|kneepushup|floorpress|pullover)$/.test(a.id)) warp(a, TEMPO.DOWN);
  }
  if (window.BODY_CC) for (const a of window.BODY_CC({ seq, rep, NEUTRAL, PRONE, SUPINE })) { if (LT && !LT.cc.includes(a.id)) continue; a.c = LT ? (/^cc_s/.test(a.id) ? "legs" : "arms") : "cc"; a.act = a.act || {}; if (a.tempo) warp(a, TEMPO[a.tempo]); ACTIONS.push(a); }
  if (window.BODY_GYM) for (const a of window.BODY_GYM({ seq, rep, NEUTRAL, PRONE, SUPINE, FEET })) { a.c = a.c || "gym"; a.act = a.act || {}; if (a.tempo) warp(a, TEMPO[a.tempo]); ACTIONS.push(a); }
  const ACTION = Object.fromEntries(ACTIONS.map(a => [a.id, a]));
  const ease = x => x * x * (3 - 2 * x);
  function sample(arr, t, smooth) {
    if (!arr || !arr.length) return null;
    if (t <= arr[0][0]) return arr[0].slice(1);
    for (let i = 1; i < arr.length; i++) if (t <= arr[i][0]) {
      const a = arr[i - 1], b = arr[i], u = (t - a[0]) / (b[0] - a[0] || 1), w = smooth ? ease(u) : u;
      return a.slice(1).map((v, k) => v + ((b[k + 1] ?? 0) - v) * w);
    }
    return arr[arr.length - 1].slice(1);
  }

  /* ---------- 着色器补丁 ---------- */
  const ACT = new Array(48).fill(0);
  const GLSL_NOISE = `
    float hsh_(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float vn_(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hsh_(i), hsh_(i + vec3(1,0,0)), f.x), mix(hsh_(i + vec3(0,1,0)), hsh_(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(hsh_(i + vec3(0,0,1)), hsh_(i + vec3(1,0,1)), f.x), mix(hsh_(i + vec3(0,1,1)), hsh_(i + vec3(1,1,1)), f.x), f.y), f.z); }
    vec3 pnArb_(vec3 sp, vec3 sn, vec2 dH, float fd){ vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx);
      float det = dot(sx, r1) * fd; vec3 g = sign(det) * (dH.x * r1 + dH.y * r2); return normalize(abs(det) * sn - g); }`;
  const GLSL_HB = `
    float hB_(vec3 p){ vec3 q = uFiber > 0.5 ? p - vFib * dot(p, vFib) : p; q *= uFreq; return vn_(q) * 0.62 + vn_(q * 2.31 + 7.1) * 0.38; }`;
  /* 蒙皮用线性混合（试过对偶四元数：腋下皮肤会被拉成翼膜，反而更差）。深呼吸不缩放骨骼，
     而是让胸廓沿法线外扩：wC_ = 顶点跟随胸椎（和一半下胸椎）的权重。 */
  const U = { uBreath: { value: 0 }, uChestI: { value: -1 }, uSpine2I: { value: -1 } };
  const DQ_PARS = () => `uniform float uBreath; uniform float uChestI; uniform float uSpine2I;`;
  const WC = `
    float wC_ = dot(vec4(equal(skinIndex, vec4(uChestI))), skinWeight) + 0.5 * dot(vec4(equal(skinIndex, vec4(uSpine2I))), skinWeight);`;
  const PH = window.BODYPHYS, UM = { muT: { value: null }, muS: { value: null } };       // 肌肉物理（body-physics.js）
  function patch(mat, o) {
    mat.customProgramCacheKey = () => o.fiber ? "ht-fiber" : o.skin ? "ht-skin" : "ht-plain";      // three 默认只按补丁函数的源码区分程序，肌肉和骨骼会错误共用
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U, { act: { value: ACT }, hoverG: { value: -1 }, hoverR: { value: -1 }, bulge: { value: o.bulge || 0 }, uFreq: { value: o.freq || 0 }, uBump: { value: o.bump || 0 },
        uFiber: { value: o.fiber ? 1 : 0 }, uTend: { value: new T.Color(0xeee6d4).convertSRGBToLinear() }, uAoMin: { value: o.aoMin ?? 0.2 }, ...(o.fiber ? UM : {}) });
      mat.userData.sh = sh;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
        attribute float mg; attribute float rg; attribute float aoA; attribute float tendA; attribute vec3 fibA;
        uniform float act[48]; uniform float hoverG; uniform float hoverR; uniform float bulge;
        ${DQ_PARS()} ${o.fiber ? PH.GLSL_ATTR : ""} ${o.skin ? "attribute vec4 skD;" : ""}
        varying float vAct; varying float vHot; varying float vAo; varying float vTend; varying vec3 vBind; varying vec3 vFib; varying mat3 vB2V;`)
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>" + (o.skin ? "\n objectNormal = normalize(objectNormal + skD.yzw);" : ""))
        .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${o.skin ? "transformed += normal * skD.x;" : ""}
        float a_ = mg > -0.5 ? act[int(mg + 0.5)] : 0.0; ${o.fiber ? PH.GLSL_ACT : ""} vAct = a_; vAo = aoA; vTend = tendA; vBind = position; vFib = normalize(fibA + vec3(1e-5)); vB2V = mat3(modelViewMatrix) * mat3(skinMatrix);
        vHot = ((mg > -0.5 && abs(mg - hoverG) < 0.5) || (rg > -0.5 && abs(rg - hoverR) < 0.5)) ? 1.0 : 0.0;
        transformed += normal * (a_ * bulge * (1.0 - tendA) + uBreath * wC_);`)
        .replace("#include <skinbase_vertex>", "#include <skinbase_vertex>" + WC)
        .replace("#include <skinning_vertex>", "#include <skinning_vertex>" + (o.fiber ? PH.GLSL_DEF : ""));
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying float vAct; varying float vHot; varying float vAo; varying float vTend; varying vec3 vBind; varying vec3 vFib; varying mat3 vB2V;
        uniform float uFreq; uniform float uBump; uniform float uFiber; uniform vec3 uTend; uniform float uAoMin;` + GLSL_NOISE + GLSL_HB)
        .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, uTend, vTend * uFiber);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.42, 0.08), clamp(vAct, 0.0, 1.0) * 0.55 * (1.0 - vTend));`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.32, vTend * uFiber);`)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (uBump > 0.0) {
          // 逐像素的凹凸：在绑定空间里用有限差分求噪声梯度，再转到视图空间（不用 dFdx，避免 2×2 像素块的台阶）
          float fp_ = length(fwidth(vBind)) * uFreq;
          float amp_ = (1.0 - smoothstep(0.5, 1.6, fp_)) * (uFiber > 0.5 ? 1.0 - vTend * 0.85 : 1.0);
          if (amp_ > 0.001) {
            float e_ = 0.15 / uFreq, h0_ = hB_(vBind);
            vec3 g_ = vec3(hB_(vBind + vec3(e_, 0.0, 0.0)), hB_(vBind + vec3(0.0, e_, 0.0)), hB_(vBind + vec3(0.0, 0.0, e_))) - h0_;
            vec3 gv_ = vB2V * (g_ / (e_ * uFreq));
            gv_ -= normal * dot(gv_, normal);
            normal = normalize(normal - gv_ * uBump * amp_);
          }
        }`)
        .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        float ao_ = mix(uAoMin, 1.0, vAo);
        reflectedLight.indirectDiffuse *= ao_; reflectedLight.indirectSpecular *= mix(0.35, 1.0, ao_); reflectedLight.directDiffuse *= mix(0.55, 1.0, vAo);`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (vAct * 0.1 + vHot * 0.45);`);
    };
    return mat;
  }

  /* ---------- 构建场景 ---------- */
  let S = null;
  const RM = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;   // 系统要求减少动态效果：不自动旋转
  const tmpV = new T.Vector3(), tmpV2 = new T.Vector3(), tmpQ = new T.Quaternion();
  function build(buf, M, sex) {
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, 0.05, 40);
    camera.position.set(1.05, 1.05, 3.9);
    if (T.RoomEnvironment) { const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; pm.dispose(); }
    const controls = new T.OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.86, 0); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = true; controls.panSpeed = 0.8;
    controls.minDistance = 0.3; controls.maxDistance = 9; controls.minPolarAngle = 0.12; controls.maxPolarAngle = Math.PI - 0.15; controls.autoRotate = !RM; controls.autoRotateSpeed = 0.8;
    scene.add(new T.HemisphereLight(0xfff4ec, 0x1f2b28, 0.35));
    const key = new T.DirectionalLight(0xfff3e6, 1.5); key.position.set(1.6, 3, 2.6); scene.add(key);
    const rim = new T.DirectionalLight(0x9fe8dc, 0.8); rim.position.set(-2.2, 2, -2.6); scene.add(rim);
    const fill = new T.DirectionalLight(0xdfe8ff, 0.35); fill.position.set(-2, 0.6, 2); scene.add(fill);

    // 骨架：绑定姿势下骨骼没有旋转，局部轴 = 世界轴
    const bones = M.bones.map(b => { const o = new T.Bone(); o.name = b.n; o.position.fromArray(b.t); return o; });
    M.bones.forEach((b, i) => { if (b.p >= 0) bones[b.p].add(bones[i]); });
    const BI = Object.fromEntries(M.bones.map((b, i) => [b.n, i]));
    for (const s of "LR") bones[BI["upperarm" + s]].rotation.order = "ZYX";
    const rig = new T.Group(); rig.add(bones[0]); scene.add(rig); rig.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(bones);
    U.uChestI.value = BI.chest; U.uSpine2I.value = BI.spine2;
    const axes = M.bones.map(b => new T.Vector3().fromArray(b.e).sub(new T.Vector3().fromArray(b.w)));      // 骨段方向（绑定姿势）
    const RIDX = Object.fromEntries(window.REGIONS.map((r, i) => [r.id, i]));
    const partRegion = M.parts.map(regionOfPart);

    const meshes = {}, hashf = i => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const partRange = {};
    const addLayer = (L, info, buf) => {
      { let o = 0; for (const [k, pnv] of info.parts) { partRange[k] = [L, o, pnv]; o += pnv; } }
      const nv = info.nv, A = unpack(buf, info), pid = A.pid;
      const g = new T.BufferGeometry(); g.userData.pid = pid;
      g.setAttribute("position", new T.BufferAttribute(A.pos, 3));
      g.setIndex(new T.BufferAttribute(A.idx, 1));
      g.setAttribute("skinIndex", new T.BufferAttribute(A.si, 4));
      g.setAttribute("skinWeight", new T.BufferAttribute(A.sw, 4, true));
      if (L === "muscle" || L === "skin") [g.userData.si0, g.userData.sw0] = mergeClav(A.si, A.sw, BI);
      g.setAttribute("pidA", new T.BufferAttribute(pid, 1));
      g.setAttribute("aoA", new T.BufferAttribute(A.ao, 1, true));
      g.setAttribute("tendA", new T.BufferAttribute(A.tend, 1, true));
      g.setAttribute("fibA", new T.BufferAttribute(A.fib, 3, true));
      const mg = new Float32Array(nv), rg = new Float32Array(nv), col = new Float32Array(nv * 3), cc = new T.Color();
      for (let i = 0; i < nv; i++) {
        const p = M.parts[pid[i]];
        mg[i] = p.g; rg[i] = L === "organ" || L === "bone" ? (RIDX[partRegion[pid[i]]] ?? -1) : -1;
        if (L === "muscle") { cc.set(0x962a25); cc.convertSRGBToLinear(); cc.multiplyScalar(0.8 + 0.35 * hashf(pid[i])); }
        else if (p.k === "eyes" && /iris|lens/.test(p.n)) { cc.set(/iris/.test(p.n) ? 0x5a3a22 : 0x050505); cc.convertSRGBToLinear(); }
        else { cc.set(p.k === "ligament" ? REAL.ligament : L === "bone" ? (/cartilage|disk|meniscus|^ear$/.test(p.n) ? 0xcfdde2 : REAL.bone) : REAL[p.k] || 0xcccccc); cc.convertSRGBToLinear(); }
        col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
      }
      g.setAttribute("mg", new T.BufferAttribute(mg, 1)); g.setAttribute("rg", new T.BufferAttribute(rg, 1));
      g.setAttribute("color", new T.BufferAttribute(col, 3)); g.userData.real = col.slice();
      g.computeVertexNormals();
      let mat;
      if (L === "skin") mat = patch(new T.MeshPhysicalMaterial({ color: new T.Color(0xd8a48a).convertSRGBToLinear(), roughness: 0.52, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new T.Color(0xffc6ae).convertSRGBToLinear(),
        transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 0.6 }), { freq: 1400, bump: 0.06, aoMin: 0.45, skin: true });
      else if (L === "muscle") mat = patch(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.45 }),
        { bulge: 0, freq: 700, bump: 0.22, fiber: true, aoMin: 0.12 });
      else if (L === "bone") mat = patch(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, clearcoat: 0.1, envMapIntensity: 0.6 }), { freq: 260, bump: 0.08, aoMin: 0.25 });
      else mat = patch(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.25, envMapIntensity: 0.8 }), { freq: 220, bump: 0.05, aoMin: 0.2 });
      const m = new T.SkinnedMesh(g, mat); m.bind(skeleton, new T.Matrix4()); m.frustumCulled = false; m.userData.layer = L;
      if (L === "skin") m.renderOrder = 5;
      rig.add(m); meshes[L] = m;
    };
    for (const [L, info] of Object.entries(M.layers)) addLayer(L, info, buf);
    // 眼球：从器官层拆出来，肌肉和皮肤模式也显示；按朝前的方向画出虹膜和瞳孔
    {
      const og = meshes.organ.geometry, pid = og.userData.pid, P = og.attributes.position.array, col = og.attributes.color.array, real = og.userData.real;
      const eyeParts = new Set(M.parts.map((p, i) => p.k === "eyes" && /eyeball|bulb|eye/.test(p.n) ? i : -1).filter(i => i >= 0));
      const cen = {}, cnt = {};
      for (let i = 0; i < pid.length; i++) if (eyeParts.has(pid[i])) { const side = P[i * 3] > 0 ? 1 : 0; cen[side] = cen[side] || [0, 0, 0]; cnt[side] = (cnt[side] || 0) + 1; for (let k = 0; k < 3; k++) cen[side][k] += P[i * 3 + k]; }
      for (const k in cen) cen[k] = cen[k].map(v => v / cnt[k]);
      const iris = new T.Color(0x5a3a22).convertSRGBToLinear(), irisEdge = new T.Color(0x2e1d12).convertSRGBToLinear(), pupil = new T.Color(0x050505).convertSRGBToLinear();
      for (let i = 0; i < pid.length; i++) {
        if (!eyeParts.has(pid[i])) continue;
        const c = cen[P[i * 3] > 0 ? 1 : 0], dx = P[i * 3] - c[0], dy = P[i * 3 + 1] - c[1], dz = P[i * 3 + 2] - c[2], f = dz / (Math.hypot(dx, dy, dz) || 1);
        const cc = f > 0.975 ? pupil : f > 0.9 ? iris : f > 0.885 ? irisEdge : null;
        if (cc) for (const a of [col, real]) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; }
      }
      const ix = og.index.array, keep = [];
      for (let i = 0; i < ix.length; i += 3) if (M.parts[pid[ix[i]]].k === "eyes") keep.push(ix[i], ix[i + 1], ix[i + 2]);
      const g = new T.BufferGeometry(); for (const [k, a] of Object.entries(og.attributes)) g.setAttribute(k, a);
      g.setIndex(keep); g.userData = og.userData;
      const m = new T.SkinnedMesh(g, meshes.organ.material); m.bind(skeleton, new T.Matrix4()); m.frustumCulled = false; m.userData.layer = "eyes"; rig.add(m); meshes.eyes = m;
    }
    // 脑：同样从器官层拆出来，神经模式只显示脑、脊髓和神经，不显示胸腹器官
    {
      const og = meshes.organ.geometry, pid = og.userData.pid, ix = og.index.array, keep = [];
      for (let i = 0; i < ix.length; i += 3) if (/^(brain|eyes|ear)$/.test(M.parts[pid[ix[i]]].k)) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      const g = new T.BufferGeometry(); for (const [k, a] of Object.entries(og.attributes)) g.setAttribute(k, a);
      g.setIndex(keep); g.userData = og.userData;
      const m = new T.SkinnedMesh(g, meshes.organ.material); m.bind(skeleton, new T.Matrix4()); m.frustumCulled = false; m.userData.layer = "brain"; rig.add(m); meshes.brain = m;
    }
    // 皮肤轮廓光
    const rimMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...U, c: { value: new T.Color(0x5eead4) }, k: { value: 0.45 } },
      vertexShader: "#include <common>\n#include <skinning_pars_vertex>\n" + DQ_PARS() + "\nvarying vec3 vN; varying vec3 vV;\nvoid main(){\n#include <skinbase_vertex>\n" + WC + "\n#include <beginnormal_vertex>\n#include <skinnormal_vertex>\nvec3 transformed = position + normal * uBreath * wC_;\n#include <skinning_vertex>\nvec4 mv = modelViewMatrix * vec4(transformed, 1.0); vN = normalize(normalMatrix * objectNormal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform vec3 c; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.6); gl_FragColor = vec4(c * f * k, f * k); }" });
    const shell = new T.SkinnedMesh(meshes.skin.geometry, rimMat); shell.bind(skeleton, new T.Matrix4()); shell.frustumCulled = false; shell.renderOrder = 6; rig.add(shell);
    // 拾取：每个顶点写入部件编号，渲染 1×1 像素读回
    const pickMat = new T.ShaderMaterial({ uniforms: { ...U },
      vertexShader: "#include <common>\n#include <skinning_pars_vertex>\n" + DQ_PARS() + "\nattribute float pidA; varying float vP;\nvoid main(){ vP = pidA;\n#include <skinbase_vertex>\n" + WC + "\nvec3 transformed = position + normal * uBreath * wC_;\n#include <skinning_vertex>\ngl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0); }",
      fragmentShader: "varying float vP; void main(){ float v = floor(vP + 0.5) + 1.0; gl_FragColor = vec4(mod(v, 256.0) / 255.0, floor(v / 256.0) / 255.0, 0.0, 1.0); }" });
    const pickRT = new T.WebGLRenderTarget(1, 1);

    // 地面
    const gc = document.createElement("canvas"); gc.width = gc.height = 128; const gx = gc.getContext("2d");
    const grd = gx.createRadialGradient(64, 64, 0, 64, 64, 64); grd.addColorStop(0, "rgba(0,0,0,.45)"); grd.addColorStop(1, "rgba(0,0,0,0)"); gx.fillStyle = grd; gx.fillRect(0, 0, 128, 128);
    const ground = new T.Mesh(new T.PlaneGeometry(1.6, 1.6), new T.MeshBasicMaterial({ map: new T.CanvasTexture(gc), transparent: true, depthWrite: false, toneMapped: false })); ground.rotation.x = -Math.PI / 2; ground.position.y = 0.001; ground.material.opacity = 0.45; scene.add(ground);
    // 接触阴影：从地面向上的正交相机拍皮肤的深度（离地越近越黑），模糊两遍后贴在地上，随姿势实时变化
    const SHS = 2.8, SHR = 512;
    const shRT = new T.WebGLRenderTarget(SHR, SHR), shRT2 = new T.WebGLRenderTarget(SHR, SHR);
    shRT.texture.generateMipmaps = shRT2.texture.generateMipmaps = false;
    const shCam = new T.OrthographicCamera(-SHS / 2, SHS / 2, SHS / 2, -SHS / 2, 0, 0.75); shCam.rotation.x = Math.PI / 2; shCam.layers.set(1); scene.add(shCam);
    const shDepth = new T.MeshDepthMaterial(); shDepth.depthTest = shDepth.depthWrite = false;
    shDepth.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );", "gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.3 ) * 0.95 );"); };
    const blurMat = new T.ShaderMaterial({ uniforms: { tex: { value: null }, dir: { value: new T.Vector2() } }, depthTest: false, depthWrite: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv; void main(){ vec4 s = texture2D(tex, vUv) * 0.1633; float w[4]; w[0] = 0.1531; w[1] = 0.12245; w[2] = 0.0918; w[3] = 0.051; for (int i = 0; i < 4; i++) { float o = float(i + 1); s += (texture2D(tex, vUv + o * dir) + texture2D(tex, vUv - o * dir)) * w[i]; } gl_FragColor = s; }" });
    const quadScene = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2), blurMat); quad.frustumCulled = false; quadScene.add(quad);
    const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const shPlane = new T.Mesh(new T.PlaneGeometry(SHS, SHS).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ map: shRT.texture, transparent: true, depthWrite: false, toneMapped: false, opacity: 1 }));
    shPlane.scale.y = -1; shPlane.position.y = 0.0015; shPlane.renderOrder = 1; scene.add(shPlane);
    meshes.skin.layers.enable(1);
    const ring = new T.Mesh(new T.RingGeometry(0.6, 0.605, 128), new T.MeshBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.25, toneMapped: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; scene.add(ring);

    // 器材
    const metal = new T.MeshStandardMaterial({ color: 0x2a2f35, metalness: 0.7, roughness: 0.35 }), steel = new T.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.95, roughness: 0.28 });
    const cyl = (r, h, m, seg = 28) => new T.Mesh(new T.CylinderGeometry(r, r, h, seg), m);
    const dumbbell = () => { const g = new T.Group(); const h = cyl(0.014, 0.13, steel); h.rotation.z = Math.PI / 2; g.add(h);
      for (const s of [-1, 1]) { const p = cyl(0.046, 0.032, metal); p.rotation.z = Math.PI / 2; p.position.x = s * 0.07; g.add(p); } return g; };
    const gripC = s => { const v = n => new T.Vector3().fromArray(M.joints[n + s]), w = v("wrist"), k = v("fi1").add(v("fm1")).add(v("fr1")).add(v("fl1")).multiplyScalar(0.25);
      const pn = v("fi1").sub(v("fl1")).cross(v("fm1").sub(w)).multiplyScalar(s === "L" ? -1 : 1).normalize(); return k.sub(w).multiplyScalar(0.94).addScaledVector(pn, 0.03); };
    const handOff = s => new T.Vector3().fromArray(M.joints["fingertip" + s]).sub(new T.Vector3().fromArray(M.joints["wrist" + s])).multiplyScalar(0).add(gripC(s));
    const dbs = ["L", "R"].map(s => { const d = dumbbell(); d.position.copy(handOff(s)); bones[BI["hand" + s]].add(d); return d; });
    const barbell = new T.Group(); { const b = cyl(0.014, 1.9, steel); b.rotation.z = Math.PI / 2; barbell.add(b);
      for (const s of [-1, 1]) { const p = cyl(0.225, 0.045, metal, 48); p.rotation.z = Math.PI / 2; p.position.x = s * 0.66; barbell.add(p); const c = cyl(0.03, 0.03, steel); c.rotation.z = Math.PI / 2; c.position.x = s * 0.62; barbell.add(c); } }
    scene.add(barbell);
    const pullbar = new T.Group(); { const b = cyl(0.016, 1.3, steel); b.rotation.z = Math.PI / 2; pullbar.add(b);
      for (const s of [-1, 1]) { const p = cyl(0.03, 1, metal); p.position.set(s * 0.65, -0.5, 0); p.userData.post = true; pullbar.add(p); } }
    scene.add(pullbar);
    // 六艺用的器材：箱子、篮球、墙、门框、毛巾。尺寸和位置由动作的支撑点算出来（envPrepare）
    const wood = new T.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.75 }), leather = new T.MeshStandardMaterial({ color: 0xb8622e, roughness: 0.7 }), cloth = new T.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.95 });
    const box = new T.Mesh(new T.BoxGeometry(1, 1, 1), wood), ball = new T.Group(); ball.add(new T.Mesh(new T.SphereGeometry(0.12, 40, 28), leather));
    for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) { const l = new T.Mesh(new T.TorusGeometry(0.1202, 0.0016, 6, 64), metal); l.rotation.set(...r); ball.add(l); }
    const wall = new T.Mesh(new T.PlaneGeometry(1.7, 2.3), new T.MeshStandardMaterial({ color: 0x9fb0bd, roughness: 0.9, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false }));
    const we = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(1.7, 2.3)), new T.LineBasicMaterial({ color: 0x9fb0bd, transparent: true, opacity: 0.6 })); wall.add(we);
    const posts = [0, 1].map(() => cyl(0.02, 2.1, steel)), rope = cyl(0.014, 1, cloth);
    scene.add(box, ball, wall, ...posts, rope);
    const gymG = new T.Group(); gymG.visible = false; scene.add(gymG); const gymMat = { pad: new T.MeshStandardMaterial({ color: 0x14202c, roughness: 0.62 }), metal, steel, rope: new T.MeshStandardMaterial({ color: 0x15181b, roughness: 0.6 }) };
    const props = { db: dbs, bb: [barbell], bar: [pullbar], box: [box], ball: [ball], wall: [wall], post: posts, rope: [rope], gym: [gymG] };
    for (const o of [...dbs, barbell, pullbar, box, ball]) o.traverse(c => c.layers.enable(1));

    // 部位圆点：挂在对应骨骼上，跟着动作走
    const cen = (L, test) => { const g = meshes[L].geometry, p = g.attributes.position.array, pid = g.userData.pid, s = [0, 0, 0]; let n = 0; for (let i = 0; i < pid.length; i++) if (test(M.parts[pid[i]])) { s[0] += p[i * 3]; s[1] += p[i * 3 + 1]; s[2] += p[i * 3 + 2]; n++; } return n ? s.map(v => v / n) : null; };
    const J = M.joints, add3 = (a, b) => a && a.map((v, i) => v + b[i]);
    const brain = cen("organ", p => p.k === "brain") || [0, 1.6, 0], eye = cen("organ", p => p.k === "eyes") || brain;
    const A = {
      hair: [add3(J.headtop, [0, -0.012, 0.03]), "head"], brain: [add3(brain, [0, 0.02, 0]), "head"], mind: [add3(brain, [-0.05, 0.0, 0.06]), "head"], sleep: [add3(brain, [0.05, 0.0, 0.06]), "head"],
      eyes: [add3(eye, [0.032, 0, 0.012]), "head"], ears: [[-0.074, eye[1] - 0.012, -0.012], "head"], mouth: [add3(cen("organ", p => p.k === "mouth"), [0, 0, 0.012]), "head"],
      neck: [add3(J.neck, [0, 0.035, -0.02]), "neck"], thyroid: [add3(J.neck, [0, 0.0, 0.085]), "neck"],
      lungs: [cen("organ", p => p.k === "lungs" && /right lung|middle lobe/.test(p.n)), "chest"], heart: [cen("organ", p => p.k === "heart" && /^(left|right) (ventricle|atrium)$/.test(p.n)), "chest"],
      liver: [cen("organ", p => p.n === "liver"), "spine2"], gut: [cen("organ", p => /ileum|jejunum/.test(p.n)), "spine"], metabolism: [cen("organ", p => p.k === "metabolism"), "spine2"],
      immune: [cen("organ", p => /spleen/.test(p.n)), "spine2"], kidney: [cen("organ", p => /right kidney/.test(p.n)), "spine"],
      repro: [cen("organ", p => p.k === "repro" && /prostate|^uterus$/.test(p.n)) || J.root, "pelvis"], skin: [add3(J.elbowR, [-0.03, -0.09, 0.045]), "forearmR"],
      muscle: [add3(cen("muscle", p => /left (long|short) head of biceps brachii|left biceps brachii/.test(p.n)) || J.elbowL, [0.006, 0, 0.02]), "upperarmL"], bones: [add3(J.kneeL, [0, 0, 0.05]), "thighL"],
      feet: [add3(J.toeR, [0, 0.012, 0.0]), "footR"]
    };
    const dotGeo = new T.SphereGeometry(0.0085, 16, 12), dots = [];
    for (const [id, [p, bn]] of Object.entries(A)) {
      if (!p) continue;
      const w = M.bones[BI[bn]].w, d = new T.Mesh(dotGeo, new T.MeshBasicMaterial({ color: 0x888888, depthTest: false, transparent: true, toneMapped: false }));
      d.position.set(p[0] - w[0], p[1] - w[1], p[2] - w[2]); d.renderOrder = 20; d.userData = { region: id }; bones[BI[bn]].add(d); dots.push(d);
    }
    // 贴地用的皮肤采样点（CPU 蒙皮）
    const phys = PH.create(T, M, meshes.muscle.geometry, partRange, bones.length, { str: sex === "f" ? 0.68 : 1 }); UM.muT.value = phys.tex; UM.muS.value = phys.size;
    // 手指屈曲轴 = 指骨方向 × 掌面法线（掌面法线由示指、小指掌指关节和手腕算出）
    const flexAx = {}, jv = n => new T.Vector3().fromArray(M.joints[n]);
    for (const s of "LR") {
      const w = jv("wrist" + s), pn = jv("fi1" + s).sub(jv("fl1" + s)).cross(jv("fm1" + s).sub(w)).multiplyScalar(s === "L" ? -1 : 1).normalize();
      for (const f of ["th", "fi", "fm", "fr", "fl"]) for (const i of [1, 2, 3]) { const n = f + i + s, d = axes[BI[n]].clone().normalize(); flexAx[n] = d.cross(pn).normalize(); }
      flexAx["pn" + s] = pn;
    }
    const sk = meshes.skin.geometry, nS = Math.min(2500, sk.attributes.position.count), samp = [];
    for (let i = 0; i < nS; i++) samp.push(Math.floor(hashf(i + 0.5) * sk.attributes.position.count));
    S = { addLayer, gymMat, renderer, scene, camera, controls, meshes, shell, skeleton, bones, BI, axes, M, dots, partRegion, RIDX, rig, props, pickMat, pickRT, ground, ring,
      partRange, phys, flexAx, GI: Object.fromEntries(M.groups.map((g, i) => [g[0], i])), samp, mouse: new T.Vector2(), bindRoot: bones[0].position.clone(),
      shadow: { rt: shRT, rt2: shRT2, cam: shCam, depth: shDepth, blur: blurMat, quadScene, quadCam }, ema: 16, maxPR: Math.min(2, devicePixelRatio || 1), onscreen: true,
      action: "idle", playing: true, speed: 1, phase: 0, mode: "health", host: null, cat: "daily", sex };
    const el = renderer.domElement;
    el.addEventListener("pointermove", e => { if (e.buttons || e.pointerType === "touch") return; S.pendingMove = e; });
    el.addEventListener("pointerleave", e => { if (e.pointerType === "touch") return; S.pendingMove = null; setHover(null); });
    el.addEventListener("pointerdown", e => { S.down = [e.clientX, e.clientY, performance.now()]; S.goal = null; S.viewAuto = false; controls.autoRotate = false; }); el.style.touchAction = "pan-y";
    el.addEventListener("pointerup", onClick);
    el.addEventListener("dblclick", e => {      // 双击某个结构：镜头飞过去对准它
      const h = hitInfo(e); if (!h?.part) return;
      const pid = S.M.parts.indexOf(h.part), c = partCenter(pid); if (!c) return;
      const dir = S.camera.position.clone().sub(S.controls.target).normalize();
      S.goal = { target: c, pos: c.clone().addScaledVector(dir, 0.75) }; S.controls.autoRotate = false;
    });
    el.setAttribute("role", "img"); el.setAttribute("aria-label", "可拖拽旋转的 3D 解剖人体：显示肌肉、骨骼、器官和皮肤，可以播放动作"); el.tabIndex = 0;
    el.addEventListener("keydown", e => {      // 键盘：空格播放/暂停，←/→ 逐帧
      if (e.key === " ") { e.preventDefault(); S.playing = !S.playing; syncPlay(); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); S.playing = false; S.phase = (S.phase + (e.key === "ArrowLeft" ? -0.02 : 0.02) + 1) % 1; syncPlay(); }
      else if (e.key >= "1" && e.key <= "4") setView(["front", "side", "back", "top"][e.key - 1]);
      else if (e.key === "[" || e.key === "]") stepAction(e.key === "[" ? -1 : 1);
      else if (e.key === "f" || e.key === "F") toggleFull();
      else if (e.key === "t" || e.key === "T") S.host?.querySelector("[data-tips]")?.click();
      else if (e.key === "0") S.host?.querySelector("[data-reset]")?.click();
      else if (e.key === "Escape") { if (S.pin) setPin(null); else if (S.host?.querySelector(".b3-max")) toggleFull(); }
    });
    el.addEventListener("webglcontextlost", e => { e.preventDefault(); if (S?.renderer.domElement !== el) return; S.lost = true; const ld = S.host?.querySelector(".b3-loading"); if (ld) { ld.hidden = false; ld.lastChild.textContent = "图形资源被浏览器回收，正在恢复…"; } });
    el.addEventListener("webglcontextrestored", () => { if (S?.renderer.domElement !== el) return; S.lost = false; const ld = S.host?.querySelector(".b3-loading"); if (ld) ld.hidden = true; });
  }
  function toggleFull() {      // 全屏；浏览器不支持（如 iPhone）时改成铺满窗口
    const st = S.host?.querySelector(".b3-stage"); if (!st) return;
    if (document.fullscreenElement) { document.exitFullscreen()?.catch?.(() => { }); return; }
    if (st.classList.contains("b3-max")) { st.classList.remove("b3-max"); return; }
    if (st.requestFullscreen) st.requestFullscreen().catch(() => st.classList.add("b3-max")); else st.classList.add("b3-max");
  }
  function wire(host) {      // 每个舞台只绑一次；S 可能因为换性别而重建，所以都在触发时再取
    const st = host.querySelector(".b3-stage"); if (st.dataset.wired) return; st.dataset.wired = 1;
    const full = () => document.fullscreenElement === st || st.classList.contains("b3-max"); let on = false, tm = 0;
    st.addEventListener("pointerdown", () => { on = true; }); st.addEventListener("pointerleave", () => { on = false; });
    st.addEventListener("wheel", e => {      // 没点过模型时滚轮照常滚动页面，不抢
      if (!e.target.closest("canvas")) return;
      if (on || e.ctrlKey || full()) { if (S) { S.goal = null; S.viewAuto = false; } return; }
      e.stopPropagation(); const h = host.querySelector(".b3-zoomhint"); if (h) { h.hidden = false; clearTimeout(tm); tm = setTimeout(() => { h.hidden = true; }, 1300); }
    }, { capture: true, passive: true });
    host.querySelector(".b3-read")?.addEventListener("pointerdown", e => { const b = e.target.closest("[data-g]"); if (!b || !S) return; const gi = +b.dataset.g; setPin(S.pin?.part?.g === gi ? null : groupHit(gi)); S.readT = 0; });
    host.querySelector(".b3-card")?.addEventListener("click", e => { const k = e.target.closest("[data-c]")?.dataset.c; if (k === "x") setPin(null); else if (k === "zoom") zoomPin(); else if (k === "go" && S.onPick) { if (document.fullscreenElement) document.exitFullscreen()?.catch?.(() => { }); S.onPick(S.pin.region); } });
    const q = host.querySelector("[data-q]"); if (q) { q.oninput = () => showCat(); q.onkeydown = e => { if (e.key === "Enter") { const b = host.querySelector("[data-act]:not([hidden])"); if (b) setAction(b.dataset.act); } else if (e.key === "Escape") { q.value = ""; showCat(); } }; }
    host.querySelectorAll("[data-view]").forEach(b => { b.onclick = () => S && setView(b.dataset.view); });
    host.querySelectorAll("[data-step]").forEach(b => { b.onclick = () => S && stepAction(+b.dataset.step); });
    const fu = host.querySelector("[data-full]"); if (fu) fu.onclick = toggleFull;
    const au = host.querySelector("[data-auto]"); if (au) au.onclick = () => { S.auto = !S.auto; S.autoT = 0; au.setAttribute("aria-pressed", S.auto); if (S.auto && S.action !== "idle") { S.playing = true; syncPlay(); } };
    host.addEventListener("click", e => { const b = e.target.closest("[data-tip]"); if (b && S) pickTip(+b.dataset.tip); });
    host.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.("li[data-tip]")) pickTip(+e.target.dataset.tip); });
    const tp = host.querySelector("[data-tips]"); if (tp) tp.onclick = () => { S.tipsOn = !S.tipsOn; try { localStorage.setItem("ht:b3tips", S.tipsOn ? "1" : "0"); } catch { } tp.classList.toggle("on", S.tipsOn); S.tipKey = null; };
    const fold = host.querySelector("[data-fold]"); if (fold) fold.onclick = () => { const f = host.classList.toggle("b3-folded"); fold.textContent = f ? "展开动作 ▾" : "收起 ▴"; layout(); if (S.viewAuto) fitView(); };
  }
  function syncPlay() {
    const h = S.host; if (!h) return;
    const pp = h.querySelector("[data-play]"); if (pp) pp.textContent = S.playing ? "❚❚" : "▶";
    const sl = h.querySelector("[data-scrub]"); if (sl) sl.value = Math.round(S.phase * 1000);
  }

  /* ---------- 姿势求解 ---------- */
  const TW = { forearm2: "t", forearm3: "t", radius: "t" };          // 旋前轴：前臂先转再屈，手先屈再转
  const qE = new T.Quaternion(), qT = new T.Quaternion(), eul = new T.Euler();
  function setBone(bn, v) {
    const i = S.BI[bn], b = S.bones[i], kind = TW[bn.slice(0, -1)];
    if (!kind) { b.rotation.set((v[0] || 0) * D2R, (v[1] || 0) * D2R, (v[2] || 0) * D2R); return; }
    eul.set((v[0] || 0) * D2R, 0, (v[2] || 0) * D2R, "XYZ"); qE.setFromEuler(eul);
    qT.setFromAxisAngle(tmpV.copy(S.axes[i]).normalize(), (v[1] || 0) * D2R);
    if (kind === "et") b.quaternion.copy(qE).multiply(qT); else if (kind === "te") b.quaternion.copy(qT).multiply(qE); else b.quaternion.copy(qT);
  }
  // 肩肱节律：上臂抬高超过 30° 后，锁骨 + 肩胛骨分担约 1/6 的角度（整条手臂绕胸锁关节转）
  const upDeg = (x, y, z) => { const cx = Math.cos(x * D2R), sy = Math.sin(y * D2R), cy = Math.cos(y * D2R), sx = Math.sin(x * D2R), cz = Math.cos(z * D2R), sz = Math.sin(z * D2R); return Math.acos(Math.max(-1, Math.min(1, sz * sy * sx + cz * cx))) / D2R; };
  const rhythm = (s, el) => (s === "L" ? 1 : -1) * 0.17 * Math.max(0, el - 30);
  function goals(a, t) {      // 目标姿势（度）：来自动作定义
    const V_ = {}, bk = S.baked?.[a.id]; if (bk) { for (const b in bk) if (b !== "root") V_[b] = simAt(bk[b], t); return V_; }
    for (const [bn, arr] of Object.entries(a.keys)) { if (S.BI[bn] == null) continue; const v = sample(arr, t, !a.loopy && !a.mo); if (v) V_[bn] = v; }
    for (const s of "LR") {      // 旋前 / 旋后：尺骨不转，总角度由前臂三段平分（桡骨绕尺骨头转），手跟着桡骨走
      const f = V_["forearm" + s], h = V_["hand" + s], tw = (f?.[1] || 0) + (V_["forearm2" + s]?.[1] || 0) + (h?.[1] || 0);
      if (f) V_["forearm" + s] = [f[0], 0, f[2]]; if (h) V_["hand" + s] = [h[0], 0, h[2]];
      for (const b of ["forearm2", "forearm3", "radius"]) V_[b + s] = [0, tw / 3, 0];
      const u = V_["upperarm" + s]; if (u && !/^(breathe|shrug)$/.test(a.id)) { const c = V_["clav" + s] || [0, 0, 0]; V_["clav" + s] = [c[0], c[1], rhythm(s, upDeg(...u))]; }
    }
    return V_;
  }
  const simAt = (R, t) => { const n = R.length, f = ((t % 1) + 1) % 1 * n, i = Math.floor(f) % n, w = f - Math.floor(f), p = R[(i + n - 1) % n], a = R[i], b = R[(i + 1) % n], c = R[(i + 2) % n]; return a.map((v, d) => v + 0.5 * w * (b[d] - p[d] + w * (2 * p[d] - 5 * v + 4 * b[d] - c[d] + w * (3 * (v - b[d]) + c[d] - p[d])))); };
  function fk(a, t) {
    for (const b of S.bones) { b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1); }
    const V_ = goals(a, t), sim = S.sim?.[a.id], env = !!a.env;
    if (sim) {      // 正向动力学的结果覆盖目标姿势；脚底的朝向由地面约束决定
      const flat = {}; for (const s of "LR") flat[s] = ["thigh", "shin", "foot"].reduce((q, b) => q + (V_[b + s]?.[0] || 0), 0);
      for (const b in sim.keys) V_[b] = simAt(sim.keys[b], t);
      if (a.id === "climber") for (const s of "LR") { const v = V_["shin" + s]; v[0] = 0.5 * (v[0] + Math.sqrt(v[0] * v[0] + 100)); }      // 蹬直时膝不反弯
      if (a.mo && !a.barBack) for (const s of "LR") { const v = V_["forearm" + s]; if (v) v[0] = 0.5 * (v[0] - Math.sqrt(v[0] * v[0] + 16)); }      // 肘也不反弯
      for (const s of "LR") { const f = V_["foot" + s] || [0, 0, 0]; if (!env) V_["foot" + s] = [flat[s] - V_["thigh" + s][0] - V_["shin" + s][0], f[1], f[2]]; if (!/^(breathe|shrug)$/.test(a.id)) V_["clav" + s] = [V_["clav" + s]?.[0] || 0, V_["clav" + s]?.[1] || 0, rhythm(s, upDeg(...V_["upperarm" + s]))]; }
    }
    if (a.barBack) { const f = goals(a, 0.3); for (const s of "LR") for (const b of ["upperarm", "forearm", "hand", "clav"]) if (f[b + s]) V_[b + s] = b === "clav" ? [f[b + s][0], f[b + s][1], rhythm(s, upDeg(...f["upperarm" + s]))] : f[b + s].slice(); }      // 杠压在背上、手握着杠：手臂相对躯干不动，不单独摆
    const lean = S.lean?.id === a.id ? sample(S.lean.k, t, false) : null;      // 平衡：站姿时双腿绕脚踝前后移动（躯干角度不变），让重心落在脚掌内；悬吊时整个身体绕单杠摆到重心在杠下
    if (lean) { const add = (b, k) => { const v = V_[b] || [0, 0, 0]; V_[b] = [v[0] + k * lean[0], v[1], v[2]]; };
      if (a.props?.includes("bar")) add("pelvis", 1); else for (const s of "LR") { add("thigh" + s, 1); add("foot" + s, -1); } }
    if (V_.thighL && V_.thighR && !(env && S.baked?.[a.id])) {      // 腰椎-骨盆节律：髋屈到约 110° 就接近关节的极限，再往下骨盆后倾、腰椎前屈来代偿（大腿和胸廓的朝向不变）
      const d = -(V_.thighL[0] + V_.thighR[0]) / 2 - (a.id === "deadlift" ? 124 : 110), o0 = Math.max(0, 0.5 * (d + Math.sqrt(d * d + 200)) - 0.45), o = o0 / (1 + (o0 / 26) ** 4) ** 0.25;      // 上限 26° 也要平滑；硬拉要求腰背挺直，髋多屈一些再让腰代偿
           // 过渡要平缓，否则经过 110° 时骨盆会顿一下
      if (o > 0) for (const [b, k] of [["pelvis", -1], ["spine", 0.6], ["spine2", 0.4], ["thighL", 1], ["thighR", 1]]) { const v = V_[b] || [0, 0, 0]; V_[b] = [v[0] + k * o, v[1], v[2]]; }
    }
    for (const [bn, v] of Object.entries(V_)) setBone(bn, v);
    for (const s of "LR") { const v = V_["shin" + s]; if (v) V_["pat" + s] = [v[0] * 0.55, 0, 0]; }
    for (const s of "LR") if (V_["pat" + s]) setBone("pat" + s, V_["pat" + s]);
    const g = a.grip ?? (a.gym?.cable || a.gym?.goblet ? 1 : env ? (Object.values(a.env.at || {}).some(L => isGrip(L.s)) ? 1 : 0) : (a.props || []).length ? 1 : a.id === "run" ? 0.62 : 0.24);
    for (const s of "LR") for (const f of ["fi", "fm", "fr", "fl"]) { const k = g < 1 ? 1 + { fi: -0.2, fm: 0, fr: 0.12, fl: 0.2 }[f] : 1;
      [[1, 62], [2, 88], [3, 42]].forEach(([i, d]) => S.bones[S.BI[f + i + s]].quaternion.setFromAxisAngle(S.flexAx[f + i + s], d * g * k * D2R)); }
    for (const s of "LR") { const q = S.bones[S.BI["th1" + s]].quaternion; q.setFromAxisAngle(S.flexAx["th1" + s], 38 * g * D2R);
      S.bones[S.BI["th2" + s]].quaternion.setFromAxisAngle(S.flexAx["th2" + s], 26 * g * D2R); S.bones[S.BI["th3" + s]].quaternion.setFromAxisAngle(S.flexAx["th3" + s], 34 * g * D2R); }
    S.breath = 0;
    if (a.scale?.chest) { const v = sample(a.scale.chest, t, true); S.breath = (v[0] + v[2]) / 2 - 1; }
    U.uBreath.value = S.breath * 0.16;      // 胸廓沿法线外扩（米）
    ACT.fill(0);
    for (const [g, arr] of Object.entries(a.act || {})) { const i = S.GI[g]; if (i != null) ACT[i] = sample(arr, t, true)[0]; }
  }
  const boneM = [];
  function skinSamples(fn) {      // fn(x, y, z) 每个采样点的蒙皮后世界坐标
    const g = S.meshes.skin.geometry, P = g.attributes.position.array, si = g.userData.si0, sw = g.userData.sw0, inv = S.skeleton.boneInverses;
    S.bones.forEach((b, i) => { (boneM[i] || (boneM[i] = new T.Matrix4())).multiplyMatrices(b.matrixWorld, inv[i]); });
    for (const v of S.samp) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; let X = 0, Y = 0, Z = 0;
      for (let k = 0; k < 4; k++) { const w = sw[v * 4 + k] / 255; if (!w) continue; const e = boneM[si[v * 4 + k]].elements;
        X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
      fn(X, Y, Z);
    }
  }
  function partCenter(pid) {      // 某个结构在当前姿势下的中心（CPU 蒙皮，最多抽 400 个顶点）
    const [L, o, n] = S.partRange[pid] || []; if (!L) return null;
    const g = S.meshes[L].geometry, P = g.attributes.position.array, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, inv = S.skeleton.boneInverses;
    S.bones.forEach((b, i) => { (boneM[i] || (boneM[i] = new T.Matrix4())).multiplyMatrices(b.matrixWorld, inv[i]); });
    const step = Math.max(1, Math.floor(n / 400)), c = new T.Vector3(); let cnt = 0;
    for (let v = o; v < o + n; v += step) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      for (let k = 0; k < 4; k++) { const w = sw[v * 4 + k] / 255; if (!w) continue; const e = boneM[si[v * 4 + k]].elements;
        c.x += w * (e[0] * x + e[4] * y + e[8] * z + e[12]); c.y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]); c.z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]); }
      cnt++;
    }
    return cnt ? c.multiplyScalar(1 / cnt) : null;
  }
  const minY = () => { let m = Infinity; skinSamples((x, y) => { if (y < m) m = y; }); return m; };
  const wpos = (bn, out = new T.Vector3()) => out.setFromMatrixPosition(S.bones[S.BI[bn]].matrixWorld);
  const avgPos = list => list.reduce((s, bn) => s.add(wpos(bn, tmpV2)), new T.Vector3()).multiplyScalar(1 / list.length);
  const CHAIN = { armL: ["upperarmL", "forearmL", "handL"], armR: ["upperarmR", "forearmR", "handR"], legL: ["thighL", "shinL", "footL"], legR: ["thighR", "shinR", "footR"] };
  function rotWorld(bone, from, to) {
    const dq = new T.Quaternion().setFromUnitVectors(from, to), pq = bone.parent.getWorldQuaternion(new T.Quaternion());
    const bq = pq.clone().multiply(bone.quaternion);
    bone.quaternion.copy(pq.invert().multiply(dq.multiply(bq))); bone.updateMatrixWorld(true);
  }
  function flatFeet(a) {      // 站姿动作：脚掌贴平地面（只保留朝向），不跟着大腿外展或关键帧误差侧翻、翘起
    if (a.anchor !== FEET) return; for (const s of "LR") { const b = S.bones[S.BI["foot" + s]]; b.getWorldQuaternion(tmpQ); rotWorld(b, new T.Vector3(0, 1, 0).applyQuaternion(tmpQ).normalize(), new T.Vector3(0, 1, 0)); }
  }
  function solveIK(names, lock) {
    const [u, l, e] = names.map(n => S.bones[S.BI[n]]);
    const A = new T.Vector3().setFromMatrixPosition(u.matrixWorld), B = new T.Vector3().setFromMatrixPosition(l.matrixWorld), C = new T.Vector3().setFromMatrixPosition(e.matrixWorld);
    const l1 = A.distanceTo(B), l2 = B.distanceTo(C), dir = lock.p.clone().sub(A);
    let d = Math.max(dir.length(), Math.abs(l1 - l2) + 1e-4); { const m = (S.ref?.env ? 0.03 : 0.012) * (l1 + l2), k = l1 + l2 - m; if (d > k) d = k + m * (1 - Math.exp(-(d - k) / m)) - 1e-5; } dir.normalize();      // 接近伸直时软限位：否则肘、膝会「啪」地弹直
    // 肘、膝是铰链：只能往一个方向弯。弯曲平面取大臂 / 大腿自己的前后方向，不用当前肘膝的偏移量（肢体接近伸直时它趋于零，方向会突然翻转，甚至反着弯）
    const pole = new T.Vector3(0, 0, names[0].startsWith("thigh") ? 1 : -1).applyQuaternion(u.getWorldQuaternion(new T.Quaternion())); pole.sub(dir.clone().multiplyScalar(pole.dot(dir)));
    if (pole.lengthSq() < 1e-10) pole.set(0, 0, 1); pole.normalize();
    const ca = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    const Bn = A.clone().addScaledVector(dir, ca * l1).addScaledVector(pole, sa * l1);
    rotWorld(u, B.clone().sub(A).normalize(), Bn.clone().sub(A).normalize());
    B.setFromMatrixPosition(l.matrixWorld); C.setFromMatrixPosition(e.matrixWorld);
    rotWorld(l, C.clone().sub(B).normalize(), lock.p.clone().sub(B).normalize());
    const pq = e.parent.getWorldQuaternion(new T.Quaternion()); e.quaternion.copy(pq.invert().multiply(lock.q)); e.updateMatrixWorld(true);
    if (names[2].startsWith("hand")) {      // 手被锁定后，腕部多出来的扭转还给前臂（真实的手腕几乎不能自转）
      const s = names[2].slice(-1), ax = tmpV.copy(S.axes[S.BI["forearm2" + s]]).normalize(), q = e.quaternion, d = q.x * ax.x + q.y * ax.y + q.z * ax.z; let tw = 2 * Math.atan2(d, q.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI;
      qT.setFromAxisAngle(ax, tw / 3); for (const b of ["forearm2", "forearm3", "radius"]) S.bones[S.BI[b + s]].quaternion.multiply(qT); l.updateMatrixWorld(true);
      const p2 = e.parent.getWorldQuaternion(new T.Quaternion()); e.quaternion.copy(p2.invert().multiply(lock.q)); e.updateMatrixWorld(true);
    }
  }
  /* ---------- 支撑系统：手脚撑在地面、箱子、篮球、墙、门框、单杠上 ----------
     a.env.at = { handL: { s: 支撑面, x, y, z, dz, dir: 手指朝向, on: [从, 到], path: 位移关键帧 }, footL: { s, flat } }：末端锁定在支撑面上，四肢由反向运动学求出；
     a.env.rest = { 骨骼正则: 支撑面 }：躯干、头、脚跟这些自然贴着支撑面的部位，只算接触力；
     a.env.bal = "x" / "z" / "xz"：按重心和零力矩点自动移动骨盆，让重心落在支撑点上方。 */
  const tiltN = d => [0, Math.sin(d * D2R), Math.cos(d * D2R)], SURF = { "wall+": [0, 0, -1], "wall-": [0, 0, 1], plate: [0, 0, -1], inc35: tiltN(55), pad50: tiltN(40), back20: tiltN(20), back30: tiltN(30), back12: tiltN(12) }, limbOf = b => CHAIN[(/^hand/.test(b) ? "arm" : "leg") + b.slice(-1)], limbRx = b => new RegExp(/^hand/.test(b) ? "^(hand|radius|th\\d|fi\\d|fm\\d|fr\\d|fl\\d)" + b.slice(-1) + "$" : "^(foot|toes)" + b.slice(-1) + "$");
  const isGrip = s => /^(bar|post|rope|wrist|dip)$/.test(s);
  function extent(rx, n) {      // 匹配部位沿 −n 方向最远的位置（沿 n 的最小坐标）
    const si = S.meshes.skin.geometry.userData.si0; let k = 0, m = Infinity; S.rig.updateMatrixWorld(true);
    skinSamples((x, y, z) => { if (rx.test(S.M.bones[si[S.samp[k++] * 4]].n)) m = Math.min(m, x * n[0] + y * n[1] + z * n[2]); }); return m;
  }
  function palmTo(s, n, dir) {      // 手掌贴平支撑面：法线 n，手指朝 dir（投影到面内）
    const b = S.bones[S.BI["hand" + s]], N = new T.Vector3(...n), F = new T.Vector3(...dir); F.addScaledVector(N, -F.dot(N)).normalize();
    for (let it = 0; it < 2; it++) {
      const f = wpos("fm1" + s, new T.Vector3()).sub(wpos("hand" + s)).normalize(), want = F.clone().multiplyScalar(0.995).addScaledVector(N, 0.02).normalize(); rotWorld(b, f, want); b.updateMatrixWorld(true);
      const g = wpos("fm1" + s, new T.Vector3()).sub(wpos("hand" + s)).normalize(), d = wpos("fi1" + s, new T.Vector3()).sub(wpos("fl1" + s)); d.addScaledVector(g, -d.dot(g)).normalize(); const e = g.clone().cross(N).multiplyScalar(s === "L" ? 1 : -1).normalize();
      const an = Math.atan2(d.clone().cross(e).dot(g), d.dot(e)), pq = b.parent.getWorldQuaternion(new T.Quaternion()), bq = b.getWorldQuaternion(new T.Quaternion()); b.quaternion.copy(pq.invert().multiply(new T.Quaternion().setFromAxisAngle(g, an).multiply(bq))); b.updateMatrixWorld(true);
    }
    return b.getWorldQuaternion(new T.Quaternion());
  }
  function envPrepare(a) {
    const E = a.env, r = S.bones[0], C = S.envs || (S.envs = {}); let e = C[a.id];
    if (!e) {
      const keepB = S.baked?.[a.id], keepS = S.sim?.[a.id]; if (S.baked) S.baked[a.id] = null; if (S.sim) S.sim[a.id] = null;
      e = C[a.id] = { locks: {}, h: {} }; fk(a, 0); r.position.copy(S.bindRoot); S.rig.updateMatrixWorld(true); r.position.y -= minY(); S.rig.updateMatrixWorld(true);
      if (a.center !== false) { const c = avgPos(E.mid || ["pelvis", "head", "footL", "footR"]); r.position.x -= c.x; r.position.z -= c.z; } r.position.y += a.lift || 0; S.rig.updateMatrixWorld(true);
      e.root = r.position.clone(); e.anchor = a.anchor ? avgPos(a.anchor) : null; const W = S.M.joints.shoulderL[0];
      if (E.wall != null) e.h["wall-"] = e.root.z - E.wall;
      for (const [b, L] of Object.entries(E.at || {})) {
        const s = b.slice(-1), sg = s === "L" ? 1 : -1, ch = limbOf(b), n = SURF[L.s] || [0, 1, 0], bone = S.bones[S.BI[b]];
        if (isGrip(L.s)) {
          const g = gripPos(s); if (L.s === "bar") { if (e.bar) { g.y = e.bar.y; g.z = e.bar.z; } else e.bar = { y: g.y, z: g.z }; }
          if (L.w != null) g.x = sg * L.w * W; if (L.x != null) g.x = L.x; if (L.s === "rope") { g.y = e.bar.y - L.drop; g.z = e.bar.z; e.rope = [g.x, L.drop]; } if (L.dy) g.y += L.dy; if (L.dz) g.z += L.dz;
          e.locks[b] = { grip: L.s, p: g, of: L.of }; continue; }
        const p = wpos(b, new T.Vector3()); if (L.x != null) p.x = sg * L.x; if (L.y != null) p.y = L.y; if (L.z != null) p.z = e.root.z + L.z; if (L.dz) p.z += L.dz;
        let q; if (/^hand/.test(b)) q = palmTo(s, n, L.dir || [0, 0, 1]); else { if (L.flat !== false) { bone.getWorldQuaternion(tmpQ); rotWorld(bone, new T.Vector3(0, 1, 0).applyQuaternion(tmpQ).normalize(), new T.Vector3(0, 1, 0)); } q = bone.getWorldQuaternion(new T.Quaternion()); }
        // 把末端直接放到目标处量厚度，再贴到支撑面上（不受够不够得着影响）
        const off = extent(limbRx(b), n) - wpos(b).dot(tmpV.set(...n)); let c = p.dot(tmpV.set(...n)) + off;
        const want = L.s === "floor" ? 0 : L.s === "ball" ? 0.24 : e.h[L.s] != null ? e.h[L.s] : L.s === "box" && E.box?.h != null ? E.box.h : null;
        if (want == null) e.h[L.s] = c; else { if (L.s === "box") e.h.box = want; p.addScaledVector(tmpV.set(...n), want - c); }
        if (L.s === "ball") e.ball = [p.x, 0.12, p.z];
        e.locks[b] = { p, q, on: L.on, path: L.path, heel: L.heel };
      }
      if (E.hAt != null) pose0(a, E.hAt, e);      // 支撑面高度按另一个相位的姿势量（臀推：顶端躺平时）
      for (const [rx, s] of Object.entries(E.rest || {})) if (s !== "floor" && e.h[s] == null) e.h[s] = extent(new RegExp(rx), SURF[s] || [0, 1, 0]);
      if (E.ball) { pose0(a, E.ball.t ?? 0, e); const p = wpos(E.ball.under), y = extent(new RegExp(E.ball.rx), [0, 1, 0]); e.ball = [0, Math.max(0.06, Math.min(0.13, y / 2)), p.z + (E.ball.dz || 0)]; e.ballR = e.ball[1] / 0.12; }
      if (S.baked) S.baked[a.id] = keepB; if (S.sim) S.sim[a.id] = keepS;
    }
    S.ref = { root: e.root.clone(), anchor: e.anchor, locks: {}, env: e };
    const P = S.props, has = k => k === "gym" ? !!a.gym : (a.props || []).includes(k); for (const [k, list] of Object.entries(P)) list.forEach(o => o.visible = has(k));
    if (has("bar") && e.bar) { P.bar[0].position.set(0, e.bar.y, e.bar.z); P.bar[0].children.forEach(c => { if (c.userData.post) { c.scale.y = e.bar.y; c.position.y = -e.bar.y / 2; } }); }
    if (has("box")) { const b = E.box || {}, h = Math.max(0.05, e.h.box ?? b.h ?? 0.4), z = (b.at ? e.locks[b.at].p.z : e.root.z) + (b.dz || 0), w = b.w || 0.9, d = b.d || 0.45; P.box[0].scale.set(w, h, d); P.box[0].position.set(b.x || 0, h / 2, z); }
    if (has("ball") && e.ball) { P.ball[0].position.set(...e.ball); P.ball[0].scale.setScalar(e.ballR || 1); }
    if (has("wall")) { const k = e.h["wall+"] != null ? "wall+" : "wall-", z = k === "wall+" ? -e.h[k] : e.h[k]; P.wall[0].position.set(0, 1.15, z); }
    if (has("post")) ["handL", "handR"].forEach((b, i) => { const g = e.locks[b]; if (g) P.post[i].position.set(g.p.x, 1.05, g.p.z); });
    if (has("rope") && e.rope) { const l = e.rope[1] + 0.14; P.rope[0].scale.y = l; P.rope[0].position.set(e.rope[0], e.bar.y - l / 2, e.bar.z); }
  }
  const onW = (on, t) => { if (!on) return 1; const [A, B, w = 0.1] = on, k = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }; return Math.min(k((t - A + w) / w), k((B + w - t) / w)); };
  function pose0(a, t, e) {      // 只有骨架和骨盆轨迹，不含反向运动学
    const r = S.bones[0]; fk(a, t); r.position.copy(e.root); if (a.root) { const o = sample(a.root, t, true); r.position.x += o[0]; r.position.y += o[1]; r.position.z += o[2]; }
    S.rig.updateMatrixWorld(true); if (e.anchor) { r.position.add(e.anchor.clone().sub(avgPos(a.anchor))); S.rig.updateMatrixWorld(true); }
  }
  const s_ = n => n.slice(-1), heelOff = (L, t) => { const an = sample(L.heel, t, true)[0] * D2R, c = Math.cos(an), k = Math.sin(an), dy = L.p.y - 0.01, dz = 0.125; return { an, y: dy * c + dz * k - dy, z: dz - dz * c + dy * k }; };      // 踮脚：脚掌绕前脚掌抬起脚跟
  function envPose(a, t) {
    const e = S.ref.env, r = S.bones[0], R0 = S.baked?.[a.id]?.root; pose0(a, t, e);
    const b = S.bal?.[a.id]; if (R0) { r.position.set(...simAt(R0, t)); S.rig.updateMatrixWorld(true); } else if (b) { const o = simAt(b, t); if (o[3] || o[4]) { r.quaternion.premultiply(qT.setFromEuler(eul.set(o[3], 0, o[4], "XYZ"))); S.rig.updateMatrixWorld(true); if (e.anchor) r.position.add(e.anchor.clone().sub(avgPos(a.anchor))); } r.position.x += o[0]; r.position.y += o[2]; r.position.z += o[1]; S.rig.updateMatrixWorld(true); }
    for (const [n, L] of Object.entries(e.locks)) {
      const ch = limbOf(n), s = n.slice(-1), w = onW(L.on, t); if (w <= 0) continue;
      if (L.grip) for (let k = 0; k < 3; k++) { const h = S.bones[S.BI[n]], to = L.of ? wpos(L.of[0], new T.Vector3()).lerp(wpos(L.of[1]), L.of[2]).add(tmpV.set(...(L.of[3] || [0, 0, 0]))) : L.grip === "wrist" ? wpos("handL", new T.Vector3()).lerp(wpos("forearmL"), 0.28) : L.p; solveIK(ch, { p: wpos(n, new T.Vector3()).add(to.clone().sub(gripPos(s))), q: h.getWorldQuaternion(new T.Quaternion()) }); S.rig.updateMatrixWorld(true); }
      else { const p = L.p.clone(), q = L.q.clone(); if (L.heel) { const h = heelOff(L, t), tb = S.bones[S.BI["toes" + s_(n)]]; if (tb) tb.rotation.set(-h.an, 0, 0); p.y += h.y; p.z += h.z; q.premultiply(qT.setFromAxisAngle(tmpV.set(1, 0, 0), h.an)); } if (L.path) { const o = sample(L.path, t, true); p.x += o[0]; p.y += o[1]; p.z += o[2]; } if (w < 1 && ch[0].startsWith("upperarm")) {      // 手伸过去 / 收回来：在关节角度上过渡。按手的位置过渡会在快伸直时把肘「啪」地拉直
          const J = ["upperarm", "forearm", "forearm2", "forearm3", "radius", "hand"].map(x => S.bones[S.BI[x + s]]).filter(Boolean), Q = J.map(o => o.quaternion.clone()); solveIK(ch, { p, q }); solveIK(ch, { p, q }); J.forEach((o, i) => o.quaternion.copy(Q[i].slerp(o.quaternion, w))); S.rig.updateMatrixWorld(true); continue; }
        const h = S.bones[S.BI[n]], T_ = w >= 1 ? { p, q } : { p: wpos(n, new T.Vector3()).lerp(p, w), q: h.getWorldQuaternion(new T.Quaternion()).slerp(q, w) }; solveIK(ch, T_); solveIK(ch, T_); }
      if (n.startsWith("foot")) S.bones[S.BI["pat" + s]].quaternion.identity().slerp(S.bones[S.BI["shin" + s]].quaternion, 0.55);
    }
    S.rig.updateMatrixWorld(true);
  }
  function envContacts(a, t) {
    const e = S.ref.env, si = S.meshes.skin.geometry.userData.si0, all = []; let k = 0; skinSamples((x, y, z) => all.push([x, y, z, si[S.samp[k++] * 4]])); const out = [];
    const touch = (rx, s, tol, w) => { const n = SURF[s] || [0, 1, 0], c = s === "floor" ? 0 : s === "ball" ? 0.24 : e.h[s] ?? 0, d = p => p[0] * n[0] + p[1] * n[1] + p[2] * n[2], q = all.filter(p => rx.test(S.M.bones[p[3]].n)); if (!q.length) return; const m = Math.min(...q.map(d)); if (tol != null && m > c + tol) return;
      const l = q.filter(p => d(p) < m + 0.018), ax = n[1] > 0.7 ? [0, 2] : [0, 1]; for (const pick of new Set(ax.flatMap(j => { const o = l.slice().sort((p, r) => p[j] - r[j]); return [o[0], o[o.length - 1]]; }))) { const nm = S.M.bones[pick[3]].n; out.push({ p: pick.slice(0, 3).map((v, j) => v + n[j] * (c - d(pick))), bone: pick[3], w: (w ?? 1) * (/^(th|fi|fm|fr|fl)\d/.test(nm) ? 0.08 : 1), ...(n[1] > 0.99 ? {} : { n, mu: a.gym ? 0.6 : /hand/.test(rx.source) ? 0.7 : 0.35 }) }); } };
    for (const [n, L] of Object.entries(a.env.at || {})) { if (L.s === "plate" || onW(L.on, t) < 0.97) continue; if (L.path && Math.hypot(...sample(L.path, t + 0.004, true).map((v, k) => v - sample(L.path, t - 0.004, true)[k])) > 0.004) continue; if (isGrip(L.s)) { if (L.s !== "wrist") { const p = gripPos(n.slice(-1)); if (L.s === "dip" || L.s === "bar") { const k = L.s === "dip" ? "z" : "x", d = wpos(n, new T.Vector3())[k] - p[k]; p[k] += Math.max(-0.035, Math.min(0.035, d)); }      // 杠压在整个手掌宽度上，压力中心可以沿杠移动：人会让合力尽量穿过手腕（手掌半宽 3.5 cm 以内）
      out.push({ p: p.toArray(), bone: S.BI[n], grip: true, two: L.s === "post", w: L.load }); } else out.push({ p: gripPos("R").toArray(), bone: S.BI.handR, wrist: true }); } else touch(a.gym?.step ? new RegExp("^toes" + n.slice(-1) + "$") : limbRx(n), L.s, null, L.load); }      // 脚跟悬空的提踵：只有前脚掌受力
    for (const [rx, s] of Object.entries(a.env.rest || {})) touch(new RegExp(rx), s, a.env.tol || 0.022, a.env.light?.includes(rx) ? 0.05 : null);
    for (const [b, u, sf, off] of a.env.pts || []) for (const s of "LR") {      // 垫子边缘的支撑点：座椅前缘托住大腿远端；凳子边托住肩胛下缘
      if (b === "chest") { const c = wpos("chest", new T.Vector3()); out.push({ p: [s === "L" ? 0.1 : -0.1, e.h[sf], c.z], bone: S.BI.chest }); continue; }
      const A = wpos(b + s, new T.Vector3()), B = wpos((b === "thigh" ? "shin" : "foot") + s, new T.Vector3()), n = SURF[sf] || [0, 1, 0]; out.push({ p: A.lerp(B, u).addScaledVector(tmpV.set(...n), -off).toArray(), bone: S.BI[b + s], w: 3 }); }
    return out.filter(c => !c.wrist);
  }
  const inHull = (P, x, z, k = 0.5) => {      // 支撑面（接触点凸包）里离 (x, z) 最近的点；凸包向中心收缩一半
    const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length, Q = P.map(p => [cx + k * (p[0] - cx), cz + k * (p[1] - cz)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = L => { const h = []; for (const p of L) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }, H = [...half(Q), ...half(Q.slice().reverse())];
    if (H.length > 2 && H.every((p, i) => cr(p, H[(i + 1) % H.length], [x, z]) >= 0)) return [x, z]; let best = [cx, cz], bd = 1e9;
    H.forEach((p, i) => { const q = H[(i + 1) % H.length], dx = q[0] - p[0], dz = q[1] - p[1], u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))), a = p[0] + u * dx, b = p[1] + u * dz, d = Math.hypot(x - a, z - b); if (d < bd) { bd = d; best = [a, b]; } }); return best;
  };
  function envBalance(a, ctx, N) {      // 重心（或零力矩点）移出支撑面时，把骨盆往回移，四肢末端不动
    const ax = a.env.bal || "", K = (S.bal = S.bal || {})[a.id] = Array.from({ length: N }, () => [0, 0, 0, 0, 0]), hang = Object.values(a.env.at || {}).some(L => L.s === "bar");
    const smooth = (d, m) => { for (let q = 0; q < 4; q++) { const e = d.map(v => v.slice()); for (let i = 0; i < N; i++) for (let j = 0; j < m; j++) d[i][j] = (e[(i + N - 1) % N][j] + 2 * e[i][j] + e[(i + 1) % N][j]) / 4; } return d; };
    const reach = () => {      // 手脚够不到支撑点时，身体朝支撑点靠过去
      const hold = S.blend, act = S.action; S.blend = null; S.action = a.id; S.refFor = null; let worst = 0;
      const d = Array.from({ length: N }, (_, i) => { const t = i / N; pose(t); const s = [0, 0, 0]; let c = 0; for (const [n, L] of Object.entries(S.ref.env.locks)) { if (L.grip === "wrist" || onW(L.on, t) < 0.99) continue; const at = L.grip ? gripPos(n.slice(-1)) : wpos(n, new T.Vector3()), w = L.p.clone(); if (L.path) { const o = sample(L.path, t, true); w.add(tmpV.set(...o)); } if (L.heel) { const h = heelOff(L, t); w.y += h.y; w.z += h.z; } w.sub(at); if (w.length() < 0.004) continue; worst = Math.max(worst, w.length()); c++; s[0] += w.x; s[1] += w.z; s[2] += w.y; } return s.map(x => x / (c || 1)); });
      if (worst < 0.006) { S.blend = hold; S.action = act; return false; } smooth(d, 3); for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) K[i][j] += Math.max(-0.1, Math.min(0.1, 0.8 * d[i][j])); S.blend = hold; S.action = act; return true; };
    for (let it = 0; it < 8; it++) {
      reach(); if (!ax) { continue; }
      S.refFor = null; const sm = sampleCycle(a, N), B = PH.balance(ctx, sm, a.dur), d = sm.map((s, i) => { const o = B.out[i], c = s.contacts.filter(q => !q.n && !(q.grip && q.two)); if (!c.length) return null;
        if (hang) { const g = c.filter(q => q.grip), x = g.reduce((v, q) => v + q.p[0], 0) / g.length, z = g.reduce((v, q) => v + q.p[2], 0) / g.length; const h = Math.max(0.3, g[0].p[1] - o.com[1]); return [-Math.atan2(o.com[0] - x, h), Math.atan2(o.com[2] - z, h)]; }
        const z = o.zmp || o.com, t = inHull(c.map(q => [q.p[0], q.p[2]]), z[0], z[2], a.env.hull); return [t[0] - z[0], t[1] - z[2]]; });
      for (let i = 0; i < N; i++) if (!d[i]) { let j = 1; while (j < N && !d[(i + j) % N] && !d[(i + N - j) % N]) j++; d[i] = d[(i + j) % N] || d[(i + N - j) % N] || [0, 0]; }
      for (let q = 0; q < 5; q++) { const e = d.map(v => v.slice()); for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) d[i][j] = (e[(i + N - 1) % N][j] + 2 * e[i][j] + e[(i + 1) % N][j]) / 4; }
      if (hang) { for (let i = 0; i < N; i++) { K[i][3] = Math.max(-0.6, Math.min(0.6, K[i][3] + 0.8 * d[i][1])); K[i][4] = Math.max(-0.45, Math.min(0.45, K[i][4] + 0.8 * d[i][0])); } continue; }      // 悬吊：整个身体绕单杠摆到重心在手的正下方
      for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) if (ax.includes("xz"[j])) K[i][j] = Math.max(-0.45, Math.min(0.45, K[i][j] + 0.8 * Math.max(-0.08, Math.min(0.08, d[i][j]))));
    }
    for (let it = 0; it < 12 && reach(); it++);
    S.refFor = null;
  }
  function envBake(a, N = 48) {      // 把反向运动学求出的四肢角度写回目标角度，正向动力学才和真正的姿势、接触力一致
    (S.baked = S.baked || {})[a.id] = null; S.refFor = null; const hold = S.blend, act = S.action; S.blend = null; S.action = a.id; const K = {}, last = {}, root = [];
    for (let i = 0; i < N; i++) { pose(i / N); root.push(S.bones[0].position.toArray()); const V = goals(a, i / N);
      for (const s of "LR") for (const b of ["upperarm", "forearm", "hand", "thigh", "shin", "foot", "forearm2", "forearm3", "radius"]) { const n = b + s, o = S.bones[S.BI[n]]; let v;
        if (TW[b]) { const x = tmpV.copy(S.axes[S.BI[n]]).normalize(), q = o.quaternion; let w = 2 * Math.atan2(q.x * x.x + q.y * x.y + q.z * x.z, q.w) / D2R; w = ((w + 540) % 360) - 180; v = [0, w, 0]; }
        else { eul.setFromQuaternion(o.quaternion, o.rotation.order); const c = [eul.x / D2R, eul.y / D2R, eul.z / D2R], L = last[n] || V[n] || [0, 0, 0], near = u => u.map((x, d) => x + 360 * Math.round((L[d] - x) / 360)), A = near(c), B = near([c[0] + 180, 180 - c[1], c[2] + 180]), D = u => Math.hypot(...u.map((x, d) => x - L[d])); v = D(B) < D(A) ? B : A; }
        last[n] = v; V[n] = v; }
      for (const n of ["pelvis", "spine", "spine2"]) { const q = S.bones[S.BI[n]].rotation, c = [q.x, q.y, q.z].map((x, d) => { x /= D2R; const l = last[n]?.[d] ?? V[n]?.[d] ?? 0; return x + 360 * Math.round((l - x) / 360); }); V[n] = last[n] = c; }
      for (const n in V) (K[n] || (K[n] = [])).push(V[n].slice(0, 3)); }
    S.blend = hold; S.action = act; S.refFor = null; K.root = root; S.baked[a.id] = K;
  }
  const gripPos = s => S.props.db[s === "L" ? 0 : 1].getWorldPosition(new T.Vector3());
  const trapPos = () => { const i = S.BI.chest, J = S.M.joints; return new T.Vector3(0, J.neck[1] - 0.035, J.neck[2] - 0.095).applyMatrix4(new T.Matrix4().multiplyMatrices(S.bones[i].matrixWorld, S.skeleton.boneInverses[i])); };      // 杠铃后蹲：杠压在斜方肌上缘
  /* ---------- 健身房器械：绳索、腿部器械、凳子 ----------
     a.gym = { cable: { at: [x, y, z], each }, lever: 1 / -1, sled: [方向], pads: [...], kg: [男, 女] }
     绳索的拉力始终从手指向滑轮，大小等于配重；腿部器械的滚垫始终垂直于小腿推；蹬腿的踏板沿滑轨往回推。这些力交给 body-physics.js 当作已知外力 */
  const hipPos = () => { const i = S.BI.pelvis, J = S.M.joints; return new T.Vector3(0, J.hipL[1] + 0.05, J.hipL[2] + 0.13).applyMatrix4(new T.Matrix4().multiplyMatrices(S.bones[i].matrixWorld, S.skeleton.boneInverses[i])); };      // 臀推：杠铃压在髋部前方
  const gymKg = a => a.gym?.kg ? a.gym.kg[S.sex === "f" ? 1 : 0] : 0;
  const pulley = (a, s) => { const p = a.gym.cable.at; return new T.Vector3(a.gym.cable.each ? (s === "L" ? 1 : -1) * p[0] : p[0], p[1], p[2]); };
  const shinPt = (a, s, o = 0) => { const k = wpos("shin" + s, new T.Vector3()), n = wpos("foot" + s, new T.Vector3()), u = n.clone().sub(k).normalize(), fl = new T.Vector3(1, 0, 0).cross(u).normalize(); return { p: k.clone().lerp(n, 0.88).addScaledVector(fl, -o), k, fl }; };      // fl = 屈膝方向
  function gymForces(a) {
    const g = a.gym, out = []; if (!g) return out; const F = gymKg(a) * 9.81;
    if (g.cable) { const mid = gripPos("L").add(gripPos("R")).multiplyScalar(0.5); for (const s of "LR") { const from = g.cable.each ? gripPos(s) : mid, d = pulley(a, s).sub(from).normalize().multiplyScalar(g.cable.each ? F : F / 2); out.push({ p: gripPos(s).toArray(), f: d.toArray(), bone: S.BI["hand" + s] }); } }
    if (g.cable && g.handle === "bar") {      // 双手握同一根杆：两手之间一对相反的横向力（把杆往外掰 / 往里夹）不改变杆的平衡，取使肘、肩力矩最小的值，不超过每只手拉力的 0.5 倍
      let num = 0, den = 1e-6; out.forEach((q, i) => { const k = i ? -1 : 1, s = "LR"[i]; for (const n of ["forearm", "upperarm"]) { const r = new T.Vector3(...q.p).sub(wpos(n + s, new T.Vector3())), X = r.clone().cross(new T.Vector3(k, 0, 0)), t = r.clone().cross(new T.Vector3(...q.f)); num -= X.dot(t); den += X.lengthSq(); } });
      const m = F / 4, t = Math.max(-m, Math.min(m, num / den)); out[0].f[0] += t; out[1].f[0] -= t; }
    if (g.lever) for (const s of "LR") { const q = shinPt(a, s, g.lever * 0.05); out.push({ p: q.p.toArray(), f: q.fl.multiplyScalar(g.lever * F / 2).toArray(), bone: S.BI["shin" + s] }); }
    if (g.push) for (const s of "LR") out.push({ p: gripPos(s).toArray(), f: g.push.map(v => v * F / 2), bone: S.BI["hand" + s] });      // 坐姿推胸机：把手往回压
    if (g.knee) for (const s of "LR") out.push({ p: wpos("thigh" + s, new T.Vector3()).lerp(wpos("shin" + s), 0.9).toArray(), f: [0, -F / 2, 0], bone: S.BI["thigh" + s] });      // 坐姿提踵：压垫压在膝盖上方
    if (g.hack) for (const s of "LR") out.push({ p: wpos("upperarm" + s, new T.Vector3()).toArray(), f: g.hack.map(v => v * F / 2), bone: S.BI["clav" + s] });      // 哈克深蹲：肩垫沿滑轨往下压
    if (g.sled) for (const s of "LR") out.push({ p: wpos("foot" + s, new T.Vector3()).lerp(wpos("toes" + s, new T.Vector3()), 0.45).toArray(), f: g.sled.map(v => v * F / 2), bone: S.BI["foot" + s] });
    return out;
  }
  function gymBuild(a) {      // 按动作的支撑面搭器械；换动作时整组重建
    const G = S.props.gym[0], e = S.ref.env, r = S.ref.root; for (const c of [...G.children]) { G.remove(c); c.geometry?.dispose(); } G.userData = { cables: [], id: a.id }; const g = a.gym; if (!g) return;
    const M_ = S.gymMat, cy = (rad, A, B, m) => { const o = new T.Mesh(new T.CylinderGeometry(rad, rad, 1, 20), m); link(o, A, B); G.add(o); return o; };
    for (const p of g.pads || []) {      // [支撑面, 头侧方向的起点, 终点, 宽, 厚]
      const n = new T.Vector3(...(SURF[p[0]] || [0, 1, 0])), h = e.h[p[0]] ?? 0, t = new T.Vector3(0, n.z, -n.y), th = p[4] || 0.07, c = r.clone().setX(0); c.addScaledVector(n, h - c.dot(n)); c.addScaledVector(t, (p[1] + p[2]) / 2).addScaledVector(n, -th / 2 - 0.004);
      const o = new T.Mesh(new T.BoxGeometry(p[3] || 0.3, th, Math.abs(p[2] - p[1])), M_.pad); o.position.copy(c); o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(1, 0, 0), n, new T.Vector3(1, 0, 0).cross(n))); G.add(o);
      if (p[5] !== 0) for (const k of n.y > 0.9 ? [0.12, 0.88] : [0.25]) { const q = c.clone().addScaledVector(t, (k - 0.5) * (p[2] - p[1])).addScaledVector(n, -th / 2); if (q.y > 0.06) { cy(0.022, q, new T.Vector3(0, 0.02, q.z), M_.metal); cy(0.022, new T.Vector3(-0.22, 0.02, q.z), new T.Vector3(0.22, 0.02, q.z), M_.metal); } }
    }
    if (g.cable) for (const s of g.cable.each ? "LR" : "L") {      // 滑轮架：立柱 + 滑轮 + 绳索
      const p = pulley(a, s), out = g.cable.each ? new T.Vector3(p.x + Math.sign(p.x) * 0.08, 0, p.z) : new T.Vector3(p.x, 0, p.z + (g.cable.post ?? 0.1)); cy(0.03, out, out.clone().setY(Math.max(2.15, p.y + 0.06)), M_.metal); cy(0.014, out.clone().setY(p.y + 0.03), p.clone().setY(p.y + 0.03), M_.metal);
      const w = new T.Mesh(new T.TorusGeometry(0.035, 0.012, 10, 28), M_.steel); w.position.copy(p); if (!g.cable.each) w.rotation.y = Math.PI / 2; G.add(w); const st = new T.Mesh(new T.BoxGeometry(0.16, 0.55, 0.12), M_.metal); st.position.copy(out).setY(0.3); G.add(st);
      G.userData.cables.push([s, cy(0.005, p, p.clone().setY(p.y - 0.1), M_.rope)]); }
    if (g.handle) G.userData.handle = cy(g.handle === "bar" ? 0.014 : 0.011, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.steel);
    if (g.lever) { G.userData.roll = cy(0.05, new T.Vector3(-0.2, 0, 0), new T.Vector3(0.2, 0, 0), M_.pad); G.userData.arm = ["L", "R"].map(() => cy(0.014, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.metal)); }
    if (g.sled) { const o = new T.Mesh(new T.BoxGeometry(0.5, 0.42, 0.035), M_.metal); G.add(o); G.userData.plate = o; cy(0.02, new T.Vector3(-0.2, 0.08, r.z), new T.Vector3(-0.2, 0.08, r.z + 1.45), M_.steel); cy(0.02, new T.Vector3(0.2, 0.08, r.z), new T.Vector3(0.2, 0.08, r.z + 1.45), M_.steel); G.userData.post = cy(0.025, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.metal); }
    if (g.goblet) { const o = new T.Group(); for (const y of [-0.075, 0.075]) { const c = new T.Mesh(new T.CylinderGeometry(0.075, 0.075, 0.07, 32), M_.metal); c.position.y = y; o.add(c); } const h = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.12, 20), M_.steel); o.add(h); G.add(o); G.userData.gob = o; }
    if (g.push) { G.userData.grips = ["L", "R"].map(() => cy(0.014, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.steel)); G.userData.levers = ["L", "R"].map(() => cy(0.02, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.metal)); for (const x of [-0.42, 0.42]) cy(0.025, new T.Vector3(x, 0, r.z - 0.1), new T.Vector3(x, 1.75, r.z - 0.1), M_.metal); cy(0.025, new T.Vector3(-0.42, 1.75, r.z - 0.1), new T.Vector3(0.42, 1.75, r.z - 0.1), M_.metal); }
    if (g.knee) { G.userData.kpad = cy(0.045, new T.Vector3(-0.24, 0, 0), new T.Vector3(0.24, 0, 0), M_.pad); G.userData.karm = cy(0.02, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.metal); }
    if (g.step) { const b = new T.Mesh(new T.BoxGeometry(0.5, g.step, 0.14), M_.metal), p = e.locks.footL.p; b.position.set(0, g.step / 2, p.z + 0.15); G.add(b); }
    if (g.hack) { G.userData.spads = ["L", "R"].map(() => cy(0.045, new T.Vector3(-0.06, 0, 0), new T.Vector3(0.06, 0, 0), M_.pad)); G.userData.back = new T.Mesh(new T.BoxGeometry(0.4, 0.86, 0.07), M_.pad); G.add(G.userData.back); const d = new T.Vector3(...g.hack), c = r.clone().addScaledVector(new T.Vector3(0, -d.z, d.y), 0.16); for (const x of [-0.27, 0.27]) cy(0.022, c.clone().addScaledVector(d, -0.95).setX(x), c.clone().addScaledVector(d, c.y / -d.y).setX(x), M_.steel); }
    if (g.rope) G.userData.ends = ["L", "R"].map(() => cy(0.013, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.rope));
    if (g.towel) G.userData.towel = cy(0.012, new T.Vector3(), new T.Vector3(0, 0.1, 0), M_.pad);
    if (g.dip) for (const s of "LR") { const p = e.locks["hand" + s].p; cy(0.02, new T.Vector3(p.x, p.y, p.z - 0.4), new T.Vector3(p.x, p.y, p.z + 0.3), M_.steel); for (const z of [-0.38, 0.28]) cy(0.022, new T.Vector3(p.x, 0, p.z + z), new T.Vector3(p.x, p.y, p.z + z), M_.metal); }
    G.traverse(c => c.layers.enable(1));
  }
  const link = (o, A, B) => { const d = B.clone().sub(A); o.scale.y = Math.max(1e-3, d.length()); o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); };
  function gymUpdate(a) {
    const G = S.props.gym[0], u = G.userData, g = a.gym; if (u.id !== a.id) gymBuild(a); const U_ = G.userData, L = gripPos("L"), R = gripPos("R"), mid = L.clone().add(R).multiplyScalar(0.5);
    const knot = U_.ends ? mid.clone().add(pulley(a, "L").sub(mid).normalize().multiplyScalar(0.17)) : mid;
    for (const [s, c] of U_.cables) link(c, pulley(a, s), g.cable.each ? gripPos(s) : knot);
    U_.ends?.forEach((c, i) => link(c, knot, i ? R : L));
    if (U_.towel) link(U_.towel, L, R);
    if (U_.grips) [L, R].forEach((p, i) => { const x = i ? -1 : 1, up = new T.Vector3(0.05 * x, 0, 0); link(U_.grips[i], p.clone().sub(up), p.clone().add(up)); link(U_.levers[i], p.clone().add(up), new T.Vector3(0.42 * x, 1.75, S.ref.root.z - 0.1)); });
    if (U_.kpad) { const k = wpos("thighL", new T.Vector3()).lerp(wpos("shinL"), 0.9).add(wpos("thighR", new T.Vector3()).lerp(wpos("shinR"), 0.9)).multiplyScalar(0.5); k.y += 0.125; link(U_.kpad, k.clone().add(new T.Vector3(-0.24, 0, 0)), k.clone().add(new T.Vector3(0.24, 0, 0))); link(U_.karm, k, new T.Vector3(0, 0.12, k.z + 0.42)); }
    if (U_.back) { const d = new T.Vector3(...g.hack), n = new T.Vector3(0, -d.z, d.y), pel = wpos("pelvis", new T.Vector3()); U_.back.position.copy(pel).addScaledVector(d, -0.3).addScaledVector(n, 0.155); U_.back.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), d); ["L", "R"].forEach((s, i) => { const p = wpos("upperarm" + s, new T.Vector3()).lerp(wpos("chest"), 0.25).addScaledVector(d, -0.075), h = new T.Vector3(0.065, 0, 0); link(U_.spads[i], p.clone().sub(h), p.clone().add(h)); }); }
    if (U_.handle) { const d = L.clone().sub(R).normalize(), k = g.handle === "bar" ? 0.1 : 0.03; link(U_.handle, R.clone().addScaledVector(d, -k), L.clone().addScaledVector(d, k)); }
    if (U_.roll) { const q = ["L", "R"].map(s => shinPt(a, s, g.lever * 0.1)); link(U_.roll, q[1].p.clone().add(new T.Vector3(-0.09, 0, 0)), q[0].p.clone().add(new T.Vector3(0.09, 0, 0))); q.forEach((v, i) => { const x = (i ? -1 : 1) * 0.14; link(U_.arm[i], v.k.clone().add(new T.Vector3(x, 0, 0)), v.p.clone().add(new T.Vector3(x, 0, 0))); }); }
    if (U_.plate) { const f = wpos("footL", new T.Vector3()).add(wpos("footR", new T.Vector3())).multiplyScalar(0.5), t = wpos("toesL", new T.Vector3()).add(wpos("toesR", new T.Vector3())).multiplyScalar(0.5), z = Math.max(f.z, t.z) + 0.075; U_.plate.position.set(0, (f.y + t.y) / 2, z); link(U_.post, new T.Vector3(0, f.y - 0.15, z), new T.Vector3(0, 0.08, z)); }
    if (U_.gob) { U_.gob.position.copy(mid).add(new T.Vector3(0, 0, 0.03)); U_.gob.quaternion.copy(S.bones[S.BI.chest].getWorldQuaternion(new T.Quaternion())); }
    if (g.hipbar) { S.props.bb[0].position.copy(hipPos()); S.props.bb[0].quaternion.identity(); }
  }
  function prepare(a) {
    if (a.env) return envPrepare(a);      // 第 0 帧：贴地、居中，记下锚点和 IK 目标
    const r = S.bones[0]; fk(a, 0); r.position.copy(S.bindRoot); S.rig.updateMatrixWorld(true); flatFeet(a);
    r.position.y -= minY();
    if (a.center) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; skinSamples((x, y, z) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }); r.position.x -= (x0 + x1) / 2; r.position.z -= (z0 + z1) / 2; }
    if (a.lift) r.position.y += a.lift;
    S.rig.updateMatrixWorld(true);
    S.ref = { root: r.position.clone(), anchor: a.anchor ? avgPos(a.anchor) : null, locks: {} };
    for (const c of a.ik || []) { const e = S.bones[S.BI[CHAIN[c][2]]]; S.ref.locks[c] = { p: wpos(CHAIN[c][2]), q: e.getWorldQuaternion(new T.Quaternion()) }; }
    if (a.sup?.includes("hand") && a.ik) for (const s of "LR") if (a.ik.includes("arm" + s)) {      // 手撑地：手掌放平（掌根和指根同高、不侧翻），再把手落到地面
      const b = S.bones[S.BI["hand" + s]], L = S.ref.locks["arm" + s]; let f = wpos("fm1" + s).clone().sub(wpos("hand" + s)); const fl = f.clone(); fl.y = 0.005; rotWorld(b, f.normalize(), fl.normalize()); b.updateMatrixWorld(true);
      const d = wpos("fi1" + s).clone().sub(wpos("fl1" + s)); f = wpos("fm1" + s).clone().sub(wpos("hand" + s)).normalize(); d.addScaledVector(f, -d.dot(f)); const e = f.clone().cross(tmpV.set(0, 1, 0)).multiplyScalar(s === "L" ? 1 : -1).normalize(); d.normalize();      // 掌心朝下：食指在内侧、小指在外侧
      const an = Math.atan2(d.clone().cross(e).dot(f), d.dot(e)), pq = b.parent.getWorldQuaternion(new T.Quaternion()), bq = b.getWorldQuaternion(new T.Quaternion()); b.quaternion.copy(pq.invert().multiply(new T.Quaternion().setFromAxisAngle(f, an).multiply(bq))); b.updateMatrixWorld(true);
      const si = S.meshes.skin.geometry.userData.si0, rx = new RegExp("^(hand|th|fi|fm|fr|fl)\\d?" + s + "$"); let k = 0, m = Infinity; S.rig.updateMatrixWorld(true); skinSamples((x, y) => { if (rx.test(S.M.bones[si[S.samp[k++] * 4]].n)) m = Math.min(m, y); });
      L.q = b.getWorldQuaternion(new T.Quaternion()); if (m < 1) L.p.y -= m;
    }
    if ((a.props || []).includes("bar")) { const g = gripPos("L").add(gripPos("R")).multiplyScalar(0.5); S.props.bar[0].position.copy(g); S.props.bar[0].children.forEach(c => { if (c.userData.post) { c.scale.y = g.y; c.position.y = -g.y / 2; } }); }
    for (const [k, list] of Object.entries(S.props)) list.forEach(o => o.visible = k === "gym" ? !!a.gym : (a.props || []).includes(k));
  }
  /* 肩胛骨和锁骨（只管画面）：肩关节的位置由 clav 决定，不动；肩胛骨绕肩关节上旋，锁骨从胸锁关节指向肩峰。
     抬手超过 30° 后，每抬 3° 肩胛骨上旋约 1°；手臂往后伸时不上旋。锁骨同时向后自转。 */
  const v3 = () => new T.Vector3(), sA = v3(), sB = v3(), sC = v3(), sD = v3(), sQ = new T.Quaternion(), sR = new T.Quaternion(), sE = new T.Euler();
  function scapula() {
    if (S.BI.scapL == null) return; const J = S.M.joints, W = S.M.bones, c0 = W[S.BI.chest].w;
    for (const s of "LR") {
      const k = s === "L" ? 1 : -1, cl = S.bones[S.BI["clav" + s]], ua = S.bones[S.BI["upperarm" + s]], cla = S.bones[S.BI["cla" + s]], sc = S.bones[S.BI["scap" + s]], SC = J["sc" + s], GH = J["shoulder" + s], AC = J["ac" + s];
      sA.set(0, -1, 0).applyQuaternion(sQ.copy(cl.quaternion).multiply(ua.quaternion)); const el = Math.acos(Math.max(-1, Math.min(1, -sA.y))) / D2R, back = Math.max(0, Math.min(1, 1 + 1.6 * Math.min(0, sA.z + 0.1))), up = 0.32 * back * 6 * Math.log(1 + Math.exp((el - 30) / 6));
      sE.setFromQuaternion(cl.quaternion, "YZX"); sQ.setFromEuler(sE.set(-0.15 * up * D2R, sE.y, k * up * D2R, "YZX"));
      sB.set(GH[0] - SC[0], GH[1] - SC[1], GH[2] - SC[2]).applyQuaternion(cl.quaternion).add(cl.position); sc.position.copy(sB); sc.quaternion.copy(sQ); for (const n of ["scc", "scs"]) { const b = S.bones[S.BI[n + s]]; b.position.copy(sB); b.quaternion.copy(sQ); b.updateMatrixWorld(true); }      // 肩关节在胸廓坐标里的位置
      sC.set(AC[0] - GH[0], AC[1] - GH[1], AC[2] - GH[2]).applyQuaternion(sQ).add(sB).sub(cla.position).normalize(); sD.set(AC[0] - SC[0], AC[1] - SC[1], AC[2] - SC[2]).normalize();
      cla.quaternion.setFromUnitVectors(sD, sC).multiply(sR.setFromAxisAngle(sD, -k * 0.6 * up * D2R)); sc.updateMatrixWorld(true); cla.updateMatrixWorld(true);
    }
  }
  function pose(t) { pose1(t); scapula(); }
  function pose1(t) {
    const a = ACTION[S.action] || ACTIONS[0], r = S.bones[0];
    if (!S.ref || S.refFor !== a.id) { prepare(a); S.refFor = a.id; }
    if (a.env) envPose(a, t); else {
    fk(a, t); r.position.copy(S.ref.root); S.rig.updateMatrixWorld(true); flatFeet(a);
    if (a.ground === "frame") { const gy = S.gy?.[a.id]; r.position.y += gy ? sample(gy, t, false)[0] : -minY(); }
    if (a.root) { const o = sample(a.root, t, true); r.position.x += o[0]; r.position.y += o[1]; r.position.z += o[2]; }
    S.rig.updateMatrixWorld(true);
    if (S.ref.anchor) { r.position.add(S.ref.anchor.clone().sub(avgPos(a.anchor))); S.rig.updateMatrixWorld(true); }
    if (a.id === "climber") for (let k = 0; k < 2; k++) { const m = minY(); if (Math.abs(m) < 0.002) break; r.quaternion.premultiply(qT.setFromAxisAngle(tmpV.set(1, 0, 0), -m / 1.2)); S.rig.updateMatrixWorld(true); r.position.add(S.ref.anchor.clone().sub(avgPos(a.anchor))); S.rig.updateMatrixWorld(true); }      // 以手为支点整体微转（1-2°），让支撑脚刚好踩地
    const lockA = S.ref.locks.armL ? "L" : S.ref.locks.armR ? "R" : ""; if (lockA && /^(toes|shin)L$/.test(a.anchor?.[0])) for (let k = 0; k < 2; k++) {      // 俯卧撑、下犬式、猫牛式：手臂够不到地面时，身体绕脚尖（或膝）微微前倾
      const A = wpos("upperarm" + lockA).clone(), p = S.ref.locks["arm" + lockA].p, l = A.distanceTo(wpos("forearm" + lockA)) + wpos("forearm" + lockA).clone().distanceTo(wpos("hand" + lockA)), o = A.distanceTo(p) - 0.985 * l, m = 0.02, q = m * Math.log(1 + Math.exp(Math.min(40, o / m)));
      const dz = Math.max(0.4, Math.abs(A.z - S.ref.anchor.z)); r.quaternion.premultiply(qT.setFromAxisAngle(tmpV.set(1, 0, 0), q / dz)); S.rig.updateMatrixWorld(true); r.position.add(S.ref.anchor.clone().sub(avgPos(a.anchor))); S.rig.updateMatrixWorld(true); }
    for (const [c, lock] of Object.entries(S.ref.locks)) { solveIK(CHAIN[c], lock); if (c.startsWith("arm")) solveIK(CHAIN[c], lock); }
    if (a.props?.includes("bar")) { const c = S.props.bar[0].position; for (const s of "LR") for (let k = 0; k < 2; k++) { const e = S.bones[S.BI["hand" + s]], g = gripPos(s), to = new T.Vector3((s === "L" ? 1 : -1) * (a.wide || 1.5) * S.M.joints.shoulderL[0], c.y, c.z); solveIK(CHAIN["arm" + s], { p: wpos("hand" + s).clone().add(to.sub(g)), q: e.getWorldQuaternion(new T.Quaternion()) }); S.rig.updateMatrixWorld(true); } }      // 引体向上：手握在杠上不滑动，握距 = 1.5 倍肩宽
    for (const s of "LR") if ((a.ik || []).includes("leg" + s)) { const q = S.bones[S.BI["shin" + s]].quaternion; S.bones[S.BI["pat" + s]].quaternion.identity().slerp(q, 0.55); }
    S.rig.updateMatrixWorld(true); }
    if (S.blend) {      // 切换动作时，从旧姿势平滑过渡 0.45 秒
      const k = ease(Math.min(1, S.blend.t));
      S.bones.forEach((b, i) => b.quaternion.slerpQuaternions(S.blend.q[i], b.quaternion.clone(), k));
      r.position.lerpVectors(S.blend.root, r.position.clone(), k);
      for (let i = 0; i < ACT.length; i++) ACT[i] = S.blend.act[i] + (ACT[i] - S.blend.act[i]) * k;
      S.rig.updateMatrixWorld(true);
    }
    if (a.gym) gymUpdate(a);
    if ((a.props || []).includes("bb") && !a.gym?.hipbar) {
      const gl = gripPos("L"), gr = gripPos("R"), bb = S.props.bb[0];
      bb.position.copy(gl).add(gr).multiplyScalar(0.5); if (a.barBack) bb.position.copy(trapPos()); bb.quaternion.setFromUnitVectors(tmpV.set(1, 0, 0), gl.clone().sub(gr).normalize());
      if (a.barBack) { bb.quaternion.setFromUnitVectors(tmpV.set(1, 0, 0), wpos("upperarmL").clone().sub(wpos("upperarmR", new T.Vector3())).normalize());      // 手握在杠上：杠的位置由躯干决定，手臂用反向运动学跟过去
        const dir = new T.Vector3(1, 0, 0).applyQuaternion(bb.quaternion); for (const s of "LR") for (let k = 0; k < 2; k++) { const e = S.bones[S.BI["hand" + s]], g = gripPos(s), on = bb.position.clone().addScaledVector(dir, g.clone().sub(bb.position).dot(dir)); solveIK(CHAIN["arm" + s], { p: wpos("hand" + s).clone().add(on.sub(g)), q: e.getWorldQuaternion(new T.Quaternion()) }); S.rig.updateMatrixWorld(true); } }
    }
  }
  /* ---------- 物理：每个动作第一次播放时求一次逆动力学（32 个相位），之后按相位取激活 ---------- */
  const LOAD_F = { farmer: 10, sldl: 4, bbcurl: 10, bbrow: 12, shrug: 10, floorpress: 8, deadlift: 25, hinge: 10, backsquat: 40 }, loadOf = id => ACTION[id].load ? ACTION[id].load[S.sex === "f" ? 1 : 0] : (S.sex === "f" && LOAD_F[id]) || LOAD[id];      // 女性模型体重 57 kg，大重量动作后蹲按 40 kg、硬拉按 25 kg 演示
  const LOAD = { curl: 8, raise: 5, press: 12, row: 14, hinge: 14, deadlift: 40, backsquat: 50, ohsquat: 20, frontraise: 5, triext: 5, reversefly: 4, farmer: 16, sldl: 6, hammer: 8, bbcurl: 20, bbrow: 25, shrug: 16, kickback: 4, floorpress: 12, pullover: 5 };       // 每只哑铃 / 整根杠铃的重量（kg）
  const snap = () => S.bones.map((b, i) => Float64Array.from((boneM[i] || (boneM[i] = new T.Matrix4())).multiplyMatrices(b.matrixWorld, S.skeleton.boneInverses[i]).elements));
  function contactsNow(a, t = S.phase) {
    if (a.env) return envContacts(a, t);
    if (a.props?.includes("bar")) return ["L", "R"].map(s => ({ p: gripPos(s).toArray(), bone: S.BI["hand" + s], grip: true }));
    const g = S.meshes.skin.geometry, si = g.userData.si0, by = {}; let k = 0; const all = [];
    skinSamples((x, y, z) => all.push([x, y, z, si[S.samp[k++] * 4]]));
    let lo = 0; if (a.id === "run") { lo = Math.min(...all.map(c => c[1])); if (lo > 0.05) lo = 0; }      // 跑步着地瞬间：以脚底最低点为准
    const near = a.id === "run" ? lo + 0.05 : a.id === "jacks" ? 0.035 : 0.022;      // 开合跳、跑步触地很短，差几毫米也算着地（鞋垫和足底软组织会压缩）
    for (const c of all) if (c[1] < near) (by[c[3]] || (by[c[3]] = [])).push(c);
    if (a.sup) { const rx = new RegExp(a.sup); for (const b in by) delete by[b]; const q = all.filter(c => rx.test(S.M.bones[c[3]].n)), grp = {};
      for (const c of q) { const n = S.M.bones[c[3]].n, k = /spine|chest|head/.test(n) ? "trunk" : n.slice(-1) + (/foot|toes/.test(n) ? "f" : "h"); (grp[k] || (grp[k] = [])).push(c); }
      for (const l of Object.values(grp)) { const m = Math.min(...l.map(c => c[1])); for (const c of l) if (c[1] < m + 0.02) (by[c[3]] || (by[c[3]] = [])).push(c); } }
    const trunk = Object.keys(by).some(b => /chest|spine|head|pelvis/.test(S.M.bones[b].n));
    const out = []; for (const [b, l] of Object.entries(by)) for (const pick of new Set([0, 2].flatMap(d => { const o = l.slice().sort((p, q) => p[d] - q[d]); return [o[0], o[o.length - 1]]; }))) out.push({ p: [pick[0], 0, pick[2]], bone: +b, w: trunk && /head|neck|arm|hand|radius|clav|^[tf][himrl]\d/.test(S.M.bones[b].n) ? 0.02 : /^(th|fi|fm|fr|fl)\d/.test(S.M.bones[b].n) ? 0.08 : 1 });
    return out;
  }
  function sampleCycle(a, N) {
    const hold = S.blend, act = S.action; S.blend = null; S.action = a.id; const out = [];
    for (let i = 0; i < N; i++) {
      pose(i / N); const joint = {}; for (const b of S.bones) joint[b.name] = new T.Vector3().setFromMatrixPosition(b.matrixWorld).toArray();
      const loads = []; if (a.gym?.goblet) for (const s of "LR") loads.push({ p: gripPos(s).toArray(), m: loadOf(a.id) / 2, bone: S.BI["hand" + s] }); if (a.gym?.hipbar) loads.push({ p: hipPos().toArray(), m: loadOf(a.id), bone: S.BI.pelvis }); if (a.props?.includes("db")) for (const s of "LR") loads.push({ p: gripPos(s).toArray(), m: loadOf(a.id) || 8, bone: S.BI["hand" + s] });
      if (a.barBack) loads.push({ p: trapPos().toArray(), m: loadOf(a.id), bone: S.BI.chest }); else if (a.props?.includes("bb") && !a.gym?.hipbar) for (const s of "LR") loads.push({ p: gripPos(s).toArray(), m: loadOf(a.id) / 2, bone: S.BI["hand" + s] });
      out.push({ bm: snap(), joint, loads, ext: gymForces(a), contacts: a.id === "run" ? contactsNow(a).filter(c => S.M.bones[c.bone].n.endsWith(i / N >= 0.05 && i / N < 0.55 ? "L" : "R")) : contactsNow(a, i / N) });      // 跑步没有双脚同时支撑
    }
    S.blend = hold; S.action = act; return out;
  }
  function groundPath(a) {      // 走、跑、跳的竖直轨迹：脚不穿地，向下的加速度不超过重力（脚只能推地、不能拉地），其余尽量平滑
    const N = 64, h = [], dt = a.dur / N, b = S.blend, act = S.action; S.blend = null; S.action = a.id; (S.gy = S.gy || {})[a.id] = null; S.refFor = null;
    const ry = i => a.root ? sample(a.root, i / N, true)[1] : 0, sm = sampleCycle(a, N), ctx = { M: S.M, BI: S.BI, mass: 70 };
    S.blend = null; S.action = a.id; pose(0); const y0 = S.ref.root.y; sm.forEach((s, i) => h.push(s.joint.pelvis[1] - y0 - ry(i)));
    const lo = h.map((v, i) => v + ry(i)), y = lo.slice(), C = PH.balance(ctx, sm, a.dur).out.map((o, i) => o.com[1] - lo[i]), g = 9.81 * 0.97 * dt * dt;      // C：重心相对骨盆的高度，抛物线约束加在重心上
    const air = i => { const u = (i / N) % 0.5; return a.air ? i / N > a.air[0] && i / N < a.air[1] : a.id === "run" ? u > 0.37 : a.id === "jacks" ? u > 0.12 && u < 0.38 : false; };      // 双脚都离地的相位：重心严格走抛物线
    for (let it = 0; it < 6000; it++) for (let i = 0; i < N; i++) { const p = (i + N - 1) % N, q = (i + 1) % N, Y = y[i] + C[i], m = (y[p] + C[p] + y[q] + C[q]) / 2;
      y[i] = air(i) ? Math.max(lo[i] - 0.004, m + g / 2 / 0.97 - C[i]) : Math.max(lo[i] - 0.004, Math.min(y[i] + 0.12 * (m - Y), m + g / 2 - C[i]) + (y[i] - lo[i] > 0.002 ? -0.02 * (y[i] - lo[i]) : 0));
      const ex = y[i] + C[i] - (y[p] + C[p] + y[q] + C[q]) / 2 - g / 2; if (ex > 0) { y[p] += ex * 0.5; y[q] += ex * 0.5; } }      // 被地面顶高的一点会让相邻时刻「拉地」，把相邻时刻一起抬高
    // 收尾：取重力抛物线族的上包络（闭式解）。它不低于原轨迹（脚不穿地），且向下的加速度处处不超过重力（地面反力不为负）
    const Y0 = y.map((v, i) => v + C[i]); for (let i = 0; i < N; i++) { let b = -1e9; for (let d = -N / 2; d < N / 2; d++) b = Math.max(b, Y0[(i + d + N) % N] - g / 2 * d * d); y[i] = b - C[i]; }
    if (a.id === "jacks") {      // 开合跳一圈落地两次（并脚、分脚），两次都要触地：用一个周期的余弦把两处的悬空量抹掉，附加加速度只有约 0.5 m/s²
      const gap = c => Math.min(...y.map((v, i) => Math.abs(((i / N - c + 1.5) % 1) - 0.5) < 0.12 ? v - h[i] : 9)), g0 = gap(0), g1 = gap(0.5); for (let i = 0; i < N; i++) y[i] -= (g0 + g1) / 2 + (g0 - g1) / 2 * Math.cos(2 * Math.PI * i / N); }
    { const d = Math.min(...y.map((v, i) => v - h[i])); for (let i = 0; i < N; i++) y[i] -= d; }      // 整体下移到最低点刚好触地（平移不改变加速度）
    S.blend = b; S.action = act; S.refFor = null; const k = y.map((v, i) => [i / N, v]); k.push([1, y[0]]); if (a.root) k.forEach((v, i) => v[1] -= sample(a.root, i / N, true)[1]); S.gy[a.id] = k;
  }
  function dynamics(a) {
    if (S.phys.dyn[a.id]) return S.phys.dyn[a.id];
    const t0 = performance.now(), N = PH.NP, ctx = { M: S.M, BI: S.BI, mass: S.sex === "f" ? 57 : 70 }; let sm;
    S.lean = null; S.leans = S.leans || {}; S.refFor = null; S.sim = S.sim || {}; S.sim[a.id] = null; if (S.gy) S.gy[a.id] = null; if (S.baked) S.baked[a.id] = null; if (S.bal) S.bal[a.id] = null;
    if (a.ground === "frame") groundPath(a);
    if (a.env) { envBalance(a, ctx, N); envBake(a); }
    const arms = ["walk", "run", "jacks"].includes(a.id);
    S.sim[a.id] = PH.simulate(ctx, sampleCycle(a, N), a.dur, {
      goal: t => goals(a, ((t % 1) + 1) % 1), order: n => /^upperarm/.test(n) ? [2, 1, 0] : [0, 1, 2], axis: i => S.axes[i].clone().normalize().toArray(), fixedHands: !!a.env || (a.ik || []).includes("armL") || a.props?.includes("bar") || /pullup|plank|hangraise/.test(a.id),
      stiff: b => /spine|chest|neck|head/.test(b) ? 2.6 : /thigh|shin/.test(b) ? (a.loopy ? 6 : 3) : b === "hand" ? (a.props?.includes("bar") ? 7 : 3) : a.id === "ohsquat" && /arm|hand/.test(b) ? 4 : b === "forearm" ? (arms ? 2.4 : 2.8) : arms ? 3.2 : 2.6,      // 关节刚度（固有频率 Hz）：摆臂时前臂放松，支撑腿绷紧
      cap: (b, d) => ({ spine: 260, spine2: 240, chest: 220, neck: 45, head: 30, upperarm: 95, forearm: 75, hand: a.props?.includes("bar") ? 70 : 18 /* 握紧固定横杠时，杠的摩擦帮忙稳住手腕 */, thigh: 260, shin: 260 })[b] || 60,
      couple: (g, q, dofs, nodes, D) => { for (const s of "LR") { const nd = nodes.find(x => x.n === "upperarm" + s), u = [0, 1, 2].map(d => nd.dof[d] != null ? q[nd.dof[d]] / D : g["upperarm" + s]?.[d] || 0); if (!/^(breathe|shrug)$/.test(a.id)) g["clav" + s] = [g["clav" + s]?.[0] || 0, g["clav" + s]?.[1] || 0, rhythm(s, upDeg(...u))]; } } });
    S.refFor = null;
    if (a.ground === "frame") groundPath(a);
    const bar = a.props?.includes("bar");
    if (!a.env && (a.anchor === FEET || bar)) {       // 站姿动作：零力矩点超出脚掌安全区时，绕脚踝整体前后微倾，迭代三次
      let k = Array.from({ length: N + 1 }, (_, i) => [i / N, 0, 0]);
      for (let it = 0; it < 7; it++) {
        S.lean = { id: a.id, k }; S.refFor = null; sm = sampleCycle(a, N); const B = PH.balance(ctx, sm, a.dur), d = [];
        sm.forEach((s, i) => { const c = s.contacts, o = B.out[i];
          if (bar) { const g = c[0].p; if (!o.zmp) { d.push(0); return; } d.push(0.6 * Math.atan2(o.com[2] - g[2], g[1] - o.com[1])); return; }
          const z0 = Math.min(...c.map(q => q.p[2])) + 0.1, z1 = Math.max(z0 + 0.01, Math.max(...c.map(q => q.p[2])) - 0.08);      // 重心落在足弓附近（踝前 1-6 cm），不坐在脚跟上
          if (!o.zmp || !c.length) { d.push(0); return; }
          const want = Math.min(z1, Math.max(z0, o.zmp[2])); d.push((want - o.zmp[2]) / Math.max(0.4, 0.8 * s.joint.pelvis[1])); });
        for (let i = 0; i < N; i++) d[i] = Math.max(-0.07, Math.min(0.07, d[i]));      // 限步长、多平滑：快动作的惯性力会让零力矩点跳动，不能一步追到位
        for (let q = 0; q < 6; q++) { const e = d.slice(); for (let i = 0; i < N; i++) d[i] = (e[(i + N - 1) % N] + 2 * e[i] + e[(i + 1) % N]) / 4; }
        k = k.map((v, i) => [v[0], Math.max(-30, Math.min(30, v[1] + d[i % N] / D2R)), 0]);
      }
      S.lean = S.leans[a.id] = { id: a.id, k }; S.refFor = null;
    }
    sm = sampleCycle(a, N); ctx.str = window.CC?.need?.[a.id]?.[S.sex === "f" ? 1 : 0] > 1 ? window.CC.need[a.id][S.sex === "f" ? 1 : 0] : 1; S.dynIn = { ctx, sm, dur: a.dur }; const R = PH.solve(S.phys, ctx, sm, a.dur), row = {}; R.rows.forEach((r, i) => row[r] = i);
    // 呼吸、颈部这类小负荷动作的发力来自呼吸驱动而不是力矩，沿用生理节律
    let pk = 0; for (const f of R.act) for (const m of S.phys.mus) if (m.g >= 0 && row[m.row] != null) pk = Math.max(pk, f[row[m.row]]);
    if (S.sim[a.id]) for (const [b, K] of Object.entries(S.sim[a.id].keys)) for (let k = 0; k < (a.id === "jacks" && /arm/.test(b) ? 3 : 1); k++) { const o = K.map(v => v.slice()), n = K.length; K.forEach((v, i) => v.forEach((_, d) => v[d] = 0.25 * o[(i + n - 1) % n][d] + 0.5 * o[i][d] + 0.25 * o[(i + 1) % n][d])); }      // 轻度平滑：去掉约 1° 的锯齿；开合跳头顶击掌多平滑两次（手掌有弹性，不会瞬间反向）
    S.refFor = null; const sr = S.sim[a.id]; return S.phys.dyn[a.id] = { sim: sr && { worst: sr.worst, nd: sr.nd, steps: sr.steps, maxDev: sr.maxDev, rms: sr.rms, peak: sr.peak }, act: R.act, row, stat: R.stat, gain: Math.min(1.8, 0.95 / Math.max(0.05, pk)), peak: pk, ms: performance.now() - t0 };
  }
  function physics(dt) {
    const a = ACTION[S.action], ph = S.phys;
    if (!ph.dyn[a.id]) { dynamics(a); if (S.leans?.[a.id]) S.lean = S.leans[a.id]; pose(S.phase); dt = 0; }
    const D = ph.dyn[a.id], N = D.act.length, f = S.phase * N, i = Math.floor(f) % N, w = f - Math.floor(f), A = D.act[i], B = D.act[(i + 1) % N], auth = a.id === "breathe" || a.id === "neck" || !!a.pull;
    const k = S.blend ? ease(Math.min(1, S.blend.t)) : 1, sum = {}, cnt = {};
    for (const m of ph.mus) { const r = D.row[m.row], phy = r == null ? 0 : A[r] + (B[r] - A[r]) * w, tone = m.g >= 0 ? ACT[m.g] / D.gain : 0, want = auth ? (m.g >= 0 ? tone : phy) : Math.max(phy, 0.4 * tone);      // 共收缩：力矩很小的位置（如弯举顶端）主动肌也保持张力，下限取动作说明里强度的 40%
      m.act = S.blend && m.aFrom != null ? m.aFrom + (want - m.aFrom) * k : want; if (!S.blend) m.aFrom = m.act;
      if (/calcaneal tendon/.test(m.part.n)) { const q = ph.mus.filter(x => x.side === m.side && /soleus|gastroc/.test(x.part.n)); m.act = Math.max(0, ...q.map(x => x.act)); }
      if (m.g >= 0) { const v = m.vol || 1e-9; const q = m.g + (m.side || "C"); sum[q] = (sum[q] || 0) + m.act * v; cnt[q] = (cnt[q] || 0) + v; } }
    if (!auth) { const mx = {}; for (const q in sum) { const g = parseInt(q, 10); mx[g] = Math.max(mx[g] || 0, sum[q] / cnt[q]); } for (const g in mx) ACT[g] = Math.min(1, mx[g] * D.gain); }
    S.bones.forEach((b, j) => { const e = boneM[j] || (boneM[j] = new T.Matrix4()); e.multiplyMatrices(b.matrixWorld, S.skeleton.boneInverses[j]); ph.bm[j].set(e.elements); });
    PH.update(ph, dt, D.gain);
    if (S.meshes.skin.visible) { if (!S.flex) S.flex = window.BODYSKIN.create(T, S.meshes.skin.geometry, S.meshes.muscle.geometry, ph); if (S.flex.step(6)) window.BODYSKIN.update(S.flex, ph); }
  }
  const dirOf = (bn, out) => { const i = S.BI[bn]; S.bones[i].getWorldQuaternion(tmpQ); return out.copy(S.axes[i]).applyQuaternion(tmpQ).normalize(); };
  const vA = new T.Vector3(), vB = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
  function readVal([, kind, a, b]) {
    if (kind === "scale") return Math.round((S.breath || 0) * 1000) / 10 + "%";
    if (kind === "yaw") { const n = ["spine", "spine2", "chest"].reduce((s, k) => s + S.bones[S.BI[k]].rotation.y, 0); return Math.round(Math.abs(n) / D2R) + "°"; }
    // 一律以自然站立为 0°：看骨轴相对「跟着父骨走、自己不动」时的位置转了多少。骨轴本身有天生的倾斜（足骨约 20°、躯干约 10°），直接量夹角会带上这个偏差
    dirOf(a, vA); const ax = S.axes[S.BI[a]];
    if (kind === "w") vB.copy(ax).normalize(); else { S.bones[S.BI[b]].getWorldQuaternion(tmpQ); (/^upperarm/.test(a) ? vB.set(0, -1, 0) : vB.copy(ax)).applyQuaternion(tmpQ).normalize(); }      // 肩：大臂离开躯干下垂方向的角度
    let ang = vA.angleTo(vB);
    if (/^forearm/.test(a)) { const u = S.axes[S.BI[b]], e0 = Math.atan2(ax.z, -ax.y) - Math.atan2(u.z, -u.y); vA.crossVectors(vB, dirOf(a, tmpV)); S.bones[S.BI[b]].getWorldQuaternion(tmpQ); tmpV2.set(1, 0, 0).applyQuaternion(tmpQ); ang = Math.abs(e0 + ang * (vA.dot(tmpV2) > 0 ? -1 : 1)); }      // 肘：自然垂臂时本来就微屈，要加上
    return Math.round(ang / D2R) + "°";
  }
  const HUE = ["#f59e0b", "#5eead4", "#a78bfa", "#fb7185", "#93c5fd"];
  // 这个动作里发力最大的几组肌肉（取自肌力计算的整段曲线），固定顺序，数字跳动时行不乱换
  function sideMax(ms, f) { const w = {}, v = {}; for (const m of ms) { const s = m.side || "C", u = m.vol || 1e-9; w[s] = (w[s] || 0) + u; v[s] = (v[s] || 0) + u * f(m); } return Math.max(...Object.keys(w).map(s => v[s] / w[s])); }      // 左右分开平均，取用力大的一侧：单侧动作不会被闲着的那边拉低
  function topMus(a) {
    const D = S.phys.dyn?.[a.id]; if (!D || !D.act) return null;
    if (D.top) return D.top;
    const all = S.M.groups.map((x, gi) => { if (x[1] === "跟腱") return null; const ms = S.phys.mus.filter(m => m.g === gi && D.row[m.row] != null); if (!ms.length) return null;
      const c = D.act.map(f => sideMax(ms, m => f[D.row[m.row]])); return { gi, n: x[1], c, pk: Math.max(...c) }; }).filter(Boolean).sort((x, y) => y.pk - x.pk);
    D.all = all; return D.top = all.filter(x => x.pk > 0.12).slice(0, 5);
  }
  function lenOf(gi) {
    let w = 0, r = 0, d = 0; for (const m of S.phys.mus) if (m.g === gi && m.ok && m.ratio) { w += m.vol; r += m.vol * m.ratio; d += m.vol * (m.rate || 0); }
    if (!w) return ""; const pc = Math.round((r / w - 1) * 100), v = d / w; return `${pc > 0 ? "+" : pc < 0 ? "−" : ""}${Math.abs(pc)}% ${!S.playing ? "" : v < -0.03 ? "向心" : v > 0.03 ? "离心" : "等长"}`;
  }
  const pullOf = (a, n) => {      // 拉伸动作：被拉长的那一侧，肌腹比站立时长了多少
    const gi = S.GI[n]; let w = 0, r = 0; for (const m of S.phys.mus) if (m.g === gi && m.ok && m.ratio && (!a.side || !m.side || m.side === a.side)) { w += m.vol; r += m.vol * m.ratio; } return w ? Math.round((r / w - 1) * 100) : 0; };
  function readout(now) {
    const ro = S.host?.querySelector(".b3-read"); if (!ro) return;
    if (S.playing && now - (S.readT || 0) < 110) return; S.readT = now;
    const a = ACTION[S.action];
    const mus = a.pull ? a.pull.map(n => ({ gi: S.GI[n], n: S.M.groups[S.GI[n]][1], pull: n })) : topMus(a) || S.M.groups.map((g, gi) => ({ gi, n: g[1], pk: Math.max(0, ...((a.act || {})[g[0]] || []).map(k => k[1])) })).filter(x => x.pk > 0.25 && x.n !== "跟腱").sort((x, y) => y.pk - x.pk).slice(0, 5);
    const key = S.sex + a.id + mus.map(m => m.gi).join();
    if (key !== S.lastRead || !ro.firstChild) {
      ro.innerHTML = (a.read || []).map(r => `<span class="ang"><em>${r[0]}</em><b></b></span>`).join("") + mus.map((m, i) => `<button type="button" class="mus" data-g="${m.gi}" title="点一下在模型上标出这块肌肉。百分比是肌腹长度相对站立姿势的变化；向心 = 边收缩边缩短，离心 = 边收缩边被拉长"><em>${m.n}</em><i><s style="background:${HUE[i]}"></s></i><small></small></button>`).join("");
      ro.hidden = !ro.innerHTML; S.lastRead = key; layout(); if (S.viewAuto && !S.focus) fitView();
    }
    ro.querySelectorAll(".ang b").forEach((b, i) => { b.textContent = readVal(a.read[i]); });
    if (a.pull || S.hotFor !== a.id) { paintHot(); S.hotFor = a.id; }      // 拉伸：被拉长的肌肉在模型上点亮
    if (a.pull) ro.querySelectorAll(".mus").forEach((b, i) => { const p = pullOf(a, a.pull[i]); b.title = "拉伸时这块肌肉比站立时长了多少"; b.querySelector("s").style.width = Math.max(0, Math.min(100, p * 2.5)) + "%"; b.querySelector("small").textContent = p > 0 ? "拉长 " + p + "%" : "—"; b.classList.toggle("on", S.pin?.part?.g === +b.dataset.g); });
    else ro.querySelectorAll(".mus").forEach(b => { const gi = +b.dataset.g; b.querySelector("s").style.width = Math.round(Math.min(1, ACT[gi]) * 100) + "%"; b.querySelector("small").textContent = lenOf(gi); b.classList.toggle("on", S.pin?.part?.g === gi); });
  }
  /* ---------- 发力曲线（画在进度条上方） ---------- */
  function drawCurve() {
    const cv = S.host?.querySelector(".b3-curve"); if (!cv) return;
    const a = ACTION[S.action], top = a.id === "idle" || a.pull ? null : topMus(a), key = a.id + S.sex + (S.pin?.part?.g ?? "") + cv.clientWidth + !!top;
    if (key === S.curveKey) return; S.curveKey = key; const cap = S.host.querySelector(".b3-tlh > span"); if (cap) cap.textContent = a.pull ? "右上角 = 比站立时拉长了多少" : "曲线 = 肌肉发力，颜色对应右上角";
    const w = cv.clientWidth, h = cv.clientHeight, k = Math.min(2, devicePixelRatio || 1), g = cv.getContext("2d"); cv.width = w * k; cv.height = h * k; g.scale(k, k); g.clearRect(0, 0, w, h); if (!top || !w) return;
    const pg = S.pin?.part?.g, extra = pg >= 0 && !top.some(t => t.gi === pg) ? (S.phys.dyn[a.id].all || []).filter(t => t.gi === pg) : [];
    const list = [...top, ...extra], mx = Math.max(0.3, ...list.map(t => t.pk));
    list.forEach((t, i) => { const on = pg >= 0 && t.gi === pg; g.strokeStyle = HUE[i] || "#ffffff"; g.globalAlpha = list.some(x => x.gi === pg) ? (on ? 1 : 0.22) : 0.9; g.lineWidth = on ? 2.4 : 1.5; g.beginPath();
      const n = t.c.length; for (let j = 0; j <= n; j++) { const y = h - 3 - (h - 6) * t.c[j % n] / mx; j ? g.lineTo(j / n * w, y) : g.moveTo(0, y); } g.stroke(); });
  }
  function showCat(cat) {
    if (cat) S.cat = cat; const h = S.host; if (!h) return;
    const q = (h.querySelector("[data-q]")?.value || "").trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean); let n = 0;
    h.querySelectorAll("[data-cat]").forEach(b => b.classList.toggle("on", !q && b.dataset.cat === S.cat));
    h.querySelectorAll("[data-act]").forEach(b => { const a = ACTION[b.dataset.act], six = b.dataset.six, hit = six ? (q ? a.c === "cc" && words.every(w => (a.n + b.textContent + a.id + a.note + "六艺囚徒健身").toLowerCase().includes(w)) : S.cat === "cc") : q ? words.every(w => (a.n + a.id + a.note).toLowerCase().includes(w)) : a.c === S.cat; b.hidden = !hit; n += hit; });
    h.querySelectorAll(".b3-six > span").forEach(e => { e.hidden = !!q || S.cat !== "cc"; }); const em = h.querySelector(".b3-none"); if (em) em.hidden = n > 0;
  }
  function stepAction(d) {
    const ids = [...(S.host?.querySelectorAll("[data-act]:not([hidden])") || [])].map(b => b.dataset.act).filter(id => id !== "idle"); if (!ids.length) return;
    const i = ids.indexOf(S.action); setAction(ids[i < 0 ? (d > 0 ? 0 : ids.length - 1) : (i + d + ids.length) % ids.length]);
  }
  function autoNext(dt) {      // 连播：每个动作至少做 2 遍、满 8 秒后换下一个
    if (!S.auto || !S.playing || S.action === "idle") return;
    S.autoT = (S.autoT || 0) + dt * S.speed; if (S.autoT > Math.max(8, 2 * ACTION[S.action].dur)) stepAction(1);
  }
  function setAction(id) {
    const a = ACTION[id] || ACTIONS[0];
    if (S.ref && a.id !== S.action) S.blend = { t: 0, q: S.bones.map(b => b.quaternion.clone()), root: S.bones[0].position.clone(), act: ACT.slice() };
    S.action = a.id; S.autoT = 0; S.phase = 0; S.playing = true; S.refFor = null; S.lean = S.leans?.[a.id] || null;
    const h = S.host; if (!h) return;
    h.querySelectorAll("[data-act]").forEach(b => b.classList.toggle("on", b.dataset.act === a.id));
    showCat(S.cat === "cc" && window.CC?.step[a.id] ? "cc" : a.c); const ab = h.querySelector(".b3-actbar"), cur = h.querySelector(`[data-act="${a.id}"]:not([hidden])`);
    if (a.id !== "idle") dispatchEvent(new CustomEvent("b3action", { detail: a.id }));
    if (ab && cur && !cur.hidden) { const A = ab.getBoundingClientRect(), C = cur.getBoundingClientRect(); if (C.top < A.top || C.bottom > A.bottom) ab.scrollTop += C.top - A.top - A.height / 2 + C.height / 2; if (C.left < A.left || C.right > A.right) ab.scrollLeft += C.left - A.left - A.width / 2 + C.width / 2; }      // 只滚动列表自己，不带着整页走
    h.classList.toggle("b3-doing", a.id !== "idle"); const dn = h.querySelector("[data-name]"); if (dn) dn.textContent = a.n;
    buildTips(a);
    const pp = h.querySelector("[data-play]"); if (pp) pp.textContent = "❚❚";
    h.querySelector(".b3-tl")?.toggleAttribute("hidden", a.id === "idle"); layout();
    if (a.id !== "idle" && !a.keepMode && (S.mode === "health" || S.mode === "skin")) setMode("muscle");
    if (!S.focus && !S.quietCam) { if (a.id === "idle" && !S.userView) S.goal = HOME(); else fitView(); S.controls.autoRotate = a.id === "idle" && !S.userView && !RM; }
  }

  /* ---------- 取景：按整段动作里身体到过的范围，算出刚好装得下的镜头 ---------- */
  const VIEWS = { front: [0, 0.06], side: [Math.PI / 2, 0.06], back: [Math.PI, 0.06], top: [0.001, 1.35] };
  function actPoints(a) {
    const C = S.fitPts || (S.fitPts = {}); if (C[a.id]) return C[a.id];
    const bl = S.blend, ph = S.phase, act = ACT.slice(), pts = [], avg = {}, bp = [], own = S.bones.filter(b => !/^(th|fi|fm|fr|fl)\d/.test(b.name)); S.blend = null;
    for (let i = 0; i < 8; i++) {
      pose(i / 8); S.bones.forEach(b => pts.push(new T.Vector3().setFromMatrixPosition(b.matrixWorld)));
      for (const b of own) { const p = wpos(b.name, new T.Vector3()); (avg[b.name] || (avg[b.name] = new T.Vector3())).addScaledVector(p, 1 / 8); if (i % 2 === 0) { bp.push(p); if (/^hand/.test(b.name)) bp.push(wpos("fm1" + b.name.slice(-1), new T.Vector3())); if (b.parent?.isBone) { const q = new T.Vector3().setFromMatrixPosition(b.parent.matrixWorld); bp.push(p.clone().lerp(q, 0.33), p.clone().lerp(q, 0.67)); } } }
      const hd = wpos("head").clone(), up = hd.clone().sub(wpos("neck")).normalize(); if (i % 2 === 0) for (let k = 0; k < 6; k++) bp.push(hd.clone().addScaledVector(up, 0.03 * k));      // 头部多放几个占位点，标签不压脸
      pts.push(hd.addScaledVector(up, 0.2));
      if (a.gym?.cable && !a.gym.cable.each) pts.push(pulley(a, "L").setY(Math.min(2.1, a.gym.cable.at[1] + 0.05))); if (a.props?.includes("bb")) for (const x of [-0.7, 0.7]) pts.push(wpos("handL").clone().lerp(wpos("handR"), 0.5).add(new T.Vector3(x, 0.1, 0)));
    }
    S.blend = bl; S.phase = ph; act.forEach((v, i) => { ACT[i] = v; }); pose(ph); (S.boneAvg || (S.boneAvg = {}))[a.id] = avg; (S.bodyPts || (S.bodyPts = {}))[a.id] = bp; return C[a.id] = pts;
  }
  function fitView() {
    const a = ACTION[S.action], v = VIEWS[S.userView], ang = v ? v[0] : a.view?.[0] ?? 0.27, el = v ? v[1] : 0.09, pts = actPoints(a);
    const f = new T.Vector3(Math.sin(ang) * Math.cos(el), Math.sin(el), Math.cos(ang) * Math.cos(el)), rt = new T.Vector3(Math.cos(ang), 0, -Math.sin(ang)), up = f.clone().cross(rt);
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const p of pts) [rt, up, f].forEach((e, i) => { const d = p.dot(e); lo[i] = Math.min(lo[i], d); hi[i] = Math.max(hi[i], d); });
    const wide = hi[0] - lo[0] > (hi[1] - lo[1]) * 1.15; if (wide !== S.wideBody) { S.wideBody = wide; layout(); }      // 横着的身体放到读数下方，竖着的整个让到读数左边
    const m = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2), c = new T.Vector3().addScaledVector(rt, m[0]).addScaledVector(up, m[1]).addScaledVector(f, m[2]);
    const tv = Math.tan(S.camera.fov * Math.PI / 360) / S.camera.zoom, [aw, ah] = S.avail || [1, 1], tx = tv * S.camera.aspect * aw, ty = tv * ah, pad = 0.09; let dist = 1.6;
    for (const p of pts) { const z = p.dot(f) - m[2]; dist = Math.max(dist, (Math.abs(p.dot(rt) - m[0]) + pad) / tx + z, (Math.abs(p.dot(up) - m[1]) + pad) / ty + z); }
    dist = Math.min(dist, S.controls.maxDistance - 0.1);
    if (S.action !== "idle") c.addScaledVector(up, Math.max(0, ty * dist - (hi[1] - lo[1]) / 2 - pad) * 0.6);      // 躺姿、跪姿往画面下方放，右上角留给读数
    S.goal = { target: c, pos: c.clone().addScaledVector(f, dist) }; S.viewAuto = true;
  }
  function setView(k) {
    S.userView = k && S.userView !== k ? k : null; S.focus = null; S.controls.autoRotate = false;
    S.host?.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("on", b.dataset.view === S.userView));
    fitView();
  }

  /* ---------- 注意点标注：编号圆点跟着关节走，标签自动找空位 ---------- */
  const TIPS = window.BODY_TIPS || {}, NUM = "①②③④⑤⑥";
  const tipsOf = id => TIPS[id]?.tips || [], tipOn = (t, p) => t[4] == null || (p >= t[4] && p <= t[5]);
  function buildTips(a) {
    const h = S.host, box = h?.querySelector(".b3-marks"); S.tipSel = null; S.tipKey = null; S.cueNow = null; S.capT = 0; S.capI = 0; if (!box) return;
    const ts = tipsOf(a.id);
    box.innerHTML = "<svg aria-hidden='true'>" + ts.map(t => `<line class="${t[3] ? "warn" : ""}"/>`).join("") + "</svg>" + ts.map((t, i) => `<button type="button" class="b3-dot${t[3] ? " warn" : ""}" data-tip="${i}" aria-label="${t[1]}">${i + 1}</button>`).join("") + ts.map((t, i) => `<button type="button" class="b3-lab${t[3] ? " warn" : ""}" data-tip="${i}"><b>${t[1]}</b><span>${t[2]}</span></button>`).join("");
    const note = h.querySelector(".b3-note");
    if (note) { note.hidden = !a.note; note.scrollTop = 0; note.innerHTML = (ts.length ? `<h4>注意点</h4><ol>${ts.map((t, i) => `<li class="${t[3] ? "warn" : ""}" data-tip="${i}" tabindex="0"><b>${t[1]}</b>${t[2]}</li>`).join("")}</ol><h4>原理</h4>` : "") + `<p>${a.note}</p>`; }
  }
  function pickTip(i) {      // 点一条注意点：跳到最该注意的那一刻并停住；再点一次继续播放
    const t = tipsOf(S.action)[i]; if (!t) return; const same = S.tipSel === i; S.tipSel = same ? null : i; S.tipKey = null;
    if (same) S.playing = true; else if (t[4] != null) { S.playing = false; S.phase = Math.min(0.999, (t[4] + t[5]) / 2); }
    S.host.querySelectorAll("[data-tip]").forEach(e => e.classList.toggle("on", S.tipSel === +e.dataset.tip));
    if (!same) { const li = S.host.querySelector(`.b3-note li[data-tip="${i}"]`), n = li?.closest(".b3-note"); if (n) n.scrollTop = li.offsetTop - n.offsetTop - 8; }
    syncPlay();
  }
  function layTips(a, ts, box, W, H) {      // 只在镜头、动作或面板变化后重排；避开身体经过的地方、面板和其他标签
    const C = S.camera, px = p => { tmpV.copy(p).project(C); return [(tmpV.x + 1) / 2 * W, (1 - tmpV.y) / 2 * H]; }, sr = box.getBoundingClientRect();
    actPoints(a); const avg = S.boneAvg[a.id], body = S.bodyPts[a.id].map(px), f = C.position.clone().sub(S.controls.target).normalize();
    S.tipBone = ts.map(t => S.BI[t[0]] != null ? t[0] : avg[t[0] + "L"].dot(f) >= avg[t[0] + "R"].dot(f) ? t[0] + "L" : t[0] + "R");
    const obs = [...S.host.querySelectorAll(".b3-acts, .b3-read, .b3-views, .b3-card, .b3-tl, .b3-ctrl")].filter(e => e.offsetParent && !e.hidden).map(e => { const q = e.getBoundingClientRect(); return [q.left - sr.left, q.top - sr.top, q.right - sr.left, q.bottom - sr.top]; }).filter(q => q[2] > q[0]);
    const lab = [...box.querySelectorAll(".b3-lab")], put = [], at = ts.map((t, i) => px(avg[S.tipBone[i]]));
    ts.map((t, i) => i).sort((x, y) => (S.tipSel === y) - (S.tipSel === x) || at[x][1] - at[y][1]).forEach(i => {
      const w = lab[i].offsetWidth, h = lab[i].offsetHeight, [ax, ay] = at[i]; let best = null, bc = 1e9;
      for (let k = -9; k <= 9; k++) for (let j = 0; j < 22; j++) {
        const side = j % 2 ? 1 : -1, d = 26 + (j >> 1) * 28, x = side > 0 ? ax + d : ax - d - w, y = ay - h / 2 + k * 26; if (x < 8 || y < 56 || x + w > W - 8 || y + h > H - 8) continue;
        const hit = q => x < q[2] + 6 && x + w > q[0] - 6 && y < q[3] + 5 && y + h > q[1] - 5; if (obs.some(hit) || put.some(hit)) continue;
        let c = d + Math.abs(k) * 20; for (const b of body) if (b[0] > x - 8 && b[0] < x + w + 8 && b[1] > y - 8 && b[1] < y + h + 8) c += 14; if (c < bc) { bc = c; best = [x, y, x + w, y + h]; }
      }
      lab[i].classList.toggle("off", !best); if (best) { put.push(best); lab[i].style.transform = `translate(${best[0]}px,${best[1]}px)`; } S.tipBox[i] = best;
    });
  }
  function marks(now) {
    const h = S.host, box = h?.querySelector(".b3-marks"); if (!box) return;
    const a = ACTION[S.action], ts = tipsOf(a.id), show = S.tipsOn && ts.length > 0, narrow = S.vw <= 760; box.hidden = !show; h.classList.toggle("b3-tipsoff", !S.tipsOn);
    const cue = TIPS[a.id]?.cue || [], cn = cue.filter(c => c[0] <= S.phase).pop()?.[1] || ""; if (cn !== S.cueNow) { S.cueNow = cn; const e = h.querySelector("[data-cue]"); if (e) e.textContent = cn; }
    const cap = h.querySelector(".b3-cap"); if (cap) { cap.hidden = !show || !narrow; if (!cap.hidden) { if (S.tipSel == null && now - S.capT > 5000) { S.capI = S.capT ? (S.capI + 1) % ts.length : 0; S.capT = now; } const i = S.tipSel ?? S.capI, k = a.id + i; if (cap.dataset.k !== k) { cap.dataset.k = k; cap.dataset.tip = i; cap.className = "b3-cap" + (ts[i][3] ? " warn" : ""); cap.innerHTML = `<b>${NUM[i]} ${ts[i][1]}</b>${ts[i][2]}`; } } }
    if (!show) return;
    const C = S.camera, W = S.vw, H = S.vh; C.updateMatrixWorld();
    const cam = C.position.toArray().map(v => v.toFixed(2)).join() + S.controls.target.toArray().map(v => v.toFixed(2)).join(), key = [a.id, cam, W, H, S.shift, S.tipSel, !!S.pin, S.lastRead].join("|");
    if (key !== S.tipKey) { if (cam !== S.tipCam) { S.tipCam = cam; S.tipWait = now; } if (!S.tipBone || S.tipAct !== a.id || now - S.tipWait > 160 || !S.goal && cam === S.tipCam && now - S.tipWait > 160) { S.tipBox = []; S.tipAct = a.id; layTips(a, ts, box, W, H); S.tipKey = key; } }
    const moving = now - (S.tipWait || 0) < 160; box.classList.toggle("moving", moving);
    const dots = box.querySelectorAll(".b3-dot"), lines = box.querySelectorAll("line"), labs = box.querySelectorAll(".b3-lab");
    ts.forEach((t, i) => {
      wpos(S.tipBone[i], tmpV); if (t[0] === "head") tmpV.y += 0.08; tmpV.project(C); const x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H, on = tipOn(t, S.phase), vis = x > 4 && y > 4 && x < W - 4 && y < H - 4;
      dots[i].style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; for (const e of [dots[i], labs[i], lines[i]]) { e.classList.toggle("dim", !on && S.tipSel !== i); e.classList.toggle("gone", !vis); } dots[i].classList.toggle("now", on && t[4] != null);
      const b = S.tipBox[i]; lines[i].style.display = b && !narrow && !moving ? "" : "none"; if (b) { const ex = Math.max(b[0], Math.min(b[2], x)), ey = Math.max(b[1], Math.min(b[3], y)); lines[i].setAttribute("x1", x); lines[i].setAttribute("y1", y); lines[i].setAttribute("x2", ex); lines[i].setAttribute("y2", ey); }
    });
  }

  /* ---------- 版面：让开左侧（手机上是底部）的动作面板 ---------- */
  function applyView() {
    const w = S.vw, h = S.vh; if (!w || !h) return;
    const [sx, sy] = S.shift || [0, 0];
    if (sx || sy) S.camera.setViewOffset(w, h, -sx, -sy, w, h); else S.camera.clearViewOffset();
  }
  function layout() {
    let sx = 0, sy = 0, av = [0.96, 0.86];
    const st = S.host?.querySelector(".b3-stage"), pa = S.host?.querySelector(".b3-acts");
    let zoom = 1;
    if (st && pa && pa.offsetParent) {
      const r = st.getBoundingClientRect(), q = pa.getBoundingClientRect();
      if (q.width < r.width * 0.45) {
        const ro = st.querySelector(".b3-read"), rm = ro && !ro.hidden && r.width < 1100 ? (S.wideBody ? 50 : 170) : 0;      // 右上角有读数时再往左让一点
        sx = Math.round((q.right - r.left - rm) / 2); av = [Math.max(0.3, (r.right - q.right - 40 - rm) / r.width), 0.86];
        const tl = pa.querySelector(".b3-tl"); if (tl && !tl.hidden) { const b = tl.getBoundingClientRect().top - r.top; sy = Math.round((60 + b) / 2 - r.height / 2); av[1] = Math.max(0.3, (b - 60) / r.height); }
      }
      else {   // 面板在底部：把模型放进面板上方的空间，并按可用高度缩小
        const top = 54, bottom = q.top - r.top - 4;
        sy = Math.round((top + bottom) / 2 - r.height / 2);
        zoom = Math.max(0.5, Math.min(1, (bottom - top) / r.height * 1.12)); av = [0.94, Math.max(0.2, (bottom - top) / r.height)];
      }
    }
    S.shift = [sx, sy]; S.avail = av;
    if (S.camera.zoom !== zoom) { S.camera.zoom = zoom; S.camera.updateProjectionMatrix(); }
    applyView();
  }

  /* ---------- 拾取与交互 ---------- */
  const pickBuf = new Uint8Array(4);
  function pickLayer(L, x, y, w, h) {
    const saved = []; S.scene.traverse(o => { if (o.isMesh) saved.push([o, o.visible]); });
    for (const [o] of saved) o.visible = false;
    S.meshes[L].visible = true;
    const R = S.renderer, oldTarget = R.getRenderTarget(), oldAlpha = R.getClearAlpha(), oldColor = R.getClearColor(new T.Color());
    const [sx, sy] = S.shift || [0, 0]; S.scene.overrideMaterial = S.pickMat; S.camera.setViewOffset(w, h, x - sx, y - sy, 1, 1);
    R.setRenderTarget(S.pickRT); R.setClearColor(0x000000, 0); R.clear(); R.render(S.scene, S.camera);
    R.readRenderTargetPixels(S.pickRT, 0, 0, 1, 1, pickBuf);
    R.setRenderTarget(oldTarget); R.setClearColor(oldColor, oldAlpha); applyView(); S.scene.overrideMaterial = null;
    for (const [o, v] of saved) o.visible = v;
    const id = pickBuf[0] + pickBuf[1] * 256 - 1;
    return id >= 0 && id < S.M.parts.length ? id : -1;
  }
  function hitInfo(e) {
    const r = S.renderer.domElement.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    S.mouse.set(x / r.width * 2 - 1, -(y / r.height) * 2 + 1);
    let best = null, bd = 14;
    for (const d of S.dots) {
      if (!d.visible || d.material.opacity < 0.5) continue;
      d.getWorldPosition(tmpV); tmpV.project(S.camera);
      const dd = Math.hypot((tmpV.x - S.mouse.x) / 2 * r.width, (tmpV.y - S.mouse.y) / 2 * r.height);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) return { region: best.userData.region };
    const order = { health: ["organ", "bone", "skin"], muscle: ["muscle", "bone"], bone: ["organ", "bone"], skin: ["skin"], vessel: ["vessel", "organ", "bone"], nerve: ["nerve", "brain", "bone"] }[S.mode];
    for (const L of order) { if (!S.meshes[L]) continue;
      const pi = pickLayer(L, x, y, r.width, r.height); if (pi < 0) continue;
      const part = S.M.parts[pi];
      if (L !== "skin") return { region: S.partRegion[pi], part, layer: L };
      let reg = "skin", bd2 = 90;
      for (const d of S.dots) { d.getWorldPosition(tmpV); tmpV.project(S.camera); const dd = Math.hypot((tmpV.x - S.mouse.x) / 2 * r.width, (tmpV.y - S.mouse.y) / 2 * r.height); if (dd < bd2) { bd2 = dd; reg = d.userData.region; } }
      return { region: reg, part, layer: L };
    }
    return null;
  }
  const SIDE = n => /^left\b/.test(n) || / of left /.test(n) ? "左" : /^right\b/.test(n) || / of right /.test(n) ? "右" : "";
  function partLabel(h) {
    const p = h.part; if (!p || h.layer === "skin") return "";
    if (p.z) return `${p.z}<i>${p.n}</i>`;             // 标准中文解剖名（tools/anatomy_zh.py）
    if (p.g >= 0) return `${SIDE(p.n)}${S.M.groups[p.g][1]}<i>${p.n}</i>`;
    return `${KIND_CN[p.k] || ""}<i>${p.n}</i>`;
  }
  function onClick(e) {
    if (!S.down) return; const [x, y, t] = S.down; S.down = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 5 || performance.now() - t > 500) return;
    const h = hitInfo(e);
    if (!h || !h.region) { setPin(null); if (e.pointerType === "touch") { S.touchSel = null; setHover(null); } return; }
    const pinIt = h.part && !["health", "skin"].includes(S.mode);      // 看结构时点击只锁定，不跳走
    if (e.pointerType === "touch" && pinIt) { setPin(h); return; }
    // 触屏：第一次点只显示说明，再点同一处才进入
    if (e.pointerType === "touch" && S.touchSel !== h.region) { S.touchSel = h.region; setHover(h, e); return; }
    S.touchSel = null;
    if (e.pointerType === "touch") { if (S.onPick) S.onPick(h.region); return; }
    // 鼠标：等 260 毫秒，第二次点击来了就当双击（放大），不跳转
    if (S.clickTimer) { clearTimeout(S.clickTimer); S.clickTimer = 0; return; }
    S.clickTimer = setTimeout(() => { S.clickTimer = 0; if (pinIt) setPin(h); else if (S.onPick) S.onPick(h.region); }, 260);
  }
  function groupHit(gi) {      // 一组肌肉里最大的那块，当作这一组的代表
    let b = null; for (const m of S.phys.mus) if (m.g === gi && (!b || m.vol > b.vol)) b = m;
    const pi = b ? S.M.parts.indexOf(b.part) : S.M.parts.findIndex(p => p.g === gi); return pi < 0 ? null : { part: S.M.parts[pi], region: S.partRegion[pi], layer: "muscle", group: true };
  }
  function setPin(h) {
    S.pin = h && h.part ? h : null; S.cardT = 0; paintHot();
    const c = S.host?.querySelector(".b3-card"); if (!c) return;
    c.hidden = !S.pin; if (!S.pin) return;
    if (S.host.querySelector(".b3-tip")) S.host.querySelector(".b3-tip").hidden = true;
    const p = S.pin.part, g = p.g >= 0 && S.pin.layer === "muscle" ? S.M.groups[p.g][1] : "", info = S.info?.[S.pin.region];
    c.innerHTML = `<button type="button" class="b3-x" data-c="x" aria-label="关闭">×</button><div class="b3-part">${S.pin.group ? g : partLabel(S.pin)}</div>${g ? `<div class="b3-live"><span>发力</span><i><s></s></i><b></b></div><div class="b3-live2"></div>` : ""}<div class="b3-cbtn"><button type="button" data-c="zoom">放大看</button>${info ? `<button type="button" data-c="go">${info.name} →</button>` : ""}</div>`;
  }
  function cardLive(now) {
    if (!S.pin || now - (S.cardT || 0) < 110) return; S.cardT = now;
    const c = S.host?.querySelector(".b3-card"), l = c?.querySelector(".b3-live"); if (!l) return;
    const gi = S.pin.part.g, v = Math.round(Math.min(1, ACT[gi] || 0) * 100); l.querySelector("s").style.width = v + "%"; l.querySelector("b").textContent = v + "%"; const t = lenOf(gi); c.querySelector(".b3-live2").textContent = t ? "长度 " + t : "";
  }
  function zoomPin() {
    const pid = S.pin ? S.M.parts.indexOf(S.pin.part) : -1, c = pid >= 0 && partCenter(pid); if (!c) return;
    const dir = S.camera.position.clone().sub(S.controls.target).normalize(); S.viewAuto = false; S.controls.autoRotate = false; S.goal = { target: c, pos: c.clone().addScaledVector(dir, 0.9) };
  }
  function paintHot() {
    const h = S.hover?.part ? S.hover : S.pin || S.hover;
    for (const m of Object.values(S.meshes)) { const sh = m.material.userData.sh; if (!sh) continue; sh.uniforms.hoverG.value = h?.part && h.part.g >= 0 ? h.part.g : S.meshes.muscle === m && ACTION[S.action]?.pull ? S.GI[ACTION[S.action].pull[0]] : -1; sh.uniforms.hoverR.value = h && h.layer !== "muscle" ? (S.RIDX[h.region] ?? -1) : -1; }
  }
  function setHover(h, e) {
    S.hover = h; paintHot();
    S.renderer.domElement.style.cursor = h ? "pointer" : "grab";
    const tip = S.host?.querySelector(".b3-tip"); if (!tip) return;
    S.host.querySelectorAll(".b3-list [data-r]").forEach(el => el.classList.toggle("hl", el.dataset.r === h?.region));
    if (!h || !e || !S.info?.[h.region]) { tip.hidden = true; return; }
    const info = S.info[h.region], r = S.host.querySelector(".b3-stage").getBoundingClientRect(), pl = partLabel(h);
    tip.hidden = false;
    tip.innerHTML = `${pl ? `<span class="b3-part">${pl}</span>` : ""}<b>${info.name}</b><span class="pill t-${info.tone}">${info.toneTxt}</span>${info.reason ? `<em>${info.reason}</em>` : ""}<small>${e.pointerType === "touch" ? "再点一次进入" : h.part && !["health", "skin"].includes(S.mode) ? "点击锁定，看发力和长度" : "点击进入"} →</small>`;
    tip.style.left = Math.min(r.width - 240, e.clientX - r.left + 14) + "px"; tip.style.top = Math.max(8, Math.min(r.height - 170, e.clientY - r.top - 20)) + "px";
  }

  /* ---------- 显示方式 ---------- */
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
  const toneColor = t => new T.Color().set(t === "good" ? css("--green") : t === "ok" ? css("--accent") : t === "warn" ? css("--amber") : t === "bad" ? css("--red") : "#8a9690").convertSRGBToLinear();
  function paintOrgans(byStatus) {
    const g = S.meshes.organ.geometry, col = g.attributes.color.array, pid = g.userData.pid, real = g.userData.real;
    if (!byStatus) col.set(real);
    else { const cache = {}; for (let i = 0; i < pid.length; i++) { const r = S.partRegion[pid[i]], tn = S.info?.[r]?.tone; if (!tn || tn === "none") { col[i * 3] = real[i * 3]; col[i * 3 + 1] = real[i * 3 + 1]; col[i * 3 + 2] = real[i * 3 + 2]; continue; } const c = cache[r] || (cache[r] = toneColor(tn)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; } }
    g.attributes.color.needsUpdate = true;
  }
  const MODES = { health: ["skin", "organ", "bone"], muscle: ["muscle", "bone", "eyes"], bone: ["bone", "organ"], skin: ["skin", "eyes"], vessel: ["vessel", "organ", "bone"], nerve: ["nerve", "brain", "eyes", "bone"] };
  function setMode(mode, persist) {
    if (!MODES[mode]) mode = "health";
    if ((mode === "vessel" || mode === "nerve") && !S.meshes.vessel) {      // 第一次切到血管或神经：先下载这两层
      const me = S, ld = S.host?.querySelector(".b3-loading"); S.wantMode = mode; S.host?.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
      if (ld) { ld.lastChild.textContent = "正在读取血管和神经（约 2 MB）…"; ld.hidden = false; }
      if (!S.vnBusy) { S.vnBusy = true; loadData(S.body + "-vn").then(({ meta, buf }) => { if (S !== me) return; for (const [L, i] of Object.entries(meta.layers)) if (!S.meshes[L]) S.addLayer(L, i, buf); S.vnBusy = false; const l = S.host?.querySelector(".b3-loading"); if (l) l.hidden = true; if (S.wantMode) setMode(S.wantMode, persist); })
        .catch(e => { if (S !== me) return; S.vnBusy = false; S.wantMode = null; console.warn(e); const l = S.host?.querySelector(".b3-loading"); if (l) l.lastChild.textContent = "血管和神经没有下载成功，检查网络后再点一次。"; setTimeout(() => { if (l) l.hidden = true; }, 2500); setMode(S.mode || "health"); }); }
      if (S.mode) return; mode = "health"; }      // 刚打开就是血管模式：先显示健康模式，下载完再换
    else S.wantMode = null;
    S.mode = mode; const m = S.meshes, sk = m.skin.material, bm = m.bone.material;
    for (const [L, mesh] of Object.entries(m)) mesh.visible = MODES[mode].includes(L);
    S.shell.visible = mode === "health";
    if (S.body === "m2") {      // 新皮肤是光滑体表：健康模式下会穿出皮肤的外生殖器不画，其他模式照常
      const g = m.organ.geometry, u = g.userData; if (!u.idxAll) { const hid = new Set(S.M.parts.map((p, i) => /penis|testis|epididymis|^urethra$/.test(p.n) ? i : -1)); u.idxAll = g.index; const ix = g.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (!hid.has(u.pid[ix[i]])) keep.push(ix[i], ix[i + 1], ix[i + 2]); u.idxHealth = new T.BufferAttribute(new ix.constructor(keep), 1); }
      g.setIndex(mode === "health" ? u.idxHealth : u.idxAll);
    }
    const solid = mode === "skin"; sk.opacity = solid ? 1 : 0.3; sk.transparent = !solid; sk.depthWrite = solid; sk.needsUpdate = true;
    const ghost = mode === "health" || mode === "vessel" || mode === "nerve";      // 健康、血管模式：骨骼半透明
    bm.transparent = ghost; bm.opacity = mode === "health" ? 0.22 : mode === "vessel" || mode === "nerve" ? 0.28 : 1; bm.depthWrite = !ghost; bm.needsUpdate = true;
    paintOrgans(mode === "health");
    S.dots.forEach(d => d.visible = mode === "health" || mode === "skin");
    S.host?.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
    S.host?.querySelector(".b3-legend")?.toggleAttribute("hidden", !(mode === "health" || mode === "skin"));
    { const b = S.host?.querySelector("[data-skin2]"); if (b) b.hidden = S.sex !== "m" || mode !== "skin"; }
    if (persist) try { localStorage.setItem("ht:b3mode", JSON.stringify(mode)); } catch { }
  }
  const HOME = () => ({ target: new T.Vector3(0, 0.86, 0), pos: new T.Vector3(1.05, 1.05, 3.9) });
  function focusOn(id) {
    const d = S.dots.find(x => x.userData.region === id); if (!d) return;
    d.getWorldPosition(tmpV); const p = tmpV.clone();
    const head = p.y > 1.42, dist = head ? 0.95 : /feet|bones|skin|muscle/.test(id) ? 1.8 : 1.4;
    const ang = (p.x < -0.06 ? -0.6 : p.x > 0.06 ? 0.6 : 0.25) + (id === "kidney" || id === "neck" ? Math.PI * 0.85 : 0);
    S.goal = { target: new T.Vector3(p.x * 0.6, p.y, p.z * 0.4), pos: new T.Vector3(Math.sin(ang) * dist, p.y + (head ? 0.04 : 0.12), Math.cos(ang) * dist) };
    S.controls.autoRotate = false;
  }

  function renderShadow() {
    const R = S.renderer, sh = S.shadow, sk = S.meshes.skin, vis = sk.visible, oc = R.getClearColor(new T.Color()), oa = R.getClearAlpha();
    sk.visible = true; R.setClearColor(0x000000, 0);
    S.scene.overrideMaterial = sh.depth; R.setRenderTarget(sh.rt); R.clear(); R.render(S.scene, sh.cam); S.scene.overrideMaterial = null;
    for (const amt of [2.2, 0.9]) {
      sh.blur.uniforms.tex.value = sh.rt.texture; sh.blur.uniforms.dir.value.set(amt / 512, 0); R.setRenderTarget(sh.rt2); R.clear(); R.render(sh.quadScene, sh.quadCam);
      sh.blur.uniforms.tex.value = sh.rt2.texture; sh.blur.uniforms.dir.value.set(0, amt / 512); R.setRenderTarget(sh.rt); R.clear(); R.render(sh.quadScene, sh.quadCam);
    }
    R.setRenderTarget(null); R.setClearColor(oc, oa); sk.visible = vis;
  }
  // 自适应画质：持续掉帧时逐级降低像素比，稳定后再慢慢升回去
  function adapt(now, dt) {
    if (dt >= 0.049) return;
    S.ema = S.ema * 0.94 + dt * 1000 * 0.06;
    if (now - (S.qT || 0) < 2500) return;
    S.qT = now; const pr = S.renderer.getPixelRatio();
    if (S.ema > 24 && pr > 1) { S.renderer.setPixelRatio(Math.max(1, pr - 0.25)); S.lowered = now; S.resize?.(); }
    else if (S.ema < 17.4 && pr < S.maxPR && now - (S.lowered || 0) > 20000) { S.renderer.setPixelRatio(Math.min(S.maxPR, pr + 0.25)); S.resize?.(); }
  }

  /* ---------- 渲染循环 ---------- */
  function loop(now) {
    if (!S.host || !document.body.contains(S.host)) { S.raf = 0; return; }
    S.raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - (S.last || now)) / 1000); S.last = now;
    if (!S.onscreen || S.lost) return;      // 舞台不在视野里、或 WebGL 上下文丢失时不渲染
    adapt(now, dt);
    if (S.blend) { S.blend.t += dt / 0.45; if (S.blend.t >= 1) S.blend = null; }
    if (S.goal) {
      const k = 1 - Math.pow(0.002, dt);
      // 绕着目标点转过去（角度、俯仰、距离分别插值），从正面转到背面时不会穿过身体
      const G = S.goal, a0 = new T.Spherical().setFromVector3(S.camera.position.clone().sub(S.controls.target)), a1 = new T.Spherical().setFromVector3(G.pos.clone().sub(G.target));
      let dth = a1.theta - a0.theta; dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
      a0.theta += dth * k; a0.phi += (a1.phi - a0.phi) * k; a0.radius += (a1.radius - a0.radius) * k;
      S.controls.target.lerp(G.target, k); S.camera.position.setFromSpherical(a0).add(S.controls.target);
      if (S.camera.position.distanceTo(G.pos) < 0.005) S.goal = null;
    }
    const a = ACTION[S.action];
    if (S.playing) S.phase = (S.phase + dt * S.speed / a.dur) % 1;
    pose(S.phase); physics(S.playing ? dt : S.phase === S.lastPh ? dt : 0); S.lastPh = S.phase; readout(now); drawCurve(); cardLive(now); autoNext(dt);
    const sl = S.host.querySelector("[data-scrub]"); if (sl && S.playing) sl.value = Math.round(S.phase * 1000);
    if (S.pendingMove) { const e = S.pendingMove; S.pendingMove = null; setHover(hitInfo(e), e); }
    S.controls.target.set(Math.max(-1.3, Math.min(1.3, S.controls.target.x)), Math.max(0, Math.min(2.4, S.controls.target.y)), Math.max(-1.3, Math.min(1.3, S.controls.target.z)));
    S.controls.update();
    const pulse = 0.5 + 0.5 * Math.sin(now / 380), c = S.camera.position.clone().sub(S.controls.target); c.y = 0; c.normalize();
    const camD = S.camera.position.distanceTo(S.controls.target), dk = Math.min(1.3, Math.max(0.09, camD / 3.6));
    for (const d of S.dots) {
      if (!d.visible) continue;
      const r = d.userData.region, hot = S.hover?.region === r || r === S.focus, bad = S.info?.[r]?.tone === "bad";
      d.scale.setScalar(dk * (hot ? 1.8 : bad ? 1.2 + 0.5 * pulse : 1));
      d.getWorldPosition(tmpV); const v = tmpV.sub(S.controls.target); v.y = 0;
      d.material.opacity = hot ? 1 : (v.lengthSq() < 1e-4 || v.normalize().dot(c) > -0.25) ? 0.95 : 0.25;
    }
    marks(now);
    renderShadow();
    S.renderer.render(S.scene, S.camera);
  }

  /* ---------- 对外接口 ---------- */
  function dispose() {      // 换性别：拆掉整个场景（材质、几何体、渲染目标、WebGL 上下文），保留动作和显示方式
    if (!S) return null;
    const keep = { action: S.action, mode: S.mode, cat: S.cat, phase: S.phase, playing: S.playing, speed: S.speed };
    cancelAnimationFrame(S.raf); S.raf = 0; clearTimeout(S.clickTimer); S.ro?.disconnect(); S.io?.disconnect();
    const seen = new Set();
    S.scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); m.dispose(); } });
    for (const rt of [S.pickRT, S.shadow.rt, S.shadow.rt2]) rt?.dispose();
    S.shadow.blur?.dispose(); S.shadow.depth?.dispose(); S.pickMat?.dispose?.(); S.controls.dispose();
    S.phys?.tex.dispose(); S.renderer.domElement.remove(); S.renderer.dispose(); S.renderer.forceContextLoss();
    S = null; return keep;
  }
  async function mount(host, opt) {
    const stage = host.querySelector(".b3-stage"), ld = host.querySelector(".b3-loading");
    const sex = wantSex(opt), body = wantBody(sex); let keep = null;
    const nb = host.querySelector("[data-skin2]"); if (nb) { nb.dataset.sexm = sex === "m" ? 1 : 0; nb.setAttribute("aria-pressed", body !== "m2"); nb.textContent = body === "m2" ? "换回旧皮肤" : "换成新皮肤"; nb.onclick = () => {
      if (host.dataset.b3busy) return; try { localStorage.setItem(SKIN_KEY, body === "m2" ? "old" : "new"); } catch { }
      mount(host, { ...S?.opt, ...opt, sex: "m", mode: S?.mode, action: S?.action });
    }; }
    host.querySelectorAll("[data-sex]").forEach(b => { b.classList.toggle("on", b.dataset.sex === sex); b.onclick = () => {
      if (b.dataset.sex === S?.sex || host.dataset.b3busy) return;
      try { localStorage.setItem(SEX_KEY, JSON.stringify(b.dataset.sex)); } catch { }
      mount(host, { ...S?.opt, ...opt, sex: b.dataset.sex, mode: S?.mode, action: S?.action });
    }; });
    if (S && (S.sex !== sex || S.body !== body)) keep = dispose();
    if (!S) {
      if (ld) ld.hidden = false;
      const say = t => { if (ld?.lastChild) ld.lastChild.textContent = t; };
      onStage = say; say(cache[body] ? "正在准备…" : `正在读取${sex === "f" ? "女性" : "男性"}解剖数据（约 10 MB）…`);
      host.dataset.b3busy = 1;
      try {
        const { meta, buf } = await loadData(body);
        if (!S) { say(`正在构建 ${meta.parts.length} 个解剖结构…`); await new Promise(r => setTimeout(r, 30)); if (!S) { build(buf, meta, sex); S.body = body; } }
        if (S.sex !== sex || S.body !== body) { delete host.dataset.b3busy; return mount(host, opt); }      // 构建期间又切换了
      }
      catch (err) { delete host.dataset.b3busy; console.warn("3D 人体加载失败", err); if (ld) ld.lastChild.textContent = "3D 人体加载失败：" + err.message; return false; }
      delete host.dataset.b3busy;
      if (keep) { S.cat = keep.cat; S.phase = keep.phase; S.playing = keep.playing; S.speed = keep.speed; S.auto = keep.auto; S.userView = keep.userView; }
      if (!document.body.contains(host)) return true;
    }
    S.opt = opt;
    if (ld) ld.hidden = true;
    const prevFocus = S.focus, moving = opt.action && opt.action !== "idle";
    S.host = host; S.info = opt.info; S.onPick = opt.onPick; S.focus = moving ? null : opt.focus || null; S.lastRead = null;
    stage.prepend(S.renderer.domElement);
    if (S.tipsOn == null) { S.tipsOn = true; try { S.tipsOn = localStorage.getItem("ht:b3tips") !== "0"; } catch { } } host.querySelector("[data-tips]")?.classList.toggle("on", S.tipsOn);
    wire(host); S.pin = null; S.curveKey = null; setPin(null); host.querySelector("[data-auto]")?.setAttribute("aria-pressed", !!S.auto); host.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("on", b.dataset.view === S.userView));
    const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; S.renderer.setSize(w, h, false); Object.assign(S.renderer.domElement.style, { width: "100%", height: "100%" }); S.camera.aspect = w / h; S.vw = w; S.vh = h; S.camera.updateProjectionMatrix(); layout(); S.renderer.domElement.style.touchAction = document.fullscreenElement === stage || stage.classList.contains("b3-max") ? "none" : "pan-y"; if (S.viewAuto && S.host === host && S.refFor !== undefined) fitView(); };
    S.resize = resize; resize(); S.ro?.disconnect(); S.ro = new ResizeObserver(resize); S.ro.observe(stage);
    S.io?.disconnect(); S.onscreen = true; if (window.IntersectionObserver) { S.io = new IntersectionObserver(([en]) => { S.onscreen = en.isIntersecting; }); S.io.observe(stage); }
    for (const d of S.dots) d.material.color.copy(toneColor(opt.info[d.userData.region]?.tone));
    let mode = opt.mode; if (!mode) try { mode = JSON.parse(localStorage.getItem("ht:b3mode")); } catch { }
    setMode(mode || "health");
    host.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => setMode(b.dataset.mode, true));
    host.querySelectorAll("[data-act]").forEach(b => b.onclick = () => setAction(b.dataset.act));
    host.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => { const q = host.querySelector("[data-q]"); if (q) q.value = ""; showCat(b.dataset.cat); });
    const pp = host.querySelector("[data-play]"); if (pp) pp.onclick = () => { S.playing = !S.playing; pp.textContent = S.playing ? "❚❚" : "▶"; };
    const sc = host.querySelector("[data-scrub]"); if (sc) sc.oninput = () => { S.playing = false; S.phase = sc.value / 1000; if (pp) pp.textContent = "▶"; };
    const sp = host.querySelector("[data-speed]"); if (sp) sp.onchange = () => { S.speed = +sp.value; };
    const rs = host.querySelector("[data-reset]"); if (rs) rs.onclick = () => { S.focus = null; S.userView = null; setPin(null); host.querySelectorAll("[data-view]").forEach(b => b.classList.remove("on")); if (S.action === "idle") { S.goal = HOME(); S.controls.autoRotate = !RM; } else fitView(); };
    host.querySelectorAll(".b3-list [data-r]").forEach(el => { el.onmouseenter = () => { S.hover = { region: el.dataset.r }; }; el.onmouseleave = () => { S.hover = null; }; });
    if (host.querySelector("[data-six]") && !host.querySelector("[data-cat]")) S.cat = "cc"; S.quietCam = !moving; setAction(opt.action || (host.querySelector("[data-act]") ? S.action : "idle")); S.quietCam = false;
    if (S.focus && S.focus !== prevFocus) { pose(S.phase); focusOn(S.focus); }
    else if (!S.focus && prevFocus && !moving) { S.goal = HOME(); S.controls.autoRotate = !RM; }
    if (!S.raf) { S.last = 0; S.raf = requestAnimationFrame(loop); }
    return true;
  }
  function project(id) {
    const d = S.dots.find(x => x.userData.region === id); d.getWorldPosition(tmpV); const v = tmpV.clone().project(S.camera), r = S.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }
  const supported = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")) && "DecompressionStream" in window; } catch { return false; } })();
  window.BODY3D = { mount, supported, project, cats: CATS, actions: ACTIONS.map(a => ({ id: a.id, n: a.n, c: a.c, env: !!a.env })), focusOn: id => S && focusOn(id),
    camPos: () => S ? S.camera.position.toArray().map(x => +x.toFixed(3)) : null,
    boneWorld: n => S ? wpos(n).toArray().map(x => +x.toFixed(3)) : null,
    lowest: () => S ? +minY().toFixed(3) : null,
    /* 开发用：这个动作至少需要多大的肌力（普通训练者 = 1）。二分找到最小倍数，使各主要关节因肌力不足产生的力矩缺口 ≤ max(6 N·m, 10%)（垂直于主方向的分量主要由肩袖和韧带稳定，放宽到 max(15, 25%)）；手腕、颈、肩带、脚踝的缺口主要是韧带和被动牵拉，不算 */
    _need(id) { delete S.phys.dyn[id]; this._dyn(id); const { ctx, sm, dur } = S.dynIn, J = /^(upperarm|forearm|thigh|shin|spine)/, run = k => { ctx.str = k; return PH.solve(S.phys, ctx, sm, dur).stat; };
      const top = run(6), mid = {}, bad = k => { let w = 0, wj = ""; run(k).forEach((s, i) => { const sp = s.tau.spine[0] >= s.tau.spine2[0] ? "spine2" : "spine"; for (const j in s.vec) if (J.test(j) && j !== sp) { const d = s.vec[j].map((v, x) => (/^thigh/.test(j) && x === 1) ? 0 : v[1] - top[i].vec[j][x][1]), n = s.tau[j][0], par = Math.abs(s.vec[j].reduce((q, v, x) => q + v[0] * d[x], 0) / Math.max(1, n)), ort = Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - par * par)), u = Math.max(par / Math.max(6, 0.1 * n), ort / Math.max(15, 0.25 * n)); if (u > w) { w = u; wj = j; } } }); mid.j = wj; return w; };
      let lo = 0.1, hi = 6, j = ""; for (let q = 0; q < 8; q++) { const k = Math.sqrt(lo * hi); if (bad(k) > 1) { lo = k; j = mid.j; } else hi = k; } return [+hi.toFixed(2), j]; },
    state: () => S && { action: S.action, mode: S.mode, phase: +S.phase.toFixed(3), act: S.M.groups.map((g, i) => [g[1], +ACT[i].toFixed(2)]).filter(x => x[1] > 0) },
    _dyn: id => { if (!S) return null; const a = ACTION[id], was = S.action; const D = dynamics(a); S.lean = S.leans?.[was] || null; S.refFor = null;
      const g = S.M.groups.map((x, gi) => { const ms = S.phys.mus.filter(m => m.g === gi && D.row[m.row] != null); if (!ms.length) return null; const c = D.act.map(f => sideMax(ms, m => f[D.row[m.row]])), pk = Math.max(...c); return [x[1], +pk.toFixed(3), +(c.indexOf(pk) / c.length).toFixed(2)]; }).filter(Boolean).sort((x, y) => y[1] - x[1]).slice(0, 9);
      return { sim: D.sim, ms: Math.round(D.ms), gain: +D.gain.toFixed(2), g, lean: S.leans?.[id] ? Math.max(...S.leans[id].k.map(v => Math.abs(v[1]))).toFixed(1) : null, stat: D.stat }; },
    _mus: rx => S && S.phys.mus.filter(m => new RegExp(rx).test(m.part.n)).map(m => [m.part.n, m.ok, +(m.ratio || 0).toFixed(3), +(m.act || 0).toFixed(3), +(m.vol * 1e6).toFixed(0), Math.round(m.F0 || 0)]),
    /* 开发用：对照「动作应当练到的肌群」（body-gym.js 的 want）和肌肉模型算出的发力。返回 [肌群, 峰值, 名次] */
    _want(id) { const a = ACTION[id], D = dynamics(a), all = S.M.groups.map((x, gi) => { const ms = S.phys.mus.filter(m => m.g === gi && D.row[m.row] != null); return ms.length ? [x[1], Math.max(...D.act.map(f => sideMax(ms, m => f[D.row[m.row]])))] : null; }).filter(Boolean).sort((x, y) => y[1] - x[1]); return (a.want || []).map(w => { const i = all.findIndex(x => x[0] === w); return [w, i < 0 ? null : +all[i][1].toFixed(2), i + 1]; }); },
    setPhase: p => { if (S) { S.playing = false; S.phase = p; } }, play: id => S && setAction(id),
    _hit: (x, y) => { const h = S && hitInfo({ clientX: x, clientY: y }); return h ? (h.part ? h.part.n + ' [' + h.layer + ']' : h.region) : null; },
    _S: () => S,
    _pose: p => { if (S) { S.playing = false; S.blend = null; S.phase = p; pose(p); } },      // 同步摆姿势，给检查脚本用
    _cam: (x, y, z, tx, ty, tz) => { if (S) { S.goal = null; S.controls.autoRotate = false; S.camera.position.set(x, y, z); S.controls.target.set(tx, ty, tz); } } };
})();
