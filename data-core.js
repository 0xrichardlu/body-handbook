/* 身体手册 · 核心数据：公理、杠杆、指标定义、检查清单
   公理 H1–H7 是整理出来的健康原理。 */
(() => {
  window.AXIOMS = [
    { id: "H1", name: "能量守恒", core: "体重变化 = 长期能量摄入 − 能量消耗。",
      detail: "身体是热力学开放系统：吃进去的能量只能变成热、做功或储存。这是必要条件，但不是充分条件：同样的热量，蛋白质的食物热效应更高、液体热量绕过饱腹信号、睡眠不足会让饥饿激素上升。",
      implies: ["减重先看长期能量差，不迷信单一食物", "优先选饱腹感高、加工度低的食物，让能量差容易维持", "别用一周的数据判断体重，看 2–4 周均值"],
      source: "热力学第一定律" },
    { id: "H2", name: "超量恢复", core: "适应 = 足够的刺激 + 足够的恢复。",
      detail: "肌肉、骨骼、心肺、神经都遵循同一规律：压力打破平衡，恢复时长得比原来更强。没刺激就不长，没恢复就累积损伤。刺激必须渐进，恢复能力随年龄下降。",
      implies: ["训练要渐进超负荷：重量、次数或难度每隔几周加一点", "睡眠和蛋白质是恢复的原料，训练日更要保", "疲劳、静息心率上升、HRV 下降 → 先恢复再加量"],
      source: "Selye 一般适应综合征" },
    { id: "H3", name: "稳态", core: "身体用负反馈把关键变量守在窄范围内，干预会被抵抗。",
      detail: "体温、血糖、血压、pH、体重都有调定点。节食时基础代谢下降，停训后肌肉流失。长期改变要靠把新状态变成新的稳态，而不是短期猛冲。慢性病往往是代偿耗尽：指标正常不等于系统没在吃力。",
      implies: ["改变要小步、持续，给身体时间重设调定点", "体检指标「临界」就要当回事，那是代偿在报警", "减重平台期是正常反馈，不是失败"],
      source: "Cannon 稳态理论" },
    { id: "H4", name: "信号", core: "激素、神经递质和营养素首先是信息，其次才是材料。",
      detail: "胰岛素既降血糖也是合成信号；皮质醇短期保护、长期伤害；光、进食、运动都在给身体发指令。同一营养素在不同信号环境下作用不同，所以「什么时候、和什么一起」也重要。",
      implies: ["慢性压力是持续的错误信号，要有关闭它的动作", "少喝含糖饮料：糖的信号比热量更伤代谢", "把运动当成发给肌肉、血管、大脑的信号，频率比单次强度更重要"],
      source: "内分泌学" },
    { id: "H5", name: "节律", core: "几乎所有生理过程都有时间结构，光是最强的同步信号。",
      detail: "视交叉上核（SCN）是主时钟，肝、肠、肌肉有外周时钟。睡眠不可替代；熬夜、深夜进食、轮班都有系统性代价。早上的光把时钟往前拨，晚上的光往后拨。",
      implies: ["固定起床时间比固定入睡时间更有效", "早上见自然光 10–30 分钟，晚上调暗屏幕和灯光", "最后一餐离睡觉至少 2–3 小时"],
      source: "昼夜节律研究（2017 诺贝尔奖）" },
    { id: "H6", name: "个体差异（N=1）", core: "表现型 = 基因 × 环境 × 历史，没有人等于平均值。",
      detail: "研究给的是群体平均效应，你身上的效果要自己测。所以这个站把「你的基线」当成第一参照：HRV、静息心率、睡眠都和自己的 30 天均值比，而不只和人群参考值比。",
      implies: ["一次只改一个变量，记录前后各 1–2 周", "用自己的基线判断异常，而不只看人群参考范围", "对「人人适用」的健康建议保持怀疑"],
      source: "" },
    { id: "H7", name: "习惯回路", core: "行为由「触发 → 行动 → 奖励」回路驱动，可以通过设计环境来重编程。",
      detail: "意志力会耗尽，回路能持续。健康结果来自每天重复的小动作，所以要把好行为做得显眼、容易、有即时反馈，把坏行为做得麻烦。",
      implies: ["新习惯挂在已有习惯后面（喝完咖啡 → 拉伸 2 分钟）", "门槛降到不可能失败：先做 2 分钟版本", "打卡本身就是奖励：记录 → 看见进度"],
      source: "Fogg 行为模型" }
  ];

  /* 杠杆 = 你能控制的输入。身体部位 = 输出（状态）。 */
  window.LEVERS = [
    { id: "sleep", name: "睡眠", icon: "☾", desc: "时长、规律、质量" },
    { id: "food", name: "饮食", icon: "◐", desc: "蛋白质、蔬菜、加工度、时间" },
    { id: "move", name: "运动", icon: "↗", desc: "步数、有氧、力量、活动度" },
    { id: "mind", name: "压力与心理", icon: "◎", desc: "压力、情绪、社交、休息" },
    { id: "env", name: "光与环境", icon: "☀", desc: "日光、紫外线、噪音、空气、屏幕" },
    { id: "subst", name: "物质", icon: "⚗", desc: "酒精、烟草、咖啡因、药物" }
  ];

  /* ---------- 指标 ----------
     t: 阈值表 [[上界, 色调, 说明]]，按顺序匹配第一个 v < 上界；色调 good / ok / warn / bad
     kind: daily（每日记录） measure（身体测量） lab（化验） */
  const S = (v, p) => p && p.sex === "f" ? v.f : v.m;
  window.METRICS = [
    // 睡眠
    { k: "sleepH", n: "睡眠时长", u: "小时", kind: "daily", lever: "sleep", step: 0.25, t: [[6, "bad", "不足"], [7, "warn", "偏少"], [9.01, "good", "充足"], [99, "warn", "偏多"]] },
    { k: "sleepQ", n: "睡眠质量", u: "/5", kind: "daily", lever: "sleep", scale: 5, t: [[2.5, "warn", "差"], [3.5, "ok", "一般"], [9, "good", "好"]] },
    { k: "bedtime", n: "入睡时间", u: "", kind: "daily", lever: "sleep", time: true },
    // 运动
    { k: "steps", n: "步数", u: "步", kind: "daily", lever: "move", t: [[4000, "bad", "久坐"], [7000, "warn", "偏少"], [1e9, "good", "达标"]] },
    { k: "zone2", n: "有氧（能说话的强度）", u: "分钟", kind: "daily", lever: "move" },
    { k: "strength", n: "力量训练", u: "分钟", kind: "daily", lever: "move" },
    { k: "mobility", n: "拉伸 / 活动度", u: "分钟", kind: "daily", lever: "move" },
    // 饮食
    { k: "protein", n: "蛋白质", u: "掌心份", kind: "daily", lever: "food", scale: 8, t: [[3, "warn", "偏少"], [4, "ok", "接近"], [99, "good", "达标"]], help: "一掌心肉 / 鱼 / 豆腐 ≈ 20–25 g 蛋白质" },
    { k: "veg", n: "蔬果", u: "拳头份", kind: "daily", lever: "food", scale: 10, t: [[3, "warn", "偏少"], [5, "ok", "接近"], [99, "good", "达标"]] },
    { k: "water", n: "饮水", u: "升", kind: "daily", lever: "food", step: 0.25, t: [[1, "warn", "偏少"], [99, "good", "够"]] },
    { k: "upf", n: "超加工食品 / 含糖饮料", u: "份", kind: "daily", lever: "food", t: [[1, "good", "无"], [2, "ok", "少量"], [99, "warn", "偏多"]] },
    { k: "lateMeal", n: "睡前 3 小时内进食", u: "", kind: "daily", lever: "food", bool: true, badIfTrue: true },
    // 物质
    { k: "alcohol", n: "酒精", u: "标准杯", kind: "daily", lever: "subst", t: [[0.5, "good", "无"], [1.01, "ok", "少量"], [2.01, "warn", "偏多"], [99, "bad", "过量"]], help: "1 标准杯 ≈ 10 g 酒精 ≈ 一罐啤酒 / 一小杯葡萄酒" },
    { k: "caffLate", n: "下午 2 点后摄入咖啡因", u: "", kind: "daily", lever: "subst", bool: true, badIfTrue: true },
    { k: "smoke", n: "吸烟 / 电子烟", u: "支", kind: "daily", lever: "subst", t: [[0.5, "good", "无"], [99, "bad", "有"]] },
    // 环境
    { k: "outdoor", n: "户外日光", u: "分钟", kind: "daily", lever: "env", t: [[20, "warn", "太少"], [60, "ok", "有"], [1e9, "good", "充足"]] },
    { k: "screenBreak", n: "用眼休息（20-20）", u: "", kind: "daily", lever: "env", bool: true },
    { k: "sunscreen", n: "防晒", u: "", kind: "daily", lever: "env", bool: true },
    // 心理
    { k: "mood", n: "情绪", u: "/5", kind: "daily", lever: "mind", scale: 5, t: [[2.5, "warn", "低"], [3.5, "ok", "平"], [9, "good", "好"]] },
    { k: "stress", n: "压力", u: "/5", kind: "daily", lever: "mind", scale: 5, lowerBetter: true, t: [[2.5, "good", "低"], [3.5, "ok", "中"], [9, "warn", "高"]] },
    { k: "energy", n: "精力", u: "/5", kind: "daily", lever: "mind", scale: 5, t: [[2.5, "warn", "低"], [3.5, "ok", "中"], [9, "good", "足"]] },
    { k: "social", n: "和人有真实交流", u: "", kind: "daily", lever: "mind", bool: true },
    // 身体信号（每日可选）
    { k: "weight", n: "体重", u: "kg", kind: "daily", lever: null, step: 0.1, trendOnly: true },
    { k: "rhr", n: "静息心率", u: "次/分", kind: "daily", lever: null, base: "up", t: [[50, "ok", "很低（运动员可正常）"], [71, "good", "好"], [86, "ok", "一般"], [101, "warn", "偏高"], [999, "bad", "过高"]] },
    { k: "hrv", n: "HRV", u: "ms", kind: "daily", lever: null, base: "down", help: "只和自己的 30 天基线比，不同设备之间不可比" },
    { k: "sbp", n: "收缩压", u: "mmHg", kind: "daily", lever: null, t: [[90, "warn", "偏低"], [120, "good", "理想"], [130, "ok", "正常高值"], [140, "warn", "升高"], [999, "bad", "高血压范围"]] },
    { k: "dbp", n: "舒张压", u: "mmHg", kind: "daily", lever: null, t: [[60, "warn", "偏低"], [80, "good", "理想"], [90, "warn", "升高"], [999, "bad", "高血压范围"]] },
    { k: "bowel", n: "大便形态（Bristol）", u: "型", kind: "daily", lever: null, scale: 7, t: [[3, "warn", "偏干（便秘倾向）"], [6, "good", "正常"], [8, "warn", "偏稀"]], help: "1–2 硬块，3–4 香肠状最理想，5 软块，6–7 糊状 / 水样" },
    { k: "pain", n: "疼痛", u: "/10", kind: "daily", lever: null, scale: 10, lowerBetter: true, t: [[3, "good", "无或轻"], [6, "warn", "中等"], [11, "bad", "重"]] },
    { k: "skinQ", n: "皮肤状态", u: "/5", kind: "daily", lever: null, scale: 5, t: [[2.5, "warn", "差"], [3.5, "ok", "一般"], [9, "good", "好"]] },
    // 身体测量
    { k: "waist", n: "腰围", u: "cm", kind: "measure", tf: (v, p) => {
        if (p && p.height) { const r = v / p.height; return r < 0.5 ? ["good", `腰高比 ${r.toFixed(2)} < 0.5`] : r < 0.6 ? ["warn", `腰高比 ${r.toFixed(2)}，中心性肥胖倾向`] : ["bad", `腰高比 ${r.toFixed(2)}`]; }
        const c = S({ m: 90, f: 85 }, p); return v < c ? ["good", `< ${c}`] : ["warn", `≥ ${c}（中国中心性肥胖切点）`];
      } },
    { k: "bodyfat", n: "体脂率", u: "%", kind: "measure", tf: (v, p) => {
        const [g, o] = S({ m: [20, 25], f: [28, 33] }, p); return v < g ? ["good", "健康范围"] : v < o ? ["ok", "略高"] : ["warn", "偏高"];
      } },
    { k: "grip", n: "握力", u: "kg", kind: "measure", tf: (v, p) => { const c = S({ m: 28, f: 18 }, p); return v < c ? ["warn", `< ${c}（亚洲肌少症切点）`] : ["good", "正常"]; } },
    { k: "vo2", n: "最大摄氧量（估算）", u: "ml/kg/min", kind: "measure", tf: (v, p) => { const c = S({ m: 35, f: 30 }, p); return v < c ? ["warn", "心肺耐力偏低"] : v < c + 10 ? ["ok", "中等"] : ["good", "好"]; } },
    // 化验
    { k: "glu", n: "空腹血糖", u: "mmol/L", kind: "lab", t: [[3.9, "warn", "偏低"], [5.6, "good", "正常"], [7.0, "warn", "空腹血糖受损"], [99, "bad", "糖尿病范围"]] },
    { k: "hba1c", n: "糖化血红蛋白 HbA1c", u: "%", kind: "lab", t: [[5.7, "good", "正常"], [6.5, "warn", "糖尿病前期"], [99, "bad", "糖尿病范围"]] },
    { k: "ldl", n: "LDL-C 低密度脂蛋白", u: "mmol/L", kind: "lab", t: [[2.6, "good", "理想"], [3.4, "ok", "合适"], [4.1, "warn", "边缘升高"], [99, "bad", "升高"]] },
    { k: "hdl", n: "HDL-C 高密度脂蛋白", u: "mmol/L", kind: "lab", t: [[1.0, "warn", "偏低"], [99, "good", "正常"]] },
    { k: "tg", n: "甘油三酯", u: "mmol/L", kind: "lab", t: [[1.7, "good", "正常"], [2.3, "warn", "边缘升高"], [99, "bad", "升高"]] },
    { k: "apob", n: "ApoB", u: "g/L", kind: "lab", t: [[0.9, "good", "理想"], [1.2, "ok", "一般"], [99, "warn", "偏高"]] },
    { k: "alt", n: "ALT 谷丙转氨酶", u: "U/L", kind: "lab", t: [[41, "good", "正常"], [81, "warn", "轻度升高"], [9999, "bad", "明显升高"]] },
    { k: "egfr", n: "eGFR 肾小球滤过率", u: "ml/min", kind: "lab", t: [[30, "bad", "明显下降"], [60, "warn", "下降"], [90, "ok", "轻度下降"], [999, "good", "正常"]] },
    { k: "ua", n: "尿酸", u: "μmol/L", kind: "lab", tf: (v, p) => { const c = S({ m: 420, f: 360 }, p); return v <= c ? ["good", "正常"] : v <= 540 ? ["warn", "高尿酸"] : ["bad", "明显升高"]; } },
    { k: "tsh", n: "TSH 促甲状腺激素", u: "mIU/L", kind: "lab", tf: v => v < 0.1 ? ["bad", "明显偏低"] : v < 0.4 ? ["warn", "偏低"] : v <= 4.5 ? ["good", "正常"] : v <= 10 ? ["warn", "偏高"] : ["bad", "明显偏高"] },
    { k: "vitd", n: "25-OH 维生素 D", u: "ng/mL", kind: "lab", t: [[12, "bad", "缺乏"], [20, "warn", "不足"], [30, "ok", "偏低"], [100, "good", "充足"], [999, "warn", "过高"]], help: "nmol/L ÷ 2.5 = ng/mL" },
    { k: "ferritin", n: "铁蛋白", u: "μg/L", kind: "lab", t: [[15, "bad", "铁缺乏"], [30, "warn", "储备偏低"], [301, "good", "正常"], [9999, "warn", "偏高"]] },
    { k: "hb", n: "血红蛋白", u: "g/L", kind: "lab", tf: (v, p) => { const c = S({ m: 130, f: 120 }, p); return v < c - 20 ? ["bad", "贫血"] : v < c ? ["warn", "偏低"] : v <= 175 ? ["good", "正常"] : ["warn", "偏高"]; } },
    { k: "crp", n: "超敏 C 反应蛋白", u: "mg/L", kind: "lab", t: [[1, "good", "低炎症"], [3, "ok", "中等"], [10, "warn", "偏高"], [999, "bad", "急性炎症"]] },
    { k: "iop", n: "眼压", u: "mmHg", kind: "lab", t: [[10, "warn", "偏低"], [21.5, "good", "正常"], [99, "warn", "偏高"]] }
  ];
  window.METRIC = Object.fromEntries(window.METRICS.map(m => [m.k, m]));
  window.toneOf = (k, v, profile) => {
    const m = window.METRIC[k]; if (!m || v == null || v === "" || isNaN(v)) return null;
    if (m.tf) { const [tone, label] = m.tf(+v, profile); return { tone, label }; }
    if (!m.t) return null;
    const hit = m.t.find(x => +v < x[0]) || m.t[m.t.length - 1];
    return { tone: hit[1], label: hit[2] };
  };

  /* ---------- 参考 ----------
     不记录也能用：每一项给一个大概的量（v），和不用测量的判断办法（cue）。数值与上面的阈值表一致 */
  window.REFS = p => {
    const a = p && p.birth ? new Date().getFullYear() - p.birth : null, h = p && p.height ? p.height / 100 : null;
    return [
      { id: "sleep", items: [
        ["睡多久", a != null && a < 18 ? "8–10 小时" : a >= 65 ? "7–8 小时" : "7–9 小时", "白天不犯困、周末不用补觉，就是够了。"],
        ["几点睡", "每天差不多就行", "起床时间前后差不超过 1 小时，比几点睡更重要。"],
        ["咖啡和茶", "下午 2 点前", "睡得浅、入睡慢的人，可以再提前。"]] },
      { id: "move", items: [
        ["走多少", "7000 步左右", "加起来走 1 小时上下，通勤、买菜、饭后散步都算。"],
        ["有氧", "每周约 150 分钟", "强度是能说话、唱不了歌。每天快走 20 多分钟就到了。"],
        ["力量", "每周 2 次以上", "每组做到只剩 1–2 次的余力。"],
        ["久坐", "一小时起来一次", "接水、上厕所、走一圈都算。"]] },
      { id: "food", items: [
        ["蛋白质", "每天 4 掌心", "肉、鱼、蛋、奶、豆制品，每餐都有一掌心左右。"],
        ["蔬菜水果", "每天 5 拳头", "每餐半盘菜，加一个水果。"],
        ["喝水", "1.5–2 升", "尿是淡黄色就够。天热、运动时多喝。"],
        ["晚饭", "睡前 3 小时吃完", "饿了就少量加餐，不用硬扛。"]] },
      { id: "env", items: [
        ["见光", "户外 1 小时左右", "上午最好，阴天也有用。分几次出门也算。"],
        ["用眼", "看 20 分钟歇一下", "看远处 20 秒，眼睛就能放松。"],
        ["防晒", "太阳晒得烫时", "影子比人短，就戴帽子、涂防晒。"]] },
      { id: "mind", items: [
        ["和人聊聊", "每天一次", "打个电话、一起吃顿饭都算，发消息不太够。"],
        ["放空", "每天 10 分钟", "不看手机，散步、发呆、慢呼吸都行。"],
        ["什么时候求助", "连续两周", "两周都情绪低落、什么都提不起劲，就去看医生。有伤害自己的念头，马上求助。"]] },
      { id: "subst", items: [
        ["酒", "不喝最好", "要喝就少喝，一天别超过一罐啤酒的量，也别天天喝。"],
        ["烟", "不抽", "少抽也有害。想戒可以去戒烟门诊，比硬扛容易。"]] },
      { id: "body", name: "碰巧测到时，对照一下", icon: "♥", items: [
        ["体重", h ? `${Math.ceil(18.5 * h * h)}–${Math.floor(23.9 * h * h)} kg` : "BMI 18.5–23.9", h ? "按你的身高算的。练得壮的人可以超出一些。" : "体重（kg）除以身高（米）两次。"],
        ["腰围", h ? `${Math.round(h * 50)} cm 以内` : "身高的一半以内", "拿根绳子量身高，对折后能绕腰一圈就合格。"],
        ["血压", "低于 120 / 80", "药店、体检时顺手量。多次高于 135 / 85 就去看医生。"],
        ["静息心率", "50–70 次 / 分", "早上没起床时数 30 秒脉搏，乘 2。"]] }
    ];
  };
  const RV = { sleepH: "7–9", sleepQ: "4 分以上", bedtime: "每天差不多", steps: "7000 以上", zone2: "每周约 150 分钟", strength: "每周 2 次以上", mobility: "每天几分钟", protein: "4 以上", veg: "5 以上", water: "1.5–2", upf: "越少越好", lateMeal: "尽量不要", alcohol: "0 最好", caffLate: "尽量不要", smoke: "0", outdoor: "60 分钟左右", screenBreak: "20 分钟一次", sunscreen: "日晒强时", mood: "4 分以上", stress: "2 分以下", energy: "4 分以上", social: "每天一次",
    rhr: "50–70", hrv: "和自己比", sbp: "90–119", dbp: "60–79", bowel: "3–5", pain: "0–2", skinQ: "4 分以上", glu: "3.9–5.5", hba1c: "5.7 以下", ldl: "2.6 以下", hdl: "1.0 以上", tg: "1.7 以下", apob: "0.9 以下", alt: "40 以下", egfr: "90 以上", tsh: "0.4–4.5", vitd: "30–100", ferritin: "30–300", crp: "1 以下", iop: "10–21" };
  const RS = { bodyfat: ["20 以下", "28 以下"], grip: ["28 以上", "18 以上"], vo2: ["45 以上", "40 以上"], ua: ["420 以下", "360 以下"], hb: ["130–175", "120–175"] };
  /* 带单位的写法：「7000 以上」→「7000 步以上」；本身是一句话的不加单位 */
  window.refTxt = (k, p) => { const r = window.refOf(k, p), u = window.METRIC[k]?.u || ""; if (!u || u[0] === "/" || !/\d/.test(r) || /每|分|BMI|最好/.test(r)) return r; return / 以[上下]/.test(r) ? r.replace(/ (以[上下])/g, ` ${u}${/[a-zA-Z]$/.test(u) ? " " : ""}$1`) : `${r} ${u}`; };
  window.refOf = (k, p) => { const h = p && p.height, i = p && p.sex === "f" ? 1 : p && p.sex === "m" ? 0 : -1; if (k === "weight") return h ? `${Math.ceil(18.5 * h * h / 1e4)}–${Math.floor(23.9 * h * h / 1e4)}` : "BMI 18.5–23.9"; if (k === "waist") return h ? `${Math.round(h / 2)} 以下` : "身高一半以下"; return RS[k] ? (i < 0 ? `男 ${RS[k][0]}，女 ${RS[k][1]}` : RS[k][i]) : RV[k] || ""; };

  /* ---------- 检查与筛查 ----------
     every(profile) → 间隔月数；when(profile) → 是否适用；以常见成人指南为准，具体以医生建议为准 */
  const age = p => p && p.birth ? new Date().getFullYear() - p.birth : null;
  const A = (p, lo, hi = 200) => { const a = age(p); return a == null ? true : a >= lo && a <= hi; };
  window.CHECKS = [
    { id: "dental", n: "口腔检查 + 洁牙", region: "mouth", every: () => 12, why: "龋齿和牙周病早期不痛，发现时往往已经要做根管或牙周治疗。" },
    { id: "eye", n: "眼科检查（视力、眼压、眼底）", region: "eyes", every: p => (age(p) ?? 30) >= 60 ? 12 : (age(p) ?? 30) >= 40 ? 24 : 36, why: "青光眼早期没有症状，靠眼压和眼底才能发现；高度近视者视网膜风险更高，建议每年查。" },
    { id: "skinSelf", n: "皮肤自检（痣的 ABCDE）", region: "skin", every: () => 3, why: "不对称、边界不清、颜色不均、直径 > 6 mm、正在变化，任何一项都要给皮肤科看。" },
    { id: "bp", n: "诊室或家庭血压（连续 7 天）", region: "heart", every: () => 12, why: "高血压多数没有症状；家庭血压比单次诊室测量更准。" },
    { id: "lipids", n: "血脂（含 LDL，最好加 ApoB、Lp(a) 一次）", region: "metabolism", every: p => (age(p) ?? 30) >= 40 ? 12 : 48, why: "动脉粥样硬化是 LDL 颗粒随时间的累积暴露，越早知道越好。Lp(a) 由基因决定，一生测一次即可。" },
    { id: "glucose", n: "空腹血糖 + HbA1c", region: "metabolism", every: p => (age(p) ?? 30) >= 35 ? 12 : 36, why: "糖尿病前期可逆，进展到糖尿病后很难回头。" },
    { id: "blood", n: "血常规 + 肝肾功能 + 尿酸 + 尿常规", region: "liver", every: () => 12, why: "一管血看贫血、肝脏、肾脏、尿酸，最便宜的全身扫描。" },
    { id: "ecg", n: "心电图", region: "heart", every: () => 24, when: p => A(p, 40), why: "筛查心律失常和心肌缺血的线索。" },
    { id: "abdUS", n: "腹部 B 超（肝、胆、胰、脾、肾）", region: "liver", every: () => 24, when: p => A(p, 30), why: "脂肪肝、胆结石、肾结石的低成本筛查。" },
    { id: "tsh", n: "甲状腺功能（TSH）+ 甲状腺超声", region: "thyroid", every: () => 36, when: p => A(p, 30), why: "甲减 / 甲亢症状容易被当成累或焦虑；结节常见，多数良性。" },
    { id: "vitd", n: "维生素 D + 铁蛋白", region: "immune", every: () => 24, why: "室内工作、高纬度、冬季维 D 普遍不足；铁蛋白低会让人疲劳，女性更常见。" },
    { id: "hearing", n: "听力测试", region: "ears", every: p => (age(p) ?? 30) >= 50 ? 36 : 120, why: "听力下降是渐进的，自己很难察觉；中年听力损失是痴呆可改变风险因素之一。" },
    { id: "colorectal", n: "结直肠癌筛查（粪便 FIT 每年，或肠镜 10 年）", region: "gut", every: () => 120, when: p => A(p, 45, 75), why: "结直肠癌从息肉发展到癌通常要 10 年，肠镜能在途中切掉息肉。" },
    { id: "cervical", n: "宫颈筛查（HPV ± TCT）", region: "repro", every: p => (age(p) ?? 30) >= 30 ? 60 : 36, when: p => p && p.sex === "f" && A(p, 21, 65), why: "宫颈癌几乎都由持续 HPV 感染引起，筛查能在癌前病变阶段发现。" },
    { id: "breast", n: "乳腺筛查（超声 / 钼靶）", region: "repro", every: () => 24, when: p => p && p.sex === "f" && A(p, 40), why: "致密型乳腺（亚洲女性常见）单靠钼靶容易漏，常配合超声。" },
    { id: "psa", n: "PSA（和医生讨论利弊后决定）", region: "repro", every: () => 24, when: p => p && p.sex === "m" && A(p, 50, 70), why: "PSA 有过度诊断问题，适合在了解利弊后做共同决策。" },
    { id: "selfExam", n: "留意乳房 / 睾丸的变化", region: "repro", every: () => 12, why: "不用定日子，知道平时是什么样就好。有新的硬块或变化，马上去看。" },
    { id: "bone", n: "骨密度（DXA）", region: "bones", every: () => 24, when: p => p && ((p.sex === "f" && A(p, 65)) || (p.sex === "m" && A(p, 70)) || p.boneRisk), why: "骨质疏松在第一次骨折前没有症状。" },
    { id: "lungCT", n: "低剂量胸部 CT", region: "lungs", every: () => 12, when: p => p && p.smoker && A(p, 50, 80), why: "长期吸烟者（≥ 20 包年）的肺癌筛查。" },
    { id: "flu", n: "流感疫苗", region: "immune", every: () => 12, why: "每年毒株不同，秋季接种。" },
    { id: "tetanus", n: "破伤风 / 百白破加强", region: "immune", every: () => 120, why: "保护会随时间减弱，成人每 10 年加强一次。" },
    { id: "hpv", n: "HPV 疫苗（一次性完成）", region: "repro", every: () => 9999, when: p => A(p, 9, 45), why: "男女都可接种，越早越好。" }
  ];
  window.ageOf = age;
})();
