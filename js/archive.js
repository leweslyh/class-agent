/* ============================================================
 * archive.js — 班级档案：格式化、查询辅助、与班级事实冲突检查
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./util.js"));
  else { root.CK = root.CK || {}; root.CK.Archive = factory(root.CK.Util); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util) {
  "use strict";

  var DAY_NAMES = ["周一", "周二", "周三", "周四", "周五"];
  var SUBJECTS = ["语文", "数学", "英语", "科学", "音乐", "美术", "信息技术", "体育", "班会", "阅读", "劳动", "劳动实践", "自习"];

  function clone(obj) { return Util.clone(obj); }

  function formatRoutine(info) {
    return (info.routine || []).map(function (r) { return r.time + " " + r.event; }).join("；");
  }

  function formatScheduleText(info) {
    var days = info.timetable && info.timetable.days || [];
    return days.map(function (d, di) {
      var am = d.subjects.slice(0, 4).join("、");
      var pm = d.subjects.slice(4, 6).join("、");
      return d.day + "：上午 " + am + "；下午 " + pm;
    }).join("。");
  }

  function formatClassInfo(info, opts) {
    info = info || {};
    opts = opts || {};
    var includeRoster = opts.includeRoster !== false;
    var lines = [];
    lines.push("【基本信息】" + info.school + " " + info.className + "（" + info.shortName + "）；班级口号：" + info.slogan + "；班训：" + info.motto + "；人数：" + info.classSize + "；教室：" + info.classroom + "；建班时间：" + info.established + "。");
    lines.push("【班主任】" + info.teacher + "；办公室：" + info.teacherOffice + "；答疑时间：" + info.teacherOfficeHours + "。");
    lines.push("【信息发布】" + info.channel);
    lines.push("【日常作息】" + formatRoutine(info) + "。");
    lines.push("【课程表】" + formatScheduleText(info) + "。");
    lines.push("【值日安排】" + (info.duty && info.duty.days || []).map(function (d) { return d.day + "：" + d.students.join("、"); }).join("；") + "。值日规则：" + (info.duty && info.duty.rule || ""));
    lines.push("【班干部与课代表】" + (info.monitors || []).map(function (m) { return m.role + "：" + m.name + "（" + m.duty + "）"; }).join("；") + "。");
    // 学生名单含姓名与学号，属于个人隐私；仅本地展示，默认不进入发往外部模型的知识底座。
    if (includeRoster) lines.push("【学生名单】" + (info.students || []).map(function (st) { return st.no + "." + st.name + "（" + st.identity + "）"; }).join("；") + "。");
    lines.push("【任课老师】" + (info.teachers || []).map(function (t) { return t.subject + "：" + t.name + "（" + t.note + "）"; }).join("；") + "。");
    lines.push("【班级公约】" + (info.rules || []).map(function (r, i) { return "(" + (i + 1) + ") " + r; }).join(" "));
    lines.push("【班级通知】" + (info.notices || []).map(function (n) { return "[" + n.tag + "] " + n.title + "：" + n.detail; }).join(" "));
    lines.push("【近期活动】" + (info.events || []).map(function (e) { return e.title + "（" + e.when + "）：" + e.detail; }).join(" "));
    var c = info.corners || {};
    lines.push("【班级文化与支持】" + info.theme + " 图书角：" + (c.reading || "") + " 心语信箱：" + (c.wishBox || "") + " 学习互助：" + (c.buddy || "") + " 班费：" + (c.classFund || "") + " 班级荣誉：" + (c.honors || []).join("；") + "。");
    return lines.join("\n");
  }

  function getDayIndex(dayName) {
    return DAY_NAMES.indexOf(dayName);
  }

  function findConflict(text, info) {
    var s = String(text || "");
    info = info || {};
    var result = { isClassFact: false, conflict: false, official: "", reason: "" };
    if (!s) return result;

    function setConflict(official, reason) {
      result.conflict = true;
      if (!result.official) { result.official = official; result.reason = reason; }
    }

    var startsClass = /^(我们班|咱们班|本班|班级|五年级X班|五X班)/.test(s);

    // 班主任 / 语文老师
    var officialName = (info.teacher || "").split("（")[0];
    var m = s.match(/(?:班主任|语文老师)(?:是|为|叫)?\s*([\u4e00-\u9fa5]{2,4})(?:老师)?/);
    if (m) {
      result.isClassFact = true;
      var claimed = m[1].replace(/老师$/, "");
      if (officialName && claimed !== officialName) {
        setConflict("班主任是" + officialName + "（教语文）", "说法与班级档案不一致");
      }
    }
    // 各科老师
    (info.teachers || []).forEach(function (t) {
      if (t.subject === "语文") return; // 由班主任条目覆盖
      var rx = new RegExp(t.subject + "(?:老师|教师)?(?:是|为|叫)\\s*([\\u4e00-\\u9fa5]{2,4})(?:老师)?");
      var mm = s.match(rx);
      if (mm) {
        result.isClassFact = true;
        var claimedName = mm[1].replace(/老师$/, "");
        if (claimedName !== t.name) setConflict(t.subject + "老师是" + t.name, "说法与班级档案不一致");
      }
    });
    // 班干部 / 课代表
    (info.monitors || []).forEach(function (mon) {
      if (mon.role.length > 6) return;
      var rx = new RegExp(mon.role.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?:是|为|叫)\\s*([\\u4e00-\\u9fa5]{2,3})");
      var mm = s.match(rx);
      if (mm) {
        result.isClassFact = true;
        if (mm[1] !== mon.name) setConflict(mon.role + "是" + mon.name, "说法与班级档案不一致");
      }
    });
    // 教室
    var cm = s.match(/教室(?:在|是|位于)?\s*([^，。；,.;!?！？\n]{2,24})/);
    if (cm && startsClass) {
      result.isClassFact = true;
      var officialRoom = (info.classroom.match(/([A-Za-z0-9X]+教室)/) || [null, ""])[1] || "X05教室";
      if (cm[1].indexOf(officialRoom) < 0) setConflict("教室在" + info.classroom, "说法与班级档案不一致");
    }
    // 周三下午课程（用于演示档案冲突：官方为信息技术、阅读）
    var dm = s.match(/(周一|周二|周三|周四|周五)(上午|下午)(?:有|上|是|安排了?)?\s*([^，。；,.;!?！？\n]{2,30})/);
    if (dm) {
      var dayIdx = DAY_NAMES.indexOf(dm[1]);
      var day = info.timetable && info.timetable.days && info.timetable.days[dayIdx];
      if (day) {
        var partSubjects = dm[2] === "上午" ? day.subjects.slice(0, 4) : day.subjects.slice(4, 6);
        var claim = dm[3].replace(/课$/, "");
        var mentionsSubjects = SUBJECTS.filter(function (sub) { return claim.indexOf(sub) >= 0; });
        if (mentionsSubjects.length) {
          result.isClassFact = true;
          var clash = mentionsSubjects.filter(function (sub) { return partSubjects.indexOf(sub) < 0; });
          if (clash.length) {
            setConflict("课程表：" + dm[1] + dm[2] + "是" + partSubjects.join("、"), "说法与班级课程表不一致");
          }
        }
      }
    }
    // 周五放学时间
    var fm = s.match(/周五.{0,8}?(\d{1,2})[:：](\d{2})\s*放学/);
    if (fm) {
      result.isClassFact = true;
      if (!(parseInt(fm[1], 10) === 15 && parseInt(fm[2], 10) === 40)) {
        setConflict("周五 15:40 放学", "说法与班级作息不一致");
      }
    }
    // 班级人数
    var nm = s.match(/(?:我们班|本班|班级)(?:一共)?有?\s*(\d{1,3})\s*(?:个)?(?:人|名同学)/);
    if (nm) {
      result.isClassFact = true;
      var officialCountMatch = (info.classSize || "").match(/\d+/);
      var officialCount = officialCountMatch ? parseInt(officialCountMatch[0], 10) : 34;
      if (parseInt(nm[1], 10) !== officialCount) setConflict("班级人数：" + info.classSize, "说法与班级档案不一致");
    }
    if (startsClass) result.isClassFact = true;
    return result;
  }

  /* 离线检索：按关键词在一组对象里找最匹配的（用于通知 / 活动 / 老师等） */
  function searchList(list, query, fields) {
    fields = fields || ["title", "detail", "tag", "when", "name", "subject", "note", "role", "duty"];
    var tokens = Util.tokenize(query);
    var rows = (list || []).map(function (item, idx) {
      var hay = fields.map(function (f) { return item[f] || ""; }).join(" ");
      var rowTokens = Util.tokenize(hay);
      var score = 0;
      tokens.forEach(function (t) {
        if (hay.indexOf(t) >= 0) score += 2;
        else if (rowTokens.indexOf(t) >= 0) score += 1;
      });
      // 直接子串命中中文关键词的额外加权
      var q = query.replace(/[？?。！!，,]/g, "");
      SUBJECTS.concat(["秋游", "家长会", "升旗", "跳绳", "图书", "小论文", "读书", "分享会", "一帮一", "机器人", "共读", "草房子"]).forEach(function (kw) {
        if (q.indexOf(kw) >= 0 && hay.indexOf(kw) >= 0) score += 4;
      });
      return { item: item, idx: idx, score: score };
    }).filter(function (r) { return r.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    return rows;
  }

  /* 班主任对话式修改班级档案：把自然语言更正映射到 classInfo 的具体字段。
   * 入参 text 是显式指令（如“把班主任改成王强”“教室改到三楼 X06”“把班长换成李明”）。
   * 返回 {ok, field, before, after, official}；无法识别返回 {ok:false}。 */
  // 问句绝不能被当成“修改档案”指令：“语文课代表是谁 / 谁是班长 / 周一第二节是什么课”
  function looksLikeQuestion(s) {
    return /[？?]\s*$/.test(s) ||
      /(是谁|谁是|是什么|什么是|哪天|哪个|哪些|哪里|在哪|多少|几点|怎么|为什么|吗|呢)[？?]?\s*$/.test(s) ||
      /^(谁|什么|哪|怎么|为什么)/.test(s);
  }
  // 疑问词不能作为“新值”：把班长改成“谁”显然是问句，不是修改
  function isInterrogativeValue(v) {
    return /^(谁|什么|哪|哪个|哪些|哪里|怎么|为什么|多少|几|吗|呢|啥)[？?]?$/.test(String(v || "").trim());
  }

  function applyClassEdit(info, text) {
    var s = String(text || "").trim();
    info = info || {};
    if (looksLikeQuestion(s)) return { ok: false };

    // ---- 课程表：周一~周五 第N节（上午/下午）改成某科目 ----
    // 支持“将周一第二节课改成语文课”“周三由数学换成语文”“周五下午第一节改为阅读”
    var dayWords = { "一": "周一", "二": "周二", "三": "周三", "四": "周四", "五": "周五", "六": "周六", "日": "周日", "天": "周日" };
    var tm = s.match(/(?:把|将)?\s*(?:课程表|课表里?的?|时间表)?\s*(周[一二三四五六日天]|星期[一二三四五六日天])\s*(上午|下午)?\s*(?:第)?\s*([一二三四五六1-6])\s*节(?:课)?\s*(?:由\s*[^，。；,.;!?！？\n]{1,12}?\s*)?(?:改成|改为|换成|调整为|调成)\s*([^，。；,.;!?！？\n]{1,12})/);
    if (tm) {
      var dayName = dayWords[tm[1].replace(/^(周|星期)/, "")];
      var dayIdx = dayName ? DAY_NAMES.indexOf(dayName) : -1;
      var periodBase = parseInt(tm[3], 10) || ({ 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }[tm[3]] || 0);
      // “下午第一节”= 第五节课；上午直接按节次
      var period = tm[2] === "下午" ? periodBase + 4 : periodBase;
      var claim = tm[4].replace(/课$/, "").trim();
      // 科目匹配：取最长的已知科目，避免“劳动实践”被“劳动”截断
      var sub = SUBJECTS.filter(function (x) { return claim.indexOf(x) >= 0; })
        .sort(function (a, b) { return b.length - a.length; })[0];
      var days = (info.timetable && info.timetable.days) || [];
      var day = days[dayIdx];
      if (day && day.subjects && period >= 1 && period <= day.subjects.length && sub) {
        var before = day.subjects[period - 1];
        day.subjects[period - 1] = sub;
        return { ok: true, field: dayName + "第" + period + "节课", before: before, after: sub, official: before };
      }
    }

    // 统一抽取“把 X 改成/换成/改为 Y”——只认明确修改动词，不再把“X 是 Y”当修改，
    // 否则“语文课代表是谁 / 班长是谁”这类问句会被误判成档案修改。
    var m = s.match(/(?:把|将|请|帮我)?\s*(班主任|语文老师|数学老师|英语老师|科学老师|音乐老师|美术老师|信息技术老师|体育老师|班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员|教室|班级人数|班主任办公室|答疑时间)\s*(?:改成|改为|换成|改到|调整为|调为|调到)\s*([^，。；,.;!?！？\n]{1,30})/);
    if (!m) return { ok: false };
    var field = m[1], val = String(m[2]).trim().replace(/[。！？；]$/, "");
    if (!val || isInterrogativeValue(val)) return { ok: false };

    function done(f, before, after) {
      return { ok: true, field: f, before: before, after: after, official: before };
    }
    // 班主任
    if (field === "班主任") {
      var before = info.teacher || "";
      var keep = (before.match(/[（(].*$/) || [""])[0];
      info.teacher = val + keep;
      return done("班主任", before, info.teacher);
    }
    // 各科老师（含语文，语文老师即班主任的任教科目，单独字段）
    var teachers = info.teachers || [];
    var subject = field.replace(/老师$/, "");
    if (/(语文|数学|英语|科学|音乐|美术|信息技术|体育)/.test(field)) {
      var t = teachers.find(function (x) { return x.subject === subject; });
      if (t) { var tb = t.name; t.name = val; return done(subject + "老师", tb, val); }
      if (subject === "语文") { var cb = info.teacher || ""; var kp = (cb.match(/[（(].*$/) || [""])[0]; info.teacher = val + kp; return done("班主任", cb, info.teacher); }
    }
    // 班干部 / 课代表
    var monitors = info.monitors || [];
    var mon = monitors.find(function (x) { return x.role === field; });
    if (mon) { var mb = mon.name; mon.name = val; return done(field, mb, val); }
    // 教室
    if (field === "教室") { var rb = info.classroom || ""; info.classroom = val; return done("教室", rb, val); }
    // 班级人数
    if (field === "班级人数") { var nb = info.classSize || ""; info.classSize = val + " 人（示例教学班）"; return done("班级人数", nb, info.classSize); }
    // 班主任办公室
    if (field === "班主任办公室") { var ob = info.teacherOffice || ""; info.teacherOffice = val; return done("班主任办公室", ob, val); }
    // 答疑时间
    if (field === "答疑时间") { var hb = info.teacherOfficeHours || ""; info.teacherOfficeHours = val; return done("答疑时间", hb, val); }
    return { ok: false };
  }

  function summarize(info) {
    return {
      days: (info.timetable && info.timetable.days || []).length,
      periods: (info.timetable && info.timetable.periodTimes || []).length,
      monitors: (info.monitors || []).length,
      teachers: (info.teachers || []).length,
      rules: (info.rules || []).length,
      notices: (info.notices || []).length,
      events: (info.events || []).length
    };
  }

  return {
    DAY_NAMES: DAY_NAMES,
    SUBJECTS: SUBJECTS,
    clone: clone,
    formatRoutine: formatRoutine,
    formatScheduleText: formatScheduleText,
    formatClassInfo: formatClassInfo,
    getDayIndex: getDayIndex,
    findConflict: findConflict,
    applyClassEdit: applyClassEdit,
    searchList: searchList,
    summarize: summarize
  };
});
