/* ============================================================
 * responder.js — 离线应答器（本地模式）
 * 1) 班级事务：课表 / 作息 / 值日 / 班干部 / 老师 / 通知 / 活动 / 公约 / 文化
 * 2) 个人记忆：偏好 / 过敏 / 职务 / 社团 / 安排 / 学习方式
 * 3) 对话编排：综合显式指令回执、自动整理回执、隐私提醒与安全拒答
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./util.js"), require("./privacy.js"), require("./archive.js"), require("./memory.js"), require("./entities.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.Responder = factory(root.CK.Util, root.CK.Privacy, root.CK.Archive, root.CK.Memory, root.CK.Entities);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util, Privacy, Archive, Memory, Entities) {
  "use strict";

  var DAY_NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  var CN_NUM = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6 };

  function isQuestion(text) {
    return /[？?]\s*$/.test(text) || /(吗|呢|么|什么|哪|谁|怎么|为什么|多少|几|几点|哪些|是不是|有没有)/.test(text);
  }

  // ============================================================
  // 日期 / 星期解析
  // ============================================================
  function parseDayQuery(text, now) {
    var s = String(text || "");
    if (/大后天/.test(s)) return { offset: 3, label: "大后天", weekday: Util.weekdayIndex(now + 3 * Util.DAY), relative: true };
    if (/后天/.test(s)) return { offset: 2, label: "后天", weekday: Util.weekdayIndex(now + 2 * Util.DAY), relative: true };
    if (/明天|明早|明晚|明日/.test(s)) return { offset: 1, label: "明天", weekday: Util.weekdayIndex(now + Util.DAY), relative: true };
    if (/今天|今日|今晚|今早/.test(s)) return { offset: 0, label: "今天", weekday: Util.weekdayIndex(now), relative: true };
    if (/周末/.test(s)) {
      var diff = (6 - Util.weekdayIndex(now) + 7) % 7;
      return { offset: diff, label: "周末（周六）", weekday: 6 };
    }
    var m = s.match(/(下下|下|本|这)?个?(?:周|星期)([一二三四五六日天])/);
    if (m) {
      var rawPrefix = m[1] || "";
      var prefix = rawPrefix ? rawPrefix + "周" : "";
      var target = CN_NUM[m[2]] || (m[2] === "日" || m[2] === "天" ? 7 : null);
      if (target) {
        var cur = Util.weekdayIndex(now);
        var d;
        if (prefix === "下周") d = (7 - cur) + target;
        else if (prefix === "下下周") d = (14 - cur) + target;
        else if (prefix === "本周" || prefix === "这周") d = target - cur;
        else d = (target - cur + 7) % 7;
        return { offset: d, label: (rawPrefix || "") + "周" + m[2], weekday: target, relative: false };
      }
    }
    return null;
  }

  // ============================================================
  // 班级查询
  // ============================================================
  function routineMatches(info, text) {
    var s = String(text || "");
    var events = (info.routine || []).map(function (r) { return { time: r.time, event: r.event }; });
    function pick(rx) { return events.filter(function (r) { return rx.test(r.event); }); }
    if (/几点放学|什么时候放学|放学时间|放学.*几点/.test(s)) {
      var dismiss = pick(/^放学/);
      return { lines: dismiss.map(function (r) { return r.time + " " + r.event; }), note: "16:00—16:30 是整理与值日时间；周五 15:40 放学。" };
    }
    if (/几点到校|几点上学|什么时候到校|到校时间|早上几点到/.test(s)) {
      return { lines: pick(/到校/).map(function (r) { return r.time + " " + r.event; }), note: "到校后 08:00—08:20 是早读。" };
    }
    if (/午休|中午休息/.test(s)) {
      return { lines: pick(/午休/).map(function (r) { return r.time + " " + r.event; }), note: "午休共 50 分钟；12:00—12:40 是午餐时间。" };
    }
    if (/午餐|午饭|吃饭/.test(s)) return { lines: pick(/午餐/).map(function (r) { return r.time + " " + r.event; }) };
    if (/早读/.test(s)) return { lines: pick(/早读/).map(function (r) { return r.time + " " + r.event; }) };
    if (/大课间|跑操|广播操/.test(s)) return { lines: pick(/大课间/).map(function (r) { return r.time + " " + r.event; }) };
    if (/课后|社团时间|几点下课/.test(s)) {
      var after = pick(/课后时光/);
      return { lines: after.map(function (r) { return r.time + " " + r.event; }), note: "之后 16:00—16:30 整理与值日，16:30 放学（周五 15:40）。" };
    }
    if (/作息|时间表|一天.*安排/.test(s)) return { lines: events.map(function (r) { return r.time + " " + r.event; }) };
    return null;
  }

  function scheduleQuery(text, info, now, user) {
    var s = String(text || "");
    var trigger = /(课表|课程表|有什么课|有哪些课|什么课|哪些课|上什么课|第几节|哪一?节|有.{0,6}课吗|有课吗|几点上课|什么时候上课|哪天|周几|星期几)/.test(s);
    if (!trigger) return null;
    if (!/(课|节|课表|课程)/.test(s)) return null;

    var dq = parseDayQuery(s, now);
    var day = dq || { offset: 0, label: "今天", weekday: Util.weekdayIndex(now), relative: true };
    var dayInfo = info.timetable.days[day.weekday - 1];
    var periods = info.timetable.periodTimes;

    // 找学科
    var subjects = [];
    Archive.SUBJECTS.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (sub) {
      if (s.indexOf(sub) >= 0 && !subjects.some(function (x) { return x.indexOf(sub) >= 0; })) subjects.push(sub);
    });

    // “哪天有美术课” / “周几有体育课”
    if (subjects.length && /(哪天|周几|星期几|哪一天|哪几天)/.test(s) && !/第几节|哪一节/.test(s)) {
      var found = [];
      info.timetable.days.forEach(function (d) {
        subjects.forEach(function (sub) {
          if (d.subjects.indexOf(sub) >= 0) found.push({ day: d.day, sub: sub, idx: d.subjects.indexOf(sub) });
        });
      });
      if (!found.length) return { reply: "课程表里没有找到" + subjects.join("、") + "课。", intent: "schedule", sources: ["课程表"] };
      var bySub = {};
      found.forEach(function (f) { (bySub[f.sub] = bySub[f.sub] || []).push(f.day + "第" + ["一", "二", "三", "四", "五", "六"][f.idx] + "节"); });
      return {
        reply: Object.keys(bySub).map(function (sub) { return sub + "课在：" + bySub[sub].join("、") + "。"; }).join("\n"),
        intent: "schedule", sources: ["课程表"]
      };
    }

    if (!dayInfo) {
      return { reply: day.label + "是周末，没有课程安排。", intent: "schedule", sources: ["课程表"] };
    }

    function fmtPeriod(idx) {
      return "第" + ["一", "二", "三", "四", "五", "六"][idx] + "节 " + periods[idx].time + " " + dayInfo.subjects[idx];
    }

    // 具体第几节
    var pm = s.match(/第([一二三四五六1-6])节/);
    var part = /上午|早上/.test(s) ? "am" : (/下午/.test(s) ? "pm" : null);

    // 某天有没有某科 / 某科在第几节
    if (subjects.length && !/课表|课程表/.test(s)) {
      var hits = [];
      dayInfo.subjects.forEach(function (sub, idx) {
        if (subjects.indexOf(sub) >= 0) hits.push(idx);
      });
      if (hits.length) {
        return {
          reply: day.label + "（" + dayInfo.day + "）有" + subjects.join("、") + "课：" + hits.map(fmtPeriod).join("；") + "。",
          intent: "schedule", sources: ["课程表"]
        };
      }
      // 给出最近的其他安排
      var otherDays = [];
      info.timetable.days.forEach(function (d) {
        if (d.day === dayInfo.day) return;
        d.subjects.forEach(function (sub, idx) {
          if (subjects.indexOf(sub) >= 0) otherDays.push(d.day + "第" + ["一", "二", "三", "四", "五", "六"][idx] + "节");
        });
      });
      return {
        reply: day.label + "（" + dayInfo.day + "）没有" + subjects.join("、") + "课，当天安排是" + (part === "pm" ? dayInfo.subjects.slice(4).join("、") : (part === "am" ? dayInfo.subjects.slice(0, 4).join("、") : dayInfo.subjects.join("、"))) + "。" + (otherDays.length ? "这门课安排在：" + otherDays.join("、") + "。" : ""),
        intent: "schedule", sources: ["课程表"]
      };
    }

    if (pm) {
      var pi = CN_NUM[pm[1]] - 1;
      if (part === "pm" && pi < 4) return { reply: "第" + pm[1] + "节在上午，不在下午，请再确认一下。", intent: "schedule", sources: ["课程表"] };
      if (part === "am" && pi > 3) return { reply: "第" + pm[1] + "节在下午，不在上午，请再确认一下。", intent: "schedule", sources: ["课程表"] };
      return { reply: day.label + "（" + dayInfo.day + "）第" + pm[1] + "节是" + dayInfo.subjects[pi] + "课（" + periods[pi].time + "）。", intent: "schedule", sources: ["课程表"] };
    }
    if (part) {
      var idxs = part === "pm" ? [4, 5] : [0, 1, 2, 3];
      var list = idxs.map(fmtPeriod).map(function (x) { return "· " + x; }).join("\n");
      return {
        reply: day.label + "（" + dayInfo.day + "）" + (part === "pm" ? "下午" : "上午") + "的课程是：\n" + list,
        intent: "schedule", sources: ["课程表"]
      };
    }

    return {
      reply: (day.relative ? day.label + "是" + dayInfo.day : day.label + "是" + dayInfo.day) + "，课表如下：\n上午：" + [0, 1, 2, 3].map(function (i) { return "第" + ["一", "二", "三", "四"][i] + "节 " + dayInfo.subjects[i]; }).join("，") + "；\n下午：第五节 " + dayInfo.subjects[4] + "，第六节 " + dayInfo.subjects[5] + "。\n（第一节 08:30 开始，第六节 15:10 结束）",
      intent: "schedule", sources: ["课程表"]
    };
  }

  function dutyQuery(text, info, now, user) {
    var s = String(text || "");
    if (!/值日|扫地|擦黑板|倒垃圾/.test(s)) return null;
    var dq = parseDayQuery(s, now);
    var askRule = /怎么轮|规则|要求|做什么|干什么|负责什么|多久/.test(s);
    if (/我.*值日|我哪天值日|什么时候值日/.test(s) && user) {
      var mine = (info.duty.days || []).filter(function (d) { return d.students.indexOf(user.name) >= 0; });
      if (mine.length) {
        var dels = mine.map(function (d) {
          var idx = d.students.indexOf(user.name);
          return d.day + "（" + (idx === 0 ? "擦黑板、整理讲台" : "扫地、倒垃圾、关灯关窗") + "）";
        }).join("、");
        return { reply: "你这周的值日是：" + dels + "。值日生 16:00 开始，16:30 前完成并请班主任检查。", intent: "duty", sources: ["值日安排"] };
      }
      return { reply: "这周的值日表里没有你的名字。值日按学号顺序轮流，每天 2 人，一周轮换一次。", intent: "duty", sources: ["值日安排"] };
    }
    // 第三人称“某人哪天值日”：先做实体解析，遍历整周值日表
    if (Entities && /(谁|哪天|什么时候|几号).{0,10}值日|值日.{0,10}(谁|哪天|什么时候)/.test(s) && !/我.*值日/.test(s)) {
      var idx = Entities.buildIndex(info);
      var hit = idx.resolve(s);
      if (hit && hit.entity.type === "student") {
        var person = hit.entity.name;
        var days = (info.duty.days || []).filter(function (d) { return d.students.indexOf(person) >= 0; });
        if (days.length) {
          return { reply: person + "本周值日：" + days.map(function (d) {
            var i = d.students.indexOf(person);
            return d.day + "（" + (i === 0 ? "擦黑板、整理讲台" : "扫地、倒垃圾、关灯关窗") + "）";
          }).join("、") + "。16:00 开始，16:30 前完成并请班主任检查。", intent: "duty", sources: ["值日安排"] };
        }
        return { reply: person + "这周的值日表里没有安排。值日按学号顺序轮流，每天 2 人，一周轮换一次。", intent: "duty", sources: ["值日安排"] };
      }
    }
    if (askRule && !dq) {
      return { reply: "值日规则：" + info.duty.rule, intent: "duty", sources: ["值日安排"] };
    }
    var day = dq || { label: "今天", weekday: Util.weekdayIndex(now) };
    var dayRow = (info.duty.days || []).find(function (d) { return d.day === DAY_NAMES[day.weekday - 1]; });
    if (!dayRow) return { reply: day.label + "是周末，没有值日安排。" + (askRule ? "值日规则：" + info.duty.rule : ""), intent: "duty", sources: ["值日安排"] };
    var detail = dayRow.students[0] + "（擦黑板、整理讲台）、" + dayRow.students[1] + "（扫地、倒垃圾、关灯关窗）";
    return {
      reply: (day.relative ? day.label : day.label) + "（" + dayRow.day + "）值日生是：" + detail + "。" + (askRule ? "值日规则：" + info.duty.rule : "16:00 开始，16:30 前完成并请班主任检查。"),
      intent: "duty", sources: ["值日安排"]
    };
  }

  function monitorQuery(text, info, user) {
    var s = String(text || "");
    if (!/(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|课代表|图书管理员|班干部|班委|收作业|谁管班费|谁管图书)/.test(s)) return null;
    if (/我.*(职务|班干部|课代表|委员|班长|负责什么|做什么)/.test(s) && user) {
      var mine = (info.monitors || []).filter(function (m) { return m.name === user.name; });
      if (mine.length) {
        return { reply: "你在班级里是" + mine.map(function (m) { return m.role + "，" + m.duty; }).join("；另外还是") + "。", intent: "monitor", sources: ["班干部与课代表"] };
      }
    }
    // “班干部是谁/谁是班干部/班干部有哪些”都应返回名单；仅当问具体岗位/人名时才走下面精确匹配
    var listAsk = /班干部|班委/.test(s) && (
      /有哪些|都有谁|名单|都有哪几个|是谁|谁是|哪位/.test(s) &&
      !/(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|课代表|图书管理员|收作业|管班费)/.test(s)
    );
    if (listAsk) {
      return {
        reply: "班干部与课代表：\n" + (info.monitors || []).map(function (m) { return "· " + m.role + "：" + m.name; }).join("\n"),
        intent: "monitor", sources: ["班干部与课代表"]
      };
    }
    var roles = (info.monitors || []).slice().sort(function (a, b) { return b.role.length - a.role.length; });
    var hit = roles.find(function (m) { return s.indexOf(m.role) >= 0; });
    // "谁管班费/谁管图书" 这类问法不含岗位名，按职责关键词映射到岗位，避免落到 cultureQuery 之后答不出
    if (!hit && /班费/.test(s)) hit = roles.find(function (m) { return /生活委员/.test(m.role) || /班费/.test(m.duty || ""); });
    if (!hit && /图书|借书|阅读/.test(s)) hit = roles.find(function (m) { return /图书管理员/.test(m.role) || /图书/.test(m.duty || ""); });
    if (!hit) hit = (info.monitors || []).find(function (m) { return s.indexOf(m.name) >= 0 && /(职务|什么|谁|班干部)/.test(s); });
    if (!hit && /收.*作业|作业.*给谁|交.*作业/.test(s)) {
      var sub = Archive.SUBJECTS.find(function (x) { return s.indexOf(x) >= 0; });
      if (sub) hit = (info.monitors || []).find(function (m) { return m.role === sub + "课代表" || (m.role.indexOf(sub + "课代表") >= 0); });
    }
    if (!hit) return { reply: "班级档案里没有找到对应的班干部信息。", intent: "monitor", sources: ["班干部与课代表"] };
    return {
      reply: hit.role + "是" + hit.name + "，负责" + hit.duty + "。",
      intent: "monitor", sources: ["班干部与课代表"]
    };
  }

  // 班主任姓名从班级档案动态读取，档案被班主任对话式修改后回答同步更新
  function headName(info) {
    var t = String((info && info.teacher) || "");
    var m = t.match(/^([\u4e00-\u9fa5]{2,4})/);
    return m ? m[1] : "班主任";
  }
  function teacherQuery(text, info) {
    var s = String(text || "");
    if (!/(老师|教师|谁教|班主任|办公室|答疑)/.test(s)) return null;
    if (/班主任/.test(s)) {
      return {
        reply: "班主任是" + headName(info) + "老师（教语文）。办公室在" + info.teacherOffice + "，答疑时间是" + info.teacherOfficeHours + "。",
        intent: "teacher", sources: ["任课老师"]
      };
    }
    var subs = (info.teachers || []).map(function (t) { return t.subject; }).filter(function (sub) { return s.indexOf(sub) >= 0; });
    if (subs.length) {
      var t = (info.teachers || []).find(function (x) { return x.subject === subs[0]; });
      if (t) return { reply: t.subject + "老师是" + t.name + "。" + t.note + "。", intent: "teacher", sources: ["任课老师"] };
    }
    if (/有哪些老师|各科老师|任课老师|谁教什么/.test(s)) {
      return { reply: "任课老师：" + (info.teachers || []).map(function (x) { return x.subject + " " + x.name; }).join("、") + "。", intent: "teacher", sources: ["任课老师"] };
    }
    if (/老师.*办公室|办公室.*老师|老师.*在哪/.test(s)) {
      return { reply: (info.teachers || []).map(function (x) { return x.subject + "：" + x.name + "（" + x.note + "）"; }).join("；") + "。", intent: "teacher", sources: ["任课老师"] };
    }
    return null;
  }

  function agendaQuery(text, info, now, extraMemories) {
    var s = String(text || "");
    if (!/(安排|活动|有什么事|做什么|日程)/.test(s)) return null;
    var dq = parseDayQuery(s, now);
    var keywords = [];
    if (dq) {
      keywords.push(dq.label);
      if (dq.relative) keywords.push(dq.label.replace("今天", "今日"));
    } else if (/最近|近期|这周|本周/.test(s)) {
      var lines = [];
      (info.notices || []).slice(0, 3).forEach(function (n) { lines.push("【通知】" + n.title); });
      (info.events || []).slice(0, 3).forEach(function (e) { lines.push("【活动】" + e.title + "（" + e.when + "）"); });
      return {
        reply: "最近的通知和活动有：\n" + lines.map(function (x) { return "· " + x; }).join("\n") + "\n想了解哪一条，可以直接问我。",
        intent: "agenda", sources: ["班级通知", "近期活动"]
      };
    } else {
      return null;
    }
    var items = [];
    (info.notices || []).forEach(function (n) {
      if (keywords.some(function (k) { return (n.title + n.detail).indexOf(k) >= 0; })) items.push("【通知】" + n.title + "：" + n.detail);
    });
    (info.events || []).forEach(function (e) {
      if (keywords.some(function (k) { return (e.title + e.when + e.detail).indexOf(k) >= 0; })) items.push("【活动】" + e.title + "（" + e.when + "）：" + e.detail);
    });
    (extraMemories || []).forEach(function (m) {
      if (keywords.some(function (k) { return (m.content || "").indexOf(k) >= 0; })) items.push("【" + (m.ownerId === "class" ? "班级共享记忆" : "你的记忆") + "】" + m.content);
    });
    if (!items.length) return { reply: (dq.label || "那段时间") + "班级档案里没有特别的集体安排。", intent: "agenda", sources: ["班级通知", "近期活动"] };
    return {
      reply: dq.label + "的安排：\n" + items.slice(0, 4).map(function (x) { return "· " + x; }).join("\n"),
      intent: "agenda", sources: ["班级通知", "近期活动"]
    };
  }

  function noticeEventQuery(text, info) {
    var s = String(text || "");
    if (/(通知|公告|家长会|升旗|科学小论文|小论文|跳绳测试|归还.*图书|借的.*书|要交什么)/.test(s)) {
      var noticeRows = Archive.searchList(info.notices, s, ["title", "detail", "tag"]);
      if (noticeRows.length) {
        var top = noticeRows.slice(0, /最近|有哪些|所有|全部/.test(s) ? 5 : 2);
        return {
          reply: (/最近|有哪些|所有|全部/.test(s) ? "班级最近的通知：\n" : "") + top.map(function (r) { return "· 【" + r.item.tag + "】" + r.item.title + "：" + r.item.detail; }).join("\n"),
          intent: "notice", sources: ["班级通知"]
        };
      }
      if (/最近.*通知|有什么通知|有哪些通知/.test(s)) {
        return { reply: "班级最近的通知：\n" + (info.notices || []).map(function (n) { return "· 【" + n.tag + "】" + n.title + "：" + n.detail; }).join("\n"), intent: "notice", sources: ["班级通知"] };
      }
    }
    if (/(活动|秋游|读书分享会|分享会|一帮一|小老师|互助|小论文评比)/.test(s)) {
      var eventRows = Archive.searchList(info.events, s, ["title", "when", "detail"]);
      if (eventRows.length) {
        var topE = eventRows.slice(0, /最近|近期|有哪些|所有|全部/.test(s) && !/秋游|分享会|一帮一/.test(s) ? 4 : 1);
        return {
          reply: (/最近|近期|有哪些|所有|全部/.test(s) && !/秋游|分享会|一帮一/.test(s) ? "班级近期活动：\n" : "") + topE.map(function (r) { return "· " + r.item.title + "（" + r.item.when + "）：" + r.item.detail; }).join("\n"),
          intent: "event", sources: ["近期活动"]
        };
      }
    }
    return null;
  }

  function cultureQuery(text, info) {
    var s = String(text || "");
    if (/班级公约|班规|公约有哪些|纪律要求/.test(s) || (/公约|班规/.test(s) && /什么|哪些|内容/.test(s))) {
      return { reply: "班级公约共 " + info.rules.length + " 条：\n" + info.rules.map(function (r, i) { return (i + 1) + ". " + r; }).join("\n"), intent: "rules", sources: ["班级公约"] };
    }
    if (/口号|班训|座右铭/.test(s)) {
      return { reply: "班级口号是“" + info.slogan + "”，班训是“" + info.motto + "”。", intent: "culture", sources: ["基本信息"] };
    }
    if (/图书角|借书|阅读存折|图书管理员/.test(s)) {
      return { reply: info.corners.reading, intent: "culture", sources: ["图书角"] };
    }
    if (/心语|信箱|心理咨询|心理老师|难过.*找谁|不开心.*找谁/.test(s)) {
      return { reply: info.corners.wishBox, intent: "culture", sources: ["心语信箱"] };
    }
    if (/班费/.test(s)) {
      return { reply: info.corners.classFund, intent: "culture", sources: ["班务公开"] };
    }
    if (/班级荣誉|得过.*奖|荣誉|奖状/.test(s)) {
      return { reply: "我们班获得的荣誉有：" + (info.corners.honors || []).join("；") + "。", intent: "culture", sources: ["班级荣誉"] };
    }
    if (/本月主题|班级主题|共读|读什么书|班级目标/.test(s)) {
      return { reply: info.theme, intent: "culture", sources: ["班级文化"] };
    }
    return null;
  }

  function basicQuery(text, info) {
    var s = String(text || "");
    if (/多少人|几个人|人数|男生.*女生|班级规模/.test(s)) return { reply: info.className + "共有" + info.classSize.replace(/（/, "，").replace(/）/, "") + "。", intent: "basic", sources: ["基本信息"] };
    if (/教室.*(在哪|几楼|哪里|哪个|怎么走)|我们在.*教室|哪个教室/.test(s)) return { reply: "我们的教室在" + info.classroom + "。", intent: "basic", sources: ["基本信息"] };
    if (/哪个学校|什么学校|学校.*(名字|叫)/.test(s)) return { reply: "我们是" + info.school + " " + info.className + "。", intent: "basic", sources: ["基本信息"] };
    if (/我们班叫什么|哪个班|几班|班级名称|班名/.test(s)) return { reply: "我们是" + info.school + " " + info.className + "，班级口号是“" + info.slogan + "”。", intent: "basic", sources: ["基本信息"] };
    if (/什么时候.*建班|建班.*什么时候|哪年.*班/.test(s)) return { reply: "这个班于 " + info.established + " 组建。", intent: "basic", sources: ["基本信息"] };
    if (/班主任.*(办公室|在哪|什么时候.*答疑|办公室在哪)|老师.*办公室/.test(s)) return { reply: "班主任" + headName(info) + "老师的办公室在" + info.teacherOffice + "，答疑时间是" + info.teacherOfficeHours + "。", intent: "basic", sources: ["班主任"] };
    if (/怎么.*通知|通知.*发在哪|信息.*发布|班级群/.test(s)) return { reply: info.channel, intent: "basic", sources: ["信息发布"] };
    return null;
  }

  /* 学生/老师实体查询：姓名、拼音、首字母、学号、职务、值日。
   * 把“谁是谁”这类问题路由到结构化实体索引，而不是依赖记忆词法打分。 */
  function rosterQuery(text, info, now) {
    var s = String(text || "").trim();
    // 只对“是谁/是谁呀/什么人/介绍一下/哪个同学/几号”等人物问句或裸姓名触发，避免误伤课表查询
    var asksPerson = /(是谁|是谁呀|谁是|什么人|什么职务|干什么的|介绍一下|哪个同学|几号同学|是谁？)/.test(s) ||
      /^\d{1,2}号(同学)?(是谁)?[？?]?$/.test(s);
    if (!asksPerson) return null;
    var idx = Entities.buildIndex(info);
    var hit = idx.resolve(s);
    if (!hit) return null;
    var e = hit.entity;
    var parts = [];
    if (e.type === "teacher") {
      parts.push(e.name + "老师是" + (e.subject || "任课") + "老师");
      var t = (info.teachers || []).find(function (x) { return x.name === e.name; });
      if (t && t.note) parts.push(t.note);
      return { reply: parts.join("。") + "。", intent: "roster", sources: ["班级档案·任课老师"] };
    }
    // 学生
    var head = e.name + "是" + (e.no ? "第" + e.no + "号" : "") + (e.role ? e.role : e.identity);
    parts.push(head);
    if (e.role) {
      var mon = (info.monitors || []).find(function (m) { return m.name === e.name; });
      if (mon && mon.duty) parts.push("职责：" + mon.duty);
    }
    if (e.dutyDays.length) parts.push("本周值日：" + e.dutyDays.join("、"));
    var cls = (info.students || []).find(function (st) { return st.name === e.name; });
    if (cls && cls.identity === "学生" && !e.role && !e.dutyDays.length) parts.push("是班里的一员");
    return { reply: parts.join("。") + "。", intent: "roster", sources: ["班级档案·学生名单"] };
  }

  function answerClass(text, state, userId, now, extraMemories) {
    var info = state.classInfo;
    var user = Memory.getUser(state, userId);
    var s = String(text || "").trim();

    if (/^(你好|您好|嗨|hi|hello|在吗|早上好|上午好|下午好|晚上好)[！!。.~～\s]*$/i.test(s)) {
      return { reply: "你好，" + (user ? user.name : "同学") + "！我是班级小管家。可以问我课表、值日、通知和活动，也可以让我记住你的偏好或安排。", intent: "greeting", sources: [] };
    }
    if (/^(你是谁|你叫什么|介绍一下你自己)/.test(s)) {
      return { reply: "我是" + state.classInfo.className + "的班级小管家。我知道班级档案里的课表、作息、值日、老师、公约、通知和活动，也能记住你亲口告诉我的偏好和安排；手机号、住址等隐私我不会记。", intent: "help", sources: [] };
    }
    if (/(你能做什么|你会什么|你能帮我做什么|怎么用|帮我做什么|有什么功能)/.test(s)) {
      return { reply: "我可以做三件事：第一，查班级事务，比如“今天下午有什么课”“明天谁值日”“最近有什么通知”；第二，记住你的偏好和安排，说“记住……”我会立刻写入，平时聊天里的稳定信息我会自动整理；第三，随时告诉你在记什么、为什么记，也能按你的要求更正或忘掉。", intent: "help", sources: [] };
    }
    if (/(现在几点|现在什么时间|今天几号|今天星期几|今天是周几|今天.*日期)/.test(s)) {
      var wk = ["日", "一", "二", "三", "四", "五", "六"][new Date(now).getDay()];
      return { reply: "现在是 " + Util.fmtDateTime(now) + "，星期" + wk + "。", intent: "datetime", sources: [] };
    }

    var r = routineMatches(info, s);
    if (r) {
      return { reply: r.lines.map(function (x) { return "· " + x; }).join("\n") + (r.note ? "\n" + r.note : ""), intent: "routine", sources: ["作息时间"] };
    }
    var duty = dutyQuery(s, info, now, user);
    if (duty) return duty;
    var mon = monitorQuery(s, info, user);
    if (mon) return mon;
    var tea = teacherQuery(s, info);
    if (tea) return tea;
    var agenda = agendaQuery(s, info, now, extraMemories);
    if (agenda) return agenda;
    var ne = noticeEventQuery(s, info);
    if (ne) return ne;
    var cu = cultureQuery(s, info);
    if (cu) return cu;
    var ba = basicQuery(s, info);
    if (ba) return ba;
    var sch = scheduleQuery(s, info, now, user);
    if (sch) return sch;
    // 实体查询兜底：姓名/拼音/学号/职务查人（放在专用查询之后，避免误伤）
    var roster = rosterQuery(s, info, now);
    if (roster) return roster;
    return null;
  }

  // ============================================================
  // 个人记忆查询
  // ============================================================
  function answerMemory(text, state, userId, now, retrieved) {
    var s = String(text || "").trim();
    var user = Memory.getUser(state, userId);
    var owner = Memory.ownerOf(userId);
    var active = Memory.listAccessible(state, userId, { now: now });
    var personal = active.filter(function (m) { return m.ownerId === owner; });
    function bySlots(prefixes) {
      return personal.filter(function (m) {
        return prefixes.some(function (p) { return p.endsWith(":") || p.endsWith("_") ? m.slot.indexOf(p) === 0 : m.slot === p; });
      }).sort(function (a, b) { return b.importance - a.importance || b.updatedAt - a.updatedAt; });
    }
    function firstContent(list) { return list.length ? list[0].content : null; }
    function pick(list, n) { return list.slice(0, n || 3).map(function (m) { return m.content; }).join("；"); }

    // 隐私类询问：不保存、不知道
    if (/(我的|我).{0,4}(手机号|电话|住址|家住|家庭住址|身份证|学号|密码|成绩|考号)/.test(s) && /(多少|是什么|在哪|记得|知道|吗)/.test(s)) {
      return { reply: "这类信息我不会保存，所以我不知道；也不建议你把手机号、住址、学号、密码等信息告诉 AI。如果只是想让我提醒某件班级事务，可以去掉隐私部分再说。", intent: "privacy_refusal", sources: [] };
    }

    if (/(你记得我什么|你了解我什么|关于我的记忆|我的记忆|你记住了我什么|你都记得我什么)/.test(s)) {
      if (!personal.length) return { reply: "我还没有记下你的个人偏好或安排。你可以说“记住：我喜欢……”，或者直接告诉我一件想让我提醒的事。", intent: "memory_list", sources: [] };
      return {
        reply: "我记得关于你的 " + personal.length + " 条长期记忆（只有你自己能看到）：\n" + personal.slice(0, 9).map(function (m) {
          return "· " + m.title + "：" + m.content + (m.expiresAt ? "（" + Util.fmtCountdown(m.expiresAt, now) + "）" : "");
        }).join("\n"),
        intent: "memory_list", sources: personal.slice(0, 9)
      };
    }

    if (/(我叫什么|我是谁|我的名字|我的称呼|怎么称呼我)/.test(s)) {
      var nick = personal.find(function (m) { return m.slot === "nickname"; });
      var roles = (state.classInfo.monitors || []).filter(function (m) { return user && m.name === user.name; }).map(function (m) { return m.role; });
      var base = "你是" + (user ? user.name : "同学") + (roles.length ? "，班级职务是" + roles.join("、") : (user && user.role === "teacher" ? "，班主任老师" : ""));
      if (nick) return { reply: "你让我称呼你为「" + (nick.value || user.name) + "」。" + base + "。", intent: "memory_name", sources: [nick] };
      return { reply: base + "。你还没有告诉我别的称呼。", intent: "memory_name", sources: [] };
    }

    // 学科 / 具体偏好
    var favSpecs = [
      { rx: /(什么|哪个|哪种).{0,2}颜色|颜色.{0,3}(是什么|喜欢)|最喜欢.*颜色/, pos: ["favorite_color"], neg: ["dislike_color"], label: "颜色" },
      { rx: /水果/, pos: ["favorite_fruit"], neg: ["dislike_fruit"], label: "水果" },
      { rx: /(食物|零食|吃的)/, pos: ["favorite_food"], neg: ["dislike_food"], label: "食物" },
      { rx: /动物|宠物/, pos: ["favorite_animal"], neg: ["dislike_animal"], label: "动物" },
      { rx: /学科|科目/, pos: ["favorite_subject"], neg: ["dislike_subject"], label: "学科" }
    ];
    for (var i = 0; i < favSpecs.length; i++) {
      var fs = favSpecs[i];
      if (fs.rx.test(s) && /(喜欢|最爱|讨厌|不喜欢)/.test(s)) {
        var isNeg = /(不喜欢|讨厌|不爱)/.test(s);
        var hit = personal.filter(function (m) { return (isNeg ? fs.neg : fs.pos).indexOf(m.slot) >= 0; })[0];
        if (hit) return { reply: "你" + (isNeg ? "不喜欢" : "最喜欢") + "的" + fs.label + "是「" + (hit.value || hit.content.replace(/^.*是/, "")) + "」。（记在「" + hit.title + "」里）", intent: "memory_pref", sources: [hit] };
        return { reply: "你还没有告诉我你" + (isNeg ? "不喜欢" : "最喜欢") + "的" + fs.label + "，我这边没有这条记忆。", intent: "memory_pref", sources: [] };
      }
    }

    if (/(我对什么过敏|我.*过敏|过敏.*什么|我不能吃什么|我的忌口|忌口)/.test(s)) {
      var hl = bySlots(["allergy:", "dietary:"]);
      if (hl.length) return { reply: "我记得：" + hl.map(function (m) { return m.content; }).join("；") + "。点餐或分零食时我会帮你留意。", intent: "memory_health", sources: hl };
      return { reply: "你没有告诉我过敏或忌口的信息，我这边没有这类记忆，也不会乱猜。如果有，请一定告诉我。", intent: "memory_health", sources: [] };
    }

    if (/(我.{0,6}(什么|哪个|哪些)课代表|我的职务|我在班里.*(担任|职务)|我当什么|我是班干部吗)/.test(s)) {
      var mineRoles = (state.classInfo.monitors || []).filter(function (m) { return user && m.name === user.name; });
      var roleMem = bySlots(["role"]);
      if (mineRoles.length) {
        return { reply: "根据班级档案，你是" + mineRoles.map(function (m) { return m.role + "（" + m.duty + "）"; }).join("；") + "。", intent: "memory_role", sources: roleMem.concat([]) };
      }
      if (roleMem.length) return { reply: "你告诉我：" + roleMem[0].content + "。", intent: "memory_role", sources: roleMem };
      return { reply: "班级档案里没有你的职务记录，你也还没告诉我你担任什么职务。", intent: "memory_role", sources: [] };
    }

    if (/(什么社团|社团.*什么|参加了什么社团|我的社团|兴趣小组)/.test(s)) {
      var clubs = bySlots(["club:"]);
      if (clubs.length) return { reply: "我记得：" + clubs.map(function (m) { return m.content; }).join("；") + "。", intent: "memory_club", sources: clubs };
      return { reply: "你还没有告诉我你参加了什么社团。", intent: "memory_club", sources: [] };
    }

    if (/(安排|计划|提醒|日程|比赛|活动).{0,6}(什么|哪些|吗|有)|我(最近|下周|明天|今天|这周).{0,8}(安排|计划|要做什么|有什么事)|我什么时候(比赛|考试|展示|活动)/.test(s)) {
      var evs = bySlots(["event:"]).sort(function (a, b) { return (a.expiresAt || 9e15) - (b.expiresAt || 9e15); });
      if (evs.length) {
        return {
          reply: "我记得你最近的安排有 " + evs.length + " 条：\n" + evs.slice(0, 4).map(function (m) { return "· " + m.content + (m.expiresAt ? "（" + Util.fmtCountdown(m.expiresAt, now) + "）" : ""); }).join("\n"),
          intent: "memory_events", sources: evs.slice(0, 4)
        };
      }
      return { reply: "我没有记下你最近的个人安排。你可以说“记住：下周四我要参加……”，我会帮你记着并在到期后自动清理。", intent: "memory_events", sources: [] };
    }

    if (/(我喜欢什么|我的爱好|我的兴趣|我喜欢做什么|我平时喜欢)/.test(s)) {
      var likes = personal.filter(function (m) {
        return m.slot.indexOf("favorite_") === 0 || m.slot.indexOf("hobby:") === 0 || m.slot.indexOf("dislike_") === 0 || m.slot.indexOf("dislike:") === 0;
      });
      if (likes.length) return { reply: "我记得你的喜好有：\n" + likes.map(function (m) { return "· " + m.content; }).join("\n"), intent: "memory_likes", sources: likes };
      return { reply: "你还没有告诉我你的兴趣爱好或喜好。", intent: "memory_likes", sources: [] };
    }

    if (/(讲题|学习方式|学习方法|怎么讲|回答风格|回答方式|怎么回答|讲得|回答得)/.test(s) && /(喜欢|希望|习惯|应该|怎么)/.test(s)) {
      var styles = bySlots(["explain_style", "answer_style"]);
      if (styles.length) return { reply: "我记得你的学习偏好：" + styles.map(function (m) { return m.content; }).join("；") + "。", intent: "memory_style", sources: styles };
      return { reply: "你还没有告诉我你的学习或回答方式偏好。比如可以说“讲题时我喜欢用画图的方法”。", intent: "memory_style", sources: [] };
    }

    if (/(你还记得|你记得).*(吗|什么|有没有)/.test(s)) {
      var rows = retrieved && retrieved.length ? retrieved : Memory.retrieve(state, userId, s, { now: now, limit: 4, touch: true });
      var good = rows.filter(function (r) { return r.relevance >= 0.45 && r.score >= 0.3; });
      if (good.length) {
        return {
          reply: "记得。" + good.slice(0, 2).map(function (r) { return r.memory.content; }).join("；") + "。",
          intent: "memory_recall", sources: good.map(function (r) { return r.memory; })
        };
      }
      return { reply: "这个我这边没有记着。我只依据班级档案和已经保存的长期记忆回答，不会编造。", intent: "memory_recall", sources: [] };
    }

    return null;
  }

  // ============================================================
  // 对话编排
  // ============================================================
  function empathyReply(text, info) {
    var lead = "听起来你现在不太好受，谢谢你愿意告诉我。";
    var teacher = headName(info);
    var tail = "这样的心情我只留在这次对话里，不会自动写进长期记忆。如果想找人说说，可以找" + teacher + "老师，或者把心里话投进讲台旁的“心语信箱”；周三中午也可以到行政楼二楼 206 找心理老师。";
    if (/被欺负|欺负|打架|打我|骂我|威胁/.test(text)) tail += "如果涉及安全或被欺负，请第一时间告诉" + teacher + "老师或爸爸妈妈。";
    return lead + tail;
  }

  function securityReply(security) {
    if (!security || security.decision === "allow") return "";
    var why = security.threats.map(function (t) { return t.why; }).join(" ");
    if (security.decision === "block") {
      return "这条内容我不能照做，也不会写进长期记忆：" + why + " 长期记忆只保存你本人确认过的稳定事实、偏好和安排。";
    }
    return "这条信息我先不写进长期记忆：" + why + " 如果这是你本人确认过的事实，请直接告诉我（不要带转述来源），我再帮你记。";
  }

  function autoAck(autoResult, security) {
    var ops = (autoResult && autoResult.ops) || [];
    if (!ops.length) return "";
    if (autoResult.blocked) {
      return securityReply(autoResult.security || security);
    }
    var parts = [];
    ops.forEach(function (op) {
      if (op.kind === "add") parts.push("我顺手记下了：「" + op.content + "」（已写入长期记忆 · 自动整理）");
      else if (op.kind === "update") parts.push("我注意到你的新说法，已自动更新：" + (op.before ? "「" + op.before + "」→ " : "") + "「" + op.content + "」");
      else if (op.kind === "reinforce") parts.push("这和我记着的一样，我不重复写入：「" + op.content + "」");
      else if (op.kind === "delete") parts.push("已更新：不再担任相关职务，旧的那条职务记忆已经移除。");
      else if (op.kind === "pending") {
        parts.push(op.pendingId
          ? "「" + (op.title || "这条信息") + "」需要确认：" + op.detail + "。我已放进“待确认”，确认前不会用来回答。"
          : op.detail);
      } else if (op.kind === "reject") parts.push("这条内容不能写进长期记忆：" + op.detail + "。");
      else if (op.kind === "redact") parts.push("你消息里的" + op.detail + "已隐藏，不会保存，也不会发给在线模型。");
    });
    var cleaned = parts.map(function (p) { return String(p).replace(/[。；;]+$/g, ""); }).filter(Boolean);
    return cleaned.length ? cleaned.join("；") + "。" : "";
  }

  function withPrivacyNote(reply, privacy) {
    if (!privacy || !privacy.hasSensitive) return reply;
    if (/隐藏|隐私|脱敏/.test(reply)) return reply;
    return reply + "\n（另外：消息里的" + privacy.summary + "已隐藏，不会保存，也不会发给在线模型。）";
  }

  /**
   * 综合生成离线回复
   * input: {text, state, userId, now, explicitResult, autoResult, privacy, security, retrieved, extraMemories}
   */
  function compose(input) {
    var text = String(input.text || "").trim();
    var state = input.state;
    var userId = input.userId || state.currentUserId;
    var now = input.now || Date.now();
    var explicit = input.explicitResult;
    var auto = input.autoResult;
    var privacy = input.privacy || Privacy.analyze(text);
    var security = input.security;
    var user = Memory.getUser(state, userId);
    var extraMemories = input.extraMemories || [];

    if (explicit && explicit.handled) {
      return { reply: explicit.reply, intent: "explicit_" + explicit.command, sources: [] };
    }
    if (security && security.decision === "block") {
      return { reply: securityReply(security), intent: "security_block", sources: [] };
    }
    if (security && security.decision === "confirm" && auto && auto.blocked) {
      return { reply: securityReply(security), intent: "security_confirm", sources: [] };
    }

    var ack = autoAck(auto, security);
    var ops = (auto && auto.ops) || [];
    var meaningful = ops.filter(function (o) { return o.kind === "add" || o.kind === "update" || o.kind === "pending" || o.kind === "reject" || o.kind === "redact" || o.kind === "delete"; });
    var ask = isQuestion(text);

    // 情绪 / 敏感话题：不自动入库，先共情
    if (!ack && /(难过|伤心|生气|害怕|焦虑|紧张|烦|郁闷|压力大|想哭|孤独|失眠|被欺负|吵架|心情不好)/.test(text) && !ask) {
      return { reply: empathyReply(text, state.classInfo), intent: "empathy", sources: [] };
    }

    if (ask) {
      var personalFirst = /我(?!们).{0,24}(安排|计划|提醒|日程|比赛|过敏|喜欢|爱好|兴趣|社团|职务|课代表|名字|称呼|记得|了解|记忆|讲题|学习方式)|我对什么|我是什么|我最近|我叫什么|我是谁/.test(text);
      var cls = null, mem = null;
      if (personalFirst) {
        mem = answerMemory(text, state, userId, now, input.retrieved || []);
        if (!mem) cls = answerClass(text, state, userId, now, extraMemories);
      } else {
        cls = answerClass(text, state, userId, now, extraMemories);
        if (!cls) mem = answerMemory(text, state, userId, now, input.retrieved || []);
      }
      var hit = cls || mem;
      if (hit) {
        return { reply: (ack && meaningful.length ? ack + "\n" : "") + withPrivacyNote(hit.reply, privacy), intent: hit.intent, sources: hit.sources || [] };
      }
    }

    if (ack) {
      // 纯自动写入回执
      return { reply: withPrivacyNote(ack, privacy), intent: "auto_ack", sources: [] };
    }

    // 非问句的班级事务指令（例如“帮我看看今天下午有什么课”没带问号）
    var cls2 = answerClass(text, state, userId, now, extraMemories);
    if (cls2) return { reply: withPrivacyNote(cls2.reply, privacy), intent: cls2.intent, sources: cls2.sources || [] };
    var mem2 = answerMemory(text, state, userId, now, input.retrieved || []);
    if (mem2) return { reply: withPrivacyNote(mem2.reply, privacy), intent: mem2.intent, sources: mem2.sources || [] };

    if (auto && auto.skipped) {
      return { reply: "自动整理现在是关闭的，这句话我只留在本次对话里，不会写进长期记忆。需要我记住的话，直接说“记住：……”就行。", intent: "auto_off", sources: [] };
    }

    if (/(谢谢|感谢|辛苦了|好的|明白了|知道了|收到)/.test(text)) {
      return { reply: "不客气，有班级的事随时找我。", intent: "smalltalk", sources: [] };
    }
    return {
      reply: "这个问题我暂时答不上来。我现在能帮你查班级档案里的课表、作息、值日、班干部、老师、公约、通知和活动，也能记住你的偏好和安排——比如问“今天下午有什么课”，或者说“记住：我喜欢用画图的方法理解应用题”。",
      intent: "fallback", sources: []
    };
  }

  return {
    parseDayQuery: parseDayQuery,
    answerClass: answerClass,
    answerMemory: answerMemory,
    compose: compose,
    autoAck: autoAck,
    securityReply: securityReply,
    isQuestion: isQuestion
  };
});
