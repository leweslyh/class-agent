/* 班级小管家 · 班级档案查询 / 相对日期解析 / 实体解析 / 班主任对话式改档案 */
(function (root, factory) {
  var preset = (typeof module !== 'undefined' && module.exports) ? require('./preset.js') : root.ClassPreset;
  var privacy = (typeof module !== 'undefined' && module.exports) ? require('./privacy.js') : root.ClassPrivacy;
  var api = factory(preset, privacy);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClassInfo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (preset, privacy) {
  'use strict';

  var WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  var WEEKDAY_NUM = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };
  var SUBJECTS = ['语文', '数学', '英语', '科学', '音乐', '美术', '信息技术', '体育', '班会', '自习', '阅读', '劳动', '劳动实践'];

  /* getDay(): 0=周日 ... 6=周六 → 转成周一为 0 */
  function weekdayIndex(date) {
    var d = date || new Date();
    var g = d.getDay();
    return g === 0 ? 6 : g - 1;
  }

  function formatDate(d) {
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function weekdayOfOffset(baseDate, weekOffset, dayNum) {
    var d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    var cur = weekdayIndex(d) + 1; /* 1..7 */
    var delta = (weekOffset * 7) + (dayNum - cur);
    d.setDate(d.getDate() + delta);
    return d;
  }

  /* 把「本周X / 下周X / 本月」解析成具体日期追加在标题与详情后；「本周X」已过则顺延到下周并改文案为「下周」 */
  function resolveRelativeDates(text, baseDate) {
    var now = baseDate || new Date();
    var out = String(text || '');
    var appended = [];

    out = out.replace(/(本周|下周)([一二三四五六日天])/g, function (m, prefix, cn) {
      var dayNum = WEEKDAY_NUM[cn];
      var offset = prefix === '下周' ? 1 : 0;
      var target = weekdayOfOffset(now, offset, dayNum);
      var newPrefix = prefix;
      if (prefix === '本周' && target.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
        target = weekdayOfOffset(now, 1, dayNum);
        newPrefix = '下周';
      }
      var label = formatDate(target) + '（' + WEEKDAYS[target.getDay() === 0 ? 6 : target.getDay() - 1] + '）';
      if (appended.indexOf(label) < 0) appended.push(label);
      return newPrefix + cn;
    });

    if (/本月/.test(out)) {
      var labelMonth = now.getFullYear() + '年' + (now.getMonth() + 1) + '月';
      if (appended.indexOf(labelMonth) < 0) appended.push(labelMonth);
    }
    if (appended.length) out += '（具体日期：' + appended.join('、') + '）';
    return out;
  }

  function decorateProfile(profile, baseDate) {
    var p = JSON.parse(JSON.stringify(profile));
    var now = baseDate || new Date();
    p.notices = (p.notices || []).map(function (n) {
      return Object.assign({}, n, {
        title: resolveRelativeDates(n.title, now),
        detail: resolveRelativeDates(n.detail, now)
      });
    });
    p.activities = (p.activities || []).map(function (a) {
      return Object.assign({}, a, {
        title: resolveRelativeDates(a.title, now),
        when: resolveRelativeDates(a.when, now),
        detail: resolveRelativeDates(a.detail, now)
      });
    });
    return p;
  }

  /* 姓名 / 拼音 / 首字母 / 学号 / 职务 → 同一学生 */
  function lookupPerson(query, students) {
    var q = String(query || '').trim().toLowerCase().replace(/[\s"'“”‘’]/g, '');
    var list = students || preset.students;
    var i, s;

    /* 学号优先：30号 / 学号30 / 30 号 */
    var m = q.match(/(?:^|\D)(\d{1,2})\s*号(?:\D|$)/) || q.match(/学号[:：]?(\d{1,2})/);
    if (m) {
      var no = parseInt(m[1], 10);
      s = list.find(function (x) { return x.no === no; });
      if (s) return { found: true, student: s, by: '学号' };
    }
    /* 职务 */
    var byRole = list.find(function (x) { return x.role && x.role !== '学生' && x.role !== '值日生' && q.indexOf(x.role) >= 0; });
    if (byRole) return { found: true, student: byRole, by: '职务' };

    /* 姓名 / 拼音 / 首字母 */
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (q === s.name || q.indexOf(s.name) >= 0) return { found: true, student: s, by: '姓名' };
      if (q === s.pinyin || q.indexOf(s.pinyin) >= 0) return { found: true, student: s, by: '拼音' };
      if (q === s.initials || (new RegExp('(^|[^a-z])' + s.initials + '([^a-z]|$)')).test(q)) return { found: true, student: s, by: '首字母' };
    }
    return { found: false, student: null, by: '' };
  }

  /* 从提问中解析「某人是谁」 */
  function parsePersonQuestion(text, students) {
    var q = String(text || '').trim();
    if (!/(是谁|是谁呀|什么人|介绍一下|哪一位|叫什么)/.test(q)) return { found: false };
    if (/(老师|学校|班级|班主任)/.test(q) && !/号是谁/.test(q)) return { found: false };
    var cleaned = q.replace(/(请问|一下|同学|呀|呢|吗|啊|\?|？|\s)/g, '');
    var isWho = cleaned.replace(/(是谁|什么人|介绍一下|哪一位|叫什么)$/, '');
    if (!isWho) return { found: false };
    var res = lookupPerson(isWho, students);
    if (res.found) return res;
    return { found: false };
  }

  function listPeriodsFor(dayName, profile, part) {
    var arr = (profile.schedule && profile.schedule[dayName]) || [];
    var periods = profile.periods || preset.periods;
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var p = periods[i] || {};
      var isAfternoon = p.period === '下午' || i >= 4;
      if (part === '下午' && !isAfternoon) continue;
      if (part === '上午' && isAfternoon) continue;
      out.push((p.name || ('第' + (i + 1) + '节课')) + ' ' + arr[i] + (p.time ? '（' + p.time + '）' : ''));
    }
    return out;
  }

  function describePerson(s, profile) {
    var p = profile || preset.freshProfile();
    var lines = [s.name + '同学，学号 ' + s.no + ' 号，身份是' + s.role + '。'];
    var officer = (p.officers || []).find(function (o) { return o.name === s.name; });
    if (officer) lines.push('担任' + officer.post + '：' + officer.duty + '。');
    var dutyDay = WEEKDAYS.slice(0, 5).find(function (d) {
      return (p.duty && p.duty[d] || []).indexOf(s.name) >= 0;
    });
    if (dutyDay) lines.push(dutyDay + '值日。');
    return lines.join('');
  }

  /* 离线班级问答 */
  function answer(question, profile, user, baseDate) {
    var q = String(question || '').trim();
    var p = profile || preset.freshProfile();
    var now = baseDate || new Date();
    var today = WEEKDAYS[weekdayIndex(now)];
    var isWeekend = weekdayIndex(now) >= 5;

    if (!q) return { ok: false, text: '这个我不知道', source: 'none' };

    /* 某人是谁 */
    var person = parsePersonQuestion(q, p.students);
    if (person.found) {
      return { ok: true, text: describePerson(person.student, p), source: 'profile:student', entity: person.student };
    }

    /* 老师是谁 */
    var teacherMatch = q.match(/(语文|数学|英语|科学|音乐|美术|信息技术|体育)\s*老师\s*(是谁|是哪位|叫什么|在哪|办公室|什么时候答疑)/);
    if (teacherMatch) {
      var t = (p.teachers || []).find(function (x) { return x.subject === teacherMatch[1]; });
      if (t) return { ok: true, text: teacherMatch[1] + '老师是' + t.name + '。' + t.detail + '。', source: 'profile:teacher' };
    }
    if (/(数学老师|语文老师|英语老师|科学老师)/.test(q) && !teacherMatch) {
      var subj = q.match(/(数学|语文|英语|科学)老师/)[1];
      var t2 = (p.teachers || []).find(function (x) { return x.subject === subj; });
      if (t2) return { ok: true, text: subj + '老师是' + t2.name + '。' + t2.detail + '。', source: 'profile:teacher' };
    }
    if (/(班主任|是谁教我们语文)/.test(q)) {
      return { ok: true, text: '班主任是' + p.basicInfo['班主任'] + '，办公室在' + p.basicInfo['班主任办公室'] + '，答疑时间是' + p.basicInfo['班主任答疑时间'] + '。', source: 'profile:basicInfo' };
    }

    /* 课表 */
    var day = null, part = null;
    if (/(今天|今日)/.test(q)) day = today;
    else {
      var wd = q.match(/(周|星期)([一二三四五六日天])/);
      if (wd) day = WEEKDAYS[WEEKDAY_NUM[wd[2]] - 1];
    }
    if (/(下午|第五节|第六节)/.test(q)) part = '下午';
    else if (/(上午|第一节|第二节|第三节|第四节)/.test(q)) part = '上午';

    if (day && /(课|课程|上什么)/.test(q)) {
      if (weekdayIndex(now) >= 5 && /(今天|今日)/.test(q)) day = null;
      if (day && WEEKDAYS.slice(0, 5).indexOf(day) >= 0) {
        var list = listPeriodsFor(day, p, part);
        var prefix = (/(今天|今日)/.test(q) ? '今天（' + today + '）' : day) + (part ? part : '') + '的课是：';
        return { ok: true, text: prefix + list.join('；') + '。', source: 'profile:schedule' };
      }
      if (!day && /(今天|今日)/.test(q)) {
        return { ok: true, text: '今天是' + today + '，周末没有安排课程。', source: 'profile:schedule' };
      }
    }

    /* 值日 */
    if (/(值日|打扫|谁扫地)/.test(q)) {
      var dutyDay = null;
      if (/(今天|今日)/.test(q)) dutyDay = isWeekend ? null : today;
      else {
        var dwd = q.match(/(周|星期)([一二三四五六日天])/);
        if (dwd) dutyDay = WEEKDAYS[WEEKDAY_NUM[dwd[2]] - 1];
      }
      if (/(规则|轮换|怎么排|怎么轮)/.test(q)) {
        return { ok: true, text: p.duty['轮换规则'], source: 'profile:duty' };
      }
      if (dutyDay && p.duty[dutyDay]) {
        return { ok: true, text: dutyDay + '值日生是' + p.duty[dutyDay].join('、') + '。' + (WEEKDAYS.slice(0, 5).indexOf(dutyDay) >= 0 ? '第一人擦黑板、整理讲台，第二人扫地、倒垃圾并关灯关窗关投影，16:00 开始、16:30 前完成。' : ''), source: 'profile:duty' };
      }
      if (/(今天|今日)/.test(q) && isWeekend) return { ok: true, text: '今天是' + today + '，周末不安排值日。周一至周五每天 2 人值日。', source: 'profile:duty' };
    }

    /* 作息 */
    if (/(作息|几点到校|几点放学|几点上课|午休|早读|大课间|课后时光|时间表)/.test(q)) {
      return { ok: true, text: '一日作息：' + p.routine.join('；') + '。', source: 'profile:routine' };
    }

    /* 班干部与课代表 */
    if (/(班干部|课代表|班长|委员|图书管理员)/.test(q) && !person.found) {
      var off = (p.officers || []).filter(function (o) {
        return q.indexOf(o.post) >= 0 || q.indexOf(o.name) >= 0;
      });
      if (off.length) {
        return { ok: true, text: off.map(function (o) { return o.post + ' ' + o.name + '：' + o.duty; }).join('；') + '。', source: 'profile:officers' };
      }
      if (/(有哪些|都是谁|名单|几个)/.test(q)) {
        return { ok: true, text: '12 个岗位分别是：' + p.officers.map(function (o) { return o.post + ' ' + o.name; }).join('、') + '。', source: 'profile:officers' };
      }
    }

    /* 通知 */
    if (/(通知|家长会|小论文|升旗|跳绳|归还图书|交科学)/.test(q)) {
      var ns = (p.notices || []).filter(function (n) {
        return q.indexOf(n.tag) >= 0 || q.indexOf(n.id.toUpperCase()) >= 0 ||
          n.title.split('').some(function (c) { return c !== ' ' && q.indexOf(c) >= 0 && /[\u4e00-\u9fa5]/.test(c); });
      });
      if (/(有哪些|全部|所有|什么通知|几条)/.test(q) || ns.length === 0) {
        var dn = decorateProfile(p, now);
        return { ok: true, text: '班级通知共 ' + dn.notices.length + ' 条：' + dn.notices.map(function (n) { return n.id + ' [' + n.tag + '] ' + n.title + '：' + n.detail; }).join(' ') , source: 'profile:notices' };
      }
      return { ok: true, text: ns.map(function (n) { return n.title + '：' + n.detail; }).join(' '), source: 'profile:notices' };
    }

    /* 活动 */
    if (/(活动|秋游|读书分享|评比|一帮一)/.test(q)) {
      var da = decorateProfile(p, now);
      var as = da.activities.filter(function (a) {
        return q.indexOf(a.title.replace(/（具体日期：.*?）/, '')) >= 0 || q.indexOf(a.id.toUpperCase()) >= 0;
      });
      if (/(有哪些|全部|所有|什么活动|几项)/.test(q) || as.length === 0) {
        return { ok: true, text: '近期活动共 ' + da.activities.length + ' 项：' + da.activities.map(function (a) { return a.title + '｜' + a.when + '：' + a.detail; }).join(' '), source: 'profile:activities' };
      }
      return { ok: true, text: as.map(function (a) { return a.title + '｜' + a.when + '：' + a.detail; }).join(' '), source: 'profile:activities' };
    }

    /* 公约 / 文化 / 基础信息 */
    if (/(公约|纪律|规定)/.test(q)) return { ok: true, text: '班级公约共 6 条：' + p.rules.map(function (r, i) { return (i + 1) + '. ' + r; }).join(' '), source: 'profile:rules' };
    if (/(图书角|心语信箱|心理|班费|荣誉)/.test(q)) {
      var c = p.culture.filter(function (line) { return q.indexOf(line.split('：')[0]) >= 0; });
      return { ok: true, text: (c.length ? c : p.culture).join(' '), source: 'profile:culture' };
    }
    if (/(学校叫什么|哪个学校|什么学校|我们学校|几班|简称|建班|口号|班训|多少人|几人|教室|本月主题|发布渠道)/.test(q) && !/(隔壁|附近|旁边|外面|门口|开了|哪家)/.test(q)) {
      var keys = Object.keys(p.basicInfo).filter(function (k) { return q.indexOf(k) >= 0; });
      if (keys.length) return { ok: true, text: keys.map(function (k) { return k + '：' + p.basicInfo[k]; }).join('。') + '。', source: 'profile:basicInfo' };
      return { ok: true, text: Object.keys(p.basicInfo).map(function (k) { return k + '：' + p.basicInfo[k]; }).join('。'), source: 'profile:basicInfo' };
    }
    if (/(说明书|你知道什么|你能做什么|你不知道什么)/.test(q)) {
      return { ok: true, text: '知道：' + preset.manual['知道'] + ' 不知道：' + preset.manual['不知道'] + ' ' + preset.manual['该怎么说话'], source: 'manual' };
    }

    return { ok: false, text: '这个我不知道', source: 'none' };
  }

  var EDIT_VERBS = /(改成|改为|换成|改到|调整为|调到|把.{0,20}改|设为|更换为)/;
  var QUESTION_WORDS = /(吗|呢|吧|什么|怎么|哪|谁|几|是不是|有没有|能不能|可不可以|？|\?)/;

  /* 班主任对话式修改档案：只认明确修改动词，问句一律当提问，疑问词不得作为新值 */
  function detectProfileEdit(text, actor, profile) {
    var q = String(text || '').trim();
    if (!EDIT_VERBS.test(q)) return null;
    if (QUESTION_WORDS.test(q)) return null; /* 问句一律当提问回答 */

    var p = profile || preset.freshProfile();
    var m;
    /* 课表：把周三下午改成体育 / 周三第五节改成体育 */
    var dm = q.match(/(周|星期)([一二三四五六日天])\s*(上午|下午|第[一二三四五六1-6]节|第[一二三四五六1-6]节课)?[^\n]{0,12}?(?:改成|改为|换成|改到|调整为|调到|设为)\s*([^\n，。；,;？?！!]{1,20})/);
    if (dm) {
      var day = WEEKDAYS[WEEKDAY_NUM[dm[2]] - 1];
      var partRaw = dm[3] || '';
      var newVal = dm[4].trim();
      if (QUESTION_WORDS.test(newVal)) return null;
      if (SUBJECTS.indexOf(newVal) < 0 && newVal.length > 6) return null;
      var idx = 0;
      if (/下午/.test(partRaw)) idx = 4;
      else if (/上午/.test(partRaw)) idx = 0;
      else if (/第/.test(partRaw)) {
        var n = partRaw.match(/[一二三四五六1-6]/);
        idx = n ? ('一二三四五六'.indexOf(n[0]) >= 0 ? '一二三四五六'.indexOf(n[0]) : parseInt(n[0], 10) - 1) : 0;
      }
      if (WEEKDAYS.slice(0, 5).indexOf(day) < 0) return null;
      return { type: 'schedule', day: day, index: idx, value: newVal, raw: q };
    }
    /* 值日：把周一值日改成林小满、周子航 */
    m = q.match(/(周|星期)([一二三四五六日天])\s*值日[^\n]{0,10}?(?:改成|改为|换成|调整为|调到)\s*([^\n，。；,;？?！!]{2,30})/);
    if (m) {
      var dday = WEEKDAYS[WEEKDAY_NUM[m[2]] - 1];
      var names = m[3].split(/[、,，和\s]+/).filter(Boolean);
      if (names.length > 2 || names.some(function (n) { return QUESTION_WORDS.test(n); })) return null;
      if (WEEKDAYS.slice(0, 5).indexOf(dday) < 0) return null;
      return { type: 'duty', day: dday, value: names, raw: q };
    }
    /* 任课老师：把数学老师改成XXX */
    m = q.match(/([语文数学英语科学音乐美术信息技术体育])\s*老师[^\n]{0,10}?(?:改成|改为|换成|调整为|调到)\s*([\u4e00-\u9fa5]{2,4})/);
    if (m) {
      if (QUESTION_WORDS.test(m[2])) return null;
      return { type: 'teacher', subject: m[1], value: m[2], raw: q };
    }
    /* 基础信息：把口号改成… / 教室改成… */
    var keys = Object.keys(p.basicInfo);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var re = new RegExp(k + '[^\n]{0,8}?(?:改成|改为|换成|调整为|调到|设为)\\s*([^\\n，。；,;？?！!]{1,60})');
      var km = q.match(re);
      if (km && !QUESTION_WORDS.test(km[1])) return { type: 'basicInfo', key: k, value: km[1].trim(), raw: q };
    }
    return null;
  }

  function applyProfileEdit(state, edit, actor) {
    if (!edit) return { ok: false, error: '未识别到明确修改' };
    var p = state.profile;
    var before = '';
    switch (edit.type) {
      case 'schedule':
        before = p.schedule[edit.day][edit.index];
        p.schedule[edit.day][edit.index] = edit.value;
        break;
      case 'duty':
        before = (p.duty[edit.day] || []).join('、');
        p.duty[edit.day] = edit.value;
        break;
      case 'teacher':
        var t = (p.teachers || []).find(function (x) { return x.subject === edit.subject; });
        if (!t) return { ok: false, error: '档案中没有该任课老师' };
        before = t.name;
        t.name = edit.value;
        break;
      case 'basicInfo':
        before = p.basicInfo[edit.key];
        p.basicInfo[edit.key] = edit.value;
        break;
      default:
        return { ok: false, error: '暂不支持该修改' };
    }
    return { ok: true, before: before, after: edit.value, edit: edit };
  }

  /* 学生/路径B 候选与班级档案是否冲突 */
  function conflictsWithProfile(text, profile, user) {
    var q = String(text || '');
    var p = profile || preset.freshProfile();
    /* 自述职务与档案不符 */
    var roleMatch = q.match(/我是(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员)/);
    if (roleMatch && user && user.studentNo) {
      var stu = (p.students || []).find(function (s) { return s.no === user.studentNo; });
      if (stu && stu.role !== roleMatch[1]) {
        return { conflict: true, reason: '班级档案中' + stu.name + '的身份是' + stu.role + '，与「' + roleMatch[1] + '」不一致' };
      }
    }
    /* 声称某学科由某老师任教，与档案不符 */
    var tm = q.match(/([语文数学英语科学音乐美术信息技术体育])老师是([\u4e00-\u9fa5]{2,4})/);
    if (tm) {
      var t = (p.teachers || []).find(function (x) { return x.subject === tm[1]; });
      if (t && t.name !== tm[2]) return { conflict: true, reason: tm[1] + '老师在班级档案中是' + t.name };
    }
    /* 声称课表/值日事实与档案不符 */
    var sm = q.match(/(周|星期)([一二三四五六日天])(上午|下午|第[一二三四五六1-6]节)?(?:的)?(?:课|第一节课|第二节课|第三节课|第四节课|第五节课|第六节课)?是([语文数学英语科学音乐美术信息技术体育班会自习阅读劳动实践]{2,5})/);
    if (sm) {
      var day = WEEKDAYS[WEEKDAY_NUM[sm[2]] - 1];
      var arr = p.schedule[day];
      if (arr && arr.indexOf(sm[4]) < 0) return { conflict: true, reason: day + '课表中没有「' + sm[4] + '」' };
    }
    /* 包含明确修改动词但指向档案公共字段 */
    if (EDIT_VERBS.test(q) && /(课表|值日|作息|班干部|任课老师|通知|活动|班级公约|班级人数|教室)/.test(q)) {
      return { conflict: true, reason: '涉及班级档案公共信息' };
    }
    return { conflict: false };
  }

  return {
    WEEKDAYS: WEEKDAYS,
    weekdayIndex: weekdayIndex,
    formatDate: formatDate,
    resolveRelativeDates: resolveRelativeDates,
    decorateProfile: decorateProfile,
    lookupPerson: lookupPerson,
    parsePersonQuestion: parsePersonQuestion,
    describePerson: describePerson,
    answer: answer,
    detectProfileEdit: detectProfileEdit,
    applyProfileEdit: applyProfileEdit,
    conflictsWithProfile: conflictsWithProfile,
    EDIT_VERB_RE: EDIT_VERBS,
    QUESTION_WORD_RE: QUESTION_WORDS
  };
});
