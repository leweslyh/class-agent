/* ============================================================
 * entities.js — 结构化实体记忆层（借鉴 Claude Code 实体记忆 / Graphiti 别名解析）
 * 把班级档案里的“人”建成一等公民索引：姓名 / 拼音 / 首字母 / 学号 / 职务 / 值日，
 * 让“刘程玥是谁”“liuchengyue是谁”“30号是谁”都能定位到同一实体。
 * 纯函数、零外部依赖，浏览器与 Node 共用。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./util.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.Entities = factory(root.CK.Util);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util) {
  "use strict";

  // 本班花名册用字 → 拼音（含多音字按姓名场景取值）。覆盖不到的字返回空串。
  var PINYIN = {
    "谷": "gu", "一": "yi", "凡": "fan", "刘": "liu", "恒": "heng", "瑞": "rui",
    "黎": "li", "知": "zhi", "然": "ran", "赵": "zhao", "梓": "zi", "汐": "xi",
    "李": "li", "念": "nian", "忱": "chen", "张": "zhang", "仁": "ren", "曦": "xi",
    "吕": "lv", "萱": "xuan", "陈": "chen", "熠": "yi", "桐": "tong", "浩": "hao",
    "辰": "chen", "圣": "sheng", "欣": "xin", "景": "jing", "浩": "hao", "行": "xing",
    "清": "qing", "瑶": "yao", "马": "ma", "米": "mi", "阳": "yang", "孙": "sun",
    "卓": "zhuo", "平": "ping", "悦": "yue", "冯": "feng", "跃": "yue", "谢": "xie",
    "宗": "zong", "尹": "yin", "高": "gao", "碧": "bi", "程": "cheng", "玥": "yue",
    "雨": "yu", "于": "yu", "楠": "nan", "崔": "cui", "杨": "yang", "奕": "yi",
    "书": "shu", "欢": "huan", "振": "zhen", "宇": "yu", "思": "si", "远": "yuan",
    "贺": "he", "静": "jing", "怡": "yi", "佳": "jia", "宁": "ning", "舟": "zhou",
    "子": "zi", "越": "yue", "明": "ming", "晓": "xiao", "红": "hong", "丽": "li",
    "华": "hua", "强": "qiang", "敏": "min", "静": "jing", "文": "wen", "博": "bo",
    "凯": "kai", "欣": "xin", "睿": "rui", "嘉": "jia", "玮": "wei", "皓": "hao"
  };

  function pinyinOf(name) {
    var full = "", initial = "";
    for (var i = 0; i < name.length; i++) {
      var p = PINYIN[name[i]] || "";
      full += p;
      initial += p ? p[0] : "";
    }
    return { full: full, initial: initial };
  }

  /* 从 classInfo 构建实体索引。返回 { byId, all, resolve(text) }。
   * 每个实体：{ no, name, identity, pinyin, initial, role, dutyDays, aliases[] } */
  function buildIndex(info) {
    info = info || {};
    var students = info.students || [];
    var monitors = info.monitors || [];
    var duty = (info.duty && info.duty.days) || [];
    var teachers = info.teachers || [];
    var byName = {};
    var all = students.map(function (st) {
      var py = pinyinOf(st.name);
      var role = monitors.find(function (m) { return m.name === st.name; });
      var dutyDays = duty.filter(function (d) { return d.students.indexOf(st.name) >= 0; }).map(function (d) { return d.day; });
      var e = {
        type: "student", no: st.no, name: st.name, identity: st.identity || "学生",
        pinyin: py.full, initial: py.initial, role: role ? role.role : "", dutyDays: dutyDays,
        aliases: []
      };
      e.aliases.push(st.name, String(st.no) + "号", String(st.no));
      if (py.full) e.aliases.push(py.full);
      if (py.initial) e.aliases.push(py.initial);
      byName[st.name] = e;
      return e;
    });
    // 老师实体（含班主任）
    teachers.forEach(function (t) {
      var py = pinyinOf(t.name);
      var e = { type: "teacher", name: t.name, subject: t.subject, identity: t.subject + "老师",
        pinyin: py.full, initial: py.initial, role: "", dutyDays: [], aliases: [t.name, t.subject + "老师"] };
      if (py.full) e.aliases.push(py.full);
      if (py.initial) e.aliases.push(py.initial);
      if (t.note && /班主任/.test(t.note)) e.aliases.push("班主任");
      all.push(e);
    });

    function normalize(s) {
      return String(s == null ? "" : s).toLowerCase().replace(/[\s\-_·]/g, "");
    }
    // 在文本里找实体：优先长别名（避免“刘”先命中），精确子串匹配
    function resolve(text) {
      var t = normalize(text);
      var hits = [];
      all.forEach(function (e) {
        e.aliases.slice().sort(function (a, b) { return normalize(b).length - normalize(a).length; }).forEach(function (alias) {
          var a = normalize(alias);
          if (!a || hits.some(function (h) { return h.entity === e; })) return;
          if (t.indexOf(a) >= 0) hits.push({ entity: e, alias: alias, score: a.length });
        });
      });
      hits.sort(function (a, b) { return b.score - a.score; });
      return hits.length ? hits[0] : null;
    }
    return { byName: byName, all: all, resolve: resolve, pinyinOf: pinyinOf };
  }

  return { buildIndex: buildIndex, pinyinOf: pinyinOf, PINYIN: PINYIN };
});
