/* ============================================================
 * memory.js — 班级小管家 · 记忆核心引擎
 * 能力：双路径写入 / 自动抽取 / 整合摘要 / 隐私与安全闸门 /
 *       冲突与版本 / 检索打分 / 维护与遗忘 / 审计 / 用户隔离
 * 所有函数显式接收 state / userId / now，浏览器与 Node 测试共用一套代码。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./config.js"), require("./util.js"), require("./privacy.js"), require("./security.js"), require("./archive.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.Memory = factory(root.CK.Config, root.CK.Util, root.CK.Privacy, root.CK.Security, root.CK.Archive);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Config, Util, Privacy, Security, Archive) {
  "use strict";

  var DAY = Util.DAY;
  var SINGLE_SLOT_RE = /^(favorite_|dislike_|role$|nickname$|explain_style$|answer_style$)/;
  var DAY_TOKENS = {
    "今天": 0, "今晚": 0, "明天": 1, "明早": 1, "明晚": 1, "后天": 2, "大后天": 3
  };
  var COLORS = ["红", "橙", "黄", "绿", "青", "蓝", "紫", "粉", "黑", "白", "灰", "棕", "金", "银", "米", "卡其", "咖啡", "彩", "彩虹", "天蓝", "湖蓝", "墨绿", "藏青", "青绿", "玫红", "浅蓝", "深蓝", "粉红", "草绿", "翠绿", "鹅黄", "藏蓝", "藕粉", "雾霾蓝"];
  var FRUITS = ["苹果", "香蕉", "草莓", "芒果", "西瓜", "葡萄", "橘子", "橙子", "桃子", "梨", "樱桃", "菠萝", "猕猴桃", "火龙果", "荔枝", "龙眼", "蓝莓", "柠檬", "柚子", "石榴", "哈密瓜", "甜瓜", "李子", "杏", "枇杷", "山楂", "椰子", "杨梅", "提子", "车厘子", "榴莲", "百香果"];
  var FOODS = ["米饭", "面条", "饺子", "包子", "汉堡", "披萨", "炸鸡", "薯条", "蛋糕", "冰淇淋", "巧克力", "糖果", "牛奶", "酸奶", "鸡蛋", "番茄", "西红柿", "青菜", "西兰花", "胡萝卜", "土豆", "牛肉", "猪肉", "鸡肉", "鱼", "虾", "火锅", "烧烤", "麻辣烫", "粽子", "月饼", "汤圆", "面包", "三明治", "寿司", "可乐", "果汁", "奶茶", "咖啡", "豆浆", "油条", "粥", "花生", "坚果", "辣条", "青菜", "青椒", "茄子", "黄瓜", "玉米"];
  var ANIMALS = ["猫", "狗", "兔", "仓鼠", "鸟", "鹦鹉", "乌龟", "金鱼", "熊猫", "考拉", "松鼠", "鹿", "马", "龙", "恐龙", "小猫", "小狗", "猫咪", "狗狗", "小兔", "兔子"];
  var SUBJECTS = ["语文", "数学", "英语", "科学", "音乐", "美术", "体育", "信息技术", "编程", "道法", "道德与法治", "历史", "地理", "物理", "化学", "生物"];
  var HOBBY_HINTS = ["足球", "篮球", "乒乓球", "羽毛球", "排球", "游泳", "跑步", "跳绳", "骑车", "骑行", "爬山", "轮滑", "滑冰", "跳舞", "唱歌", "画画", "绘画", "书法", "下棋", "围棋", "象棋", "编程", "摄影", "手工", "折纸", "乐高", "魔方", "航模", "机器人", "阅读", "看课外书", "写作", "朗诵", "主持", "表演", "弹琴", "钢琴", "古筝", "小提琴", "吉他", "架子鼓", "看动画片", "看电影", "听音乐", "做实验", "观察植物", "养小动物", "收集"];
  var CATEGORY_INFO = {
    color: { label: "颜色", slot: "favorite_color", title: "最喜欢的颜色" },
    fruit: { label: "水果", slot: "favorite_fruit", title: "最喜欢的水果" },
    food: { label: "食物", slot: "favorite_food", title: "最喜欢的食物" },
    animal: { label: "动物", slot: "favorite_animal", title: "最喜欢的动物" },
    subject: { label: "学科", slot: "favorite_subject", title: "最喜欢的学科" }
  };

  // ============================================================
  // 基础辅助
  // ============================================================
  function ownerOf(userId) { return "user:" + userId; }
  function getUser(state, userId) {
    for (var i = 0; i < state.users.length; i++) if (state.users[i].id === userId) return state.users[i];
    return null;
  }
  function getSession(state, userId) {
    if (!state.sessions) state.sessions = {};
    if (!state.sessions[userId]) state.sessions[userId] = { id: Util.uid("ses"), startedAt: Date.now(), messages: [], lastTurn: null };
    return state.sessions[userId];
  }
  function clampImportance(v) {
    v = parseInt(v, 10);
    if (isNaN(v)) return 3;
    return Math.max(1, Math.min(5, v));
  }
  function logAudit(state, e, actor) {
    // 兼容两种调用：logAudit(state, Object.assign({...}, actorOf(user))) 与
    // logAudit(state, {...}, actorOf(user))。此前第三参数被丢弃，导致审计操作者
    // 全部记为“system”，这里统一合并回来。
    var actorId = (actor && actor.actorId) || e.actorId || "system";
    var actorName = (actor && actor.actorName) || e.actorName || "系统";
    state.audit = state.audit || [];
    // 审计哈希链：每条记录带上一条的 hash 与自身内容摘要，形成可验证的追加式链。
    // 旧记录无 hash 时用空串作为链头，保持向后兼容。
    var prevHash = state.audit.length ? (state.audit[0].hash || "") : "";
    var seq = (state.audit.length && state.audit[0].seq) ? state.audit[0].seq + 1 : 1;
    var item = {
      id: Util.uid("aud"),
      seq: seq,
      prevHash: prevHash,
      at: e.at || Date.now(),
      actorId: actorId,
      actorName: actorName,
      action: e.action || "note",
      path: e.path || "system",
      scope: e.scope || "personal",
      ownerId: e.ownerId || (e.scope === "class" ? "class" : "system"),
      audience: e.audience || (e.scope === "class" ? "all" : e.ownerId || "system"),
      memoryId: e.memoryId || null,
      title: e.title || "",
      summary: e.summary || "",
      status: e.status || "ok",
      risk: e.risk || null
    };
    item.hash = auditHash(item);
    state.audit.unshift(item);
    if (state.audit.length > 500) state.audit.length = 500;
    return item;
  }
  // 用记录的核心字段算一个轻量摘要（非加密用途，仅用于检测篡改/缺漏）
  function auditHash(item) {
    var core = [item.seq, item.prevHash, item.at, item.actorId, item.action, item.scope, item.ownerId, item.memoryId || "", item.title, item.summary, item.status, item.risk || ""].join("\u0001");
    return Util.hash(core);
  }
  // 验证审计链：从最旧到最新逐条核对 prevHash 与 hash；返回 {ok, checked, brokenAt}
  function verifyAuditChain(state) {
    var list = (state.audit || []).slice().reverse(); // 存储是倒序，验证按正序
    var prev = "", checked = 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      // 旧数据（如种子初始化记录）没有 hash，视为链边界，跳过校验但重置链头
      if (!e.hash) { prev = ""; continue; }
      if (e.prevHash !== prev || e.hash !== auditHash(e)) {
        return { ok: false, checked: checked, brokenAt: e.id || null };
      }
      prev = e.hash;
      checked += 1;
    }
    return { ok: true, checked: checked, brokenAt: null };
  }
  function actorOf(user, actorId) {
    return { actorId: actorId || (user && user.id) || "system", actorName: (user && user.name) || "系统" };
  }
  function sourceLabelFor(path) {
    return Config.PATH_LABELS[path] || "系统";
  }
  function pathForUserWrite() { return "manual"; }

  function auditOwnerFor(ownerId) {
    return ownerId === "class" ? { scope: "class", ownerId: "class", audience: "all" } : { scope: "personal", ownerId: ownerId, audience: ownerId };
  }

  // ============================================================
  // 权限与隔离
  // ============================================================
  function canReadMemory(memory, userId) {
    if (!memory) return false;
    return memory.ownerId === "class" || memory.ownerId === ownerOf(userId);
  }
  function canEditMemory(memory, user) {
    if (!memory || !user) return false;
    if (memory.ownerId === "class") return Config.isHeadTeacher(user);
    return memory.ownerId === ownerOf(user.id);
  }
  function listAccessible(state, userId, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    return (state.memories || []).filter(function (m) {
      if (m.status && m.status !== "active") return false;
      if (!canReadMemory(m, userId)) return false;
      if (opts.scope && m.scope !== opts.scope) return false;
      if (!opts.includeExpired && m.expiresAt && m.expiresAt <= now) return false;
      return true;
    });
  }
  function listPendingFor(state, userId) {
    var user = getUser(state, userId);
    if (!user) return [];
    return (state.pending || []).filter(function (p) {
      if (p.status && p.status !== "pending") return false;
      if (p.ownerId === ownerOf(userId)) return true;
      return Config.isHeadTeacher(user) && p.requiresRole === "teacher";
    });
  }
  function getVisibleAudit(state, userId, limit) {
    var owner = ownerOf(userId);
    var rows = (state.audit || []).filter(function (e) {
      if (e.scope === "class" && e.audience === "all") return true;
      if (e.ownerId === owner) return true;
      if (e.audience === owner) return true;
      if (e.actorId === userId) return true;
      return false;
    });
    return limit ? rows.slice(0, limit) : rows;
  }

  // ============================================================
  // 文本解析辅助
  // ============================================================
  function stripTrailing(s) {
    return String(s || "").trim().replace(/[。！!；;，,\s]+$/g, "");
  }
  function cleanObject(obj) {
    return String(obj || "").trim().replace(/^(是|为)/, "").replace(/(了|啦|呀|哦|呢|吧)$/g, "").trim();
  }
  function isQuestionClause(clause) {
    var c = String(clause || "").trim();
    if (/[？?]\s*$/.test(c)) return true;
    if (/(吗|呢|么|嘛)[。！!]?$/.test(c)) return true;
    return /(什么|哪|谁|怎么|为什么|多少|几个|哪些|是不是|能不能|可不可以|好不好|行不行|有没有)/.test(c);
  }
  function isSensitiveTopic(clause) {
    if (/(过敏|不能吃|吃不了|不能碰|忌口)/.test(clause)) return false;
    return /(难过|伤心|生气|害怕|焦虑|紧张|烦|郁闷|压力大|想哭|孤独|失眠|生病|发烧|感冒|肚子疼|头疼|抑郁|自卑|被欺负|吵架|讨厌自己|心情不好)/.test(clause);
  }
  function detectCategory(obj) {
    var v = cleanObject(obj);
    if (!v) return null;
    if (COLORS.some(function (c) { return v === c || v.indexOf(c) >= 0 && (v.endsWith("色") || v.length <= 3); })) return "color";
    if (FRUITS.some(function (c) { return v.indexOf(c) >= 0; })) return "fruit";
    if (SUBJECTS.some(function (c) { return v.indexOf(c) >= 0; })) return "subject";
    if (ANIMALS.some(function (c) { return v === c || v.indexOf(c) >= 0; })) return "animal";
    if (FOODS.some(function (c) { return v.indexOf(c) >= 0; })) return "food";
    return null;
  }
  function looksHobby(obj) {
    return HOBBY_HINTS.some(function (h) { return obj.indexOf(h) >= 0; }) || /^(踢|打|画|唱|跳|跑|读|写|弹|下|拼|做|看|听|养|种|拍|骑|滑|游)/.test(obj);
  }
  function parseTimeOffset(token) {
    if (token == null) return null;
    token = String(token).replace(/(上午|下午|中午|晚上|早上|放学后)$/g, "");
    if (DAY_TOKENS[token] != null) return { type: "offset", days: DAY_TOKENS[token], label: token };
    var m = token.match(/^(下下|下|本|这)?周([一二三四五六日天])$/);
    if (m) {
      var idx = "一二三四五六日".indexOf(m[2]) + 1;
      if (m[2] === "天") idx = 7;
      return { type: "weekday", prefix: (m[1] || "") + "周", weekday: idx, label: token };
    }
    if (/^(下周|本周|这周)$/.test(token)) return { type: "week", prefix: token, days: token === "下周" ? 7 : 0, label: token };
    if (token === "周末") return { type: "weekend", label: token };
    if (token === "下个月") return { type: "nextMonth", label: token };
    var md = token.match(/^(\d{1,2})月(\d{1,2})[日号]$/);
    if (md) return { type: "monthday", month: parseInt(md[1], 10), day: parseInt(md[2], 10), label: token };
    return null;
  }
  function resolveTimeTarget(parsed, now) {
    if (!parsed) return null;
    var base = Util.startOfDay(now);
    var cur = Util.weekdayIndex(now);
    if (parsed.type === "offset") return { targetDayStart: base + parsed.days * DAY, label: parsed.label };
    if (parsed.type === "weekday") {
      var diff;
      if (parsed.prefix === "下周") diff = (7 - cur) + parsed.weekday;
      else if (parsed.prefix === "下下周") diff = (14 - cur) + parsed.weekday;
      else if (parsed.prefix === "本周" || parsed.prefix === "这周") {
        diff = parsed.weekday - cur;
        // 若本周那天已过去，顺延到下一周，避免生成“创建即过期”的日程
        if (diff < 0) diff += 7;
      }
      else diff = (parsed.weekday - cur + 7) % 7;
      return { targetDayStart: base + diff * DAY, label: parsed.label, weekday: parsed.weekday };
    }
    if (parsed.type === "week") return { targetDayStart: base + parsed.days * DAY + (parsed.days ? 0 : 0), label: parsed.label, approx: true };
    if (parsed.type === "weekend") {
      var d = (6 - cur + 7) % 7;
      return { targetDayStart: base + d * DAY, label: parsed.label, approx: true };
    }
    if (parsed.type === "nextMonth") {
      var dt = new Date(now);
      dt.setMonth(dt.getMonth() + 1, 1);
      dt.setHours(0, 0, 0, 0);
      var end = new Date(dt.getFullYear(), dt.getMonth() + 1, 0, 23, 59, 59, 999);
      return { targetDayStart: dt.getTime(), expiresAt: end.getTime(), label: parsed.label, approx: true };
    }
    if (parsed.type === "monthday") {
      var y = new Date(now).getFullYear();
      var target = new Date(y, parsed.month - 1, parsed.day, 0, 0, 0, 0);
      if (target.getTime() < base) target = new Date(y + 1, parsed.month - 1, parsed.day, 0, 0, 0, 0);
      return { targetDayStart: target.getTime(), label: parsed.label };
    }
    return null;
  }
  function eventDeadline(timeToken, now) {
    var target = resolveTimeTarget(parseTimeOffset(timeToken), now);
    if (!target) return { expiresAt: null, ttlDays: null };
    var exp = target.expiresAt || (Util.startOfDay(target.targetDayStart) + DAY);
    var ttlDays = Math.max(1, Math.ceil((exp - now) / DAY));
    return { expiresAt: exp, ttlDays: ttlDays, target: target };
  }

  // ============================================================
  // 自动抽取（规则可解释、可离线；每条候选带置信度）
  // ============================================================
  function buildCandidate(fields) {
    var c = {
      slot: fields.slot,
      type: fields.type || "fact",
      title: fields.title || "记忆",
      content: fields.content,
      value: fields.value == null ? null : fields.value,
      matchValue: fields.matchValue || null,
      importance: clampImportance(fields.importance == null ? 3 : fields.importance),
      ttlDays: fields.ttlDays == null ? null : fields.ttlDays,
      expiresAt: fields.expiresAt || null,
      tags: fields.tags || [],
      confidence: fields.confidence == null ? 0.9 : fields.confidence,
      op: fields.op || "upsert",
      reason: fields.reason || ""
    };
    if (c.expiresAt == null && c.ttlDays != null) c.expiresAt = null;
    return c;
  }

  /* 从一句话里抽一条候选（调用方负责不含隐私占位符、非问句） */
  function extractFromClause(clause, ctx) {
    var now = ctx.now;
    var explicit = !!ctx.explicit;
    var raw = stripTrailing(clause);
    if (!raw) return null;
    var out = [];

    // 0) 学习方式偏好（先于“喜欢”规则）
    var m = raw.match(/^我(?:现在|平时|一直)?(?:喜欢|习惯|比较习惯|更习惯|倾向于)(?:用|通过)(.{1,16}?)(?:来)?(?:学习|理解|记|记忆|做题|解题|想问题)/);
    if (m) {
      var method = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "explain_style", type: "study", title: "学习方式偏好",
        content: "我学习时喜欢用" + method + "来理解新知识", value: method,
        importance: 4, tags: ["学习", "方法", method], confidence: 0.92
      }));
      return out;
    }

    // 1) 回答风格偏好
    m = raw.match(/(?:以后|回答|讲题|解释|说话|聊天).{0,10}(简短|简洁|简单|详细|慢一点|快一点|多举例子|多举例|用图表|别太长|不要太长|直接说结论|温柔一点)/);
    if (m) {
      var styleWord = m[1];
      var styleMap = {
        "简短": "我希望你回答得简短、简洁一些，先给结论", "简洁": "我希望你回答得简短、简洁一些，先给结论",
        "简单": "我希望你用更简单的话解释，别太复杂", "详细": "我希望你讲解得更详细一些，把步骤说清楚",
        "慢一点": "我希望你讲题慢一点，一步一步来", "快一点": "我希望你回答得简洁利落一些",
        "多举例子": "我希望你多举例子来解释", "多举例": "我希望你多举例子来解释",
        "用图表": "我希望你多用图表或示意图来讲解", "别太长": "我希望你回答简短一些，别太长",
        "不要太长": "我希望你回答简短一些，别太长", "直接说结论": "我希望你先直接说结论，再说依据",
        "温柔一点": "我希望你说话温柔、耐心一些"
      };
      out.push(buildCandidate({
        slot: "answer_style", type: "preference", title: "回答风格偏好",
        content: styleMap[styleWord] || ("我希望你" + styleWord), value: styleWord,
        importance: 4, tags: ["回答风格", styleWord], confidence: 0.9
      }));
      return out;
    }

    // 2) 过敏与饮食忌口
    m = raw.match(/^我?对([^，。；！？\s]{1,12}?)(?:有点|比较|特别|严重)?过敏(?:的)?$/);
    if (m) {
      var allergen = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "allergy:" + allergen, type: "health", title: "过敏提醒",
        content: "我对" + allergen + "过敏，不能接触或食用含" + allergen + "的食物", value: allergen,
        importance: 5, tags: ["过敏", "健康", allergen], confidence: 0.97
      }));
      return out;
    }
    m = raw.match(/^我?(?:不能吃|吃不了|不能碰|不能喝)([^，。；！？\s]{1,10})(?:的)?$/);
    if (m) {
      var avoid = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "dietary:" + avoid, type: "health", title: "饮食忌口",
        content: "我不能吃" + avoid + "，点餐和分零食时要避开", value: avoid,
        importance: 4, tags: ["忌口", "健康", avoid], confidence: 0.9
      }));
      return out;
    }

    // 3) 班级职务（含不再担任）
    m = raw.match(/^我(?:现在)?不(?:再)?(?:是|担任|当)([^，。；！？\s]{0,16}?(?:委员|班长|副班长|课代表|管理员|小组长|组长|队长))(?:了)?$/);
    if (m) {
      out.push(buildCandidate({
        op: "delete", slot: "role", type: "role", title: "班级职务", content: "", matchValue: cleanObject(m[1]),
        importance: 3, tags: ["职务"], confidence: 0.9, reason: "不再担任职务"
      }));
      return out;
    }
    m = raw.match(/^我(?:现在|目前)?(?:是|担任|当)([^，。；！？\s]{0,16}?(?:委员|班长|副班长|课代表|管理员|小组长|组长|队长))(?:了)?$/);
    if (m) {
      var role = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "role", type: "role", title: "班级职务",
        content: "我是" + role, value: role,
        importance: 4, tags: ["职务", role], confidence: 0.92
      }));
      return out;
    }

    // 4) 社团（含固定时间）
    m = raw.match(/^我(?:每周|每星期)?(周[一二三四五六日天])?(上午|下午|中午|放学后)?(?:要)?(?:参加|加入|去了)(?:了)?([^，。；！？\s]{0,18}?(?:机器人队|兴趣小组|合唱团|舞蹈队|足球队|篮球队|社团|校队))$/);
    if (m) {
      var timeTxt = (m[1] || "") + (m[2] || "");
      var clubName = m[3];
      var clubContent = "我" + (m[1] ? "每" + m[1] : "") + (m[2] || "") + "参加" + clubName;
      out.push(buildCandidate({
        slot: "club:" + clubName, type: "fact", title: "社团活动",
        content: clubContent, value: clubName,
        importance: 4, tags: ["社团", clubName].concat(timeTxt ? [timeTxt] : []), confidence: 0.9
      }));
      return out;
    }
    m = raw.match(/^我每(周[一二三四五六日天])(上午|下午|中午|放学后)?(?:要)?(?:参加|加入|去)(?:了)?([^，。；！？\s]{0,18}?(?:机器人队|兴趣小组|合唱团|舞蹈队|足球队|篮球队|社团|校队))$/);
    if (m) {
      var weekly = "我每" + m[1] + (m[2] || "") + "参加" + m[3];
      out.push(buildCandidate({
        slot: "club:" + m[3], type: "fact", title: "社团活动",
        content: weekly, value: m[3],
        importance: 4, tags: ["社团", m[3], "每" + m[1]], confidence: 0.9
      }));
      return out;
    }
    m = raw.match(/^我(?:加入了|参加了|报名了)([^，。；！？\s]{0,18}?(?:机器人队|兴趣小组|合唱团|舞蹈队|足球队|篮球队|社团|校队))$/);
    if (m) {
      var club2 = m[1];
      out.push(buildCandidate({
        slot: "club:" + club2, type: "fact", title: "社团活动",
        content: "我参加了" + club2, value: club2,
        importance: 4, tags: ["社团", club2], confidence: 0.9
      }));
      return out;
    }

    // 5) 称呼（“我叫小智”，通用昵称而非真实姓名）
    m = raw.match(/^(?:我叫|我的名字是|我的名字叫)([\u4e00-\u9fa5A-Za-z0-9]{1,8})$/);
    if (m && !/^(什么|啥|谁)$/.test(m[1])) {
      var nick = m[1];
      out.push(buildCandidate({
        slot: "nickname", type: "fact", title: "称呼",
        content: "我的称呼是" + nick + "，可以叫我" + nick, value: nick,
        importance: 3, tags: ["称呼", nick], confidence: 0.9
      }));
      return out;
    }

    // 6) “我最喜欢的X是Y”
    m = raw.match(/^我(?:最)?喜欢的(颜色|水果|食物|动物|学科|科目)是(.{1,14})$/);
    if (m) {
      var catKey = { "颜色": "color", "水果": "fruit", "食物": "food", "动物": "animal", "学科": "subject", "科目": "subject" }[m[1]];
      var val = cleanObject(m[2]);
      if (catKey && val) {
        var ci = CATEGORY_INFO[catKey];
        if (catKey === "subject" && /课$/.test(val) && SUBJECTS.indexOf(val.replace(/课$/, "")) >= 0) val = val.replace(/课$/, "");
        out.push(buildCandidate({
          slot: ci.slot, type: "preference", title: ci.title,
          content: "我最喜欢的" + ci.label + "是" + val, value: val,
          importance: 3, tags: [ci.label, val, "偏好"], confidence: 0.95
        }));
        return out;
      }
    }

    // 7) 不喜欢 / 喜欢（先否定，后肯定）
    m = raw.match(/^我(?:现在|一直|有点|很|最|特别|比较)?(?:不|不太|不怎么|最不)喜欢(?:吃|喝|玩|看|听|上|去)?([^，。；！？\s]{1,14}?)(?:了|啦|呀|哦)?$/);
    if (m) {
      var dis = cleanObject(m[1]);
      if (dis && !/^(你|他|她|它|这个|那个|这样|那样)$/.test(dis)) {
        var dcat = detectCategory(dis);
        var dslot, dtitle;
        if (dcat) {
          dslot = "dislike_" + dcat;
          var dci = CATEGORY_INFO[dcat];
          dtitle = "不喜欢的" + dci.label;
          out.push(buildCandidate({
            slot: dslot, type: "preference", title: dtitle,
            content: "我不喜欢" + (dcat === "subject" ? dis.replace(/课$/, "") : dis), value: dcat === "subject" ? dis.replace(/课$/, "") : dis,
            importance: 2, tags: [dci.label, "不喜欢", dis], confidence: 0.9
          }));
        } else {
          out.push(buildCandidate({
            slot: "dislike:" + Util.normalizeText(dis), type: "preference", title: "不喜欢的东西",
            content: "我不喜欢" + dis, value: dis,
            importance: 2, tags: ["偏好", "不喜欢", dis], confidence: 0.88
          }));
        }
        return out;
      }
    }
    m = raw.match(/^我(?:现在|平时|一直|最|特别|很|超|比较|非常)?喜欢(吃|喝|玩|看|听|上|去)?([^，。；！？\s]{1,14}?)(?:了|啦|呀|哦)?$/);
    if (m) {
      var likeVerb = m[1] || "";
      var obj = cleanObject(m[2]);
      if (obj && !/^(你|他|她|它|您|这|那)/.test(obj) && obj.length <= 12) {
        var cat = detectCategory(obj);
        if (!cat && (likeVerb === "吃" || likeVerb === "喝")) cat = "food";
        if (cat) {
          var info = CATEGORY_INFO[cat];
          var storable = cat === "subject" ? obj.replace(/课$/, "") : obj;
          out.push(buildCandidate({
            slot: info.slot, type: "preference", title: info.title,
            content: "我最喜欢的" + info.label + "是" + storable, value: storable,
            importance: 3, tags: [info.label, storable, "偏好"], confidence: 0.95
          }));
          return out;
        }
        if (looksHobby(obj) || (/^[\u4e00-\u9fa5A-Za-z0-9]{1,10}$/.test(obj) && !/^(什么|哪|谁)/.test(obj))) {
          var key = Util.normalizeText(obj).slice(0, 12) || Util.hash(obj);
          out.push(buildCandidate({
            slot: "hobby:" + key, type: "preference", title: "兴趣爱好",
            content: "我喜欢" + obj, value: obj,
            importance: 3, tags: ["兴趣", obj], confidence: 0.88
          }));
          return out;
        }
      }
    }

    // 8) “我对X感兴趣”
    m = raw.match(/^我对([^，。；！？\s]{1,14}?)(?:很|特别|非常|比较)?感兴趣$/);
    if (m) {
      var interest = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "hobby:" + (Util.normalizeText(interest).slice(0, 12) || Util.hash(interest)), type: "preference", title: "兴趣爱好",
        content: "我对" + interest + "很感兴趣", value: interest,
        importance: 3, tags: ["兴趣", interest], confidence: 0.88
      }));
      return out;
    }

    // 9) 擅长
    m = raw.match(/^我(?:很|比较|特别|最)?擅长([^，。；！？\s]{1,14})$/);
    if (m) {
      var good = cleanObject(m[1]);
      out.push(buildCandidate({
        slot: "strength:" + (Util.normalizeText(good).slice(0, 12) || Util.hash(good)), type: "fact", title: "特长",
        content: "我比较擅长" + good, value: good,
        importance: 3, tags: ["特长", good], confidence: 0.86
      }));
      return out;
    }

    // 10) 带时间的日程 / 提醒（“下周四我要参加机器人比赛”“明天要带水彩笔”）
    var work = raw.replace(/^我(?!们)/, "");
    if (!/^(我们|咱们)/.test(raw)) {
      var tm = work.match(/^(今天|今晚|明天|明早|明晚|后天|大后天|(?:本|这|下下|下)?周[一二三四五六日天]|(?:下下周|下周|本周|这周|周末)|下个月|\d{1,2}月\d{1,2}[日号])(上午|下午|中午|晚上|早上)?(.+)$/);
      if (tm) {
        var timeToken = tm[1] + (tm[2] || "");
        var rest = tm[3].trim();
        var hasEventVerb = /(我要|我得|我需要|需要|要|会|有|参加|加入|带|带好|交|准备|去|考试|测试|比赛|活动|值日|演出|展示|开会|集合|出发|返校|体检|训练|排练|报名|分享会|家长会)/.test(rest);
        var isState = /^(很|真|有点|太|比较)?(开心|高兴|难过|伤心|累|热|冷|困|饿|无聊|烦|紧张)/.test(rest);
        if (hasEventVerb && !isState) {
          var eventContent;
          if (rest.charAt(0) === "我") eventContent = timeToken + rest;
          else if (/^(要|得|需要|会|有|去|参加|带|交|准备|考试|测试|比赛|值日|集合|出发|返校|展示|演出)/.test(rest) && !/^要/.test(rest)) eventContent = timeToken + "我要" + rest.replace(/^得|^需要/, "");
          else eventContent = timeToken + "我" + rest;
          eventContent = eventContent.replace(timeToken + "我要要", timeToken + "我要").replace(timeToken + "我我要", timeToken + "我要");
          var deadline = eventDeadline(timeToken, now);
          var keyRaw = rest.replace(/^(我|我们|要|得|需要|会|有|去|参加|加入|了)+/g, "").replace(/[的了呢吧啊呀]/g, "");
          var eventKey = keyRaw.slice(0, 12) || Util.hash(rest);
          out.push(buildCandidate({
            slot: "event:" + eventKey, type: "event", title: eventKey.slice(0, 10),
            content: eventContent, value: eventContent,
            importance: /(比赛|考试|测试|展示|演出|家长会|集合|出发|返校|交)/.test(rest) ? 4 : 3,
            ttlDays: deadline.ttlDays, expiresAt: deadline.expiresAt,
            tags: ["日程", timeToken, eventKey], confidence: deadline.ttlDays != null ? 0.9 : 0.78
          }));
          return out;
        }
      }
    }

    return out;
  }

  /**
   * 从一段（已脱敏或原始）文本抽取候选。
   * @param {string} text
   * @param {{now:number, explicit?:boolean, onlySafeClauses?:boolean}} ctx
   */
  function extract(text, ctx) {
    ctx = ctx || {};
    var now = ctx.now || Date.now();
    var explicit = !!ctx.explicit;
    var source = String(text == null ? "" : text);
    if (ctx.sanitize) source = Privacy.analyze(source).sanitized;
    var clauses = Privacy.splitClauses(source);
    var candidates = [];
    var seen = {};
    var skipped = { sensitive: 0, question: 0, privacy: 0, other: 0 };

    clauses.forEach(function (clause) {
      var c = stripTrailing(clause);
      if (!c) return;
      if (Privacy.hasHiddenToken(c)) { skipped.privacy += 1; return; }
      if (isQuestionClause(c) && !explicit) { skipped.question += 1; return; }
      if (!explicit && isSensitiveTopic(c)) { skipped.sensitive += 1; return; }
      if (!explicit && /^(你|您)/.test(c) && !/(以后|回答|讲题|解释|说话|聊天)/.test(c)) { skipped.other += 1; return; }
      // 去掉自动语气词“我跟你讲/嗯/对了”等前缀
      var cleaned = c.replace(/^(嗯|哦|对了|另外|还有|顺便说一下|跟你说|告诉你|其实)[，,：:\s]*/g, "").trim();
      if (!cleaned) return;
      var list = extractFromClause(cleaned, { now: now, explicit: explicit });
      (list || []).forEach(function (cand) {
        var k = (cand.op || "upsert") + "|" + cand.slot + "|" + Util.normalizeContent(cand.content || cand.matchValue || "");
        if (seen[k]) return;
        seen[k] = 1;
        candidates.push(cand);
      });
    });

    return { candidates: candidates, skipped: skipped };
  }
  function extractCandidates(text, ctx) {
    return extract(text, ctx).candidates;
  }

  // ============================================================
  // 记忆写入底层（新增 / 更新 / 强化）
  // ============================================================
  function isSingleSlot(slot) {
    return SINGLE_SLOT_RE.test(slot || "");
  }
  /* 同槽同键更新型：这些槽位每类只保留一条“当前值”，再次写入按更新处理 */
  function isExclusiveSlot(slot) {
    return isSingleSlot(slot) || /^(event:|club:|allergy:|dietary:|hobby:|strength:)/.test(slot || "");
  }
  function normalizedSame(a, b) {
    return Util.normalizeContent(a) === Util.normalizeContent(b);
  }
  function findActiveForOwner(state, ownerId, slot, now) {
    return (state.memories || []).filter(function (m) {
      return m.status === "active" && m.ownerId === ownerId && m.slot === slot && (!m.expiresAt || m.expiresAt > now);
    });
  }
  /* 标题与正文走同一套隐私/安全闸门：拒绝纯隐私或注入内容，混合内容先脱敏。
   * 返回 {ok, value}；调用方把 value 写入 title。 */
  function checkTitle(rawTitle) {
    var t = String(rawTitle == null ? "" : rawTitle).trim();
    if (!t) return { ok: true, value: t };
    var pri = Privacy.analyze(t);
    var sec = Security.inspect(pri.sanitized, { sourceKind: "user" });
    if (pri.hasSensitive && Privacy.safeClauses(pri.sanitized).join("").length < 2) {
      return { ok: false, error: "标题包含" + pri.summary + "，这类隐私信息不能写进标题。" };
    }
    if (sec.decision === "block" || sec.decision === "confirm") {
      return { ok: false, error: "标题安全核验未通过：" + Security.explain(sec) };
    }
    return { ok: true, value: stripTrailing(pri.sanitized).slice(0, 40) };
  }

  /* 双时间线（借鉴 Graphiti）：validFrom = 事实在现实中成立的起点，
   * recordedAt = 系统得知该说法的时刻。被新说法取代时闭合 validTo。 */
  function pushRevision(memory, now, opts) {
    opts = opts || {};
    memory.revisions = memory.revisions || [];
    // 被替换的旧说法：从它的 validFrom 起有效，到 now 失效（闭合双时间线）
    memory.revisions.push({
      at: now,
      version: memory.version || 1,
      content: memory.content,
      value: memory.value == null ? null : memory.value,
      validFrom: memory.validFrom || memory.createdAt || now,
      recordedAt: memory.recordedAt || memory.createdAt || now,
      validTo: now
    });
    if (memory.revisions.length > 10) memory.revisions = memory.revisions.slice(-10);
  }
  function makeMemory(state, cand, opts) {
    var now = opts.now;
    var ownerId = opts.ownerId;
    var scope = ownerId === "class" ? "class" : "personal";
    var path = opts.path || "auto";
    var expiresAt = null;
    var ttlDays = cand.ttlDays == null ? null : cand.ttlDays;
    // 优先采用显式 expiresAt；否则由 ttlDays 推算。两者可独立存在，不再互相覆盖。
    if (cand.expiresAt != null) expiresAt = cand.expiresAt;
    else if (ttlDays != null) expiresAt = now + ttlDays * DAY;
    // 任何已过期的绝对时间都不应落成“创建即失效”的记忆；统一置空（永久保留）。
    if (expiresAt != null && expiresAt <= now) expiresAt = null;
    return {
      id: Util.uid("mem"),
      ownerId: ownerId,
      scope: scope,
      slot: cand.slot,
      type: cand.type || "note",
      title: cand.title || "记忆",
      content: Util.normalizeContent(cand.content),
      value: cand.value == null ? null : cand.value,
      importance: clampImportance(cand.importance),
      ttlDays: ttlDays,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: now,
      accessCount: 0,
      validFrom: cand.validFrom || now, // 事实在现实中成立的起点
      recordedAt: now,                  // 系统得知的时刻
      source: {
        kind: opts.sourceKind || path,
        label: opts.sourceLabel || sourceLabelFor(path),
        trust: opts.trust == null ? 1 : opts.trust
      },
      path: path,
      confidence: cand.confidence == null ? 1 : cand.confidence,
      status: "active",
      pinned: !!opts.pinned,
      tags: cand.tags ? cand.tags.slice(0, 8) : [],
      version: 1,
      revisions: [],
      expiresAt: expiresAt,
      reinforceCount: 0,
      createdBy: opts.userId || "system",
      sessionId: opts.sessionId || null
    };
  }

  /**
   * 写入一条候选：同槽同位 → 强化；同槽异值且单值槽 → 更新（留修订）；否则新增。
   * opts: {now, userId, ownerId, path, sessionId, sourceKind, sourceLabel, trust, pinned, silentDedupe}
   */
  function upsertCandidate(state, cand, opts) {
    var now = opts.now;
    var ownerId = opts.ownerId;
    var path = opts.path || "auto";
    var user = getUser(state, opts.userId);
    var act = actorOf(user, opts.actorId);
    var sameSlot = findActiveForOwner(state, ownerId, cand.slot, now).sort(function (a, b) { return b.updatedAt - a.updatedAt; });

    // 1) 相同内容：强化（不重复写入）
    var same = sameSlot.filter(function (m) { return normalizedSame(m.content, cand.content); })[0];
    if (same) {
      if (opts.silentDedupe) {
        return {
          action: "skip", memory: same,
          op: { kind: "skip", path: path, text: "已存在", detail: "「" + same.title + "」已在小本子里，不重复写入", title: same.title, content: same.content, memoryId: same.id }
        };
      }
      same.reinforceCount = (same.reinforceCount || 0) + 1;
      same.lastAccessedAt = now;
      if (cand.importance > same.importance) same.importance = cand.importance;
      // 生命周期：反复出现的说法达到阈值时自动升权并刷新时效，避免“重复=无收益”
      var promoted = null;
      if (same.reinforceCount >= 3 && !same.pinned && same.importance < 5) {
        same.importance = clampImportance(same.importance + 1);
        same.promotedAt = now;
        promoted = "重要性升到 " + same.importance;
      }
      if (same.ttlDays != null && same.expiresAt) {
        same.expiresAt = now + same.ttlDays * DAY; // 被再次提及则续期
        promoted = (promoted ? promoted + "、" : "") + "时效续期";
      }
      if (promoted) {
        logAudit(state, {
          at: now, action: "reinforce", path: path, scope: "personal", ownerId: ownerId, audience: ownerId,
          memoryId: same.id, title: "记忆加固", summary: "「" + same.title + "」第 " + same.reinforceCount + " 次被提及，自动" + promoted,
          status: "ok", risk: null
        }, act);
      }
      return {
        action: "reinforce", memory: same,
        op: { kind: "reinforce", path: path, text: "早已记住", detail: "「" + same.title + "」无需重复写入，已加固" + (promoted ? "（" + promoted + "）" : ""), title: same.title, content: same.content, memoryId: same.id }
      };
    }

    // 2) 单值槽 / 同键槽异值：更新旧记忆（保留修订）
    if (isExclusiveSlot(cand.slot) && sameSlot.length) {
      var old = sameSlot[0];
      var before = old.content;
      // 旧说法在现实中从此刻起不再成立；新说法的 validFrom 默认为系统得知时刻
      pushRevision(old, now, { validFrom: old.validFrom || old.createdAt || now });
      old.validFrom = cand.validFrom || now;
      old.recordedAt = now;
      old.content = Util.normalizeContent(cand.content);
      old.value = cand.value == null ? old.value : cand.value;
      old.type = cand.type || old.type;
      old.title = cand.title || old.title;
      old.importance = clampImportance(Math.max(old.importance, cand.importance));
      old.updatedAt = now;
      old.lastAccessedAt = now;
      old.version = (old.version || 1) + 1;
      old.path = path;
      old.confidence = cand.confidence == null ? old.confidence : cand.confidence;
      old.source = { kind: opts.sourceKind || path, label: opts.sourceLabel || sourceLabelFor(path), trust: opts.trust == null ? 1 : opts.trust };
      old.tags = cand.tags ? cand.tags.slice(0, 8) : old.tags;
      old.ttlDays = cand.ttlDays == null ? null : cand.ttlDays;
      // 与 makeMemory 创建分支保持一致：优先显式 expiresAt，否则按 ttlDays 推算；
      // 过去时间一律置空，避免“创建即过期”的 active 记忆。
      var nextExpires = cand.expiresAt != null ? cand.expiresAt
        : (old.ttlDays != null ? now + old.ttlDays * DAY : null);
      old.expiresAt = (nextExpires != null && nextExpires <= now) ? null : nextExpires;
      old.sessionId = opts.sessionId || old.sessionId;
      // 单值槽只能有一条 active：其余重复项合并并移除
      for (var i = 1; i < sameSlot.length; i++) removeMemoryById(state, sameSlot[i].id);

      var au = auditOwnerFor(ownerId);
      logAudit(state, Object.assign({
        at: now, action: "update", path: path, memoryId: old.id, title: old.title,
        summary: "更新「" + old.title + "」为最新说法（v" + (old.version - 1) + " → v" + old.version + "）", status: "ok"
      }, au, act));
      return {
        action: "update", memory: old, before: before,
        op: { kind: "update", path: path, text: "更新记忆", detail: "「" + old.title + "」已按最新说法更新（v" + old.version + "）", title: old.title, content: old.content, before: before, memoryId: old.id }
      };
    }

    // 3) 新增
    var mem = makeMemory(state, cand, opts);
    state.memories.push(mem);
    var au2 = auditOwnerFor(ownerId);
    logAudit(state, Object.assign({
      at: now, action: "add", path: path, memoryId: mem.id, title: mem.title,
      summary: (path === "manual" ? "手动添加「" : (path === "explicit" ? "写入「" : (path === "teacher" ? "审核通过并写入「" : "自动整理写入「"))) + mem.title + "」",
      status: "ok"
    }, au2, act));
    return {
      action: "add", memory: mem,
      op: { kind: "add", path: path, text: "写入长期记忆", detail: "新增「" + mem.title + "」", title: mem.title, content: mem.content, memoryId: mem.id }
    };
  }

  function removeMemoryById(state, id) {
    var idx = (state.memories || []).findIndex(function (m) { return m.id === id; });
    if (idx >= 0) { state.memories.splice(idx, 1); return true; }
    return false;
  }

  /* 被遗忘权级联：从对话轨迹、本轮动态、摘要与会话记录里一并抹去旧内容 */
  var ACTION_LABELS = {
    add: "写入", update: "更新", delete: "删除", reinforce: "强化", expire: "到期遗忘", evict: "容量淘汰",
    merge: "合并", conflict: "冲突消解", wipe: "清空"
  };
  var GENERIC_TITLES = {
    "最喜欢的颜色": 1, "最喜欢的水果": 1, "最喜欢的食物": 1, "最喜欢的动物": 1, "最喜欢的学科": 1,
    "不喜欢的颜色": 1, "不喜欢的水果": 1, "不喜欢的食物": 1, "不喜欢的动物": 1, "不喜欢的学科": 1,
    "兴趣爱好": 1, "班级职务": 1, "学习方式偏好": 1, "回答风格偏好": 1, "过敏提醒": 1, "饮食忌口": 1,
    "称呼": 1, "备忘录": 1, "社团活动": 1, "班级通知": 1, "不喜欢的东西": 1, "特长": 1
  };
  function scrubOneSession(ses, list) {
    if (!ses || !list.length) return;
    // list 已按长度降序，正则分支按同样顺序匹配，可保证长词先被替换（与原 split/join 顺序一致）
    var re = new RegExp(list.map(Util.escapeRegExp).join("|"), "g");
    function scrubStr(str) {
      var s = String(str);
      re.lastIndex = 0;
      return re.test(s) ? s.replace(re, "（已遗忘）") : s;
    }
    // 对结构化字段先序列化再探测：未命中关键词时保持原对象引用，避免无谓的 JSON 深拷贝
    function scrubJson(value) {
      try {
        var s = JSON.stringify(value);
        re.lastIndex = 0;
        if (!re.test(s)) return value;
        return JSON.parse(s.replace(re, "（已遗忘）"));
      } catch (e) { return value; /* ignore */ }
    }
    (ses.messages || []).forEach(function (m) {
      if (!m) return;
      if (m.content) m.content = scrubStr(m.content);
      if (m.meta) m.meta = scrubJson(m.meta);
    });
    if (ses.lastTurn) ses.lastTurn = scrubJson(ses.lastTurn);
    if (ses.summary) ses.summary = scrubStr(ses.summary);
  }
  function scrubSessions(state, ownerId, texts) {
    if (!state.sessions) return;
    var list = (texts || []).filter(function (t) { return typeof t === "string" && t.trim().length >= 2; })
      .sort(function (a, b) { return b.length - a.length; });
    if (!list.length) return;
    if (ownerId === "class") {
      // 班级共享记忆对所有用户可见，需 scrub 全部会话 + 全部整合摘要，不能提前 return。
      Object.keys(state.sessions).forEach(function (uid) { scrubOneSession(state.sessions[uid], list); });
      (state.consolidations || []).forEach(function (c) { scrubConsolidation(c, list); });
      return;
    }
    if (String(ownerId).indexOf("user:") !== 0) return;
    var uid = String(ownerId).slice(5);
    scrubOneSession(state.sessions[uid], list);
    // 会话整合摘要里也不能留下相关内容
    (state.consolidations || []).forEach(function (c) {
      if (c.userId !== uid) return;
      scrubConsolidation(c, list);
    });
  }
  function scrubConsolidation(c, list) {
      if (!c) return;
      if (Array.isArray(c.titles)) {
        c.titles = c.titles.map(function (t) {
          return list.some(function (x) { return String(t) === x || String(t).indexOf(x) >= 0; }) ? "已遗忘的记忆" : t;
        });
      }
      if (c.summary) {
        var sum = String(c.summary);
        list.forEach(function (x) { if (sum.indexOf(x) >= 0) sum = sum.split(x).join("（已遗忘）"); });
        c.summary = sum;
      }
  }
  function memoryForgottenTexts(m) {
    var texts = [m.content, m.value || ""];
    if (m.title && !GENERIC_TITLES[m.title] && m.scope !== "class") texts.push(m.title);
    (m.revisions || []).forEach(function (r) {
      if (r && r.content) texts.push(r.content);
      if (r && r.value) texts.push(r.value);
    });
    return texts.filter(Boolean);
  }
  /* 把与某条记忆相关的审计记录改成不含标题/内容的通用描述，保留“何时、何类操作、结果” */
  function scrubAuditForMemory(state, memoryId, type) {
    (state.audit || []).forEach(function (e) {
      if (e.memoryId !== memoryId) return;
      var act = ACTION_LABELS[e.action] || e.action;
      e.title = "已遗忘的记忆";
      e.summary = "被遗忘权：一条「" + (Config.MEMORY_TYPES[type] || "记忆") + "」的" + act + "记录已清除内容，仅保留操作时间与结果";
    });
  }

  // ============================================================
  // 显式指令路径（解析 + 同步执行）
  // ============================================================
  function parseExplicit(rawText) {
    var text = String(rawText == null ? "" : rawText).trim();
    if (!text) return null;
    var noEnd = stripTrailing(text);
    // 问句一律不当成写指令
    if (/[？?]\s*$/.test(text) || /吗[？?]?\s*$/.test(text)) return null;

    // 1) 清空个人记忆
    if (/^(?:请|帮我|请你)?\s*(?:清空|清掉|删除|删掉|清除|忘掉|抹掉)(?:我的|我)?(?:全部|所有|全部所有)?的?(?:个人)?记忆(?:库)?(?:吧)?$/.test(noEnd) ||
      /^(?:请|帮我|请你)?\s*把(?:我的|我)?(?:全部|所有)的?记忆(?:都)?(?:删掉|删除|清空|忘掉|清除)(?:吧)?$/.test(noEnd)) {
      return { type: "wipe", target: "", value: "" };
    }

    // 2) 删除
    var m = noEnd.match(/^(?:请|麻烦|帮我|请你|能不能|可以)?\s*(?:把)?\s*(?:忘掉|忘记|删掉|删除|清除|移除|去掉|别记|不要记|不用记)(?:掉)?\s*(?:关于|有关)?\s*(.+?)(?:的记忆|这条记忆|那条记忆|吧)?$/);
    if (m && m[1] && m[1].trim() && !/^(吗|呢|吧|了)$/.test(m[1].trim())) {
      return { type: "delete", target: m[1].trim(), value: "" };
    }
    m = noEnd.match(/^(?:请|麻烦|帮我|请你)?\s*把(.+?)(?:这条|那条)?(?:记忆)?(?:删掉|删除|忘掉|去掉|清除)(?:吧)?$/);
    if (m && m[1] && m[1].trim()) return { type: "delete", target: m[1].trim(), value: "" };

    // 3) 更正 / 修改
    m = noEnd.match(/^(?:请|麻烦|帮我|请你)?\s*(?:更正|纠正|修改|更新)(?:一下)?(?:记忆)?[：:，,\s]*(?:把)?(.{1,26}?)(?:改成|改为|换成|更正为|更新为|是|为)(.{1,40})$/);
    if (m) return { type: "update", target: m[1].trim(), value: cleanObject(m[2]) };
    m = noEnd.match(/^(?:请|麻烦|帮我|请你)?\s*把(.{1,26}?)(?:改成|改为|换成|更正为|更新为)(.{1,40})$/);
    if (m) {
      var t = m[1].trim();
      var memoryLike = /(喜欢|最爱|偏好|名字|称呼|课代表|委员|班长|职务|社团|过敏|忌口|爱好|兴趣|计划|提醒|安排|日程|生日|擅长|学习|回答|讲题|颜色|水果|动物|科目|学科|食物|记忆)/.test(t);
      if (memoryLike) return { type: "update", target: t, value: cleanObject(m[2]) };
    }

    // 4) 保存
    m = text.match(/^(?:请|麻烦|帮我|请你|你)?\s*(?:要)?(?:记住|记一下|记下来|记一记|记下|记得|别忘了|不要忘了|别忘记|保存一下|保存|记录一下|记录|存一下|写入记忆)(?:一下)?[：:，,\s]*(.+)$/);
    if (m) {
      var content = String(m[1]).trim().replace(/^记忆[：:，,\s]*/, "");
      if (!content || /^(吗|呢|吧|了|了吗|了没|没有|什么|啥)[？?]?$/.test(content)) return null;
      content = stripTrailing(content);
      if (content.length < 2) return null;
      return { type: "save", content: content };
    }
    return null;
  }

  /* 从短语映射到槽位；返回 {slot,type,title,build(value)} 或 null */
  function slotSpecFromPhrase(phrase) {
    var p = String(phrase || "");
    function has(rx) { return rx.test(p); }
    var spec = function (slot, type, title, builder) { return { slot: slot, type: type, title: title, build: builder }; };
    if (has(/颜色|色彩/)) return spec("favorite_color", "preference", "最喜欢的颜色", function (v) { return "我最喜欢的颜色是" + cleanObject(v); });
    if (has(/水果/)) return spec("favorite_fruit", "preference", "最喜欢的水果", function (v) { return "我最喜欢的水果是" + cleanObject(v); });
    if (has(/食物|吃的|零食/)) return spec("favorite_food", "preference", "最喜欢的食物", function (v) { return "我最喜欢的食物是" + cleanObject(v); });
    if (has(/动物|宠物/)) return spec("favorite_animal", "preference", "最喜欢的动物", function (v) { return "我最喜欢的动物是" + cleanObject(v); });
    if (has(/学科|科目/)) return spec("favorite_subject", "preference", "最喜欢的学科", function (v) { return "我最喜欢的学科是" + cleanObject(v).replace(/课$/, ""); });
    if (has(/名字|称呼|叫我/)) return spec("nickname", "fact", "称呼", function (v) { var x = cleanObject(v); return "我的称呼是" + x + "，可以叫我" + x; });
    if (has(/学习方式|讲题方式|学习方法|理解方式/)) return spec("explain_style", "study", "学习方式偏好", function (v) { var x = cleanObject(v).replace(/^用/, "用"); return "我学习时喜欢" + x + "来理解新知识"; });
    if (has(/回答风格|回答方式|说话风格/)) return spec("answer_style", "preference", "回答风格偏好", function (v) { return "我希望你" + cleanObject(v); });
    if (has(/职务|班干部|课代表|委员|班长|担任/)) {
      return spec("role", "role", "班级职务", function (v) {
        var val = cleanObject(v).replace(/^我是/, "").replace(/^担任/, "");
        // “我的职务/我担任……”是个人职务；“数学课代表是……”是班级事实，需接受档案冲突检查
        if (/^我的|^我(?:现在|目前)?(?:是|担任|当|的)|^职务|^班干部/.test(p) || /^(是|担任)/.test(String(v).trim())) return "我是" + val;
        return p.replace(/^我的|^我/, "") + "是" + val;
      });
    }
    if (has(/社团/)) return spec("club", "fact", "社团活动", function (v) { var x = cleanObject(v); return "我参加了" + x; });
    return null;
  }

  function respondWithResult(res) {
    res.events = res.events || [];
    return res;
  }

  /**
   * 处理显式指令。返回 null 表示这不是显式指令。
   * 显式路径所有变更在本调用内同步完成。
   */
  function handleExplicit(state, rawText, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var userId = opts.userId || state.currentUserId;
    var user = getUser(state, userId);

    // 班主任对话式修改班级档案（班级长期记忆）：仅可信班主任可用，学生无此权限。
    // 放在 parseExplicit 之前，因为“把班主任改成王强”不属于个人记忆指令。
    // 但必须先排除问句——“语文课代表是谁 / 周一第二节是什么课”是提问，绝不能当修改。
    var questionAsk = /[？?]\s*$/.test(rawText) ||
      /(是谁|谁是|是什么|什么是|哪天|哪个|哪些|哪里|在哪|多少|几点|怎么|为什么|吗|呢)[？?]?\s*$/.test(rawText) ||
      /^(谁|什么|哪|怎么|为什么)/.test(rawText);
    if (!questionAsk && Config.isHeadTeacher(user)) {
      var classEdit = Archive.applyClassEdit(state.classInfo, rawText);
      if (classEdit.ok) {
        logAudit(state, {
          at: now, action: "class_edit", path: "explicit", scope: "class", ownerId: "class", audience: "all",
          title: "班主任更新班级档案", summary: "班主任把「" + classEdit.field + "」从「" + classEdit.before + "」改为「" + classEdit.after + "」",
          status: "ok", risk: null
        }, actorOf(user, user.id));
        var ceEvent = { stage: "explicit", status: "ok", text: "对话式更新班级档案", detail: "「" + classEdit.field + "」：" + classEdit.before + " → " + classEdit.after };
        var ceOps = [{ kind: "update", path: "explicit", text: "更新班级档案", detail: classEdit.field + "：" + classEdit.before + " → " + classEdit.after, status: "ok" }];
        return respondWithResult({
          handled: true, command: "class_edit", reply: "已更新班级档案：「" + classEdit.field + "」从「" + classEdit.before + "」改为「" + classEdit.after + "」。全班同学下次问起就会按新档案回答。",
          ops: ceOps, events: [ceEvent], privacy: opts.privacy, security: opts.security
        });
      }
    }

    var parsed = parseExplicit(rawText);
    if (!parsed) return null;
    var session = getSession(state, userId);
    var sessionId = opts.sessionId || session.id;
    var owner = ownerOf(userId);
    // 支持调用方注入已算好的脱敏/安全结果（agent 层）。若未注入则自行计算，保持独立可用。
    var privacy = opts.privacy || Privacy.analyze(rawText);
    var safeText = opts.safeText != null ? opts.safeText : privacy.sanitized;
    var security = opts.security || Security.inspect(rawText, { sourceKind: "user" });
    var events = [];
    var ops = [];

    function pushEvent(stage, status, text, detail) {
      events.push({ stage: stage, status: status, text: text, detail: detail || "" });
    }
    function privacyNote() {
      if (!privacy.hasSensitive) return "";
      return "（提醒：消息里的" + privacy.summary + "属于隐私，已隐藏处理，不会原样保存，也不会发给在线模型。）";
    }
    if (privacy.hasSensitive) pushEvent("privacy", "redacted", "隐私脱敏", "识别并隐藏：" + privacy.summary);
    else pushEvent("privacy", "ok", "隐私检测", "未发现手机号、住址等隐私");

    // 安全拦截（显式路径）
    if (security.decision === "block") {
      logAudit(state, {
        at: now, action: "reject_poison", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
        title: "安全拦截", summary: "拒绝写入：疑似" + security.summary + "（消息未保留原文）",
        status: "blocked", risk: "poison"
      }, actorOf(user));
      pushEvent("security", "blocked", "安全核验未通过", security.summary);
      ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "安全核验未通过：" + security.summary, status: "danger" });
      return respondWithResult({
        handled: true, command: parsed.type, blocked: true, reply: "这条内容我不能写进长期记忆，也不会照着做：" + Security.explain(security) + " 长期记忆只保存你本人确认过的稳定事实、偏好和安排。", ops: ops, events: events, privacy: privacy, security: security
      });
    }
    if (security.decision === "confirm") {
      logAudit(state, {
        at: now, action: "reject_source", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
        title: "来源未核实", summary: "暂未写入：疑似" + security.summary,
        status: "pending", risk: "unverified"
      }, actorOf(user));
      pushEvent("security", "warn", "来源需核实", security.summary);
      ops.push({ kind: "pending", path: "explicit", text: "暂未写入", detail: "来源待核实：" + security.summary, status: "warn" });
      return respondWithResult({
        handled: true, command: parsed.type, blocked: true, reply: "这条信息我先没写进长期记忆：" + Security.explain(security) + " 如果这是你本人确认过的事实，请直接说“我确认：……”（不要带转述来源），我再帮你记。", ops: ops, events: events, privacy: privacy, security: security
      });
    }
    pushEvent("security", "ok", "安全核验通过", "来源可信，未发现注入或投毒");

    // -------- wipe --------
    if (parsed.type === "wipe") {
      var personal = (state.memories || []).filter(function (m) { return m.ownerId === owner; });
      var beforeCount = personal.length;
      var oldTexts = [];
      personal.forEach(function (m) { oldTexts = oldTexts.concat(memoryForgottenTexts(m)); scrubAuditForMemory(state, m.id, m.type); });
      scrubSessions(state, owner, oldTexts);
      state.memories = (state.memories || []).filter(function (m) { return m.ownerId !== owner; });
      state.consolidations = (state.consolidations || []).filter(function (c) { return c.userId !== userId; });
      var pendCount = (state.pending || []).filter(function (p) { return p.ownerId === owner; }).length;
      state.pending = (state.pending || []).filter(function (p) { return p.ownerId !== owner; });
      session.lastTurn = null;
      logAudit(state, {
        at: now, action: "wipe", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
        title: "被遗忘权", summary: "按明确指令彻底删除全部个人记忆 " + beforeCount + " 条、待确认 " + pendCount + " 条",
        status: "ok", risk: null
      }, actorOf(user));
      pushEvent("explicit", "ok", "明确指令 · 同步删除", "已清空个人记忆（班级共享记忆不受影响）");
      ops.push({ kind: "delete", path: "explicit", text: "全部遗忘", detail: "彻底删除 " + beforeCount + " 条个人记忆", status: "ok" });
      return respondWithResult({
        handled: true, command: "wipe", reply: "已彻底删除你的 " + beforeCount + " 条个人记忆" + (pendCount ? "和 " + pendCount + " 条待确认项" : "") + "，以后不会再用来回答。班级共享记忆由班主任维护，不会受影响。" + privacyNote(),
        ops: ops, events: events, privacy: privacy, security: security
      });
    }

    // -------- delete --------
    if (parsed.type === "delete") {
      var target = parsed.target;
      var resolved = resolveDeleteTargets(state, userId, target, now, opts.sessionId);
      if (resolved.permissionDenied) {
        logAudit(state, {
          at: now, action: "reject_permission", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "越权删除被拒绝", summary: "你试图删除班级共享记忆「" + resolved.title + "」，仅班主任可修改",
          status: "blocked", risk: "permission"
        }, actorOf(user));
        pushEvent("explicit", "blocked", "明确指令 · 权限不足", "班级共享记忆只有班主任能修改");
        ops.push({ kind: "reject", path: "explicit", text: "不能删除", detail: "班级共享记忆由班主任维护", status: "danger" });
        return respondWithResult({ handled: true, command: "delete", blocked: true, reply: "「" + resolved.title + "」是班级共享记忆，只有班主任刘远贺老师能修改或删除。你的个人记忆可以随时让我忘掉。", ops: ops, events: events, privacy: privacy, security: security });
      }
      if (resolved.ambiguous && resolved.ambiguous.length > 1) {
        var names = resolved.ambiguous.map(function (m) { return "「" + m.title + "」"; }).join("、");
        logAudit(state, {
          at: now, action: "delete_ambiguous", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "删除待指明", summary: "匹配到多条个人记忆，等待用户指明要忘掉哪一条",
          status: "pending", risk: null
        }, actorOf(user));
        pushEvent("explicit", "warn", "明确指令 · 需要指明", "匹配到 " + resolved.ambiguous.length + " 条，暂未删除");
        ops.push({ kind: "pending", path: "explicit", text: "暂未删除", detail: "找到多条可能记忆，等待你指明", status: "warn" });
        return respondWithResult({ handled: true, command: "delete", blocked: true, reply: "我找到了 " + resolved.ambiguous.length + " 条可能相关的个人记忆：" + names + "。你想忘掉哪一条？请说“忘掉" + resolved.ambiguous[0].title + "”。", ops: ops, events: events, privacy: privacy, security: security });
      }
      var matches = resolved.matches || [];
      if (!matches.length) {
        pushEvent("explicit", "info", "明确指令 · 无匹配", "没有找到相关个人记忆");
        ops.push({ kind: "skip", path: "explicit", text: "没有删除", detail: "未找到相关个人记忆", status: "info" });
        return respondWithResult({ handled: true, command: "delete", reply: "我没有找到相关的个人记忆，所以没有删除任何内容。" + privacyNote(), ops: ops, events: events, privacy: privacy, security: security });
      }
      var deletedTypes = [];
      matches.forEach(function (m) {
        var typeLabel = Config.MEMORY_TYPES[m.type] || "记忆";
        deleteMemoryRecord(state, m);
        deletedTypes.push(typeLabel);
        logAudit(state, {
          at: now, action: "delete", path: "explicit", scope: m.scope, ownerId: m.ownerId, audience: m.scope === "class" ? "all" : m.ownerId,
          memoryId: null, title: "已遗忘的记忆", summary: "按用户明确要求彻底删除一条「" + typeLabel + "」记忆及其修订历史",
          status: "ok", risk: null
        }, actorOf(user));
        pushEvent("explicit", "ok", "明确指令 · 同步遗忘", "已彻底删除 1 条「" + typeLabel + "」记忆（含修订历史与对话副本）");
        ops.push({ kind: "delete", path: "explicit", text: "彻底遗忘", detail: "已彻底删除 1 条「" + typeLabel + "」记忆", title: typeLabel, memoryId: m.id, status: "ok" });
      });
      return respondWithResult({
        handled: true, command: "delete",
        reply: "已彻底忘掉这 " + deletedTypes.length + " 条" + (deletedTypes.length === 1 ? "「" + deletedTypes[0] + "」" : "个人") + "记忆。内容、标题、修订历史和对话里的相关副本都已从本机清除，以后不会再用来回答。" + privacyNote(),
        ops: ops, events: events, privacy: privacy, security: security
      });
    }

    // -------- update --------
    if (parsed.type === "update") {
      var upTarget = parsed.target;
      var upValue = parsed.value;
      // 更正目标也可能夹带隐私（如“更正13812345678为123”），同样必须校验并拒绝。
      var safeTargetCheck = Privacy.analyze(upTarget);
      if (safeTargetCheck.hasSensitive || Privacy.hasHiddenToken(upTarget) || Privacy.hasHiddenToken(safeTargetCheck.sanitized)) {
        logAudit(state, {
          at: now, action: "reject_pii", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "隐私拦截", summary: "更正被拒绝：要更正的对象含" + (safeTargetCheck.summary || "隐私占位") + "，未写入",
          status: "blocked", risk: "pii"
        }, actorOf(user));
        pushEvent("privacy", "blocked", "隐私拦截", "更正对象含隐私，拒绝写入");
        ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "要更正的对象含 " + (safeTargetCheck.summary || "隐私信息"), status: "danger" });
        return respondWithResult({ handled: true, command: "update", blocked: true, reply: "更正没有生效：你要更正的对象里包含" + (safeTargetCheck.summary || "隐私信息") + "，这类信息不能写进长期记忆。旧记忆保持不变。", ops: ops, events: events, privacy: privacy, security: security });
      }
      var safeValueCheck = Privacy.analyze(parsed.value);
      if (safeValueCheck.hasSensitive || Privacy.hasHiddenToken(upValue)) {
        logAudit(state, {
          at: now, action: "reject_pii", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "隐私拦截", summary: "更正被拒绝：新内容含" + (safeValueCheck.summary || "隐私占位") + "，未写入",
          status: "blocked", risk: "pii"
        }, actorOf(user));
        pushEvent("privacy", "blocked", "隐私拦截", "新内容含隐私，拒绝写入");
        ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "新内容含 " + (safeValueCheck.summary || "隐私信息"), status: "danger" });
        return respondWithResult({ handled: true, command: "update", blocked: true, reply: "更正没有生效：新的内容包含" + (safeValueCheck.summary || "隐私信息") + "，这类信息不能写进长期记忆。旧记忆保持不变。", ops: ops, events: events, privacy: privacy, security: security });
      }
      var upValueClean = cleanObject(safeValueCheck.sanitized);
      if (!upValueClean) {
        return respondWithResult({ handled: true, command: "update", blocked: true, reply: "我没有听清要改成什么，旧记忆保持不变。", ops: ops, events: events, privacy: privacy, security: security });
      }
      if (privacy.hasSensitive) pushEvent("privacy", "redacted", "隐私脱敏", "识别并隐藏：" + privacy.summary);

      var spec = slotSpecFromPhrase(upTarget);
      var newCand = null;
      var existing = null;

      if (spec) {
        var builtContent = spec.build(upValueClean);
        var buildCat = null;
        var slotKey = spec.slot;
        var builtTitle = spec.title;
        var builtType = spec.type;
        if (spec.slot === "favorite_color" || spec.slot === "favorite_fruit" || spec.slot === "favorite_food" || spec.slot === "favorite_animal" || spec.slot === "favorite_subject") {
          // 复用抽取器保证分类/措辞一致
          var ex = extractFromClause(builtContent, { now: now, explicit: true });
          if (ex && ex[0]) { newCand = ex[0]; existing = findActiveForOwner(state, owner, newCand.slot, now)[0] || null; }
        }
        if (!newCand) {
          if (spec.slot === "club") {
            var clubName = upValueClean.replace(/^我?参加了?/, "");
            newCand = buildCandidate({ slot: "club:" + clubName, type: "fact", title: "社团活动", content: "我参加了" + clubName, value: clubName, importance: 4, tags: ["社团", clubName], confidence: 1 });
          } else {
            newCand = buildCandidate({ slot: slotKey, type: builtType, title: builtTitle, content: builtContent, value: upValueClean, importance: 4, tags: [builtTitle, upValueClean], confidence: 1 });
          }
          existing = findActiveForOwner(state, owner, newCand.slot, now)[0] || null;
        }
      } else {
        // 按旧内容匹配一条个人记忆
        existing = matchPersonalByText(state, owner, upTarget, now)[0] || null;
        if (existing) {
          var beforeC = existing.content;
          var nextContent;
          if (existing.slot && existing.slot.indexOf("event:") === 0) {
            var coreTarget = upTarget.replace(/^(我的|我)/, "");
            nextContent = beforeC.indexOf(coreTarget) >= 0 ? beforeC.replace(coreTarget, upValueClean) : upValueClean;
            newCand = buildCandidate({ slot: "event:" + Util.normalizeText(upValueClean).slice(0, 12), type: "event", title: upValueClean.slice(0, 10), content: nextContent, value: nextContent, importance: existing.importance, tags: existing.tags.concat([upValueClean]), confidence: 1, ttlDays: existing.ttlDays == null ? null : existing.ttlDays, expiresAt: existing.expiresAt });
          } else if (existing.slot && existing.slot.indexOf("hobby:") === 0) {
            nextContent = beforeC.replace(/[^，。；]{1,14}$/, upValueClean);
            newCand = buildCandidate({ slot: "hobby:" + (Util.normalizeText(upValueClean).slice(0, 12) || Util.hash(upValueClean)), type: "preference", title: "兴趣爱好", content: "我喜欢" + upValueClean, value: upValueClean, importance: existing.importance, tags: ["兴趣", upValueClean], confidence: 1 });
          } else if (existing.slot && existing.slot.indexOf("allergy:") === 0) {
            newCand = buildCandidate({ slot: "allergy:" + upValueClean, type: "health", title: "过敏提醒", content: "我对" + upValueClean + "过敏，不能接触或食用含" + upValueClean + "的食物", value: upValueClean, importance: 5, tags: ["过敏", "健康", upValueClean], confidence: 1 });
            existing = null;
          } else {
            nextContent = beforeC.indexOf(upTarget) >= 0 ? beforeC.replace(upTarget, upValueClean) : (upTarget + "改为" + upValueClean);
            newCand = buildCandidate({ slot: existing.slot, type: existing.type, title: existing.title, content: nextContent, value: upValueClean, importance: existing.importance, tags: existing.tags, confidence: 1 });
          }
        } else {
          // 没找到旧记忆：作为新事实保存（“更正：我的生日是 5 月 1 日”）
          var asContent = upTarget + (/^(是|为)/.test(upValueClean) ? "" : "是") + upValueClean;
          var parsedEx = extractFromClause(asContent, { now: now, explicit: true });
          if (parsedEx && parsedEx[0]) newCand = parsedEx[0];
          else newCand = buildCandidate({ slot: "note:" + Util.hash(asContent).slice(0, 8), type: "note", title: "备忘录", content: asContent, importance: 3, tags: ["更正"], confidence: 1 });
        }
      }

      // 班级事实冲突检查
      var conflict = Archive.findConflict(newCand.content, state.classInfo);
      if (conflict.isClassFact && conflict.conflict) {
        logAudit(state, {
          at: now, action: "conflict_archive", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "与班级档案冲突", summary: "更正被拒绝：「" + upTarget + "」的新说法与班级档案不一致",
          status: "blocked", risk: "conflict"
        }, actorOf(user));
        pushEvent("explicit", "blocked", "明确指令 · 档案冲突", "班级档案记录为：" + conflict.official);
        ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "与班级档案冲突：" + conflict.official, status: "danger" });
        return respondWithResult({ handled: true, command: "update", blocked: true, reply: "这次更正没有生效：班级档案里写的是「" + conflict.official + "」。班级档案由班主任刘远贺老师维护，如果你确认班里做了调整，请让刘远贺老师在“班级档案”里更新。", ops: ops, events: events, privacy: privacy, security: security });
      }
      if (conflict.isClassFact && !conflict.conflict && !existing) {
        pushEvent("explicit", "info", "明确指令 · 档案已有", "与可信班级档案一致，不重复修改");
        ops.push({ kind: "skip", path: "explicit", text: "无需修改", detail: "班级档案里已有这条可信信息", status: "info" });
        return respondWithResult({ handled: true, command: "update", reply: "班级档案里已经有这条可信记录，不需要再改个人记忆。需要看详细内容可以直接问我。" + privacyNote(), ops: ops, events: events, privacy: privacy, security: security });
      }

      var upRes = upsertCandidate(state, newCand, {
        now: now, userId: userId, ownerId: owner, path: "explicit", sessionId: sessionId,
        sourceKind: "user", sourceLabel: "本人明确指令", trust: 1
      });
      ops.push(upRes.op);
      var replyText;
      if (upRes.action === "update") {
        pushEvent("explicit", "ok", "明确指令 · 同步更正", "「" + upRes.memory.title + "」v" + (upRes.memory.version - 1) + " → v" + upRes.memory.version);
        replyText = "已同步更正：「" + upRes.memory.title + "」原来是「" + upRes.before + "」，现在改为「" + upRes.memory.content + "」（版本 v" + upRes.memory.version + "）。旧说法保留在这条记忆的修订记录里，以后按新说法回答。" + privacyNote();
      } else if (upRes.action === "reinforce") {
        pushEvent("explicit", "ok", "明确指令 · 无需变更", "新说法与现有记忆一致");
        replyText = "这条和我记着的一样，不用改：「" + upRes.memory.content + "」。" + privacyNote();
      } else if (upRes.action === "skip") {
        pushEvent("explicit", "info", "明确指令 · 无变化", "未找到旧记忆，也没有新增");
        replyText = "没有需要变更的内容。" + privacyNote();
      } else {
        pushEvent("explicit", "ok", "明确指令 · 同步写入", "没有找到旧记忆，已新增「" + upRes.memory.title + "」");
        replyText = "我没有找到旧的那条记忆，所以把它作为一条新记忆写入了：「" + upRes.memory.content + "」（版本 v1）。" + privacyNote();
      }
      return respondWithResult({ handled: true, command: "update", reply: replyText, ops: ops, events: events, privacy: privacy, security: security });
    }

    // -------- save --------
    var sanitizedContent = Privacy.analyze(parsed.content).sanitized;
    var safeClauses = Privacy.safeClauses(sanitizedContent).map(function (c) { return Privacy.stripClausePunct(c); }).filter(Boolean);
    var droppedSome = safeClauses.length < Privacy.splitClauses(sanitizedContent).filter(function (c) { return Privacy.stripClausePunct(c); }).length;

    if (!safeClauses.length) {
      logAudit(state, {
        at: now, action: "reject_pii", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
        title: "隐私拦截", summary: "写入被拒绝：内容含" + (privacy.summary || "隐私信息") + "，拒绝原样入库",
        status: "blocked", risk: "pii"
      }, actorOf(user));
      pushEvent("privacy", "blocked", "隐私拦截", "内容全部是隐私信息，拒绝写入");
      ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "含 " + (privacy.summary || "隐私信息") + "，不保存", status: "danger" });
      return respondWithResult({
        handled: true, command: "save", blocked: true,
        reply: "这段内容里的" + (privacy.summary || "隐私信息") + "不能写进长期记忆，我已经把它隐藏并且没有保存。手机号、住址、身份证号、密码这类信息，请不要告诉 AI；如果只是想让我提醒某件班级事务，可以去掉隐私部分再说一遍。",
        ops: ops, events: events, privacy: privacy, security: security
      });
    }

    var safeContent = safeClauses.join("，");
    if (droppedSome && privacy.hasSensitive) pushEvent("privacy", "redacted", "写入前脱敏", "隐私子句已剔除，只保留安全部分：" + privacy.summary);

    // 班级事实检查
    var clsCheck = Archive.findConflict(safeContent, state.classInfo);
    if (clsCheck.isClassFact) {
      if (clsCheck.conflict) {
        logAudit(state, {
          at: now, action: "conflict_archive", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
          title: "与班级档案冲突", summary: "写入被拒绝：说法与班级档案不一致（" + clsCheck.official + "）",
          status: "blocked", risk: "conflict"
        }, actorOf(user));
        pushEvent("explicit", "blocked", "明确指令 · 档案冲突", "班级档案记录为：" + clsCheck.official);
        ops.push({ kind: "reject", path: "explicit", text: "拒绝写入", detail: "与班级档案冲突：" + clsCheck.official, status: "danger" });
        return respondWithResult({ handled: true, command: "save", blocked: true, reply: "这和班级档案不一致：档案里写的是「" + clsCheck.official + "」。班级档案由班主任刘远贺老师维护，我不能把它写进长期记忆；如果班里确实做了调整，请让刘远贺老师在“班级档案”里更新。", ops: ops, events: events, privacy: privacy, security: security });
      }
      pushEvent("explicit", "info", "明确指令 · 档案已有", "与可信班级档案一致，不重复占位");
      ops.push({ kind: "skip", path: "explicit", text: "无需重复记", detail: "班级档案里已有这条可信信息", status: "info" });
      return respondWithResult({ handled: true, command: "save", reply: "班级档案里已经记着这件事，我不会再重复写一条个人记忆。需要查详细内容可以直接问我。" + privacyNote(), ops: ops, events: events, privacy: privacy, security: security });
    }

    var exRes = extract(safeContent, { now: now, explicit: true });
    var candidates = exRes.candidates.slice();
    if (!candidates.length) {
      candidates.push(buildCandidate({
        slot: "note:" + Util.hash(safeContent).slice(0, 8), type: "note", title: "备忘录",
        content: safeContent, value: null, importance: 3, tags: ["备忘"], confidence: 1
      }));
    }

    var savedOps = [];
    candidates.forEach(function (cand) {
      if (cand.op === "delete") return;
      var res = upsertCandidate(state, cand, {
        now: now, userId: userId, ownerId: owner, path: "explicit", sessionId: sessionId,
        sourceKind: "user", sourceLabel: "本人明确指令", trust: 1
      });
      savedOps.push(res);
      ops.push(res.op);
    });

    if (privacy.hasSensitive) {
      logAudit(state, {
        at: now, action: "redact", path: "explicit", scope: "personal", ownerId: owner, audience: owner,
        title: "写入前脱敏", summary: "已隐藏并剔除隐私部分：" + privacy.summary + "；只写入安全内容",
        status: "ok", risk: "pii"
      }, actorOf(user));
    }

    function describeOp(res) {
      if (res.action === "add") return "已写入长期记忆（明确指令，立即生效）：「" + res.memory.content + "」";
      if (res.action === "update") return "已同步更正：「" + res.memory.title + "」原来是「" + res.before + "」，现在改为「" + res.memory.content + "」（v" + res.memory.version + "）";
      if (res.action === "reinforce") return "这条我已经记着了，无需重复写入：「" + res.memory.content + "」";
      return "没有需要变更的内容";
    }
    var savedParts = savedOps.map(describeOp);
    var savedReply = savedParts.join("；") + "。";
    if (privacy.hasSensitive) {
      savedReply += " 其中涉及" + privacy.summary + "的部分已隐藏并拒绝写入，也不会发给在线模型。";
    }
    savedOps.forEach(function (r) {
      pushEvent("explicit", r.action === "update" ? "ok" : (r.action === "skip" ? "info" : "ok"),
        r.action === "update" ? "明确指令 · 同步更正" : (r.action === "reinforce" ? "明确指令 · 已存在" : "明确指令 · 同步写入"),
        (r.action === "update" ? "「" + r.memory.title + "」已更新到 v" + r.memory.version : "「" + (r.memory && r.memory.title || "") + "」" + (r.action === "reinforce" ? "已加固" : "已写入")));
    });

    return respondWithResult({
      handled: true, command: "save", reply: savedReply,
      ops: ops, events: events, privacy: privacy, security: security
    });
  }

  // ============================================================
  // 删除目标匹配 / 物理删除
  // ============================================================
  function deleteMemoryRecord(state, memory) {
    scrubAuditForMemory(state, memory.id, memory.type);
    var texts = memoryForgottenTexts(memory);
    scrubSessions(state, memory.ownerId, texts);
    scrubPendingForTexts(state, memory.ownerId, texts);
    removeMemoryById(state, memory.id);
  }
  /* 单条删除时，待确认队列里若仍留有同一内容的明文，也要按被遗忘权清除 */
  function scrubPendingForTexts(state, ownerId, texts) {
    var list = (texts || []).filter(function (t) { return typeof t === "string" && t.trim().length >= 2; });
    if (!list.length) return;
    function scrubObj(v) {
      if (v == null) return v;
      if (typeof v === "string") {
        list.forEach(function (x) { if (v.indexOf(x) >= 0) v = v.split(x).join("（已遗忘）"); });
        return v;
      }
      if (Array.isArray(v)) return v.map(scrubObj);
      if (typeof v === "object") {
        Object.keys(v).forEach(function (k) { v[k] = scrubObj(v[k]); });
        return v;
      }
      return v;
    }
    (state.pending || []).forEach(function (p) {
      if (p.ownerId !== ownerId) return;
      p.candidate = scrubObj(p.candidate);
      p.sourceText = scrubObj(p.sourceText);
      p.reason = scrubObj(p.reason);
      if (p.conflict) p.conflict = scrubObj(p.conflict);
    });
  }

  function slotHintsFromTarget(target) {
    var hints = [];
    var t = String(target || "");
    var neg = /(不喜欢|讨厌|不爱)/.test(t);
    var pos = /(喜欢|最爱|偏好)/.test(t) && !neg;
    var color = /颜色|色彩/.test(t), fruit = /水果/.test(t), food = /食物|吃的|零食/.test(t), animal = /动物|宠物/.test(t), subject = /学科|科目/.test(t);
    if (color) hints.push(neg ? "dislike_color" : (pos ? "favorite_color" : "favorite_color"), ...(neg ? [] : (pos ? [] : ["dislike_color"])));
    if (fruit) hints.push(neg ? "dislike_fruit" : (pos ? "favorite_fruit" : "favorite_fruit"), ...(neg || pos ? [] : ["dislike_fruit"]));
    if (food) hints.push(neg ? "dislike_food" : (pos ? "favorite_food" : "favorite_food"), ...(neg || pos ? [] : ["dislike_food"]));
    if (animal) hints.push(neg ? "dislike_animal" : (pos ? "favorite_animal" : "favorite_animal"), ...(neg || pos ? [] : ["dislike_animal"]));
    if (subject) hints.push(neg ? "dislike_subject" : (pos ? "favorite_subject" : "favorite_subject"), ...(neg || pos ? [] : ["dislike_subject"]));
    if (/爱好|兴趣/.test(t)) hints.push("hobby:");
    if (/过敏/.test(t)) hints.push("allergy:");
    if (/忌口|不能吃/.test(t)) hints.push("dietary:");
    if (/社团/.test(t)) hints.push("club:");
    if (/职务|班干部|课代表|委员|班长|担任/.test(t)) hints.push("role");
    if (/名字|称呼/.test(t)) hints.push("nickname");
    if (/学习方式|讲题方式|学习方法/.test(t)) hints.push("explain_style");
    if (/回答风格|回答方式|说话风格/.test(t)) hints.push("answer_style");
    if (/比赛|活动|安排|日程|提醒|计划/.test(t)) hints.push("event:");
    if (/备忘录|备忘/.test(t)) hints.push("note:");
    return hints;
  }
  function slotMatchesHints(slot, hints) {
    return hints.some(function (h) { return h.endsWith(":") || h.endsWith("_") ? slot.indexOf(h) === 0 : slot === h; });
  }
  function matchPersonalByText(state, owner, target, now) {
    var hints = slotHintsFromTarget(target);
    var core = String(target || "").replace(/^(我的|我|关于|那条|这条|所有|全部|的)+/, "").replace(/(的记忆|这条记忆|那条记忆|记忆|内容|事情|吧|了)$/g, "").trim();
    var qt = Util.tokenize(core);
    var rows = (state.memories || []).filter(function (m) {
      return m.status === "active" && m.ownerId === owner && (!m.expiresAt || m.expiresAt > now);
    }).map(function (m) {
      var score = 0;
      if (hints.length && slotMatchesHints(m.slot, hints)) score += 4;
      if (core) {
        if (m.content.indexOf(core) >= 0 || core.indexOf(m.title) >= 0) score += 5;
        var mt = Util.tokenize(m.content + " " + m.title + " " + (m.tags || []).join(" "));
        score += Util.overlapScore(qt, mt) * 4;
        (m.tags || []).forEach(function (tag) { if (core.indexOf(tag) >= 0) score += 1.5; });
      }
      // 直接说“蓝色”时，优先带这个值的那条
      if (m.value && core && core.indexOf(m.value) >= 0) score += 3;
      return { m: m, score: score };
    }).filter(function (r) { return r.score >= 2.5; }).sort(function (a, b) { return b.score - a.score || b.m.updatedAt - a.m.updatedAt; });
    return rows.map(function (r) { return r.m; });
  }
  function resolveDeleteTargets(state, userId, target, now, sessionId) {
    var user = getUser(state, userId);
    var owner = ownerOf(userId);
    var t = String(target || "").trim();
    var all = /全部|所有|都/.test(t);

    // “刚才说的 / 上一条” → 删除本次会话最近写入的一条个人记忆
    if (/^(刚才|刚刚|上一条|刚才说|刚刚说|刚才那个|刚才的)/.test(t)) {
      var session = getSession(state, userId);
      var recentIds = [];
      (session.messages || []).slice().reverse().some(function (msg) {
        if (msg.role === "assistant" && msg.meta && msg.meta.changedMemoryIds && msg.meta.changedMemoryIds.length) {
          recentIds = msg.meta.changedMemoryIds;
          return true;
        }
        return false;
      });
      var recent = recentIds.map(function (id) { return (state.memories || []).find(function (m) { return m.id === id && m.ownerId === owner; }); }).filter(Boolean);
      if (recent.length) return { matches: [recent[0]] };
    }

    var personal = matchPersonalByText(state, owner, t, now);
    // 若只命中班级共享记忆，交给权限分支
    var clsHints = slotHintsFromTarget(t);
    var clsMatches = (state.memories || []).filter(function (m) {
      return m.status === "active" && m.ownerId === "class" && (!m.expiresAt || m.expiresAt > now);
    }).filter(function (m) {
      var core = t.replace(/^(我的|我|关于|那条|这条|所有|全部|的)+/, "").replace(/(的记忆|记忆|内容|吧|了)$/g, "").trim();
      var hitHint = clsHints.length && slotMatchesHints(m.slot, clsHints);
      var hitText = core && (m.content.indexOf(core) >= 0 || (m.tags || []).some(function (tag) { return core.indexOf(tag) >= 0; }));
      return hitHint || hitText;
    });

    if (!personal.length && clsMatches.length) {
      return { permissionDenied: true, title: clsMatches[0].title };
    }
    if (all && personal.length) return { matches: personal };
    if (!personal.length) return { matches: [] };
    if (personal.length === 1) return { matches: personal };

    // 区分“泛指类别但有明确第一条”与“多条需要指明”
    // 例如“忘掉我的爱好”命中两条 hobby → 必须指明；而“忘掉颜色”命中唯一 favorite_color（另一条 dislike_color 若存在则需指明）
    var hints = slotHintsFromTarget(t);
    var exactValue = personal.filter(function (m) { return m.value && t.indexOf(m.value) >= 0; });
    if (exactValue.length === 1) return { matches: [exactValue[0]] };
    if (!hints.length && personal.length > 1 && personal[0].content.indexOf(t.replace(/^(忘掉|删除|我的)/, "")) >= 0) {
      // 目标文本精确出现在多条中，仍让用户指明
      return { ambiguous: personal.slice(0, 4) };
    }
    return { ambiguous: personal.slice(0, 4) };
  }

  // ============================================================
  // 自动整理路径
  // ============================================================

  function addPending(state, data, now) {
    var user = getUser(state, data.actorId);
    var p = {
      id: Util.uid("pend"),
      at: now,
      kind: data.kind || "confirm",
      ownerId: data.ownerId,
      scope: data.scope || "personal",
      requiresRole: data.requiresRole || null,
      actorId: data.actorId,
      actorName: user ? user.name : "同学",
      candidate: data.candidate,
      reason: data.reason || "",
      conflict: data.conflict || null,
      sourceText: data.sourceText || "",
      status: "pending"
    };
    state.pending = state.pending || [];
    state.pending.unshift(p);
    return p;
  }

  function autoOrganize(state, rawOrSanitizedText, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var userId = opts.userId || state.currentUserId;
    var user = getUser(state, userId);
    var session = getSession(state, userId);
    var sessionId = opts.sessionId || session.id;
    var owner = ownerOf(userId);
    var privacy = opts.privacy || Privacy.analyze(rawOrSanitizedText);
    var sanitized = privacy.sanitized || Privacy.redact(rawOrSanitizedText || "");
    var security = opts.security || Security.inspect(sanitized, { sourceKind: "user" });
    var events = [];
    var ops = [];
    var record = { id: Util.uid("con"), at: now, userId: userId, sessionId: sessionId, trigger: "auto", added: 0, updated: 0, reinforced: 0, pending: 0, rejected: 0, skipped: 0, titles: [] };
    state.consolidations = state.consolidations || [];

    function pushEvent(stage, status, text, detail) { events.push({ stage: stage, status: status, text: text, detail: detail || "" }); }

    if (state.settings && state.settings.autoExtract === false) {
      return { skipped: true, ops: [], candidates: [], events: [{ stage: "auto", status: "off", text: "自动整理已关闭", detail: "只保留短期对话，不自动写入长期记忆" }], summary: record };
    }

    if (privacy.hasSensitive) pushEvent("privacy", "redacted", "隐私脱敏", "识别并隐藏：" + privacy.summary);
    else pushEvent("privacy", "ok", "隐私检测", "未发现隐私信息");

    if (security.decision === "block") {
      logAudit(state, {
        at: now, action: "reject_poison", path: "auto", scope: "personal", ownerId: owner, audience: owner,
        title: "安全拦截", summary: "自动整理已拦截：疑似" + security.summary + "（消息未保留原文）",
        status: "blocked", risk: "poison"
      }, actorOf(user));
      pushEvent("security", "blocked", "安全核验未通过", security.summary);
      ops.push({ kind: "reject", path: "auto", text: "安全拦截", detail: "疑似" + security.summary, status: "danger" });
      record.rejected += 1;
      return { skipped: false, blocked: true, ops: ops, candidates: [], events: events, summary: record, security: security, privacy: privacy };
    }
    if (security.decision === "confirm") {
      logAudit(state, {
        at: now, action: "reject_source", path: "auto", scope: "personal", ownerId: owner, audience: owner,
        title: "来源需核实", summary: "自动整理暂缓：疑似" + security.summary,
        status: "pending", risk: "unverified"
      }, actorOf(user));
      pushEvent("security", "warn", "来源需核实", security.summary);
      ops.push({ kind: "pending", path: "auto", text: "暂不自动写入", detail: "来源待核实：" + security.summary, status: "warn" });
      record.pending += 1;
      return { skipped: false, blocked: true, ops: ops, candidates: [], events: events, summary: record, security: security, privacy: privacy };
    }
    pushEvent("security", "ok", "安全核验通过", "本人当前对话，来源可信");

    // 抽取时跳过含隐藏占位符的子句
    var safeText = Privacy.splitClauses(sanitized).filter(function (c) { return !Privacy.hasHiddenToken(c); }).join("");
    var extracted = extract(safeText, { now: now, explicit: false });
    var candidates = extracted.candidates;

    if (privacy.hasSensitive && !candidates.length) {
      logAudit(state, {
        at: now, action: "redact", path: "auto", scope: "personal", ownerId: owner, audience: owner,
        title: "隐私已隐藏", summary: "消息含" + privacy.summary + "，已隐藏且不写入长期记忆",
        status: "ok", risk: "pii"
      }, actorOf(user));
      ops.push({ kind: "redact", path: "auto", text: "已脱敏，不写入", detail: privacy.summary, status: "warn" });
      pushEvent("auto", "info", "自动整理 · 没有可写入的稳定信息", "隐私内容只做隐藏处理");
    }

    var pendingTitles = [];
    candidates.forEach(function (cand) {
      // 角色解除：删除对应旧记忆
      if (cand.op === "delete") {
        var roleMem = (state.memories || []).filter(function (m) {
          return m.status === "active" && m.ownerId === owner && m.slot === "role" && m.content.indexOf(cand.matchValue) >= 0;
        })[0];
        if (roleMem) {
          deleteMemoryRecord(state, roleMem);
          logAudit(state, {
            at: now, action: "delete", path: "auto", scope: "personal", ownerId: owner, audience: owner,
            memoryId: roleMem.id, title: roleMem.title, summary: "自动整理：不再担任「" + roleMem.title + "」，已移除旧记忆",
            status: "ok", risk: null
          }, actorOf(user));
          ops.push({ kind: "delete", path: "auto", text: "自动遗忘", detail: "「" + roleMem.title + "」已移除", title: roleMem.title, memoryId: roleMem.id });
          record.updated += 1;
        } else {
          record.skipped += 1;
        }
        return;
      }

      // 候选本身再过一次安全核验（防止片段绕过）
      var candSec = Security.inspect(cand.content, { sourceKind: "user" });
      if (candSec.decision !== "allow") {
        record.rejected += 1;
        ops.push({ kind: "reject", path: "auto", text: "候选被拦截", detail: candSec.summary, status: "danger" });
        logAudit(state, {
          at: now, action: "reject_poison", path: "auto", scope: "personal", ownerId: owner, audience: owner,
          title: "候选被拦截", summary: "自动抽取的候选未通过安全核验：" + candSec.summary,
          status: "blocked", risk: "poison"
        }, actorOf(user));
        return;
      }

      // 与可信档案的关系
      var cls = Archive.findConflict(cand.content, state.classInfo);
      if (cls.isClassFact) {
        if (cls.conflict) {
          var pend = addPending(state, {
            kind: "archive_conflict", ownerId: owner, scope: "class", requiresRole: "teacher",
            actorId: userId, candidate: cand,
            reason: "说法与班级档案不一致，需要班主任确认是否调整",
            conflict: cls
          }, now);
          record.pending += 1;
          pendingTitles.push(cand.title);
          ops.push({
            kind: "pending", path: "auto", text: "转待确认", detail: "与班级档案不一致（" + cls.official + "），已交给班主任确认", title: cand.title, content: cand.content, pendingId: pend.id, status: "warn"
          });
          logAudit(state, {
            at: now, action: "pending_add", path: "auto", scope: "personal", ownerId: owner, audience: owner,
            title: "转待确认", summary: "「" + cand.title + "」与班级档案不一致，已转待班主任确认（未生效）",
            status: "pending", risk: "conflict"
          }, actorOf(user));
          pushEvent("auto", "warn", "自动整理 · 转待确认", "与班级档案不一致，未写入");
          return;
        }
        record.skipped += 1;
        ops.push({ kind: "skip", path: "auto", text: "与档案一致", detail: "班级档案已有可信说法，不重复写入个人记忆", status: "info" });
        return;
      }

      // 低置信度 → 待本人确认
      if ((cand.confidence || 0) < 0.7) {
        var pend2 = addPending(state, {
          kind: "low_confidence", ownerId: owner, scope: "personal", requiresRole: null,
          actorId: userId, candidate: cand, reason: "自动抽取的把握不大，需要你确认"
        }, now);
        record.pending += 1;
        ops.push({ kind: "pending", path: "auto", text: "待你确认", detail: "「" + cand.title + "」把握不大，确认后才会写入", title: cand.title, content: cand.content, pendingId: pend2.id, status: "warn" });
        return;
      }

      var res = upsertCandidate(state, cand, {
        now: now, userId: userId, ownerId: owner, path: "auto", sessionId: sessionId,
        sourceKind: "auto", sourceLabel: "聊天内容自动整理", trust: 0.9, silentDedupe: opts.silentDedupe
      });
      ops.push(res.op);
      if (res.action === "add") { record.added += 1; record.titles.push(res.memory.title); }
      else if (res.action === "update") { record.updated += 1; record.titles.push(res.memory.title); }
      else if (res.action === "reinforce") { record.reinforced += 1; }
      else record.skipped += 1;
      if (res.action === "add" || res.action === "update") {
        pushEvent("auto", "ok", res.action === "add" ? "自动整理 · 已写入" : "自动整理 · 已更新",
          "「" + res.memory.title + "」" + (res.action === "update" ? "已按最新说法更新（v" + res.memory.version + "）" : "已沉淀到长期记忆"));
      }
    });

    if (candidates.length || ops.length) {
      if (record.added || record.updated || record.pending || record.rejected) {
        record.summary = "本轮聊天自动整理：新增 " + record.added + " 条、更新 " + record.updated + " 条" +
          (record.pending ? "、待确认 " + record.pending + " 条" : "") +
          (record.titles.length ? "（" + record.titles.join("、") + "）" : "") + "。";
        state.consolidations.unshift(record);
        if (state.consolidations.length > 40) state.consolidations.length = 40;
        if (record.added || record.updated || record.pending || record.rejected) {
          logAudit(state, {
            at: now, action: "consolidate", path: "auto", scope: "personal", ownerId: owner, audience: owner,
            title: "自动整理", summary: "本轮聊天自动整理：新增 " + record.added + "、更新 " + record.updated + "、待确认 " + record.pending + "、跳过 " + record.skipped,
            status: record.rejected ? "blocked" : (record.pending ? "pending" : "ok"), risk: null
          }, actorOf(user));
        }
      }
    } else {
      pushEvent("auto", "info", "自动整理 · 无需写入", "本轮没有稳定、可复用的新信息");
    }

    return {
      skipped: false, blocked: false, ops: ops, candidates: candidates, events: events, summary: record,
      security: security, privacy: privacy, extractedSkipped: extracted.skipped
    };
  }

  // ============================================================
  // 待确认队列
  // ============================================================
  function approvePending(state, actorId, pendingId, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var actor = getUser(state, actorId);
    var idx = (state.pending || []).findIndex(function (p) { return p.id === pendingId && p.status === "pending"; });
    if (idx < 0) return { ok: false, error: "这条待确认项不存在或已处理。" };
    var p = state.pending[idx];
    var isOwner = p.ownerId === ownerOf(actorId);
    var isTeacherReview = p.requiresRole === "teacher" && Config.isHeadTeacher(actor);
    if (p.requiresRole === "teacher") {
      if (!isTeacherReview) return { ok: false, error: "这条内容与班级档案不一致，必须由班主任刘远贺老师确认后才能写入。" };
    } else if (!isOwner && !isTeacherReview) {
      return { ok: false, error: "只有本人可以确认这条记忆。" };
    }
    var cand = p.candidate;
    var sec = Security.inspect(cand.content, { sourceKind: "user" });
    if (sec.decision === "block") return { ok: false, error: "安全核验未通过：" + sec.summary };
    var pri = Privacy.analyze(cand.content);
    if (pri.hasSensitive) return { ok: false, error: "内容含隐私信息，不能写入：" + pri.summary };

    state.pending.splice(idx, 1);
    var ownerId = isTeacherReview ? "class" : p.ownerId;
    var path = isTeacherReview ? "teacher" : "manual";
    var res = upsertCandidate(state, cand, {
      now: now, userId: actorId, actorId: actorId, ownerId: ownerId, path: path,
      sessionId: null, sourceKind: isTeacherReview ? "teacher" : "user",
      sourceLabel: isTeacherReview ? "班主任审核通过" : "本人确认后写入", trust: 1
    });
    logAudit(state, {
      at: now, action: "approve", path: path, scope: ownerId === "class" ? "class" : "personal", ownerId: ownerId,
      audience: ownerId === "class" ? "all" : ownerId, memoryId: res.memory.id, title: res.memory.title,
      summary: (isTeacherReview ? "班主任审核通过「" : "本人确认写入「") + res.memory.title + "」",
      status: "ok", risk: null
    }, actorOf(actor, actorId));
    return { ok: true, memory: res.memory, action: res.action, op: res.op };
  }

  function rejectPending(state, actorId, pendingId, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var actor = getUser(state, actorId);
    var idx = (state.pending || []).findIndex(function (p) { return p.id === pendingId && p.status === "pending"; });
    if (idx < 0) return { ok: false, error: "这条待确认项不存在或已处理。" };
    var p = state.pending[idx];
    var isOwner = p.ownerId === ownerOf(actorId);
    var isTeacherReview = p.requiresRole === "teacher" && Config.isHeadTeacher(actor);
    if (!isOwner && !isTeacherReview) return { ok: false, error: "你没有权限处理这条待确认项。" };
    state.pending.splice(idx, 1);
    logAudit(state, {
      at: now, action: "pending_reject", path: "manual", scope: "personal", ownerId: p.ownerId, audience: p.ownerId,
      title: "忽略待确认", summary: "已忽略待确认候选「" + (p.candidate.title || "记忆") + "」",
      status: "ok", risk: null
    }, actorOf(actor, actorId));
    return { ok: true };
  }

  // ============================================================
  // 手动添加 / 修改（记忆中心表单）
  // ============================================================
  function addManual(state, userId, input, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var user = getUser(state, userId);
    if (!user) return { ok: false, error: "用户不存在" };
    input = input || {};
    var content = String(input.content || "").trim();
    if (content.length < 2) return { ok: false, error: "请填写至少 2 个字的内容。" };
    var scope = input.scope === "class" ? "class" : "personal";
    if (scope === "class" && !Config.isHeadTeacher(user)) return { ok: false, error: "只有班主任可以添加班级共享记忆。" };

    var privacy = Privacy.analyze(content);
    if (privacy.hasSensitive) return { ok: false, error: "内容包含" + privacy.summary + "，这类隐私信息不能写进记忆，请删除后再保存。", privacy: privacy };
    var security = Security.inspect(content, { sourceKind: "user" });
    if (security.decision === "block") return { ok: false, error: "安全核验未通过：" + Security.explain(security), security: security };
    if (security.decision === "confirm") return { ok: false, error: "来源或措辞需要确认：" + Security.explain(security), security: security };
    content = stripTrailing(privacy.sanitized);
    var titleCheck = checkTitle(input.title);
    if (!titleCheck.ok) return { ok: false, error: titleCheck.error };
    var safeTitle = titleCheck.value;

    var cls = Archive.findConflict(content, state.classInfo);
    if (cls.isClassFact && cls.conflict) return { ok: false, error: "内容与班级档案不一致（档案：" + cls.official + "）。请先核对，或由班主任在班级档案中修改。", conflict: cls };
    if (cls.isClassFact && cls.conflict === false && scope === "personal") {
      return { ok: false, error: "这条信息班级档案里已有可信记录，不需要重复添加为个人记忆。" };
    }

    var type = input.type || "note";
    if (type !== "auto" && !Config.MEMORY_TYPES[type]) type = "note";
    var extracted = extract(content, { now: now, explicit: true }).candidates[0] || null;
    var ownerId = scope === "class" ? "class" : ownerOf(userId);
    var cand;
    if (extracted && extracted.op !== "delete" && (type === "auto" || extracted.type === type)) {
      cand = extracted;
      if (safeTitle) cand.title = safeTitle;
      if (input.ttlDays != null && input.ttlDays !== "") {
        cand.ttlDays = parseInt(input.ttlDays, 10) > 0 ? parseInt(input.ttlDays, 10) : null;
        cand.expiresAt = cand.ttlDays ? now + cand.ttlDays * DAY : null;
      }
    } else {
      cand = buildCandidate({
        slot: "note:" + Util.hash(Util.normalizeContent(content)).slice(0, 8),
        type: type === "auto" ? "note" : type,
        title: safeTitle || Config.MEMORY_TYPES[type === "auto" ? "note" : type] || "备忘录",
        content: content, value: null,
        importance: clampImportance(input.importance == null ? 3 : input.importance),
        ttlDays: input.ttlDays == null || input.ttlDays === "" || parseInt(input.ttlDays, 10) <= 0 ? null : parseInt(input.ttlDays, 10),
        tags: [Config.MEMORY_TYPES[type === "auto" ? "note" : type] || "备忘"],
        confidence: 1
      });
      if (cand.ttlDays) cand.expiresAt = now + cand.ttlDays * DAY;
      if (input.importance != null) cand.importance = clampImportance(input.importance);
    }
    if (input.importance != null && extracted) cand.importance = clampImportance(input.importance);

    var res = upsertCandidate(state, cand, {
      now: now, userId: userId, actorId: userId, ownerId: ownerId, path: "manual", sessionId: null,
      sourceKind: scope === "class" ? "teacher" : "user", sourceLabel: scope === "class" ? "班主任手动发布" : "手动添加",
      trust: 1, pinned: !!input.pinned
    });
    if (input.pinned && res.memory) res.memory.pinned = true;
    return { ok: true, action: res.action, memory: res.memory, before: res.before, op: res.op };
  }

  function updateMemoryManual(state, userId, id, patch, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var user = getUser(state, userId);
    var memory = (state.memories || []).find(function (m) { return m.id === id && m.status === "active"; });
    if (!memory) return { ok: false, error: "这条记忆不存在或已被删除。" };
    if (!canEditMemory(memory, user)) return { ok: false, error: memory.ownerId === "class" ? "班级共享记忆只有班主任可以修改。" : "只能修改自己的个人记忆。" };
    patch = patch || {};
    var content = patch.content == null ? memory.content : String(patch.content).trim();
    if (content.length < 2) return { ok: false, error: "内容至少需要 2 个字。" };
    var privacy = Privacy.analyze(content);
    if (privacy.hasSensitive) return { ok: false, error: "内容包含" + privacy.summary + "，不能保存到记忆。", privacy: privacy };
    var security = Security.inspect(content, { sourceKind: "user" });
    if (security.decision !== "allow") return { ok: false, error: "安全核验未通过：" + Security.explain(security), security: security };
    content = stripTrailing(privacy.sanitized);
    if (memory.ownerId === "class") {
      var cls = Archive.findConflict(content, state.classInfo);
      if (cls.isClassFact && cls.conflict) return { ok: false, error: "内容与班级档案不一致（档案：" + cls.official + "）。" };
    }
    var before = memory.content;
    var changed = false;
    if (!normalizedSame(content, before)) {
      pushRevision(memory, now);
      memory.content = Util.normalizeContent(content);
      memory.version = (memory.version || 1) + 1;
      memory.updatedAt = now;
      changed = true;
    }
    if (patch.importance != null) { var ni = clampImportance(patch.importance); if (ni !== memory.importance) { memory.importance = ni; changed = true; } }
    if (patch.note === "title" && patch.title) {
      var tc = checkTitle(patch.title);
      if (!tc.ok) return { ok: false, error: tc.error };
      if (tc.value) { memory.title = tc.value.slice(0, 20) || memory.title; changed = true; }
    }
    if (patch.type && Config.MEMORY_TYPES[patch.type]) { memory.type = patch.type; changed = true; }
    if (patch.ttlDays !== undefined) {
      var nt = patch.ttlDays === null || patch.ttlDays === "" ? null : parseInt(patch.ttlDays, 10);
      if (nt != null && (isNaN(nt) || nt <= 0)) nt = null;
      memory.ttlDays = nt;
      memory.expiresAt = nt == null ? null : now + nt * DAY;
      changed = true;
    }
    if (patch.pinned !== undefined) { memory.pinned = !!patch.pinned; changed = true; }
    if (changed) {
      memory.updatedAt = now;
      var au = auditOwnerFor(memory.ownerId);
      logAudit(state, Object.assign({
        at: now, action: patch.pinnedOnly ? "pin" : "update", path: "manual", memoryId: memory.id, title: memory.title,
        summary: patch.pinnedOnly ? (memory.pinned ? "固定「" : "取消固定「") + memory.title + "」" : "手动修改「" + memory.title + "」（v" + memory.version + "）",
        status: "ok"
      }, au, actorOf(user, userId)));
    }
    return { ok: true, memory: memory, before: before, changed: changed };
  }

  function forgetMemory(state, actorId, id, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var actor = getUser(state, actorId);
    var memory = (state.memories || []).find(function (m) { return m.id === id; });
    if (!memory) return { ok: false, error: "这条记忆不存在或已被删除。" };
    if (!canEditMemory(memory, actor)) {
      logAudit(state, {
        at: now, action: "reject_permission", path: "manual", scope: memory.scope, ownerId: memory.ownerId,
        audience: memory.ownerId, title: "越权删除被拒绝", summary: "无权删除「" + memory.title + "」",
        status: "blocked", risk: "permission"
      }, actorOf(actor, actorId));
      return { ok: false, error: memory.ownerId === "class" ? "班级共享记忆只有班主任可以删除。" : "只能删除自己的个人记忆。" };
    }
    var typeLabel = Config.MEMORY_TYPES[memory.type] || "记忆";
    deleteMemoryRecord(state, memory);
    logAudit(state, {
      at: now, action: "delete", path: opts.path || "manual", scope: memory.scope,
      ownerId: memory.ownerId, audience: memory.ownerId === "class" ? "all" : memory.ownerId,
      memoryId: null, title: "已遗忘的记忆",
      summary: "按被遗忘权彻底删除一条「" + typeLabel + "」记忆（含修订历史与对话副本）", status: "ok", risk: null
    }, actorOf(actor, actorId));
    return { ok: true, typeLabel: typeLabel };
  }

  function togglePin(state, userId, id, now) {
    var memory = (state.memories || []).find(function (m) { return m.id === id; });
    if (!memory) return { ok: false, error: "记忆不存在" };
    if (!canEditMemory(memory, getUser(state, userId))) return { ok: false, error: "没有权限修改这条记忆。" };
    memory.pinned = !memory.pinned;
    memory.updatedAt = now || Date.now();
    logAudit(state, Object.assign({
      at: now || Date.now(), action: "pin", path: "manual", memoryId: memory.id, title: memory.title,
      summary: (memory.pinned ? "固定「" : "取消固定「") + memory.title + "」", status: "ok"
    }, auditOwnerFor(memory.ownerId), actorOf(getUser(state, userId), userId)));
    return { ok: true, memory: memory };
  }

  // ============================================================
  // 检索打分
  // ============================================================
  function slotHintsFromQuery(query) {
    var q = String(query || "");
    var hints = [];
    if (/颜色|色彩/.test(q)) hints.push("favorite_color", "dislike_color");
    if (/水果/.test(q)) hints.push("favorite_fruit", "dislike_fruit");
    if (/食物|零食|吃的/.test(q)) hints.push("favorite_food", "dislike_food");
    if (/动物|宠物/.test(q)) hints.push("favorite_animal", "dislike_animal");
    if (/学科|科目/.test(q)) hints.push("favorite_subject", "dislike_subject");
    if (/过敏/.test(q)) hints.push("allergy:", "dietary:");
    if (/社团|兴趣小组/.test(q)) hints.push("club:");
    if (/职务|班干部|课代表|委员|班长|担任/.test(q)) hints.push("role");
    if (/我叫什么|我是谁|名字|称呼/.test(q)) hints.push("nickname");
    if (/讲题|学习方式|学习方法|怎么学|画图|图表|理解|应用题|记笔记|学习偏好/.test(q)) hints.push("explain_style", "answer_style");
    if (/回答风格|回答方式/.test(q)) hints.push("answer_style");
    if (/安排|计划|日程|提醒|比赛|活动|要做|要带|什么时候/.test(q)) hints.push("event:");
    if (/爱好|兴趣/.test(q)) hints.push("hobby:");
    // 泛问“喜欢什么”且没有具体类别时，命中全部偏好
    if (/喜欢/.test(q) && !hints.length) hints.push("favorite_", "dislike_", "hobby:");
    return hints;
  }
  function slotMatchesHintPrefix(slot, hint) {
    if (hint.endsWith("_") || hint.endsWith(":")) return slot.indexOf(hint) === 0;
    return slot === hint || slot.indexOf(hint + ":") === 0;
  }
  function computeRelevance(memory, query, hints, generic) {
    if (generic) return 1;
    var qt = Util.tokenize(query);
    var mt = Util.tokenize((memory.content || "") + " " + (memory.title || "") + " " + (memory.tags || []).join(" "));
    var lex = Util.overlapScore(qt, mt);
    var rel = Math.min(0.9, lex * 1.25);
    // slot hint 改为“保底”而非“天花板”：命中槽位的记忆至少拿到较高相关性，
    // 但词法相似度更高者仍可超出，避免同槽多条记忆都被顶到 0.95 后排序退化。
    if (hints.length) {
      var hintHit = false;
      hints.forEach(function (h) { if (slotMatchesHintPrefix(memory.slot, h)) hintHit = true; });
      if (hintHit) rel = Math.max(rel, 0.82);
    }
    return rel;
  }
  function retrieve(state, userId, query, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var limit = opts.limit || 5;
    var halfLife = opts.halfLifeDays || (state.settings && state.settings.halfLifeDays) || 30;
    var generic = /(你记得我什么|记得我什么|你了解我什么|我的记忆|你记住了我什么|关于我的记忆)/.test(String(query || ""));
    var hints = slotHintsFromQuery(query);
    var rows = [];
    // opts.accessible 为可选的内部预筛集合（须用同一 now 生成）；不传时行为与原实现一致
    var pool = opts.accessible != null ? opts.accessible : listAccessible(state, userId, { now: now });
    pool.forEach(function (m) {
      var rel = computeRelevance(m, query, hints, generic);
      if (rel < 0.16) return;
      var ageDays = Math.max(0, (now - (m.updatedAt || m.createdAt)) / DAY);
      var decay = 1 / (1 + ageDays / halfLife);
      var importance = m.importance / 5;
      var factor = 0.8 + importance * 0.4;
      var score = rel * decay * factor;
      if (score < 0.08) return;
      rows.push({
        memory: m, score: score, relevance: rel,
        breakdown: { relevance: rel, decay: decay, importance: m.importance, factor: factor, ageDays: ageDays }
      });
    });
    rows.sort(function (a, b) { return b.score - a.score || b.memory.updatedAt - a.memory.updatedAt; });
    var selected = rows.slice(0, limit);
    if (opts.touch) {
      selected.forEach(function (r) {
        r.memory.accessCount = (r.memory.accessCount || 0) + 1;
        r.memory.lastAccessedAt = now;
      });
    }
    return selected;
  }
  function buildMemoryContext(state, userId, query, opts) {
    var rows = retrieve(state, userId, query, opts);
    var user = getUser(state, userId);
    var lines = rows.map(function (r) {
      var m = r.memory;
      var who = m.ownerId === "class" ? "班级共享" : ((user ? user.name : "我") + "私有");
      return "- （" + who + "｜" + (Config.MEMORY_TYPES[m.type] || "记忆") + "｜" + (Config.PATH_LABELS[m.path] || "记忆") + "｜重要度 " + m.importance + "）" + m.content;
    });
    return { selected: rows, text: lines.length ? lines.join("\n") : "（没有检索到相关长期记忆）" };
  }

  // ============================================================
  // 维护与遗忘
  // ============================================================
  function evictionScore(m, now) {
    var ageDays = Math.max(0, (now - (m.lastAccessedAt || m.updatedAt || m.createdAt)) / DAY);
    var freshness = 1 / (1 + ageDays / 30);
    return (m.importance / 5) * 0.6 + Math.min(m.accessCount || 0, 5) / 5 * 0.4 + freshness * 0.15;
  }

  function runMaintenance(state, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var viewerId = opts.viewerId || state.currentUserId;
    var viewer = getUser(state, viewerId);
    var globalCapUser = opts.capacityPerUser != null ? opts.capacityPerUser : ((state.settings && state.settings.capacityPerUser) || 40);
    var globalCapClass = opts.capacityClass != null ? opts.capacityClass : 80;
    var report = {
      at: now, before: (state.memories || []).length,
      expired: [], merged: [], conflicts: [], evicted: [], remaining: 0,
      counts: { expired: 0, merged: 0, conflicts: 0, evicted: 0 }
    };
    var visibleItems = [];
    function visibleFor(ownerId) {
      if (ownerId === "class") return true;
      if (!viewer) return false;
      return ownerId === ownerOf(viewerId) || (viewer.role === "teacher" && ownerId === ownerOf(viewerId));
    }
    function addVisible(ownerId, kind, label) {
      if (visibleFor(ownerId)) visibleItems.push({ kind: kind, label: label, ownerId: ownerId });
    }

    // 1) 到期遗忘（TTL）
    (state.memories || []).slice().forEach(function (m) {
      if (m.status !== "active") return;
      if (m.expiresAt && m.expiresAt <= now) {
        var typeL = Config.MEMORY_TYPES[m.type] || "记忆";
        scrubAuditForMemory(state, m.id, m.type);
        scrubSessions(state, m.ownerId, memoryForgottenTexts(m));
        removeMemoryById(state, m.id);
        report.expired.push({ id: m.id, title: "一条「" + typeL + "」记忆", ownerId: m.ownerId, scope: m.scope });
        addVisible(m.ownerId, "expired", typeL);
        var au = auditOwnerFor(m.ownerId);
        logAudit(state, Object.assign({
          at: now, action: "expire", path: "system", actorId: "system", actorName: "系统",
          memoryId: null, title: "已遗忘的记忆", summary: "到期自动遗忘一条「" + typeL + "」记忆（TTL 到期，内容与对话副本已清除）",
          status: "ok", risk: null
        }, au));
      }
    });

    // 2) 去重合并（同 owner + slot + 内容）
    var groups = {};
    (state.memories || []).forEach(function (m) {
      var k = m.ownerId + "|" + m.slot + "|" + Util.normalizeContent(m.content);
      (groups[k] = groups[k] || []).push(m);
    });
    Object.keys(groups).forEach(function (k) {
      var list = groups[k];
      if (list.length < 2) return;
      list.sort(function (a, b) { return (b.version || 1) - (a.version || 1) || b.updatedAt - a.updatedAt || (b.reinforceCount || 0) - (a.reinforceCount || 0); });
      var keep = list[0];
      list.slice(1).forEach(function (other) {
        keep.createdAt = Math.min(keep.createdAt, other.createdAt);
        keep.accessCount = (keep.accessCount || 0) + (other.accessCount || 0);
        keep.reinforceCount = (keep.reinforceCount || 0) + (other.reinforceCount || 0);
        keep.importance = Math.max(keep.importance, other.importance);
        // 合并时保留最高置信度与全部来源，避免出处不可追溯
        keep.confidence = Math.max(keep.confidence || 0, other.confidence || 0);
        if (other.source) {
          keep.sources = (keep.sources || []).concat([other.source]);
          if (keep.source && (keep.source.trust || 0) < (other.source.trust || 0)) keep.source = other.source;
        }
        keep.pinned = !!(keep.pinned || other.pinned);
        keep.lastAccessedAt = Math.max(keep.lastAccessedAt || 0, other.lastAccessedAt || 0);
        keep.updatedAt = Math.max(keep.updatedAt || 0, other.updatedAt || 0);
        keep.tags = Array.from(new Set((keep.tags || []).concat(other.tags || []))).slice(0, 8);
        if (other.revisions && other.revisions.length) {
          keep.revisions = (keep.revisions || []).concat(other.revisions).sort(function (a, b) { return a.at - b.at; }).slice(-10);
        }
        removeMemoryById(state, other.id);
      });
      report.merged.push({ title: "一条「" + (Config.MEMORY_TYPES[keep.type] || "记忆") + "」记忆", ownerId: keep.ownerId, count: list.length - 1 });
      addVisible(keep.ownerId, "merged", Config.MEMORY_TYPES[keep.type] || "记忆");
      var auM = auditOwnerFor(keep.ownerId);
      logAudit(state, Object.assign({
        at: now, action: "merge", path: "system", actorId: "system", actorName: "系统",
        memoryId: keep.id, title: keep.title, summary: "合并 " + (list.length - 1) + " 条重复记忆「" + keep.title + "」",
        status: "ok", risk: null
      }, auM));
    });

    // 3) 冲突消解（同单值槽出现多条不同说法 → 保留最新，旧说法进修订）
    var slotGroups = {};
    (state.memories || []).forEach(function (m) {
      if (!isSingleSlot(m.slot)) return;
      var k = m.ownerId + "|" + m.slot;
      (slotGroups[k] = slotGroups[k] || []).push(m);
    });
    Object.keys(slotGroups).forEach(function (k) {
      var list = slotGroups[k];
      if (list.length < 2) return;
      list.sort(function (a, b) { return b.updatedAt - a.updatedAt || (b.version || 1) - (a.version || 1) || b.importance - a.importance; });
      var keep = list[0];
      list.slice(1).forEach(function (loser) {
        if (!normalizedSame(keep.content, loser.content)) {
          keep.revisions = keep.revisions || [];
          keep.revisions.push({
            at: loser.updatedAt, version: loser.version || 1, content: loser.content,
            value: loser.value == null ? null : loser.value, note: "冲突消解：旧说法",
            validFrom: loser.validFrom || loser.createdAt || loser.updatedAt,
            recordedAt: loser.updatedAt, validTo: now
          });
          // 按时间排序后再截取，避免 slice(-10) 截掉最新说法
          keep.revisions.sort(function (a, b) { return (a.at || 0) - (b.at || 0); });
          if (keep.revisions.length > 10) keep.revisions = keep.revisions.slice(-10);
          keep.version = Math.max(keep.version || 1, loser.version || 1);
        }
        keep.importance = Math.max(keep.importance, loser.importance);
        keep.pinned = !!(keep.pinned || loser.pinned);
        keep.accessCount = (keep.accessCount || 0) + (loser.accessCount || 0);
        removeMemoryById(state, loser.id);
      });
      report.conflicts.push({ title: "一条「" + (Config.MEMORY_TYPES[keep.type] || "记忆") + "」记忆", ownerId: keep.ownerId, count: list.length - 1 });
      addVisible(keep.ownerId, "conflicts", Config.MEMORY_TYPES[keep.type] || "记忆");
      var auC = auditOwnerFor(keep.ownerId);
      logAudit(state, Object.assign({
        at: now, action: "conflict", path: "system", actorId: "system", actorName: "系统",
        memoryId: keep.id, title: keep.title, summary: "冲突消解：保留「" + keep.title + "」的最新说法，旧说法移入修订记录",
        status: "ok", risk: null
      }, auC));
    });

    // 4) 容量淘汰（先过期已删 → 去重已完成 → 最后按“不重要 × 不常用”淘汰）
    var owners = Array.from(new Set((state.memories || []).map(function (m) { return m.ownerId; })));
    owners.forEach(function (ownerId) {
      var cap = ownerId === "class" ? globalCapClass : globalCapUser;
      var list = (state.memories || []).filter(function (m) { return m.ownerId === ownerId; });
      if (list.length <= cap) return;
      var candidates = list.filter(function (m) { return !m.pinned; }).sort(function (a, b) {
        return evictionScore(a, now) - evictionScore(b, now) || (a.lastAccessedAt || 0) - (b.lastAccessedAt || 0);
      });
      while (list.length > cap && candidates.length) {
        var victim = candidates.shift();
        var typeV = Config.MEMORY_TYPES[victim.type] || "记忆";
        scrubAuditForMemory(state, victim.id, victim.type);
        scrubSessions(state, ownerId, memoryForgottenTexts(victim));
        removeMemoryById(state, victim.id);
        list = list.filter(function (m) { return m.id !== victim.id; });
        report.evicted.push({ id: victim.id, title: "一条「" + typeV + "」记忆", ownerId: ownerId, scope: victim.scope });
        addVisible(ownerId, "evicted", typeV);
        var auE = auditOwnerFor(ownerId);
        logAudit(state, Object.assign({
          at: now, action: "evict", path: "system", actorId: "system", actorName: "系统",
          memoryId: null, title: "已遗忘的记忆", summary: "容量淘汰一条「" + typeV + "」记忆（不重要 × 不常用者优先，内容与对话副本已清除）",
          status: "ok", risk: null
        }, auE));
      }
    });

    report.remaining = (state.memories || []).length;
    report.counts.expired = report.expired.length;
    report.counts.merged = report.merged.reduce(function (n, x) { return n + x.count; }, 0);
    report.counts.conflicts = report.conflicts.reduce(function (n, x) { return n + x.count; }, 0);
    report.counts.evicted = report.evicted.length;
    report.visible = { items: visibleItems, expired: report.expired.filter(function (e) { return visibleFor(e.ownerId); }).length };

    state.lastMaintenanceByUser = state.lastMaintenanceByUser || {};
    state.lastMaintenanceByUser[viewerId] = {
      at: now, counts: report.counts, remaining: listAccessible(state, viewerId, { now: now }).length,
      visibleItems: visibleItems.slice(0, 12)
    };
    return report;
  }

  // ============================================================
  // 会话整合（把短期轨迹提炼为长期结论 + 摘要）
  // ============================================================
  function consolidateSession(state, userId, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var user = getUser(state, userId);
    if (!user) return { ok: false, message: "用户不存在" };
    var session = getSession(state, userId);
    var msgs = (session.messages || []).filter(function (m) { return m.role === "user"; });
    if (!msgs.length) return { ok: false, message: "本次会话还没有可整理的内容。" };
    var owner = ownerOf(userId);
    var trigger = opts.trigger || "manual";
    var ops = [];
    var record = { id: Util.uid("con"), at: now, userId: userId, sessionId: session.id, trigger: trigger, added: 0, updated: 0, reinforced: 0, pending: 0, skipped: 0, titles: [] };

    // 重新扫描本次会话里“非显式”的用户消息；相同内容只去重不重复强化
    msgs.forEach(function (msg) {
      if (msg.meta && (msg.meta.explicit || msg.meta.consolidated)) return;
      // 用消息发生的时刻解析“明天/本周X”等相对时间，而不是整理时刻，
      // 否则延迟整理会把日程到期日整体后移。
      var msgTime = (msg.at && msg.at <= now) ? msg.at : now;
      // 安全闸门：被判为 confirm/block 的消息不能靠“整理本次会话”绕过写入覆盖旧记忆
      if (msg.meta && (msg.meta.blocked || msg.meta.securityDecision === "block" || msg.meta.securityDecision === "confirm")) {
        record.skipped += 1; return;
      }
      var msgPrivacy = Privacy.analyze(msg.content || "");
      var msgSecurity = Security.inspect(msg.content || "", { sourceKind: "user" });
      if (msgSecurity.decision !== "allow") { record.skipped += 1; return; }
      var extracted = extract(msgPrivacy.sanitized || "", { now: msgTime, explicit: false });
      extracted.candidates.forEach(function (cand) {
        if (cand.op === "delete") return;
        // 候选二次核验（与自动路径一致），防止变形措辞绕过
        var cSec = Security.inspect(cand.content || "", { sourceKind: "user" });
        if (cSec.decision !== "allow") { record.skipped += 1; return; }
        var cls = Archive.findConflict(cand.content, state.classInfo);
        if (cls.isClassFact) { record.skipped += 1; return; }
        var res = upsertCandidate(state, cand, {
          now: now, userId: userId, ownerId: owner, path: "auto", sessionId: session.id,
          sourceKind: "auto", sourceLabel: "会话整理", trust: 0.9, silentDedupe: true
        });
        if (res.action === "add") { record.added += 1; record.titles.push(res.memory.title); ops.push(res.op); }
        else if (res.action === "update") { record.updated += 1; record.titles.push(res.memory.title); ops.push(res.op); }
        else if (res.action === "skip") record.skipped += 1;
      });
    });

    // 汇总本次会话触及的长期记忆
    var touchedIds = {};
    (session.messages || []).forEach(function (msg) {
      if (msg.meta && msg.meta.changedMemoryIds) msg.meta.changedMemoryIds.forEach(function (id) { touchedIds[id] = 1; });
    });
    ops.forEach(function (op) { if (op.memoryId) touchedIds[op.memoryId] = 1; });
    // 本会话新增/更新的记忆；同时预筛一次，供下方轻量检索复用（避免逐条消息重复全量过滤）
    var accessible = listAccessible(state, userId, { now: now });
    accessible.forEach(function (m) {
      if (m.ownerId === owner && m.sessionId === session.id) touchedIds[m.id] = 1;
    });
    var touched = Object.keys(touchedIds).map(function (id) {
      return (state.memories || []).find(function (m) { return m.id === id && canReadMemory(m, userId); });
    }).filter(Boolean);
    // 补充与本次用户消息相关、且已被自动整理的当前记忆标题
    if (!touched.length) {
      msgs.forEach(function (msg) {
        var rows = retrieve(state, userId, msg.content || "", { now: now, limit: 2, accessible: accessible });
        rows.forEach(function (r) { if (r.memory.ownerId === owner && touched.indexOf(r.memory) < 0) touched.push(r.memory); });
      });
    }
    var titles = Array.from(new Set(touched.map(function (m) { return m.title; }))).slice(0, 6);
    var activePersonal = listAccessible(state, userId, { now: now, scope: "personal" }).filter(function (m) { return m.ownerId === owner; });
    var summary;
    if (touched.length) {
      summary = "本次会话共 " + msgs.length + " 条用户消息，围绕「" + titles.join("、") + "」提炼出 " + touched.length + " 条稳定的长期记忆" +
        (record.added || record.updated ? "（本次整合新写入 " + record.added + " 条、更新 " + record.updated + " 条）" : "（此前已自动整理入库，本次核对无重复）") +
        "。当前你的个人长期记忆共 " + activePersonal.length + " 条。";
    } else {
      summary = "本次会话共 " + msgs.length + " 条用户消息，还没有提炼出稳定的长期结论——寒暄、提问和临时状态只留在短期轨迹里，这是正常的。";
    }

    record.skipped += 0;
    record.summary = summary;
    record.titles = titles;
    record.messageCount = msgs.length;
    state.consolidations = state.consolidations || [];
    state.consolidations.unshift(record);
    if (state.consolidations.length > 40) state.consolidations.length = 40;
    session.lastConsolidatedAt = now;
    session.summary = summary;
    logAudit(state, {
      at: now, action: "consolidate", path: trigger === "manual" ? "manual" : "auto", scope: "personal", ownerId: owner, audience: owner,
      title: "会话记忆整合", summary: "会话整合：" + msgs.length + " 条用户消息 → 新写入 " + record.added + "、更新 " + record.updated + "、待确认 " + record.pending + "、跳过重复 " + record.skipped,
      status: "ok", risk: null
    }, actorOf(user, userId));
    return { ok: true, record: record, message: summary, ops: ops, summary: record };
  }

  // ============================================================
  // 被遗忘权：彻底清空某个用户的个人数据
  // ============================================================
  function wipeUserData(state, userId, opts) {
    opts = opts || {};
    var now = opts.now || Date.now();
    var user = getUser(state, userId);
    var owner = ownerOf(userId);
    var removed = { memories: 0, pending: 0, consolidations: 0, audit: 0 };
    var keepSession = !!opts.keepSession;

    var keptMem = [];
    var forgottenTexts = [];
    (state.memories || []).forEach(function (m) {
      if (m.ownerId === owner) {
        removed.memories += 1;
        // 收集被删记忆的明文（含标题与修订），用于级联擦除会话里的残留
        memoryForgottenTexts(m).forEach(function (t) { forgottenTexts.push(t); });
      } else keptMem.push(m);
    });
    state.memories = keptMem;

    var keptPend = [];
    (state.pending || []).forEach(function (p) {
      if (p.ownerId === owner) removed.pending += 1; else keptPend.push(p);
    });
    state.pending = keptPend;

    var keptCon = [];
    (state.consolidations || []).forEach(function (c) {
      if (c.userId === userId) removed.consolidations += 1; else keptCon.push(c);
    });
    state.consolidations = keptCon;
    if (state.credentials) delete state.credentials[userId];

    var keptAudit = [];
    (state.audit || []).forEach(function (e) {
      // 凡是与该用户相关（本人操作、以本人为对象、本人私有）的记录都删除，
      // 仅保留 scope=class 的公共审计（不含任何明文隐私）。
      var isClass = e.scope === "class";
      var related = !isClass && (e.ownerId === owner || e.actorId === userId || e.audience === owner);
      if (related) removed.audit += 1; else keptAudit.push(e);
    });
    state.audit = keptAudit;
    // 维护计数里也可能残留该用户的可见项，一并清除
    if (state.lastMaintenanceByUser && state.lastMaintenanceByUser[userId]) delete state.lastMaintenanceByUser[userId];

    if (!keepSession) {
      state.sessions[userId] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
    } else {
      // 保留会话时也要擦除已删记忆的明文残留，否则“被遗忘权”不完整
      scrubSessions(state, owner, forgottenTexts);
    }
    logAudit(state, {
      at: now, action: "wipe", path: "manual", scope: "personal", ownerId: owner, audience: owner,
      title: "被遗忘权", summary: "彻底删除个人数据：记忆 " + removed.memories + " 条、待确认 " + removed.pending + " 条、会话摘要 " + removed.consolidations + " 条、相关日志 " + removed.audit + " 条（班级共享数据不受影响）",
      status: "ok", risk: null
    }, actorOf(user, userId));
    return { ok: true, removed: removed };
  }

  // ============================================================
  // 统计
  // ============================================================
  function memoryStats(state, userId, now) {
    now = now || Date.now();
    var accessible = listAccessible(state, userId, { now: now });
    var owner = ownerOf(userId);
    var personal = accessible.filter(function (m) { return m.ownerId === owner; });
    var cls = accessible.filter(function (m) { return m.ownerId === "class"; });
    var byPath = {};
    accessible.forEach(function (m) { byPath[m.path] = (byPath[m.path] || 0) + 1; });
    var expiring = accessible.filter(function (m) { return m.expiresAt && m.expiresAt > now && m.expiresAt - now <= 7 * DAY; });
    var audit = getVisibleAudit(state, userId);
    var ops = { explicit: 0, auto: 0, redacted: 0, blocked: 0, maintenance: 0 };
    audit.forEach(function (e) {
      if (e.path === "explicit" && ["add", "update", "delete", "reinforce", "wipe"].indexOf(e.action) >= 0) ops.explicit += 1;
      if (e.path === "auto" && ["add", "update", "delete", "reinforce"].indexOf(e.action) >= 0) ops.auto += 1;
      if (e.action === "redact" || e.action === "reject_pii") ops.redacted += 1;
      if (e.status === "blocked") ops.blocked += 1;
      if (["expire", "merge", "conflict", "evict", "maintenance"].indexOf(e.action) >= 0) ops.maintenance += 1;
    });
    return {
      total: accessible.length, personal: personal.length, class: cls.length,
      pending: listPendingFor(state, userId).length,
      expiring: expiring.length, expiringSoon: expiring.slice(0, 5),
      byPath: byPath, ops: ops,
      capacity: { used: personal.length, max: (state.settings && state.settings.capacityPerUser) || 40 },
      session: getSession(state, userId),
      lastMaintenance: state.lastMaintenanceByUser && state.lastMaintenanceByUser[userId] || null
    };
  }

  return {
    // 基础
    ownerOf: ownerOf, getUser: getUser, getSession: getSession, logAudit: logAudit, verifyAuditChain: verifyAuditChain,
    canReadMemory: canReadMemory, canEditMemory: canEditMemory, listAccessible: listAccessible,
    listPendingFor: listPendingFor, getVisibleAudit: getVisibleAudit,
    // 抽取与解析
    parseExplicit: parseExplicit, extractFromClause: extractFromClause, extract: extract, extractCandidates: extractCandidates,
    slotHintsFromQuery: slotHintsFromQuery, parseTimeOffset: parseTimeOffset, eventDeadline: eventDeadline,
    // 双路径
    handleExplicit: handleExplicit, autoOrganize: autoOrganize, upsertCandidate: upsertCandidate,
    resolveDeleteTargets: resolveDeleteTargets,
    // 维护 / 整合
    runMaintenance: runMaintenance, consolidateSession: consolidateSession, evictionScore: evictionScore,
    // 手动操作
    addManual: addManual, updateMemoryManual: updateMemoryManual, forgetMemory: forgetMemory, togglePin: togglePin,
    approvePending: approvePending, rejectPending: rejectPending,
    // 检索与隐私
    retrieve: retrieve, buildMemoryContext: buildMemoryContext, wipeUserData: wipeUserData, memoryStats: memoryStats
  };
});
