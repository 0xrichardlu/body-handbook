/* 六艺：俯卧撑、深蹲、引体、举腿、桥、倒立撑，各十步由易到难。
   动作体系与命名参考 Paul Wade《囚徒健身》（Convict Conditioning）；姿势、支撑和发力由这里的定义 + body3d.js 的支撑系统 + body-physics.js 计算得到。
   已有的动作（kneepushup、pushup、squat、pronepullup、legraise、hangraise、bridge）直接复用，见 data-cc.js。 */
window.BODY_CC = ({ seq, rep, NEUTRAL, PRONE, SUPINE }) => {
  const D = 180 / Math.PI;
  /* 用方向描述手臂：d = 大臂指向，f = 肘窝朝向（都在胸廓坐标里：x 左、y 上、z 前）→ 上臂三个角度 */
  const aim = (d, f) => {
    const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, Y = n(d).map(x => -x), k = f[0] * Y[0] + f[1] * Y[1] + f[2] * Y[2], Z = n(f.map((x, i) => x - k * Y[i])), X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]];
    return [Math.atan2(Y[2], Z[2]) * D, -Math.asin(Math.max(-1, Math.min(1, X[2]))) * D, Math.atan2(X[1], X[0]) * D].map(x => +x.toFixed(1));
  };
  const BACKR = { upperarmR: aim([-0.3, -0.75, -0.6], [1, -0.05, -0.12]), forearmR: [-92, -60, 0], forearm2R: [0, -20, 0], handR: [0, -20, 0] };      // 右手背在腰后
  const FWD = { ...NEUTRAL, "upperarm*": [-86, 0, 0], "forearm*": [-8, 30, 0] };                    // 双臂前平举，帮助平衡
  const PH = { ...PRONE, "hand*": [80, 60, 0] }, OVER = { "forearm*": [-10, 165, 0], "clav*": [0, 0, 22] };
  const feet = (x, o = {}) => ({ footL: { s: "floor", x, ...o }, footR: { s: "floor", x, ...o } });
  const hands = (s, x, o = {}) => ({ handL: { s, x, ...o }, handR: { s, x, ...o } });
  const AN = ["footL", "footR"], E = (n, bn = "forearmL") => [n, "j", bn, bn.replace("forearm", "upperarm")];
  const elbow = E("肘屈曲"), knee = ["膝屈曲", "j", "shinL", "thighL"], hip = ["髋屈曲", "jn", "thighL", "pelvis"], trunk = ["躯干后伸", "j", "chest", "pelvis"], shoulder = ["肩屈曲", "jn", "upperarmL", "spine2"], tilt = ["身体倾角", "w", "spine2"];

  /* ———— 俯卧撑 ———— */
  const toe = x => ({ footL: { s: "floor", x, flat: false }, footR: { s: "floor", x, flat: false } });
  const push = (id, n, lo, hi, o) => ({ id, n, dur: o.dur || 2.8, tempo: "DOWN", anchor: AN, grip: 0, view: o.view || [1.15, 4.3, 0.3], props: o.props,
    keys: rep({ ...PH, pelvis: [lo, 0, 0], "foot*": [12, 0, 0], "toes*": [-75, 0, 0], "upperarm*": [-72, 0, 10], neck: [-10, 0, 0], ...o.base }, { pelvis: [hi, 0, 0], "upperarm*": [-15, 0, 40], "forearm*": [-88, 60, 0], ...o.peak }),
    env: { at: { ...o.at, ...toe(o.feet || 0.09) }, bal: o.bal, box: o.box }, note: o.note, read: o.read || [elbow, tilt] });
  const P = [
    push("cc_p1", "墙壁俯卧撑", 7, 22, { view: [1.35, 4.4, 0.9], props: ["wall"], base: { "foot*": [0, 0, 0], "toes*": [0, 0, 0], "upperarm*": [-84, 0, 8], neck: [0, 0, 0] }, peak: { "upperarm*": [-38, 0, 40], "forearm*": [-112, 60, 0] }, at: hands("wall+", 0.21, { dir: [0, 1, 0], y: 1.2 }),
      note: "六艺俯卧撑的第一步。身体只比站立稍斜，手上只承担很小一部分体重，关节先适应这个动作。书里把它当作康复和打底：慢慢做，肘、腕、肩都不该有不适。" }),
    push("cc_p2", "上斜俯卧撑", 42, 54.5, { view: [1.2, 4.4, 0.6], props: ["box"], base: { "foot*": [6, 0, 0], "toes*": [-45, 0, 0] }, at: hands("box", 0.21, { dz: -0.12 }), box: { at: "handL", dz: 0.12, d: 0.4 },
      note: "双手撑在大约齐腰高的稳固物体上。身体越斜，手上的重量越小；以后想降低难度，把支撑物换高一点就行，想加难度就换矮一点。" }),
    push("cc_p4", "半俯卧撑", 72, 79, { at: hands("floor", 0.23, { dz: -0.15 }), peak: { "forearm*": [-62, 60, 0] },
      note: "标准俯卧撑的上半程，屈肘到约 90° 就推起。难点常常不在手臂，而在腰腹能不能把身体撑成一条直线。书里会在髋部下面放一个篮球当深度标记。" }),
    push("cc_p6", "窄距俯卧撑", 72, 85.5, { at: hands("floor", 0.055, { dz: -0.17 }), base: { "upperarm*": [-76, 0, -12] }, peak: { "upperarm*": [-8, 0, 18], "forearm*": [-112, 60, 0] },
      note: "两手食指相碰。力臂从胸挪到手肘，肱三头肌的活变多，也让手肘习惯在大角度下受力，这是后面单臂俯卧撑的地基。" }),
    push("cc_p7", "偏重俯卧撑", 73, 80, { props: ["ball"], at: { handL: { s: "floor", x: 0.19, dz: -0.15 }, handR: { s: "ball", x: 0.2, dz: -0.06, load: 0.2 } }, dur: 3.2,
      note: "一只手撑地，另一只手撑在篮球上。球不稳，撑地的那只手自然要多出力，肩袖肌群也得一直忙着稳住球。两边轮流做。" }),
    push("cc_p8", "单臂半俯卧撑", 74, 79.5, { base: { ...BACKR, "thigh*": [0, 0, 10] }, peak: { ...BACKR, upperarmL: [-20, 0, 25], forearmL: [-70, 60, 0] }, at: { handL: { s: "floor", x: 0.07, dz: -0.15 } }, feet: 0.27, bal: "x", dur: 3.2,
      note: "一只手背在腰后，只做上半程。身体会想往没有手的一边翻转，腹斜肌和背阔肌要拧住躯干，这是双手俯卧撑练不到的。两脚分开能站得更稳。" }),
    push("cc_p9", "杠杆俯卧撑", 74, 85, { props: ["ball"], base: { upperarmR: aim([-1, 0.05, 0.25], [0, 1, 0]), forearmR: [-6, -60, 0] }, peak: { upperarmR: aim([-1, 0.05, 0.05], [0, 1, 0]), forearmR: [-4, -60, 0], upperarmL: [-15, 0, 30], forearmL: [-100, 60, 0] }, at: { handL: { s: "floor", x: 0.1, dz: -0.15 }, handR: { s: "ball", x: 0.62, dz: -0.06, load: 0.4, dir: [-1, 0, 0.1] } }, feet: 0.16, bal: "x", dur: 3.4,
      note: "一只手在胸口下方撑地，另一条手臂伸直搭在篮球上。伸直的手臂力臂很长，帮不上多少忙，大部分重量都压在撑地的手臂上，是单臂俯卧撑前的最后一步。" }),
    push("cc_p10", "单臂俯卧撑", 74, 85, { base: { ...BACKR, "thigh*": [0, 0, 12] }, peak: { ...BACKR, upperarmL: [-10, 0, 28], forearmL: [-108, 60, 0] }, at: { handL: { s: "floor", x: 0.07, dz: -0.15 } }, feet: 0.32, bal: "x", dur: 3.6,
      note: "俯卧撑的最终式：全程、单手。手臂的负担接近两倍，躯干还要全程抗旋转。能标准地做 5 个，就已经超过绝大多数练力量的人。" })
  ];

  /* ———— 深蹲 ———— */
  const SQ = { pelvis: [42, 0, 0], spine: [-6, 0, 0], "thigh*": [-134, 0, 6], "shin*": [122, 0, 0] };
  const squat = (id, n, base, peak, env, o) => ({ id, n, dur: o.dur || 3.2, tempo: "DOWN", anchor: o.anchor || AN, view: o.view || [1.05, 4.2, 0.8], props: o.props, keys: rep({ ...FWD, "upperarm*": [-60, 0, 0], "thigh*": [-4, 0, 3], "shin*": [8, 0, 0], ...base }, { ...FWD, ...peak }), env, note: o.note, read: o.read || [hip, knee, ["踝背屈", "ank", "footL", "shinL"]] });
  const S = [
    { id: "cc_s1", n: "肩倒立深蹲", dur: 3.4, tempo: "DOWN", anchor: ["chest"], view: [1.35, 4.2, 0.6], grip: 0.1,
      keys: rep({ pelvis: [-164, 0, 0], spine: [8, 0, 0], spine2: [12, 0, 0], chest: [20, 0, 0], neck: [44, 0, 0], head: [22, 0, 0], "upperarm*": [40, 0, 16], "forearm*": [-104, 20, 0], "forearm2*": [0, 20, 0], "hand*": [30, 20, 0], "thigh*": [-14, 0, 2], "shin*": [4, 0, 0], "foot*": [20, 0, 0] }, { pelvis: [-158, 0, 0], "thigh*": [-118, 0, 5], "shin*": [128, 0, 0] }),
      env: { rest: { "chest|clav|spine2|head|neck": "floor", "upperarm|forearm": "floor" }, light: ["upperarm|forearm"], tol: 0.06, mid: ["chest"] },
      note: "倒过来做的深蹲：肩和上臂着地，双手扶腰，膝盖弯向额头再伸直。腿上几乎没有负重，只练髋、膝的完整活动度，书里把它当作伤后恢复膝和腰的起点。重量要在肩和上臂上，不要压在脖子上。", read: [hip, knee] },
    squat("cc_s2", "折刀深蹲", { pelvis: [80, 0, 0], "thigh*": [-86, 0, 4], "shin*": [10, 0, 0], "upperarm*": [-88, 0, 4], ...PRONE, "hand*": [60, 60, 0], neck: [-20, 0, 0] }, { ...SQ, pelvis: [46, 0, 0], ...PRONE, "upperarm*": [-90, 0, 8], "forearm*": [-40, 60, 0], "hand*": [60, 60, 0], neck: [-16, 0, 0] },
      { at: { ...feet(0.13), ...hands("box", 0.2) }, box: { at: "handL", dz: 0.14, d: 0.4, h: 0.48 } }, { view: [1.2, 4.2, 0.6], props: ["box"], note: "上身折下去，双手撑在膝盖高的凳子上再深蹲。手分担了上半身的重量，腿可以在较轻的负荷下走完全程，脚踝和髋也借机打开。" }),
    squat("cc_s3", "支撑深蹲", { "upperarm*": [-46, 0, 6], ...PRONE, "hand*": [50, 60, 0], "forearm*": [-14, 60, 0] }, { ...SQ, pelvis: [30, 0, 0], ...PRONE, "upperarm*": [-104, 0, 6], "forearm*": [-14, 60, 0], "hand*": [50, 60, 0] },
      { at: { ...feet(0.14), ...hands("box", 0.2) }, box: { at: "handL", dz: 0.14, d: 0.4, h: 0.82 } }, { props: ["box"], note: "扶着桌沿之类的稳固东西做全程深蹲。手只在最低点附近帮一点忙，越练越少借力，直到完全不用扶。" }),
    squat("cc_s4", "半深蹲", {}, { pelvis: [28, 0, 0], spine: [-3, 0, 0], "thigh*": [-84, 0, 6], "shin*": [86, 0, 0] }, { at: feet(0.15), bal: "xz" }, { note: "徒手蹲到大腿接近水平。最难的低位先不碰，用较多的次数让膝和腿部肌肉习惯自己的体重。" }),
    squat("cc_s6", "窄距深蹲", { "thigh*": [-4, 0, -2] }, { ...SQ, pelvis: [36, 0, 0], "thigh*": [-132, 0, 12], "shin*": [126, 0, 0], "upperarm*": [-94, 0, 0] }, { at: feet(0.05), bal: "xz" }, { note: "两脚并拢深蹲。支撑面变窄，股四头肌和脚踝的要求都变高。蹲不下去通常是小腿太紧，手臂往前伸可以帮助平衡。" }),
    squat("cc_s7", "偏重深蹲", { thighR: [-44, 0, -4], shinR: [78, 0, 0], thighL: [-8, 0, 2], shinL: [14, 0, 0] }, { ...SQ, pelvis: [30, 0, 0], thighL: [-102, 0, 4], shinL: [98, 0, 0], thighR: [-104, 0, -14], shinR: [102, 0, 0] }, { at: { footL: { s: "floor", x: 0.1 }, footR: { s: "ball", x: 0.17, dz: 0.36, load: 0.33 } }, bal: "xz" }, { anchor: ["footL"], props: ["ball"], dur: 3.6, view: [0.75, 4.2, 0.8], note: "一只脚踩在篮球上做深蹲。踩地的腿要承担大部分重量，还要稳住会滚动的球。这是从双腿过渡到单腿的关键一步，先扶着东西练也可以。" }),
    squat("cc_s8", "单腿半深蹲", { thighR: [-55, 0, -13], shinR: [8, 0, 0], thighL: [-6, 0, 3], shinL: [10, 0, 0] }, { pelvis: [18, 0, 0], thighL: [-88, 0, 3], shinL: [92, 0, 0], thighR: [-84, 0, -13], shinR: [4, 0, 0] }, { at: { footL: { s: "floor", x: 0.02 } }, bal: "xz" }, { anchor: ["footL"], dur: 3.4, view: [1.15, 4.2, 0.8], note: "一条腿站立，另一条腿向前伸直，蹲到大腿水平。一条腿承担全部体重，臀中肌要阻止骨盆往一侧掉。抬起的腿本身也在练髂腰肌。" }),
    squat("cc_s9", "单腿辅助深蹲", { thighR: [-55, 0, -13], shinR: [8, 0, 0], thighL: [-6, 0, 3], shinL: [10, 0, 0], forearmL: [-26, 0, 0] }, { pelvis: [24, 0, 0], spine: [8, 0, 0], spine2: [6, 0, 0], thighL: [-124, 0, 3], shinL: [128, 0, 0], thighR: [-100, 0, -13], shinR: [2, 0, 0], upperarmL: [-23, -9, -4], forearmL: [-28, 60, 0], forearm2L: [0, 60, 0], handL: [70, 60, 0] }, { at: { footL: { s: "floor", x: 0.02 }, handL: { s: "ball", x: 0.31, z: 0.08, dir: [0, 0, 1], on: [0.49, 0.64, 0.14] } }, bal: "xz" }, { anchor: ["footL"], props: ["ball"], dur: 4, view: [0.95, 4.2, 0.75], note: "全程单腿深蹲，只在最低点用手按一下旁边的篮球。最低点是膝盖和大腿最吃力的位置，借一点力把它推过去；手上的力越来越小，就快能独立完成了。" }),
    squat("cc_s10", "单腿深蹲", { thighR: [-55, 0, -13], shinR: [8, 0, 0], thighL: [-6, 0, 3], shinL: [10, 0, 0] }, { pelvis: [24, 0, 0], spine: [10, 0, 0], spine2: [8, 0, 0], thighL: [-126, 0, 3], shinL: [130, 0, 0], thighR: [-98, 0, -13], shinR: [2, 0, 0] }, { at: { footL: { s: "floor", x: 0.02 } }, bal: "xz" }, { anchor: ["footL"], dur: 4, view: [1.15, 4.2, 0.75], note: "深蹲的最终式。力量、脚踝活动度和平衡缺一不可。下蹲要慢，到底停一秒，不要靠反弹起身。" })
  ];

  /* ———— 引体 ———— */
  const HANG = { "upperarm*": [-165, 0, -18], ...OVER, "thigh*": [-12, 0, 0], "shin*": [25, 0, 0], "foot*": [15, 0, 0] };
  const TOP = { "upperarm*": [-32, 0, 22], "clav*": [0, -6, 0], "forearm*": [-128, 165, 0], neck: [-10, 0, 0], "thigh*": [-20, 0, 0], "shin*": [35, 0, 0] };
  const pull = (id, n, base, peak, at, o) => ({ id, n, dur: o.dur || 3.2, tempo: "UP", anchor: o.anchor || ["handL", "handR"], lift: o.lift ?? 0.25, grip: 1, props: o.props || ["bar"], view: o.view || [2.5, 5.6, 1.4], keys: rep({ ...HANG, ...base }, { ...TOP, ...peak }), env: { at, bal: o.bal, rest: o.rest, box: o.box, mid: o.mid }, note: o.note, read: o.read || [elbow, shoulder] });
  const ONE = { ...HANG, upperarmL: [-172, 0, -8], upperarmR: [0, 0, -6], forearmR: [-12, -30, 0], clavR: [0, 0, 0] };
  const U = [
    pull("cc_u1", "垂直引体", { ...NEUTRAL, pelvis: [-15, 0, 0], "upperarm*": [-66, 0, 2], "forearm*": [-8, 30, 0], "clav*": [0, 0, 0], "thigh*": [0, 0, 2], "shin*": [0, 0, 0], "foot*": [0, 0, 0] }, { ...NEUTRAL, pelvis: [-3, 0, 0], "upperarm*": [6, 0, 10], "forearm*": [-112, 30, 0], neck: [0, 0, 0], "thigh*": [0, 0, 2], "shin*": [0, 0, 0] }, { ...feet(0.11), handL: { s: "post", x: 0.2 }, handR: { s: "post", x: -0.2 } },
      { anchor: AN, lift: 0, props: ["post"], view: [1.3, 4.4, 0.9], note: "拉力训练的第一步：脚尖靠近门框或立柱，抓住后仰，再把自己拉近。身体几乎是竖直的，手臂只承担很少的重量，用来唤醒背部和手肘的肌腱。" }),
    pull("cc_u2", "水平引体", { pelvis: [-77, 0, 0], "upperarm*": [-108, 0, 8], "forearm*": [-10, 165, 0], "clav*": [0, 0, 0], "thigh*": [0, 0, 1], "shin*": [0, 0, 0], "foot*": [0, 0, 0], neck: [6, 0, 0] }, { pelvis: [-58, 0, 0], "upperarm*": [-8, 0, 42], "forearm*": [-104, 165, 0], "clav*": [0, 0, 0], "thigh*": [0, 0, 1], "shin*": [0, 0, 0], neck: [10, 0, 0] }, { handL: { s: "bar", w: 1.5 }, handR: { s: "bar", w: 1.5 }, footL: { s: "floor", x: 0.1, flat: false }, footR: { s: "floor", x: 0.1, flat: false } },
      { anchor: AN, lift: 0, view: [1.2, 4.6, 0.6], note: "身体在矮杠下面绷成一条直线，把胸口拉向横杠，像倒过来的俯卧撑。菱形肌、斜方肌中部和后束三角肌都用得上，正好平衡俯卧撑练得多的胸和前肩。" }),
    pull("cc_u3", "折刀引体", { "thigh*": [-133, 0, 2], "shin*": [100, 0, 0], "foot*": [0, 0, 0] }, { "thigh*": [-60, 0, 2], "shin*": [22, 0, 0], "foot*": [0, 0, 0] }, { handL: { s: "bar", w: 1.35 }, handR: { s: "bar", w: 1.35 }, footL: { s: "box", x: 0.08, flat: false }, footR: { s: "box", x: 0.08, flat: false } },
      { props: ["bar", "box"], box: { at: "footL", dz: 0.05, d: 0.4, w: 0.6 }, lift: 0.75, view: [1.25, 5.4, 1.2], note: "挂在高杠上，脚跟搭在前方的高凳上，身体折成直角。动作轨迹和真正的引体一样，但腿分担了一部分体重。拉不动时，腿可以稍微往下压来帮忙。" }),
    pull("cc_u4", "半引体", { "upperarm*": [-92, 0, 22], "forearm*": [-88, 165, 0], "clav*": [0, 0, 8] }, { "upperarm*": [-60, 0, 22], "forearm*": [-112, 165, 0] }, { handL: { s: "bar", w: 1.6 }, handR: { s: "bar", w: 1.6 } }, { bal: "z", note: "从手肘弯成 90° 开始，拉到下巴过杠。只做上半程，避开最难的起始段，但全身重量都挂在手上了。起始位置可以踩凳子上去。" }),
    pull("cc_u6", "窄距引体", { "upperarm*": [-168, 0, -24] }, { "upperarm*": [-30, 0, 6], "forearm*": [-126, 165, 0] }, { handL: { s: "bar", w: 0.42 }, handR: { s: "bar", w: 0.42 } }, { bal: "z", note: "两手挨在一起。握距越窄，手肘屈肌（肱二头肌、肱肌）分到的活越多，为后面几乎全靠一条手臂的动作打底。" }),
    pull("cc_u7", "偏重引体", { upperarmL: [-172, 0, -12], upperarmR: [-150, 0, 28] }, { upperarmL: [-46, 0, -4], forearmL: [-125, 165, 0], upperarmR: [-26, 0, 10], forearmR: [-122, -140, 0] }, { handL: { s: "bar" }, handR: { s: "wrist" } }, { anchor: ["handL"], bal: "xz", dur: 3.6, note: "一只手握杠，另一只手握住它的手腕。握杠的手要承担全部体重的握力，另一只手只能从较低的位置帮忙。练的是单手的握力和肩的稳定。" }),
    pull("cc_u8", "单臂半引体", { ...ONE, upperarmL: [-92, 0, 6], forearmL: [-90, 165, 0], clavL: [0, 0, 8] }, { upperarmR: [0, 0, -6], forearmR: [-12, -30, 0], clavR: [0, 0, 0], upperarmL: [-46, 0, -4], forearmL: [-125, 165, 0] }, { handL: { s: "bar" } }, { anchor: ["handL"], bal: "xz", dur: 3.4, note: "只用一只手，从肘 90° 拉到顶。需要的力量大约是双手引体的两倍，手肘的肌腱比肌肉适应得慢，宁可在前面几步多待几个月。" }),
    pull("cc_u9", "单臂辅助引体", { ...ONE, upperarmR: [-142, 0, -8], forearmR: [-20, -30, 0], clavR: [0, 0, -12] }, { upperarmL: [-46, 0, -4], forearmL: [-125, 165, 0], upperarmR: [-14, 0, -8], forearmR: [-70, -30, 0], clavR: [0, 0, 0] }, { handL: { s: "bar" }, handR: { s: "rope", x: -0.08, drop: 0.36, load: 0.35 } }, { anchor: ["handL"], props: ["bar", "rope"], bal: "xz", dur: 3.8, note: "一只手握杠，另一只手抓住搭在杠上的毛巾。毛巾越低，能帮的忙越少。书里的做法是前半程借力，过了一半就松手，只靠一只手拉完。" }),
    pull("cc_u10", "单臂引体", ONE, { upperarmR: [0, 0, -6], forearmR: [-12, -30, 0], clavR: [0, 0, 0], upperarmL: [-46, 0, -4], forearmL: [-125, 165, 0] }, { handL: { s: "bar" } }, { anchor: ["handL"], bal: "xz", dur: 4, note: "引体的最终式：不借力、不甩身体，一只手把全身拉起来。极少数人能做到，体重越大越难。书里认为做到这一步往往需要好几年。" })
  ];

  /* ———— 举腿 ———— */
  const LIE = { pelvis: [-90, 0, 0], "upperarm*": [6, 0, 12], ...PRONE, "foot*": [30, 0, 0] }, supR = "pelvis|spine|chest|head|arm|hand|radius";
  const flatL = (id, n, frames, note, dur = 3) => ({ id, n, dur, tempo: frames.length ? undefined : "UP", center: true, anchor: ["chest"], sup: supR, view: [1.3, 3.8, 0.3], keys: frames.length ? seq(LIE, frames) : rep({ ...LIE, ...frames.lo }, frames.hi), note, read: [hip, knee] });
  const hangL = (id, n, frames, note, dur = 3.2) => ({ id, n, dur, tempo: frames.length ? undefined : "UP", anchor: ["handL", "handR"], lift: 0.25, props: ["bar"], view: [1.1, 5.6, 1.4], keys: frames.length ? seq({ "upperarm*": [-165, 0, -18], "forearm*": [-14, 165, 0], "clav*": [0, 0, 22], "foot*": [20, 0, 0] }, frames) : rep({ "upperarm*": [-165, 0, -18], "forearm*": [-14, 165, 0], "clav*": [0, 0, 22], "foot*": [20, 0, 0], ...frames.lo }, frames.hi), note, read: [hip, knee, ["躯干屈曲", "j", "chest", "pelvis"]] });
  const L = [
    { id: "cc_l1", n: "坐姿屈膝", dur: 3, tempo: "UP", anchor: ["pelvis"], props: ["box"], lift: 0.16, grip: 0.1, view: [1.3, 4, 0.6],
      keys: rep({ ...PRONE, pelvis: [-26, 0, 0], "thigh*": [-44, 0, 2], "shin*": [8, 0, 0], "foot*": [20, 0, 0], "upperarm*": [34, 0, 8], "hand*": [50, 60, 0], neck: [12, 0, 0] }, { spine: [8, 0, 0], spine2: [6, 0, 0], "thigh*": [-96, 0, 2], "shin*": [112, 0, 0] }),
      env: { at: hands("box", 0.25, { dir: [0.25, 0, 1] }), rest: { "pelvis|thigh": "box" }, box: { d: 0.42, dz: -0.06 }, mid: ["pelvis"] },
      note: "坐在凳子边缘，手扶两侧，把膝盖拉向胸口再伸直。腿短一截，力臂就小，腹肌和髂腰肌都能轻松跟上。脚始终不着地。", read: [hip, knee] },
    flatL("cc_l2", "平卧抬膝", { lo: { "thigh*": [-40, 0, 2], "shin*": [92, 0, 0] }, hi: { "thigh*": [-92, 0, 2], "shin*": [92, 0, 0] } }, "仰卧，膝盖保持弯成 90°，抬到大腿竖直再放下，脚跟只轻轻接近地面。从这一步开始，真正的任务是让腰始终贴住地面。"),
    flatL("cc_l3", "平卧屈举腿", { lo: { "thigh*": [-18, 0, 2], "shin*": [45, 0, 0] }, hi: { "thigh*": [-88, 0, 2], "shin*": [45, 0, 0] } }, "膝盖弯约 45° 的举腿。腿越直，重心离髋越远，腹肌要压住骨盆的力就越大：弯一半，难度也大约在中间。"),
    flatL("cc_l4", "平卧蛙举腿", [[0, { "thigh*": [-14, 0, 1], "shin*": [8, 0, 0] }], [0.26, { "thigh*": [-94, 0, 2], "shin*": [92, 0, 0] }], [0.32, { "thigh*": [-94, 0, 2], "shin*": [92, 0, 0] }], [0.5, { "thigh*": [-82, 0, 1], "shin*": [16, 0, 0] }], [0.56, { "thigh*": [-82, 0, 1], "shin*": [16, 0, 0] }], [1, { "thigh*": [-14, 0, 1], "shin*": [8, 0, 0] }]], "屈膝抬起（容易），在顶端伸直，再直腿慢慢放下（难）。下放时肌肉能承受的力比抬起时大，所以先用离心阶段去适应直腿的重量。", 3.8),
    hangL("cc_l6", "悬垂屈膝", { lo: { "thigh*": [-6, 0, 1], "shin*": [14, 0, 0] }, hi: { pelvis: [-8, 0, 0], "thigh*": [-88, 0, 1], "shin*": [94, 0, 0] } }, "从地面换到单杠。腿要从垂直往下的位置抬起，握力和肩胛的稳定也加入进来。不要靠身体前后摆来借力。"),
    hangL("cc_l7", "悬垂屈举腿", { lo: { "thigh*": [-6, 0, 1], "shin*": [45, 0, 0] }, hi: { pelvis: [-12, 0, 0], spine: [6, 0, 0], "thigh*": [-84, 0, 1], "shin*": [45, 0, 0] } }, "膝盖固定在约 45°，抬到脚和髋同高。膝盖角度全程不变，才是在加长力臂，而不是在偷懒。"),
    hangL("cc_l8", "悬垂蛙举腿", [[0, { "thigh*": [-6, 0, 1], "shin*": [12, 0, 0] }], [0.27, { pelvis: [-10, 0, 0], "thigh*": [-90, 0, 1], "shin*": [92, 0, 0] }], [0.33, { pelvis: [-10, 0, 0], "thigh*": [-90, 0, 1], "shin*": [92, 0, 0] }], [0.5, { pelvis: [-14, 0, 0], "thigh*": [-76, 0, 1], "shin*": [16, 0, 0] }], [0.56, { pelvis: [-14, 0, 0], "thigh*": [-76, 0, 1], "shin*": [16, 0, 0] }], [1, { "thigh*": [-6, 0, 1], "shin*": [12, 0, 0] }]], "屈膝抬起，在顶端把腿伸直，停一下，再直腿慢慢放下。直腿放下的这一段，就是最终式的后半程。", 4),
    hangL("cc_l9", "悬垂半举腿", { lo: { "thigh*": [-6, 0, 1], "shin*": [10, 0, 0] }, hi: { pelvis: [-8, 0, 0], "thigh*": [-46, 0, 1], "shin*": [10, 0, 0] } }, "全程直腿，抬到约 45°。腿离水平越近，力臂越长、越难，所以先练较容易的下半程，再一点点抬高。")
  ];

  /* ———— 桥 ———— */
  const LYING = { pelvis: [-90, 0, 0], "thigh*": [-36, 0, 5], "shin*": [78, 0, 0], "foot*": [30, 0, 0], ...PRONE, "upperarm*": [-150, 0, -4], "forearm*": [-125, 90, 0], "hand*": [80, 60, 0] };
  const ARCH = { pelvis: [-86, 0, 0], spine: [-24, 0, 0], spine2: [-24, 0, 0], chest: [-24, 0, 0], neck: [-26, 0, 0], "thigh*": [26, 0, 5], "shin*": [54, 0, 0], ...PRONE, "upperarm*": [-172, 0, -6], "forearm*": [-10, 90, 0], "hand*": [80, 60, 0] };
  const HF = { dir: [0, 0, 1] }, STAND = { "thigh*": [-2, 0, 5], "shin*": [4, 0, 0], ...PRONE, "upperarm*": [-168, 0, -6], "forearm*": [-10, 90, 0], "hand*": [60, 60, 0] };
  const MID = { pelvis: [-34, 0, 0], spine: [-23, 0, 0], spine2: [-22, 0, 0], chest: [-23, 0, 0], neck: [-24, 0, 0], "thigh*": [28, 0, 5], "shin*": [46, 0, 0], ...PRONE, "upperarm*": [-172, 0, -6], "forearm*": [-10, 90, 0], "hand*": [80, 60, 0] };
  const BEND = { ...MID, spine: [-27, 0, 0], spine2: [-27, 0, 0], chest: [-27, 0, 0] };
  const DEEP = { ...ARCH, pelvis: [-52, 0, 0], spine: [-31, 0, 0], spine2: [-31, 0, 0], chest: [-30, 0, 0], neck: [-34, 0, 0], "thigh*": [29, 0, 5], "shin*": [50, 0, 0], "upperarm*": [-175, 0, -17], "forearm*": [-55, 90, 0] };
  const LOW = (() => { const A = { ...ARCH, pelvis: [-66, 0, 0] }, o = {}; for (const k in A) o[k] = MID[k] ? A[k].map((v, i) => MID[k][i] + 0.68 * (v - MID[k][i])) : A[k]; return o; })();      // 墙边走到最低：肩还留在墙前半臂远，手臂不会折死
  const walk = (id, n, tm, note) => { const dn = tm[0], up = tm[1], H = [0, -0.2, -0.48, -0.78, -1.03], g0 = dn * 0.41, g1 = up + (1 - up) * 0.59;
    const y = s => { const K = [[0, 0, 0, 0]], go = (a, b, L) => { const w = (b - a) / 8; for (let i = 0; i < 4; i++) { const t = a + w * (2 * i + s); K.push([t, 0, L[i], 0], [t + w, 0, L[i + 1], 0]); } }; go(g0, dn, H); go(up, g1, H.slice().reverse()); K.push([1, 0, 0, 0]); return K; };      // 两只手交替：一只贴稳，另一只才挪
    return { id, n, dur: 14, anchor: AN, grip: 0, props: ["wall"], view: [1.35, 4.6, 0.8], keys: seq({ ...STAND }, [[0, {}], [dn * 0.18, { spine: [-6, 0, 0], spine2: [-6, 0, 0], chest: [-8, 0, 0], neck: [-14, 0, 0], pelvis: [-6, 0, 0], "thigh*": [6, 0, 5], "shin*": [12, 0, 0] }], [dn * 0.6, MID], [dn, LOW], [up, LOW], [up + (1 - up) * 0.4, MID], [up + (1 - up) * 0.82, { spine: [-6, 0, 0], spine2: [-6, 0, 0], chest: [-8, 0, 0], neck: [-14, 0, 0], pelvis: [-6, 0, 0], "thigh*": [6, 0, 5], "shin*": [12, 0, 0] }], [1, {}]]),
      env: { at: { ...feet(0.17, { heel: [[0, 0], [dn * 0.45, 0], [dn * 0.85, 20], [up + (1 - up) * 0.15, 20], [up + (1 - up) * 0.55, 0], [1, 0]] }), handL: { s: "wall-", x: 0.19, dir: [0, -1, 0], on: [g0, g1, 0.09], path: y(0), y: 1.4 }, handR: { s: "wall-", x: 0.19, dir: [0, -1, 0], on: [g0, g1, 0.09], path: y(1), y: 1.4 } }, wall: 0.81, bal: "xz", hull: 0.95, mid: AN }, note, read: [trunk, shoulder] }; };
  const stand = (id, n, tm, note) => { const heel = [[0, 0], [tm[0] * 0.5, 0], [tm[0] - 0.06, 24], [tm[1] + 0.06, 24], [tm[1] + (1 - tm[1]) * 0.55, 0], [1, 0]], F = feet(0.18); F.footL.heel = F.footR.heel = heel; return ({ id, n, dur: 7, anchor: AN, grip: 0, view: [1.35, 4.6, 0.8], keys: seq({ ...STAND }, [[0, {}], [tm[0] * 0.55, BEND], [tm[0], DEEP], [tm[1], DEEP], [tm[1] + (1 - tm[1]) * 0.45, BEND], [1, {}]]),
    env: { at: { ...F, handL: { s: "floor", x: 0.2, dir: [0, 0, 1], on: [tm[0] - 0.025, tm[1] + 0.025, 0.12], z: -0.71 }, handR: { s: "floor", x: 0.2, dir: [0, 0, 1], on: [tm[0] - 0.025, tm[1] + 0.025, 0.12], z: -0.71 } }, bal: "z", hull: 0.95, mid: AN }, note, read: [trunk, shoulder] }); };
  const B = [
    { id: "cc_b2", n: "直桥", dur: 3, tempo: "UP", anchor: AN, grip: 0, view: [1.3, 4.2, 0.4], keys: rep({ ...PRONE, pelvis: [-37, 0, 0], "thigh*": [-53, 0, 2], "shin*": [0, 0, 0], "foot*": [10, 0, 0], "upperarm*": [46, 0, 6], "hand*": [80, 60, 0] }, { pelvis: [-71, 0, 0], "thigh*": [0, 0, 2], "upperarm*": [66, 0, 6], neck: [8, 0, 0] }),
      env: { at: { footL: { s: "floor", x: 0.08, flat: false }, footR: { s: "floor", x: 0.08, flat: false }, ...hands("floor", 0.24) }, rest: { "pelvis|thigh": "floor" } },
      note: "坐姿，手撑在髋旁，把髋顶起来，让身体从头到脚跟成一条直线，像反过来的俯卧撑。整条后侧链一起发力，肩膀也被轻轻打开。", read: [hip, ["肩后伸", "jn", "upperarmL", "spine2"]] },
    { id: "cc_b3", n: "高低桥", dur: 3.4, tempo: "UP", anchor: AN, grip: 0, props: ["box"], view: [1.3, 4.4, 0.6], keys: rep({ ...LYING, "thigh*": [-6, 0, 5], "shin*": [92, 0, 0] }, { ...ARCH, pelvis: [-66, 0, 0], spine: [-21, 0, 0], spine2: [-21, 0, 0], chest: [-22, 0, 0], "thigh*": [29, 0, 5], "shin*": [36, 0, 0] }),
      env: { at: { ...feet(0.15), ...hands("box", 0.22, HF) }, rest: { "pelvis|spine|spine2|chest|head": "box" }, box: { d: 1.0, dz: -0.42, w: 0.95 }, mid: AN },
      note: "躺在床或长凳上，脚踩地，手放在头两侧，把身体推起来。手高脚低，肩和腰需要弯的角度都比在地面上小，是第一次用手推起的桥。", read: [trunk, shoulder] },
    { id: "cc_b4", n: "顶桥", dur: 3.4, tempo: "UP", anchor: AN, grip: 0, view: [1.3, 4.2, 0.4], keys: rep(LYING, { ...ARCH, pelvis: [-94, 0, 0], spine: [-15, 0, 0], spine2: [-15, 0, 0], chest: [-18, 0, 0], neck: [-28, 0, 0], head: [-8, 0, 0], "thigh*": [10, 0, 5], "shin*": [66, 0, 0], "upperarm*": [-162, 0, 0], "forearm*": [-68, 90, 0] }),
      env: { at: { ...feet(0.17), ...hands("floor", 0.24, HF) }, rest: { "pelvis|spine|spine2|chest": "floor", "head": "floor" }, light: ["head"], mid: AN },
      note: "从地面把身体推起，到头顶轻轻点地。头只是标记高度，重量要由手和脚承担。颈椎有问题的人跳过这一步，用更高的高低桥代替。", read: [trunk, shoulder] },
    { id: "cc_b5", n: "半桥", dur: 3.4, tempo: "UP", anchor: AN, grip: 0, props: ["ball"], view: [1.3, 4.4, 0.5], keys: rep({ ...LYING, pelvis: [-96, 0, 0], spine: [-12, 0, 0], spine2: [-10, 0, 0], chest: [-8, 0, 0], neck: [-18, 0, 0], "thigh*": [-18, 0, 5], "shin*": [76, 0, 0], "upperarm*": [-164, 0, 0], "forearm*": [-62, 90, 0] }, ARCH),
      env: { at: { ...feet(0.17), ...hands("floor", 0.21, HF) }, ball: { under: "spine", rx: "^(pelvis|spine)$" }, mid: AN },
      note: "从腰背垫着篮球的位置开始推到最高。球挡住了最低的一段，让你在能控制的范围里先把背和肩练强。每次放下时轻轻碰到球就推起，不要坐上去。", read: [trunk, shoulder] },
    { id: "cc_b6", n: "标准桥", dur: 3.8, tempo: "UP", anchor: AN, grip: 0, view: [1.3, 4.4, 0.5], keys: rep(LYING, ARCH), env: { at: { ...feet(0.17), ...hands("floor", 0.21, HF) }, rest: { "pelvis|spine|spine2|chest|head": "floor" }, mid: AN },
      note: "从平躺直接推到完整的桥。竖脊肌、臀大肌、肱三头肌和三角肌同时工作，髋屈肌和胸口被拉开。书里把它看作脊柱健康的核心动作：靠背部肌肉拱起来，而不是把腰折弯。", read: [trunk, shoulder] },
    walk("cc_b7", "下行桥", [0.52, 0.56], "背对墙站立，手扶墙一步一步往下走，直到接近地面。墙一直承担一部分重量，脊柱可以慢慢适应从站立弯到最低。演示里也包含走回来的过程，练习时可以直接躺下再站起。"),
    walk("cc_b8", "上行桥", [0.44, 0.48], "从桥的姿势，手沿着墙一步一步走上来，直到站直。向上走要靠髋往前送、腿和腹部把身体带起，比往下难得多。"),
    stand("cc_b9", "合桥", [0.62, 0.74], "不靠墙，从站立慢慢后弯，直到手掌着地成桥。整个过程都要用腹肌和大腿前侧“刹车”，重心不能离开脚掌。越慢越好，掉下去就说明还没准备好。"),
    stand("cc_b10", "铁板桥", [0.46, 0.56], "桥的最终式：站立后弯成桥，再从桥直接站起来。力量、柔韧和平衡都要到位。起身靠髋往前推，不是靠手猛地一蹬。")
  ];

  /* ———— 倒立撑 ———— */
  const INV = { pelvis: [184, 0, 0], ...PRONE, "thigh*": [0, 0, 1], "shin*": [0, 0, 0], "foot*": [24, 0, 0], neck: [-14, 0, 0], "upperarm*": [-168, 0, -6], "forearm*": [-8, 90, 0], "hand*": [80, 60, 0] };
  const INB = { ...INV, "upperarm*": [-104, 0, 20], "forearm*": [-104, 90, 0] }, HEEL = { "foot|toes": "wall+" };
  const inv = (id, n, dy, at, note, o = {}) => ({ id, n, dur: o.dur || 3.2, tempo: "DOWN", anchor: undefined, grip: 0, props: ["wall", ...(o.props || [])], view: o.view || [1.2, 5.2, 1.05], root: [[0, 0, 0, 0], [0.45, 0, dy, 0], [0.55, 0, dy, 0], [1, 0, 0, 0]], keys: rep({ ...INV, ...o.base }, { ...INB, ...o.base, ...o.peak }), env: { at, rest: HEEL, bal: o.bal, mid: ["upperarmL", "upperarmR"] }, note, read: [elbow, shoulder] });
  const HW = x => hands("floor", x, { ...HF, dz: -0.06 }), FREE = { upperarmR: [-6, 0, -10], forearmR: [-14, -30, 0], clavR: [0, 0, 0] };
  const H = [
    { id: "cc_h1", n: "靠墙顶立", dur: 6, grip: 0, props: ["wall"], view: [1.2, 4.8, 0.95], keys: seq({ pelvis: [186, 0, 0], ...PRONE, "thigh*": [0, 0, 1], "shin*": [0, 0, 0], "foot*": [24, 0, 0], neck: [-2, 0, 0], "upperarm*": [-72, 0, 14], "forearm*": [-96, 90, 0], "hand*": [80, 60, 0] }, [[0, {}], [0.4, { chest: [-2, 0, 0], neck: [0, 0, 0] }], [0.5, { chest: [-2, 0, 0], neck: [0, 0, 0] }], [1, {}]]),
      env: { at: hands("floor", 0.23, { dir: [0, 0, 1] }), rest: { head: "floor", ...HEEL }, mid: ["head"] },
      note: "头和双手三点着地，脚跟靠墙，保持不动。先让身体习惯倒过来的血压和方向感。重量要尽量放在手上，头下垫软垫。高血压、青光眼、视网膜或颈椎有问题的人不要做倒立类动作。", read: [elbow, shoulder] },
    { id: "cc_h2", n: "乌鸦式", dur: 6, grip: 0, view: [1.25, 3.8, 0.45], anchor: undefined, lift: 0, keys: seq({ pelvis: [108, 0, 0], spine: [10, 0, 0], spine2: [8, 0, 0], ...PRONE, "thigh*": [-118, 0, 20], "shin*": [134, 0, 0], "foot*": [30, 0, 0], neck: [-34, 0, 0], head: [-10, 0, 0], "upperarm*": [-74, 0, 12], "forearm*": [-46, 60, 0], "hand*": [85, 60, 0] }, [[0, {}], [0.4, { chest: [-2, 0, 0] }], [0.5, { chest: [-2, 0, 0] }], [1, {}]]),
      env: { at: hands("floor", 0.2, HF), bal: "xz", mid: ["handL", "handR"] }, lift: 0.12,
      note: "膝盖架在上臂后侧，身体前倾，直到脚离地、只靠双手平衡。重心必须落在手掌中间，手指像脚趾一样按住地面来微调。练的是手腕、肩和平衡感。", read: [elbow, shoulder] },
    inv("cc_h3", "靠墙倒立", 0, HW(0.2), "双臂伸直靠墙倒立，保持。骨头叠成一条直线时最省力：手、肩、髋、脚跟在一条线上。推开地面，让肩膀贴近耳朵。", { dur: 6, peak: { ...INV, chest: [-1.5, 0, 0] } }),
    inv("cc_h4", "半倒立撑", -0.13, HW(0.22), "靠墙倒立，屈肘到约 90° 再推起。三角肌和肱三头肌承担几乎全部体重，相当于把自己的体重推举过头。", { peak: { "upperarm*": [-126, 0, 16], "forearm*": [-78, 90, 0] } }),
    inv("cc_h5", "标准倒立撑", -0.25, HW(0.22), "下到头顶轻触地面再推起。底部手肘在身体前方约 45°，不要完全向两侧打开，否则肩峰下的空间会被挤压。"),
    inv("cc_h6", "窄距倒立撑", -0.25, HW(0.06), "两手食指相碰。手肘屈得更深，肱三头肌的份额更大，手肘的肌腱也要承受更大的力。做法和窄距俯卧撑是同一个思路。", { base: {}, peak: { "upperarm*": [-100, 0, 4], "forearm*": [-116, 90, 0] } }),
    inv("cc_h7", "偏重倒立撑", -0.2, { handL: { s: "floor", x: 0.16, dir: [0, 0, 1] }, handR: { s: "ball", x: 0.2, dir: [0, 0, 1], load: 0.3 } }, "一只手撑地，另一只手撑在篮球上。球上的手使不出全力，撑地的手臂要多承担一些。失去平衡时要知道怎么侧身下来，先练会退出再练这一步。", { props: ["ball"], dur: 3.6, bal: "x", peak: { upperarmR: [-84, 0, -20], forearmR: [-120, -90, 0] } }),
    inv("cc_h8", "单臂半倒立撑", -0.08, { handL: { s: "floor", x: 0.12, dir: [0, 0, 1] } }, "只用一只手，做上半程。肩部要推起接近全身的重量，还要防止身体侧倒。书里也承认能练到这里的人很少。", { base: { ...FREE, pelvis: [184, 0, 14] }, dur: 3.6, bal: "x", peak: { upperarmL: [-126, 0, 10], forearmL: [-78, 90, 0] } }),
    inv("cc_h9", "杠杆倒立撑", -0.2, { handL: { s: "floor", x: 0.06, dir: [0, 0, 1] }, handR: { s: "ball", x: 0.56, dir: [-1, 0, 0.2] } }, "一只手撑地，另一条手臂向侧面伸直搭在篮球上。伸直的手臂只能给一点点帮助，主要用来防止翻倒。", { props: ["ball"], dur: 3.8, bal: "x", base: { upperarmR: aim([-0.75, 0.62, 0.1], [0, 0.2, 1]), forearmR: [-6, -90, 0] }, peak: { upperarmR: aim([-0.95, 0.12, 0.1], [0, 0.2, 1]), forearmR: [-6, -90, 0] } }),
    inv("cc_h10", "单臂倒立撑", -0.14, { handL: { s: "floor", x: 0.12, dir: [0, 0, 1] } }, "六艺里最难的一式，全程单臂把倒立的自己推起来。绝大多数人一辈子也做不到，不必当作目标；前面几步已经足够练出强壮的肩膀。", { base: { ...FREE, pelvis: [184, 0, 14] }, dur: 4.2, bal: "x", peak: { upperarmL: [-112, 0, 16], forearmL: [-96, 90, 0] } })
  ];
  return [...P, ...S, ...U, ...L, ...B, ...H];
};

