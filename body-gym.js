/* 健身房器械动作：卧推、绳索、固定器械。动作清单和「关节活动 ↔ 肌肉」对照参考 B 站 UP 主「好人松松」的健身表格；
   姿势、器械受力和肌肉发力由这里的定义 + body3d.js 的器械系统 + body-physics.js 计算得到。
   gym.kg = [男, 女] 配重（绳索张力 / 滚垫推力 / 踏板推力，kg）；load = [男, 女] 自由重量（每只哑铃或整根杠铃，kg）。
   want = 这个动作应当练到的肌群（表格里的关节活动对应的主动肌），开发检查用：BODY3D._want(id)。 */
window.BODY_GYM = ({ seq, rep, NEUTRAL, PRONE, SUPINE, FEET }) => {
  const D = 180 / Math.PI;
  const aim = (d, f) => {      // d = 大臂指向，f = 前臂折向哪边（胸廓坐标：x 左、y 上、z 前）
    const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, Y = n(d).map(x => -x), k = f[0] * Y[0] + f[1] * Y[1] + f[2] * Y[2], Z = n(f.map((x, i) => x - k * Y[i])), X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]];
    return [Math.atan2(Y[2], Z[2]) * D, -Math.asin(Math.max(-1, Math.min(1, X[2]))) * D, Math.atan2(X[1], X[0]) * D].map(x => +x.toFixed(1));
  };
  const elbow = ["肘屈曲", "j", "forearmL", "upperarmL"], sho = ["肩屈曲", "jn", "upperarmL", "spine2"], hip = ["髋屈曲", "jn", "thighL", "pelvis"], knee = ["膝屈曲", "j", "shinL", "thighL"];
  const feet = (x = 0.16) => ({ footL: { s: "floor", x }, footR: { s: "floor", x } });
  const sup = f => ({ "forearm*": [0, -f, 0], "forearm2*": [0, -f, 0], "hand*": [0, -f, 0] });      // 掌心朝前
  const LIE = { pelvis: [-90, 0, 0], "thigh*": [10, 0, 10], "shin*": [82, 0, 0], "foot*": [0, 0, 0] };
  const SIT = { pelvis: [0, 0, 0], "thigh*": [-86, 0, 7], "shin*": [86, 0, 0] };
  const flat = [["box", -0.32, 0.72, 0.29, 0.08]];      // 平凳
  const bench = (id, n, base, peak, o) => ({ id, n, dur: o.dur || 3, tempo: "DOWN", lift: 0, center: true, view: [1.05, 4.3, 0.75], props: o.props, load: o.load, keys: rep({ ...LIE, ...PRONE, ...o.base, ...base }, peak), env: { at: feet(0.24), rest: { [o.rest || "pelvis|spine|spine2|chest|head"]: o.s || "box" }, tol: 0.05 }, gym: { pads: o.pads || flat }, note: o.note, read: o.read || [elbow, sho], want: o.want, jt: o.jt });
  const stand = (id, n, base, peak, o) => ({ id, n, dur: o.dur || 3, tempo: "UP", anchor: FEET, view: o.view || [1.0, 4.6, 1.05], props: o.props, load: o.load, env: o.split && { at: { footL: { s: "floor", x: 0.12, z: 0.2 }, footR: { s: "floor", x: 0.12, z: -0.26 } }, bal: "z", hull: 0.8 }, keys: rep({ ...PRONE, ...base }, peak), gym: o.gym, note: o.note, read: o.read || [elbow, sho], want: o.want, jt: o.jt });
  const seat = (id, n, base, peak, o) => ({ id, n, dur: o.dur || 3.2, tempo: "UP", center: true, lift: o.lift || 0, view: o.view || [1.0, 4.6, 0.9], props: o.props, load: o.load, keys: rep({ ...SIT, ...PRONE, ...base }, peak), env: { at: o.at === undefined ? feet(0.17) : o.at, rest: { "pelvis|thigh": "box", ...o.rest }, tol: 0.06, pts: o.pts === undefined ? [["thigh", 0.7, "box", 0.07]] : o.pts }, gym: { pads: [["box", ...(o.box || [-0.36, 0.16]), 0.36, 0.08], ...(o.pads || [])], ...o.gym }, note: o.note, read: o.read || [elbow, sho], want: o.want, jt: o.jt });
  const flyA = aim([0.97, 0.02, 0.05], [0.1, 0.1, 1]), flyB = aim([0.22, 0, 1], [-1, 0, 0.2]), lowA = aim([0.95, 0.2, 0.1], [0.05, -0.1, 1]), lowB = aim([0.2, -0.75, 0.68], [-1, 0, 0.2]);
  return [
    bench("benchpress", "杠铃卧推", { "upperarm*": [-86, 0, 10], "forearm*": [-6, 60, 0] }, { "upperarm*": [-2, 0, 58], "forearm*": [-88, 60, 0] }, { props: ["bb"], load: [50, 25], want: ["胸大肌", "三角肌", "肱三头肌"], jt: "肩水平内收 + 肩屈，肘伸",
      note: "练胸的基础动作。肩关节做水平内收和前屈，手肘同时伸直，所以胸大肌、三角肌前束和肱三头肌一起发力。杠铃落到胸的下半部，前臂始终与地面垂直。演示重量：男 50 kg，女 25 kg。" }),
    bench("inclinepress", "上斜哑铃卧推", { "upperarm*": [-122, 0, 6], "forearm*": [-6, 60, 0] }, { "upperarm*": aim([0.84, -0.42, 0.12], [0, 0.57, 0.82]), "forearm*": [-90, 60, 0] }, { props: ["db"], load: [16, 7], s: "inc35", rest: "pelvis|spine|spine2|chest|head", base: { pelvis: [-55, 0, 0], "thigh*": [-32, 0, 10], "shin*": [87, 0, 0] }, pads: [["inc35", -0.16, 0.74, 0.29, 0.08]], want: ["胸大肌", "三角肌", "肱三头肌"], jt: "肩水平内收 + 更多肩屈，肘伸",
      note: "靠背调到约 35°。手臂推的方向更接近头顶，胸大肌上部（锁骨头）和三角肌前束分到更多的活。靠背太陡就变成推肩了。演示重量：每只男 16 kg，女 7 kg。" }),
    bench("closebench", "窄距卧推", { "upperarm*": [-88, 0, 0], "forearm*": [-6, 60, 0] }, { "upperarm*": [4, 0, 14], "forearm*": [-104, 60, 0] }, { props: ["bb"], load: [40, 20], want: ["肱三头肌", "胸大肌", "三角肌"], jt: "肩屈，肘伸",
      note: "握距与肩同宽，手肘贴近身体。手肘弯得更深，肱三头肌的活变多，胸的活变少。握得比肩还窄没有好处，只会让手腕难受。演示重量：男 40 kg，女 20 kg。" }),
    bench("skullcrusher", "仰卧臂屈伸", { "upperarm*": [-100, 0, 0], "forearm*": [-6, 60, 0] }, { "upperarm*": [-108, 0, 2], "forearm*": [-108, 60, 0] }, { props: ["bb"], load: [18, 8], want: ["肱三头肌"], jt: "肘伸", read: [elbow],
      note: "大臂不动，只弯手肘，把杠铃放到头顶后方一点再推直。这是单关节动作，负荷几乎全在肱三头肌上，长头还处在拉长的位置。重量不用大。演示重量：男 18 kg，女 8 kg。" }),
    { id: "dips", n: "双杠臂屈伸", dur: 3.2, tempo: "DOWN", anchor: ["handL", "handR"], lift: 0.35, view: [1.2, 4.7, 1.0], keys: rep({ ...NEUTRAL, "hand*": [22, 30, 0], pelvis: [14, 0, 0], "upperarm*": [-10, 0, 8], "forearm*": [-6, 30, 0], "thigh*": [-22, 0, 2], "shin*": [70, 0, 0], "foot*": [30, 0, 0], neck: [-6, 0, 0] }, { pelvis: [30, 0, 0], "upperarm*": [42, 0, 16], "forearm*": [-92, 30, 0], neck: [-14, 0, 0] }),
      env: { at: { handL: { s: "dip", x: 0.27 }, handR: { s: "dip", x: -0.27 } }, bal: "z" }, gym: { dip: 1 }, want: ["胸大肌", "肱三头肌", "三角肌"], jt: "肩水平内收 + 肩内收，肘伸", read: [elbow, sho],
      note: "上身前倾，下胸的活多；身体越直，肱三头肌的活越多。整个体重都在手上，比俯卧撑难得多。降到大臂与地面大致平行就够了，再低肩膀前侧会被过度拉扯。" },
    seat("latpulldown", "高位下拉", { pelvis: [-4, 0, 0], "upperarm*": aim([0.76, 0.62, 0.2], [0.5, 0.79, 0.3]), "forearm*": [-20, 60, 0], "clav*": [0, 0, 20], ...{ "forearm2*": [0, 60, 0], "hand*": [0, 60, 0] } }, { pelvis: [-10, 0, 0], "upperarm*": aim([0.58, -0.81, 0.02], [0.28, 0.82, 0.5]), "forearm*": [-120, 60, 0], "clav*": [0, -6, 0] }, { gym: { cable: { at: [0, 2.2, -0.14], post: 0.62 }, kg: [40, 22], handle: "bar" }, want: ["背阔肌", "大圆肌", "肱二头肌"], jt: "肩内收，肘屈",
      note: "和引体向上是同一个动作，只是重量可以调，适合还拉不起自己的人。宽握以肩内收为主，窄握以肩伸为主，两种都练背阔肌。先沉肩，再把手肘往下、往身体两侧拉，拉到锁骨前方。演示配重：男 40 kg，女 22 kg。" }),
    seat("seatedrow", "坐姿绳索划船", { pelvis: [6, 0, 0], ...NEUTRAL, "thigh*": [-84, 0, 5], "shin*": [26, 0, 0], "foot*": [-14, 0, 0], "upperarm*": [-74, 0, -2], "forearm*": [-8, 30, 0], "clav*": [0, 8, 0] }, { pelvis: [-6, 0, 0], "thigh*": [-72, 0, 5], "upperarm*": [26, 0, 8], "forearm*": [-92, 30, 0], "clav*": [0, -10, 0] }, { lift: 0.3, at: { footL: { s: "wall+", x: 0.13, flat: false }, footR: { s: "wall+", x: 0.13, flat: false } }, gym: { cable: { at: [0, 0.68, 1.25] }, kg: [40, 22], handle: "v" }, pads: [["wall+", 0.0, 0.34, 0.5, 0.04, 0]], want: ["背阔肌", "大圆肌", "斜方肌", "肱二头肌"], jt: "肩伸，肩胛后缩，肘屈",
      note: "窄握、手肘贴着身体往后拉，肩关节做后伸，主要练背阔肌和大圆肌；拉到底时夹紧肩胛骨，斜方肌中部和菱形肌也会发力。双脚踩住踏板，身体不要前后大幅摇晃。演示配重：男 40 kg，女 22 kg。" }),
    stand("straightarm", "直臂下压", { pelvis: [18, 0, 0], "thigh*": [-24, 0, 3], "shin*": [10, 0, 0], "foot*": [-4, 0, 0], "upperarm*": [-122, 0, 0], "forearm*": [-12, 60, 0], neck: [-6, 0, 0] }, { pelvis: [12, 0, 0], "thigh*": [-18, 0, 3], "upperarm*": [-14, 0, 4], "forearm*": [-10, 60, 0] }, { gym: { cable: { at: [0, 2.05, 0.95] }, kg: [16, 8], handle: "bar" }, want: ["背阔肌", "大圆肌"], jt: "肩伸", read: [sho, elbow],
      note: "手臂几乎伸直，只动肩关节，把杆从头前方压到大腿前。肱二头肌帮不上忙，适合专门找背阔肌发力的感觉。用较轻的重量，不要用上身往下压。演示配重：男 16 kg，女 8 kg。" }),
    stand("pushdown", "绳索下压", { pelvis: [8, 0, 0], "thigh*": [-12, 0, 3], "shin*": [6, 0, 0], "foot*": [-2, 0, 0], "upperarm*": [-14, 0, 2], "forearm*": [-112, 60, 0] }, { "upperarm*": [-8, 0, 2], "forearm*": [-8, 60, 0] }, { gym: { cable: { at: [0, 2.05, 0.42] }, kg: [17, 9], handle: "bar" }, want: ["肱三头肌"], jt: "肘伸", read: [elbow],
      note: "手肘贴在身体两侧不动，只伸直前臂。绳索从上往下拉，所以最难的地方在前臂接近水平时，和哑铃动作的难点位置不同。手肘往前跑，就变成用身体压了。演示配重：男 17 kg，女 9 kg。" }),
    stand("cablefly", "龙门架夹胸", { pelvis: [4, 0, 0], thighL: [-26, 0, 4], shinL: [16, 0, 0], footL: [4, 0, 0], thighR: [10, 0, 4], shinR: [8, 0, 0], footR: [-18, 0, 0], "upperarm*": flyA, "forearm*": [-36, 30, 0], ...{ "forearm2*": [0, 30, 0], "hand*": [0, 20, 0] } }, { "upperarm*": flyB, "forearm*": [-42, 30, 0] }, { split: 1, dur: 3.4, view: [0.6, 5.2, 1.1], gym: { cable: { at: [1.25, 1.32, -0.05], each: 1 }, kg: [10, 5] }, want: ["胸大肌", "三角肌"], jt: "肩水平内收", read: [["肩水平内收", "jn", "upperarmL", "spine2"], elbow],
      note: "手臂像抱大树一样向前合拢，手肘微弯、角度不变。肩关节只做水平内收，肱三头肌不参与，胸大肌在合拢的末端仍然受力，这一点比哑铃飞鸟好。蝴蝶机夹胸是同一个动作。演示配重：每侧男 10 kg，女 5 kg。" }),
    stand("cableflylow", "下斜夹胸", { pelvis: [8, 0, 0], thighL: [-30, 0, 4], shinL: [16, 0, 0], footL: [4, 0, 0], thighR: [6, 0, 4], shinR: [8, 0, 0], footR: [-18, 0, 0], "upperarm*": lowA, "forearm*": [-36, 30, 0], ...{ "forearm2*": [0, 30, 0], "hand*": [0, 20, 0] } }, { "upperarm*": lowB, "forearm*": [-42, 30, 0] }, { split: 1, dur: 3.4, view: [0.6, 5.2, 1.1], gym: { cable: { at: [1.2, 2.05, 0], each: 1 }, kg: [10, 5] }, want: ["胸大肌"], jt: "肩水平内收 + 肩内收", read: [["肩屈曲", "jn", "upperarmL", "spine2"], elbow],
      note: "滑轮放在高处，双手向斜下方合拢。肩关节多了一个内收的成分，胸大肌的中下部承担更多。演示配重：每侧男 10 kg，女 5 kg。" }),
    stand("uprightrow", "杠铃提拉", { "upperarm*": [-12, 0, 4], "forearm*": [-6, 60, 0] }, { "upperarm*": aim([0.92, -0.25, 0.3], [-0.35, -1, 0.15]), "forearm*": [-98, 40, 0], "forearm2*": [0, 30, 0], "hand*": [0, 20, 0] }, { props: ["bb"], load: [20, 10], want: ["三角肌", "斜方肌"], jt: "肩外展，肘屈", 
      note: "手肘带着杠铃往上走，做的是肩外展，练三角肌中束和斜方肌。握距要比肩宽，手肘最高到肩膀的高度。握得太窄、提得太高，肩峰下的空间会被挤压；肩膀不舒服就改做侧平举。演示重量：男 20 kg，女 10 kg。" }),
    stand("revcurl", "反手弯举", { "upperarm*": [-4, 0, 3], "forearm*": [-8, 60, 0] }, { "upperarm*": [-14, 0, 3], "forearm*": [-114, 60, 0] }, { props: ["bb"], load: [15, 7], want: ["肱肌", "肱桡肌"], jt: "肘屈（前臂旋前）", read: [elbow],
      note: "掌心朝下握杆。前臂旋前时，肱二头肌的肌腱绕在桡骨上使不上劲，屈肘的活转给肱肌和肱桡肌。能让手臂从侧面看更厚，也能练到前臂。重量比正常弯举轻三分之一左右。演示重量：男 15 kg，女 7 kg。" }),
    seat("preacher", "牧师椅弯举", { pelvis: [12, 0, 0], "thigh*": [-84, 0, 14], "upperarm*": [-58, 0, 0], ...sup(12), "forearm*": [-14, -12, 0] }, { "forearm*": [-122, -12, 0] }, { props: ["bb"], load: [18, 8], rest: { "^upperarm": "pad50" }, pads: [["pad50", -0.02, 0.32, 0.5, 0.06]], box: [-0.2, 0.18], want: ["肱二头肌", "肱肌"], jt: "肘屈", read: [elbow],
      note: "大臂压在斜垫上，身体没法晃动借力。手臂在身体前方，肱二头肌长头放松一些，短头和肱肌承担更多。最难的位置在手臂快伸直时，下放要慢，不要完全砸直。演示重量：男 18 kg，女 8 kg。" }),
    seat("legext", "器械腿屈伸", { ...NEUTRAL, pelvis: [-20, 0, 0], "thigh*": [-70, 0, 4], "shin*": [92, 0, 0], "foot*": [0, 0, 0], "upperarm*": [24, 0, 8], "forearm*": [-22, 30, 0], neck: [10, 0, 0], head: [6, 0, 0] }, { "shin*": [10, 0, 0], "foot*": [-6, 0, 0] }, { lift: 0.14, at: {}, rest: { "pelvis|spine": "back20", "^(spine2|chest)": "back20" }, gym: { lever: 1, kg: [45, 24] }, pads: [["back20", 0.02, 0.62, 0.36, 0.08, 0]], box: [-0.4, 0.06], want: ["股四头肌"], jt: "膝伸", read: [knee],
      note: "只动膝关节，专练股四头肌。滚垫始终垂直于小腿推，所以整个行程都有阻力，快伸直时股四头肌缩得最短、最吃力。髋是弯着的，股直肌帮忙少，股内外侧肌承担更多。演示阻力：滚垫处男 45 kg，女 24 kg。" }),
    { id: "legcurl", n: "俯卧腿弯举", dur: 3.2, tempo: "UP", center: true, lift: 0.5, view: [1.2, 4.6, 0.7], keys: rep({ ...NEUTRAL, pelvis: [90, 0, 0], "thigh*": [-6, 0, 3], "shin*": [6, 0, 0], "foot*": [10, 0, 0], "upperarm*": [-70, 0, 14], "forearm*": [-24, 30, 0], neck: [-14, 0, 0], head: [-8, 0, 0] }, { "shin*": [104, 0, 0], "foot*": [-6, 0, 0] }),
      env: { at: {}, rest: { "pelvis|thigh|spine|spine2|chest": "box" }, tol: 0.06, pts: [["thigh", 0.85, "box", 0.06]] }, gym: { lever: -1, kg: [20, 10], pads: [["box", -0.46, 0.62, 0.36, 0.08]] }, want: ["腘绳肌", "腓肠肌"], jt: "膝屈", read: [knee],
      note: "趴着把脚跟往臀部勾，做的是膝屈曲，由腘绳肌和腓肠肌完成。硬拉练的是腘绳肌伸髋的功能，这里补上它弯膝的功能，两个都做才练得全。臀部不要翘起来。演示阻力：滚垫处男 20 kg，女 10 kg。" },
    seat("legpress", "坐姿腿举", { ...NEUTRAL, pelvis: [-30, 0, 0], "thigh*": [-118, 0, 7], "shin*": [98, 0, 0], "foot*": [-24, 0, 0], "upperarm*": [18, 0, 10], "forearm*": [-24, 30, 0], neck: [14, 0, 0], head: [8, 0, 0] }, { "thigh*": [-74, 0, 5], "shin*": [22, 0, 0] }, { lift: 0.22, at: Object.fromEntries(["footL", "footR"].map(f => [f, { s: "plate", x: 0.14, flat: false, path: [[0, 0, 0, 0], [0.33, 0, 0, 0.25], [0.44, 0, 0, 0.25], [1, 0, 0, 0]] }])), rest: { "pelvis|spine": "back30", "^(spine2|chest)": "back30" }, gym: { sled: [0, 0, -1], kg: [90, 50] }, pads: [["back30", 0.02, 0.66, 0.4, 0.08, 0]], box: [-0.12, 0.1], want: ["股四头肌", "臀大肌", "内收肌"], jt: "髋伸 + 膝伸", read: [hip, knee],
      note: "背靠着垫子把踏板蹬出去，和深蹲一样是髋、膝同时伸直，但腰背不用支撑重量，也不需要平衡。脚放得高，臀的活多；放得低，股四头肌的活多。不要把膝盖锁死，下放时腰臀不要离开靠垫。演示阻力：男 90 kg，女 50 kg。" }),
    { id: "hipthrust", n: "杠铃臀推", dur: 3, tempo: "UP", center: true, anchor: ["chest"], view: [1.15, 4.4, 0.7], props: ["bb"], load: [70, 45], keys: rep({ ...NEUTRAL, pelvis: [-52, 0, 0], "thigh*": [-72, 0, 4], "shin*": [104, 0, 0], neck: [18, 0, 0], head: [10, 0, 0], "upperarm*": [2, 0, 14], "forearm*": [-30, 60, 0] }, { pelvis: [-90, 0, 0], "thigh*": [6, 0, 4], "shin*": [86, 0, 0], neck: [26, 0, 0], head: [14, 0, 0], "upperarm*": [4, 0, 14] }),
      env: { at: { footL: { s: "floor", x: 0.15, dz: -0.04 }, footR: { s: "floor", x: 0.15, dz: -0.04 } }, rest: { "chest|clav": "box" }, tol: 0.02, hAt: 0.4, pts: [["chest", 0, "box"]] }, gym: { hipbar: 1, pads: [["box", 0.36, 0.72, 0.9, 0.1]] }, want: ["臀大肌", "腘绳肌"], jt: "髋伸", read: [hip, knee],
      note: "肩胛骨下缘靠在凳子边上，杠铃压在髋部，用臀把髋顶到水平。最难的位置在髋完全伸直时，而那正是臀大肌缩得最短的地方，这一点和深蹲、硬拉相反。顶到身体成一条直线就停，不要靠腰往上拱。演示重量：男 70 kg，女 45 kg。" },
    { id: "goblet", n: "高脚杯深蹲", dur: 3.2, tempo: "DOWN", anchor: FEET, view: [1.05, 4.3, 0.85], load: [20, 10], keys: rep({ ...NEUTRAL, "thigh*": [0, 0, 5], "upperarm*": [-20, -30, -4], "forearm*": [-108, 20, 0] }, { pelvis: [30, 0, 0], spine: [-4, 0, 0], "thigh*": [-124, 0, 14], "shin*": [118, 0, 0], "foot*": [-26, 0, 0], "upperarm*": [-26, -30, -4], "forearm*": [-108, 20, 0] }), gym: { goblet: 1 }, want: ["股四头肌", "臀大肌"], jt: "膝伸 + 髋伸", read: [hip, knee],
      note: "双手把一只哑铃竖着捧在胸前深蹲。重量在身体前面，帮你把上身坐直，新手很容易学会正确的深蹲姿势，在家也能做。手臂和上背要一直撑住哑铃。演示重量：男 20 kg，女 10 kg。" }
  ];
};
Object.assign(window.BODY_TIPS || (window.BODY_TIPS = {}), (() => {
  const DN = (v, w = "推起") => [[0, v + " · 吸气"], [0.53, "停一下"], [0.62, w + " · 呼气"]], UP = (v, w = "慢慢还原 · 吸气") => [[0, v + " · 呼气"], [0.33, "停一下"], [0.45, w]], X = (cue, ...tips) => ({ cue, tips }), B = [0.35, 0.72], T = [0.25, 0.5];
  const blades = ["clav", "肩胛骨收紧", "推之前先把肩胛骨往后、往下收紧贴住凳子，全程不松开，肩膀才稳。", "!"], still = ["spine", "身体不要晃", "靠身体摆动借力，说明重量太大了。", "!"], fix = ["upperarm", "大臂不动", "只有前臂在动。大臂跟着晃，目标肌肉的活就被分走了。", "!"];
  return {
    benchpress: X(DN("下放到胸"), blades, ["forearm", "前臂垂直地面", "从侧面和正面看，前臂都垂直，手腕在手肘正上方。", "", ...B], ["upperarm", "手肘别张成一字", "大臂和身体夹角约 60°，张到 90° 肩膀压力最大。", "!", ...B], ["hand", "要有人保护", "拇指必须绕过杠。独自练时留两三个的余力，或者用带保险杠的架子。", "!"]),
    inclinepress: X(DN("下放"), blades, ["chest", "靠背 30–45°", "角度再大，活就跑到肩膀上去了。", ""], ["forearm", "哑铃别往里倒", "手肘在哑铃的正下方。", "", ...B]),
    closebench: X(DN("下放到胸"), ["hand", "握距与肩同宽", "再窄只会扭手腕，不会多练到肱三头肌。", "!"], ["upperarm", "手肘贴近身体", "手肘往外张，就变回普通卧推了。", "", ...B], ["hand", "要有人保护", "和卧推一样，不要独自做到完全力竭。", "!", 0, 0.3]),
    skullcrusher: X(DN("弯肘下放", "伸直手肘"), fix, ["forearm", "手肘不要外张", "两个手肘保持与肩同宽，朝向天花板。", "", ...B], ["hand", "放到头后方", "落点在头顶后方一点，不要对着额头。重量从轻的开始。", "!", ...B]),
    dips: X(DN("下降", "撑起"), ["upperarm", "不要降太低", "大臂与地面平行就停。再低，肩膀前侧的韧带会被硬拉。", "!", ...B], ["clav", "肩膀往下沉", "不要耸肩缩脖子，先把肩膀压下去。", "!"], ["chest", "前倾练胸", "上身前倾约 30° 练胸更多，挺直则练肱三头肌更多。", ""], ["shin", "撑不起来就减重", "先用辅助器械、弹力带，或者只练慢速下放。", ""]),
    latpulldown: X(UP("手肘往下拉"), ["clav", "先沉肩再拉", "肩膀先往下压，再弯手肘。", "!", 0, 0.25], ["hand", "拉到锁骨前", "拉到颈后会让肩膀处在很别扭的位置，没有额外好处。", "!", ...T], still),
    seatedrow: X(UP("往肚脐拉"), ["chest", "先挺胸", "背部保持挺直，拉的时候胸迎向把手。", ""], ["upperarm", "手肘贴着身体", "手肘往后走，而不是往外张。", "", ...T], still, ["shin", "膝盖微弯", "不要把膝盖锁死。", ""]),
    straightarm: X(UP("往下压"), ["forearm", "手肘角度不变", "手肘一弯一伸，就变成肱三头肌下压了。", "!"], ["spine", "背挺直", "从髋部微微前倾，不要弯腰。", ""], ["clav", "肩膀不要耸", "起始位置允许肩膀稍微上提，往下压时马上沉肩。", "", 0, 0.35]),
    pushdown: X(UP("前臂往下压"), fix, ["hand", "手腕保持平直", "手腕往上折，前臂会先累。", ""], ["forearm", "还原到水平以上", "慢慢放回来，前臂抬过水平再压下一次。", "", 0.5, 1]),
    cablefly: X(UP("向前合拢"), ["forearm", "手肘微弯不变", "手肘角度全程不变。弯了又伸，就变成推胸了。", "!"], ["upperarm", "手别拉过身后", "打开到大臂与身体齐平就够。再往后，肩膀前侧受力太大。", "!", 0.75, 1], ["chest", "挺胸，肩膀别前扣", "合拢时靠胸发力，不要把肩膀往前送。", "", ...T]),
    cableflylow: X(UP("向斜下方合拢"), ["forearm", "手肘微弯不变", "像抱大树，不是推。", "!"], ["hand", "合到肚脐前方", "双手在肚脐前面碰到，停一下。", "", ...T], still),
    uprightrow: X(UP("手肘往上带"), ["upperarm", "手肘不高过肩", "再往上，肩峰下的空间会被挤压。", "!", ...T], ["hand", "握距比肩宽", "握得太窄，肩膀内旋更厉害，更容易痛。", "!"], ["clav", "肩膀痛就换动作", "改做侧平举，练的是同一块肌肉。", "!"]),
    revcurl: X(UP("弯起"), fix, ["hand", "手腕别往下掉", "手腕保持平直，前臂伸肌会帮忙固定。", "!"], still),
    preacher: X(UP("弯起"), ["upperarm", "大臂贴紧垫子", "腋下卡住垫子上缘，大臂不要抬起来。", ""], ["forearm", "底部不要砸直", "快伸直时肱二头肌的肌腱受力最大，慢慢放，留一点弯度。", "!", 0.7, 1], still),
    legext: X(UP("伸直膝盖"), ["shin", "膝盖对准转轴", "调好座椅，让膝关节对准机器的转轴，滚垫压在脚踝上方。", "!"], ["pelvis", "臀部贴住座椅", "臀部抬起来，说明重量太大了。", "!"], ["shinR", "顶端停一秒", "伸直时停一下，慢慢放下，不要让配重片撞响。", "", ...T], ["thigh", "膝盖痛先减重", "膝前方疼时，改在 45°–90° 的范围里做，或换成腿举。", "!"]),
    legcurl: X(UP("脚跟往臀部勾"), ["pelvis", "髋部压住垫子", "臀部翘起来，就是在用腰借力。", "!", 0.1, 0.55], ["shin", "滚垫在脚踝上方", "压在小腿肚上会不舒服，力臂也变短了。", ""], ["foot", "慢慢放回去", "用 2–3 秒放下，腘绳肌在拉长时受力，增肌效果更好。", "", 0.45, 1]),
    legpress: X([[0, "蹬出去 · 呼气"], [0.33, "停一下"], [0.45, "慢慢收回 · 吸气"]], ["shin", "膝盖不锁死", "蹬到快直就停。猛地锁死膝盖，重量会全压在关节上。", "!", ...T], ["pelvis", "腰臀不离垫", "收得太深，骨盆会卷起来，腰椎就要受压。感觉到臀部抬起就停。", "!", 0.75, 1], ["thigh", "膝盖朝脚尖", "膝盖不要往里夹。", "!"], ["foot", "脚放踏板中间", "放高一点练臀更多，放低一点练股四头肌更多。脚跟不要离开踏板。", ""]),
    hipthrust: X(UP("顶髋"), ["pelvis", "顶到一条直线", "肩、髋、膝成一条直线就停，夹紧臀部停一秒。", "", ...T], ["spine", "不要拱腰", "下巴微收，肋骨往下收。腰酸说明顶过头了。", "!", ...T], ["shin", "小腿垂直地面", "顶到最高时小腿垂直。脚太远，活会跑到腘绳肌。", "", ...T], ["thigh", "杠铃要垫软垫", "髋骨前方直接压杠会很疼。", "!"]),
    goblet: X(DN("坐下去", "站起"), ["shin", "膝盖朝脚尖", "膝盖顺着脚尖方向走，不要往里扣。", "!", ...B], ["foot", "脚跟踩实", "脚跟抬起来就先蹲浅一点。", "!", ...B], ["chest", "哑铃贴着胸", "离身体越远，腰背越累。", ""], ["forearm", "手肘落在膝盖内侧", "蹲到底时，手肘轻轻碰到膝盖内侧，正好把膝盖撑开。", "", ...B])
  };
})());