/* 六艺动作的注意点：格式同 body-tips.js（关节, 短标签, 说明, 类型, 起止相位）。DOWN = 先下放后发力，UP = 先发力后下放 */
Object.assign(window.BODY_TIPS || (window.BODY_TIPS = {}), (() => {
  const DN = (v, w) => [[0, v + " · 吸气"], [0.53, "停一秒"], [0.62, (w || "推起") + " · 呼气"]], UP = (v, w = "慢慢放下 · 吸气") => [[0, v + " · 呼气"], [0.33, "停一秒"], [0.45, w]], HOLD = t => [[0, t]], B = [0.35, 0.72], T = [0.25, 0.5];
  const X = (cue, ...tips) => ({ cue, tips }), line = ["spine", "身体一条线", "收紧腹部和臀部，腰不塌、屁股不撅。撑不住这条线，就说明该退回上一式。", "!"], elb = ["forearm", "手肘别外张", "手肘和身体夹角约 45°，不要向两侧完全打开，肩膀会更舒服。", "!", ...B], ball = ["hand", "球要稳", "用结实、气足的篮球，放在防滑的地面上。球滑走会直接摔到肩和脸。", "!"], both = ["chest", "两边都要练", "先练较弱的一侧，另一侧只做同样的次数。", ""], grip = ["hand", "整只手握实", "拇指绕过横杠握紧。手滑就停，不要硬撑。", ""], sho = ["clav", "先沉肩再拉", "手臂伸直时也保持肩膀绷住，不要完全松垮地吊着。", "!", 0, 0.2], sway = ["foot", "不要甩腿", "身体摆动就是在借力。摆起来时停一下再做下一个。", "!"], back = ["spine", "腰贴住地面", "腰一拱起来就停，说明腿放得太低或太直了。", "!"], knee = ["shin", "膝盖朝脚尖", "膝盖顺着脚尖方向走，不要往里扣。", "!", ...B], heel = ["foot", "脚跟不离地", "整只脚踩实。脚跟抬起来，多半是小腿太紧，先蹲浅一点。", "!", ...B], slow = ["thigh", "不要弹起来", "慢慢下，到底停一秒，再用力站起。靠反弹起身会让膝盖受冲击。", "!", ...B], wrist = ["hand", "先活动手腕", "手腕要弯到接近 90°。开始前先转手腕、做几次轻的撑地；手腕疼就停。", "!"], neck = ["neck", "头不要承重", "头只是轻轻点地，重量在手上。颈椎不好的人不要做。", "!"], exit = ["foot", "先学会下来", "先练好怎么把脚放下来、怎么侧身落地，再增加难度。旁边留出空地。", "!"], push = ["upperarm", "推开地面", "手臂用力把地推远，让肩膀靠近耳朵，不要沉在关节上。", ""], glute = ["thigh", "臀部带头发力", "先夹紧臀部把髋顶高，再让上背弯过去，不要只折腰。", ""], arch = ["spine2", "弯在整条背上", "让胸口和肩也打开。只觉得腰有一个点很挤，就停下，退回上一式。", "!", ...T], bp = ["head", "头晕就停", "倒着的时候血压会升高。高血压、青光眼、视网膜疾病、怀孕时不要做。", "!"], tendon = ["forearm", "手肘疼就退一步", "肌腱比肌肉适应得慢。手肘内侧或外侧持续酸痛，就退回两式，多做高次数。", "!"], breathe = ["chest", "不要憋气", "用力时呼气，保持能平稳呼吸的节奏。", ""];
  return {
    cc_p1: X(DN("靠近墙"), line, ["hand", "手与胸同高", "手掌贴墙，位置和胸口差不多高，比肩略宽。", ""], ["foot", "脚离墙越远越难", "太轻松就把脚往后挪一点。", ""]),
    cc_p2: X(DN("下降"), ["hand", "支撑物要稳", "桌子、台面不能滑动或翻倒，先用手压一压再做。", "!"], line, elb),
    cc_p4: X(DN("下降"), line, ["forearm", "手肘到 90° 就停", "大臂和地面平行时停一秒再推起。", "", ...B], elb),
    cc_p6: X(DN("下降"), ["hand", "两手食指相碰", "手放在胸口正下方。手腕不舒服，就把两手分开几厘米。", ""], ["forearm", "手肘贴着身体", "手肘往后收，不要往外翻。", "!", ...B], line),
    cc_p7: X(DN("下降"), ball, ["chest", "肩膀保持水平", "身体不要歪向没有球的一侧。", "!", ...B], both),
    cc_p8: X(DN("下降"), ["pelvis", "髋不要翻转", "腹部和臀部绷紧，两侧髋骨始终一样高。", "!"], ["foot", "两脚分开", "分得越开越稳，熟练后再慢慢并拢。", ""], both),
    cc_p9: X(DN("下降"), ["forearmR", "搭球的手臂伸直", "手肘一弯，就变回偏重俯卧撑了。", ""], ball, ["pelvis", "髋不要翻转", "身体整体下降，不要往球的一侧倒。", "!", ...B], both),
    cc_p10: X(DN("下降"), ["upperarmL", "手肘贴近身体", "撑地的手肘往后收，力量才能从背阔肌传过来。", "", ...B], ["pelvis", "身体不要拧", "身体拧着做，就等于把难度转给了腰。做不正就退回杠杆俯卧撑。", "!"], tendon),
    cc_s1: X(DN("膝盖弯向额头", "伸直"), ["neck", "脖子不能动", "重量在肩和上臂上。做的过程中绝对不要转头。", "!"], ["hand", "手撑住腰", "双手托住下背，手肘撑地，形成稳定的三角。", ""], bp),
    cc_s2: X(DN("下蹲", "起身"), ["hand", "手分担重量", "手撑得越多越轻松，逐渐减少用手。", ""], heel, knee),
    cc_s3: X(DN("下蹲", "起身"), ["hand", "手只帮一点", "能不拉就不拉，只在最低点借力。扶的东西要固定牢。", "", ...B], knee, heel),
    cc_s4: X(DN("下蹲", "起身"), ["thigh", "大腿接近水平", "停在大腿和地面平行的位置，停一秒。", "", ...B], knee, ["spine", "背保持平直", "胸口挺起，不要驼背。", "!"]),
    cc_s6: X(DN("下蹲", "起身"), ["foot", "两脚并拢", "脚跟相碰，脚尖微微分开也可以。", ""], heel, ["shin", "两膝一起向前", "膝盖并着走，不要一前一后。", "!", ...B]),
    cc_s7: X(DN("下蹲", "起身"), ball, ["shinL", "重量放在踩地腿", "踩球的腿只帮忙保持平衡。", "", ...B], knee, ["chest", "先扶着东西练", "第一次做时扶住墙或门框，防止球滚走时摔倒。", "!"]),
    cc_s8: X(DN("下蹲", "起身"), ["shinL", "膝盖不要内扣", "单腿时最容易往里倒，盯着膝盖对准第二个脚趾。", "!", ...B], ["pelvis", "骨盆保持水平", "抬腿那一侧的骨盆不要掉下去。", "!"], both),
    cc_s9: X(DN("下蹲", "起身"), ["handL", "手只在底部推", "手轻轻按球，把自己推过最难的一段，其余时间不用手。", "", 0.45, 0.7], slow, heel),
    cc_s10: X(DN("下蹲", "起身"), slow, ["shinL", "膝盖不要内扣", "膝盖有旧伤或做的时候疼，就停在半程。", "!", ...B], ["thighR", "前腿伸直抬高", "抬腿那侧的髋屈肌会很累，抽筋时先单独练举腿。", ""]),
    cc_u1: X(UP("把自己拉近", "慢慢后仰 · 吸气"), ["hand", "抓牢固的东西", "门框、立柱要能承受你的重量，不要拉门把手或架子。", "!"], ["chest", "肩胛先往后收", "先把肩胛骨夹向脊柱，再弯手肘。", "", 0, 0.35], ["spine", "身体一条线", "髋不要往后坐。", ""]),
    cc_u2: X(UP("胸口拉向杠"), line, ["chest", "胸口去碰杠", "不是把下巴伸过去。碰到后停一秒。", "", ...T], ["hand", "先试杠的承重", "用桌沿或矮杠时，先慢慢加上重量，确认不会翻。", "!"]),
    cc_u3: X(UP("拉到下巴过杠"), ["foot", "脚跟只做支点", "腿尽量放松，拉不动时再往下压一点帮忙。", ""], sho, tendon),
    cc_u4: X(UP("拉到下巴过杠"), ["forearm", "只降到 90°", "手肘直角时就停，不要整个人掉下去。", "", 0.8, 1], sway, tendon),
    cc_u6: X(UP("拉到下巴过杠"), ["hand", "两手相碰", "手腕不舒服就分开一个拳头的距离。", ""], sho, tendon),
    cc_u7: X(UP("拉到顶"), ["handL", "握杠的手是主力", "抓手腕的手只补足差的那一点力。", ""], sho, both, tendon),
    cc_u8: X(UP("拉到顶"), ["chest", "肩膀转向横杠", "身体自然会转向握杠的一侧，用腹部控制住，不要甩。", ""], ["upperarmL", "手肘保持弯曲", "起点就是 90°，整组都不要让手臂伸直掉下去。", "!"], tendon),
    cc_u9: X(UP("拉到顶"), ["handR", "毛巾越低越难", "先握高一点，每隔一段时间往下挪一个拳头。", ""], ["handR", "过半就松手", "上半程尽量只靠握杠的手完成。", "", 0.2, 0.4], tendon),
    cc_u10: X(UP("拉到顶"), sho, sway, tendon),
    cc_l1: X(UP("膝盖拉向胸口", "慢慢伸直 · 吸气"), ["foot", "脚全程不着地", "伸直时脚跟离地几厘米。", ""], ["spine", "身体略微后仰", "靠腹部收紧来稳住，不要整个人往后倒。", "!"], breathe),
    cc_l2: X(UP("抬膝"), back, ["shin", "膝盖保持 90°", "角度从头到尾不变。", ""], breathe),
    cc_l3: X(UP("抬腿"), back, ["shin", "膝盖约 45°", "角度锁住，不要边抬边弯。", ""], breathe),
    cc_l4: X([[0, "屈膝抬起 · 呼气"], [0.32, "向上伸直"], [0.56, "直腿慢放 · 吸气"]], back, ["thigh", "慢放才是重点", "用 2–3 秒把直腿放下来，腰一拱起就屈膝。", "", 0.56, 0.95], breathe),
    cc_l6: X(UP("抬膝"), grip, sway, ["thigh", "膝盖抬到髋的高度", "大腿和地面平行，停一秒。", "", ...T]),
    cc_l7: X(UP("抬腿"), sway, ["shin", "膝盖角度不变", "靠弯膝盖来凑高度，就是在做上一式。", "!"], grip),
    cc_l8: X([[0, "屈膝抬起 · 呼气"], [0.33, "向前伸直"], [0.56, "直腿慢放 · 吸气"]], sway, ["shin", "顶端完全伸直", "腿伸直后停一秒再放。", "", 0.42, 0.6], grip),
    cc_l9: X(UP("抬腿"), ["shin", "腿全程伸直", "大腿后侧太紧时，允许很小的弯曲。", ""], sway, grip),
    cc_b2: X(UP("把髋顶起来"), ["pelvis", "髋顶到一条线", "从肩到脚跟是直的，屁股不下坠。", "", ...T], ["hand", "手指朝脚", "手腕不舒服，就让手指朝外。", "!"], ["neck", "头跟着身体", "看向上方，不要把头往后甩。", ""]),
    cc_b3: X(UP("推起"), ["hand", "床或凳子要稳", "手高脚低。支撑物越高越容易。", "!"], glute, arch),
    cc_b4: X(UP("推起，头顶轻触地"), neck, glute, arch),
    cc_b5: X(UP("推起"), glute, arch, ["spine", "轻轻碰球", "放下时背一碰到球就推起，不要坐在球上。", "", 0.8, 1]),
    cc_b6: X(UP("推起成桥"), arch, glute, ["hand", "先热身手腕和肩", "手掌撑在头两侧、手指朝脚。肩膀太紧就先练高低桥。", "!"], ["forearm", "手臂尽量伸直", "伸直后把胸口往手的方向推。", "", ...T]),
    cc_b7: X([[0, "向后弯，手扶墙"], [0.2, "一步一步往下走"], [0.52, "到底"], [0.58, "走回来"]], ["hand", "一只手一只手走", "一只手贴稳了，再挪另一只。手心出汗或墙面滑时不要做。", "!"], ["spine2", "弯在整条背上", "让胸口和肩也打开，不要只折腰。", "!", 0.3, 0.8], bp),
    cc_b8: X([[0, "先到底"], [0.48, "一步一步往上走 · 呼气"], [0.85, "站直"]], ["pelvis", "髋往前送", "往上走靠髋向前推，重心回到脚上。", "", 0.4, 0.85], ["hand", "一只手一只手走", "一只手贴稳了，再挪另一只。", "!"], bp),
    cc_b9: X([[0, "慢慢后弯"], [0.5, "手去找地面"], [0.62, "桥"], [0.76, "起身"]], ["shin", "膝盖往前送", "膝和髋往前，重心留在脚掌上，手才能轻轻落地。", "", 0.15, 0.6], ["hand", "手先伸直再落地", "手臂保持伸直去接地面，弯着接会撞到头。请人保护，或在软垫上练。", "!", 0.45, 0.75], arch.slice(0, 4)),
    cc_b10: X([[0, "慢慢后弯 · 吸气"], [0.46, "桥"], [0.58, "髋往前推，起身 · 呼气"]], ["pelvis", "先移重心再起身", "把髋推到脚的上方，手自然就离地了。", "", 0.55, 0.85], ["hand", "手臂伸直落地", "在软垫上练，旁边不要有家具。", "!", 0.4, 0.6], bp),
    cc_h1: X(HOLD("保持 · 平稳呼吸"), ["neck", "重量放在手上", "头下垫软垫，手用力推地。脖子觉得挤就马上下来。", "!"], bp, exit),
    cc_h2: X(HOLD("保持 · 平稳呼吸"), wrist, ["head", "眼睛看前方", "看手前面一点的地面。低头会往前翻，前面可以放个枕头。", "!"], ["hand", "手指抓地", "身体往前倒时，用手指压地把自己推回来。", ""]),
    cc_h3: X(HOLD("保持 · 平稳呼吸"), push, ["spine", "不要塌腰", "肋骨收住、臀部夹紧，身体才是直的。", "!"], bp, exit),
    cc_h4: X(DN("屈肘下降"), ["forearm", "手肘约 90°", "先用较浅的幅度，能稳住再加深。", "", ...B], push, bp),
    cc_h5: X(DN("头顶轻触地"), ["head", "头轻轻碰地", "不是砸下去。头下放垫子。", "!", ...B], ["forearm", "手肘向斜前方", "不要向两侧完全打开。", "!", ...B], bp, exit),
    cc_h6: X(DN("头顶轻触地"), ["hand", "两手食指相碰", "手腕负担大，先从间隔一个手掌开始。", ""], tendon, bp),
    cc_h7: X(DN("下降"), ball, ["upperarmL", "撑地的手是主力", "球上的手只补一点力。", "", ...B], exit, bp),
    cc_h8: X(DN("下降"), exit, ["pelvis", "髋在手的正上方", "身体微微偏向支撑的一侧，重心才落在手上。", ""], tendon),
    cc_h9: X(DN("下降"), ball, ["forearmR", "搭球的手臂伸直", "只用来防止翻倒。", ""], exit),
    cc_h10: X(DN("下降"), exit, tendon, ["chest", "不必勉强", "前几式做得标准，收益已经足够。这一式的风险很高，只适合有多年基础的人。", "!"])
  };
})());
