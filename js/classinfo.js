(function (root, factory) {
  const deps = typeof require === 'function'
    ? { Preset: require('./preset.js'), Utils: require('./utils.js'), Privacy: require('./privacy.js') }
    : { Preset: root.Preset, Utils: root.Utils, Privacy: root.Privacy };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ClassInfo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const Preset = deps.Preset, Utils = deps.Utils, Privacy = deps.Privacy;
  const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五'];
  const EDIT_VERBS = /(改成|改为|换成|改到|调整为|调到|变更成|替换为)/;
  const QUESTION_WORDS = /(什么|怎么|哪|谁|吗|呢|是不是|有没有|多少|几|能否|可以吗|\?|？)/;

  function normalize(s) {
    return String(s || '').trim().toLowerCase().replace(/[\s·.,，。]/g, '').replace(/ü/g, 'v');
  }

  function lookupPerson(query, profile) {
    const q = String(query || '').trim();
    const nq = normalize(q);
    if (!q) return null;
    const students = (profile && profile.students) || Preset.STUDENTS;

    // Student number: "30号是谁" / "30 号"
    const mNo = q.match(/(?:^|\D)(\d{1,2})\s*号/);
    if (mNo) {
      const no = Number(mNo[1]);
      const found = students.find(function (s) { return s.no === no; });
      if (found) return { type: 'student', person: found, match: '学号' };
    }
    // Exact name
    let found = students.find(function (s) { return s.name === q; });
    if (found) return { type: 'student', person: found, match: '姓名' };
    // Pinyin / initials
    found = students.find(function (s) {
      return normalize(Utils.namePinyin(s.name)) === nq || normalize(Utils.nameInitials(s.name)) === nq;
    });
    if (found) return { type: 'student', person: found, match: '拼音/首字母' };
    // Name embedded in question
    found = students.find(function (s) { return q.indexOf(s.name) >= 0; });
    if (found) return { type: 'student', person: found, match: '姓名' };
    // Teacher name
    const teachers = (profile && profile.teachers) || Preset.TEACHERS;
    const t = teachers.find(function (x) { return q.indexOf(x.name) >= 0 || normalize(x.name) === nq; });
    if (t) return { type: 'teacher', person: t, match: '教师' };
    // Role / post
    const byPost = students.filter(function (s) { return q.indexOf(s.role) >= 0; });
    if (byPost.length) return { type: 'students', people: byPost, match: '职务' };
    const officers = (profile && profile.officers) || Preset.OFFICERS;
    const off = officers.find(function (o) { return q.indexOf(o.post) >= 0; });
    if (off) return { type: 'officer', officer: off, match: '岗位' };
    return null;
  }

  function weekdayFromDate(now) {
    const d = now ? new Date(now) : new Date();
    const idx = d.getDay();
    if (idx >= 1 && idx <= 5) return WEEKDAYS[idx - 1];
    return null;
  }

  function describeSchedule(day, periodRange, profile) {
    const schedule = (profile && profile.schedule) || Preset.SCHEDULE;
    const periods = (profile && profile.periods) || Preset.PERIODS;
    const subjects = schedule[day];
    if (!subjects) return null;
    let idxs;
    if (periodRange === 'morning') idxs = [0, 1, 2, 3];
    else if (periodRange === 'afternoon') idxs = [4, 5];
    else idxs = [0, 1, 2, 3, 4, 5];
    const parts = idxs.map(function (i) {
      const short = periods[i].replace(/（上午）|（下午）/g, '');
      return short.split(' ')[0] + '「' + subjects[i] + '」';
    });
    return day + (periodRange === 'morning' ? '上午' : periodRange === 'afternoon' ? '下午' : '全天') +
      '的课是：' + parts.join('、') + '。依据：班级课程表。';
  }

  function query(text, profile, now) {
    const q = String(text || '').trim();
    const P = profile || {
      base: Preset.PROFILE_BASE, schedule: Preset.SCHEDULE, periods: Preset.PERIODS,
      duty: Preset.DUTY, dutyRule: Preset.DUTY_RULE, officers: Preset.OFFICERS,
      teachers: Preset.TEACHERS, rules: Preset.RULES, notices: Preset.NOTICES,
      activities: Preset.ACTIVITIES, culture: Preset.CULTURE, students: Preset.STUDENTS,
      routine: Preset.ROUTINE
    };
    const today = weekdayFromDate(now);
    const isToday = /今天|今日/.test(q);
    let m;

    // Timetable
    m = q.match(/(周[一二三四五六日天]|星期[一二三四五六日天])/);
    if (/(课|课程|上什么|节)/.test(q) && (m || isToday)) {
      const cn = m ? m[1].replace('星期', '周') : today;
      if (!cn || !P.schedule[cn]) return '周末没有课哦。依据：班级课程表（周一至周五）。';
      const range = /下午|第五|第六/.test(q) ? 'afternoon' : /上午|早读|第一|第二|第三|第四/.test(q) ? 'morning' : 'all';
      return describeSchedule(cn, range, P);
    }
    if (/(今天|今日).*(下午|上午)|(下午|上午).*(有)?什么课/.test(q)) {
      if (!today) return '周末没有课哦。依据：班级课程表。';
      return describeSchedule(today, /下午/.test(q) ? 'afternoon' : 'morning', P);
    }

    // Duty
    if (/值日/.test(q) && /(谁|哪|今天|周|安排)/.test(q)) {
      m = q.match(/(周[一二三四五六日天]|星期[一二三四五六日天])/);
      const cn = m ? m[1].replace('星期', '周') : (isToday ? today : null);
      if (cn && P.duty[cn]) {
        return cn + '值日生是' + P.duty[cn].join('、') + '。依据：' + P.dutyRule;
      }
      if (!cn) {
        const lines = WEEKDAYS.map(function (d) { return d + '：' + P.duty[d].join('、'); });
        return '一周值日安排是：' + lines.join('；') + '。依据：值日安排与轮换规则。';
      }
      return '周末不安排值日。依据：值日安排（周一至周五）。';
    }

    // "某人是谁" / person lookup (including pinyin & student no)
    if (/(是谁|是谁呀|谁啊|介绍一下|什么职务|什么身份|几号)/.test(q) || /^[a-z]{2,20}$/i.test(q) || /^\d{1,2}\s*号/.test(q)) {
      const hit = lookupPerson(q, P);
      if (hit && hit.type === 'student') {
        return hit.person.name + '是我们班 ' + hit.person.no + ' 号同学，身份是' + hit.person.role +
          '。依据：班级学生名单（本地班级档案）。';
      }
      if (hit && hit.type === 'teacher') {
        return hit.person.name + '是' + hit.person.subject + '老师。' + hit.person.detail + '。依据：任课老师表。';
      }
      if (hit && hit.type === 'officer') {
        return hit.officer.post + '是' + hit.officer.name + '，职责：' + hit.officer.duty + '。依据：班干部与课代表表。';
      }
    }
    // Bare student number / pinyin / initials
    if (/^(\d{1,2}\s*号|[a-z]{2,20})$/i.test(q)) {
      const hit = lookupPerson(q, P);
      if (hit && hit.type === 'student') {
        return hit.person.name + '是我们班 ' + hit.person.no + ' 号同学，身份是' + hit.person.role + '。依据：班级学生名单。';
      }
    }

    // Subject teacher
    m = q.match(/(语文|数学|英语|科学|音乐|美术|信息技术|体育)\s*(老师|课代表)/);
    if (m) {
      const subject = m[1];
      if (m[2] === '课代表') {
        const off = P.officers.find(function (o) { return o.post === subject + '课代表'; });
        if (off) return subject + '课代表是' + off.name + '，' + off.duty + '。依据：班干部与课代表表。';
      }
      const t = P.teachers.find(function (x) { return x.subject === subject; });
      if (t) return subject + '老师是' + t.name + '。' + t.detail + '。依据：任课老师表。';
    }
    if (/班主任/.test(q)) {
      if (/办公室/.test(q)) return '班主任方明远老师的办公室在' + P.base.headTeacherOffice + '，答疑时间是' + P.base.headTeacherHours + '。依据：班级基础信息。';
      if (/答疑|什么时候|时间/.test(q)) return '方明远老师答疑时间是' + P.base.headTeacherHours + '，办公室在' + P.base.headTeacherOffice + '。依据：班级基础信息。';
      return '我们的班主任是方明远老师，教语文。办公室在' + P.base.headTeacherOffice + '，答疑时间' + P.base.headTeacherHours + '。依据：班级基础信息。';
    }

    // Base info
    if (/人数|多少人|几个同学/.test(q)) return '我们班有' + P.base.studentCount + '。依据：班级基础信息。';
    if (/教室|在哪上课/.test(q)) return '我们的教室是' + P.base.classroom + '。依据：班级基础信息。';
    if (/口号/.test(q)) return '班级口号是「' + P.base.slogan + '」。依据：班级基础信息。';
    if (/班训/.test(q)) return '班训是「' + P.base.motto + '」。依据：班级基础信息。';
    if (/建班|什么时候建/.test(q)) return '我们班建于' + P.base.founded + '。依据：班级基础信息。';
    if (/本月主题|共读|读什么书/.test(q)) return Utils.resolveRelativeText(P.base.monthTheme) + ' 依据：班级基础信息。';
    if (/发布渠道|公布成绩|成绩单/.test(q)) return P.base.publishChannel;

    // Routine
    if (/作息|几点到校|几点放学|放学时间|到校时间|午休|早读|课后时光/.test(q)) {
      const hit = P.routine.filter(function (r) {
        return /到校|放学/.test(q) ? (/到校|放学/.test(r))
          : /午休/.test(q) ? /午休/.test(r)
            : /早读/.test(q) ? /早读/.test(r)
              : /课后时光/.test(q) ? /课后时光/.test(r) : true;
      });
      return '一日作息：' + hit.join('；') + '。依据：一日作息表。';
    }

    // Rules
    if (/公约|纪律|班规/.test(q)) return '班级公约共 ' + P.rules.length + ' 条：' + P.rules.map(function (r, i) { return (i + 1) + '. ' + r; }).join('') + ' 依据：班级公约。';

    // Notices
    if (/通知|家长会|升旗|跳绳测试|小论文|归还班级图书|交科学/.test(q)) {
      const kws = ['家长会', '升旗', '跳绳', '小论文', '归还', '图书'];
      const matched = P.notices.filter(function (n) {
        return kws.some(function (k) { return q.indexOf(k) >= 0 && (n.title + n.detail).indexOf(k) >= 0; });
      });
      const list = matched.length ? matched : P.notices;
      return '班级通知：' + list.map(function (n) {
        return Utils.resolveRelativeText('[' + n.tag + '] ' + n.title + '：' + n.detail);
      }).join(' ') + ' 依据：班级通知。';
    }

    // Activities
    if (/活动|秋游|读书分享|评比|一帮一/.test(q)) {
      const kws = ['秋游', '读书分享', '评比', '一帮一'];
      const matched = P.activities.filter(function (a) {
        return kws.some(function (k) { return q.indexOf(k) >= 0 && (a.title + a.detail).indexOf(k) >= 0; });
      });
      const list = matched.length ? matched : P.activities;
      return '近期活动：' + list.map(function (a) {
        return Utils.resolveRelativeText(a.title + '：' + a.detail);
      }).join(' ') + ' 依据：近期活动。';
    }

    // Culture
    if (/图书角|借书|阅读存折/.test(q)) return P.culture[0].detail;
    if (/心语信箱|心理|不开心|找谁聊/.test(q)) return P.culture[1].detail;
    if (/班费/.test(q)) return P.culture[3].detail;
    if (/荣誉|得奖|比赛名次/.test(q)) return P.culture[4].detail;
    if (/班干部|课代表|谁负责|岗位/.test(q)) {
      return '班干部与课代表：' + P.officers.map(function (o) { return o.post + ' ' + o.name; }).join('；') + '。依据：班干部与课代表表。';
    }
    if (/任课老师|有哪些老师|老师表/.test(q)) {
      return '任课老师：' + P.teachers.map(function (t) { return t.subject + ' ' + t.name; }).join('；') + '。依据：任课老师表。';
    }
    if (/课表|课程表/.test(q)) {
      return WEEKDAYS.map(function (d) { return d + '：' + P.schedule[d].join('、'); }).join('；') + '。依据：班级课程表。';
    }
    return null;
  }

  // Conversational profile edit: only head teacher, explicit verbs only, questions never edits.
  function applyConversationalEdit(text, profile, actor, now) {
    const q = String(text || '').trim();
    if (!StoreIsHead(actor)) return { ok: false, msg: '班级档案由方明远老师维护，同学不能直接修改哦。', denied: true };
    if (!EDIT_VERBS.test(q)) return { ok: false, notEdit: true };
    if (QUESTION_WORDS.test(q.replace(/^(把|将)/, ''))) {
      // Interrogative words must not become new values
      return { ok: false, notEdit: true };
    }
    const m = q.match(/(.+?)(?:改成|改为|换成|改到|调整为|调到|变更成|替换为)\s*(.+)/);
    if (!m) return { ok: false, notEdit: true };
    const targetRaw = m[1].trim().replace(/^(请把|把|将|请)/, '');
    let value = m[2].trim().replace(/[。！!]+$/, '');
    const scan = Privacy.scanWrite(value, { redactRosterNames: false, redactStudentNos: false });
    if (scan.action === 'reject') return { ok: false, msg: '新内容包含隐私信息，不能写入班级档案。', privacy: scan.report };
    value = scan.text;
    if (!value || QUESTION_WORDS.test(value)) return { ok: false, msg: '请给出明确的新内容，不要用疑问句哦。' };

    // Timetable edit: "周三下午第五节课改成体育" / "把周三第一节课换成英语"
    const dm = targetRaw.match(/(周[一二三四五六日天]|星期[一二三四五六日天])/);
    const day = dm ? dm[1].replace('星期', '周') : null;
    const pm = targetRaw.match(/(第([一二三四五六1-6])(节)?课)|(上午|下午)/);
    if (day && P_HAS(profile, 'schedule', day)) {
      const cnNum = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
      let idx = -1;
      if (pm && pm[2]) idx = (cnNum[pm[2]] || Number(pm[2])) - 1;
      else if (/下午/.test(targetRaw)) idx = 4;
      else if (/上午/.test(targetRaw)) idx = 0;
      if (idx >= 0 && idx < 6) {
        profile.schedule[day][idx] = value;
        return { ok: true, msg: '已把' + day + '第' + (idx + 1) + '节课调整为「' + value + '」。依据：班主任明确修改。', scope: 'schedule', day: day, index: idx, value: value, privacy: scan.report };
      }
    }

    // Duty edit
    if (/值日/.test(targetRaw) && day && profile.duty[day]) {
      const names = value.split(/[、,，\s和]+/).filter(Boolean);
      const roster = profile.students.map(function (s) { return s.name; });
      if (names.length !== 2 || !names.every(function (n) { return roster.indexOf(n) >= 0; })) {
        return { ok: false, msg: '值日安排需要填写两位本班同学的名字哦。' };
      }
      profile.duty[day] = names;
      return { ok: true, msg: '已把' + day + '值日调整为' + names.join('、') + '。依据：班主任明确修改。', scope: 'duty', day: day, value: names.join('、'), privacy: scan.report };
    }

    // Base fields
    const baseKeys = [
      ['口号', 'slogan'], ['班训', 'motto'], ['教室', 'classroom'],
      ['班主任办公室', 'headTeacherOffice'], ['答疑时间', 'headTeacherHours'],
      ['本月主题', 'monthTheme'], ['发布渠道', 'publishChannel']
    ];
    for (let i = 0; i < baseKeys.length; i++) {
      if (targetRaw.indexOf(baseKeys[i][0]) >= 0) {
        profile.base[baseKeys[i][1]] = value;
        return { ok: true, msg: '已把' + baseKeys[i][0] + '改为「' + value + '」。依据：班主任明确修改。', scope: 'base', key: baseKeys[i][1], value: value, privacy: scan.report };
      }
    }
    return { ok: false, msg: '这条修改我暂时看不懂格式，可以试着说「把周三第五节课改成体育」这样哦。' };
  }

  function P_HAS(profile, section, key) {
    return profile && profile[section] && profile[section][key];
  }
  function StoreIsHead(actor) {
    return !!actor && actor.id === Preset.HEAD_TEACHER_ID;
  }

  function profileToTextBlocks(profile, opts) {
    opts = opts || {};
    const P = profile;
    const blocks = [];
    blocks.push(Utils.wrapDataBlock('class_base', [
      '学校：' + P.base.school, '班级：' + P.base.className, '建班时间：' + P.base.founded,
      '口号：' + P.base.slogan, '班训：' + P.base.motto, '班级人数：' + P.base.studentCount,
      '教室：' + P.base.classroom, '班主任：' + P.base.headTeacher,
      '班主任办公室：' + P.base.headTeacherOffice, '班主任答疑时间：' + P.base.headTeacherHours,
      '本月主题：' + Utils.resolveRelativeText(P.base.monthTheme)
    ].join('\n')));
    blocks.push(Utils.wrapDataBlock('schedule',
      P.periods.join('\n') + '\n' + WEEKDAYS.map(function (d) { return d + '：' + P.schedule[d].join('、'); }).join('\n')));
    blocks.push(Utils.wrapDataBlock('routine', P.routine.join('\n')));
    blocks.push(Utils.wrapDataBlock('duty',
      WEEKDAYS.map(function (d) { return d + '：' + P.duty[d].join('、'); }).join('\n') + '\n' + P.dutyRule));
    blocks.push(Utils.wrapDataBlock('officers', P.officers.map(function (o) { return o.post + ' ' + o.name + '：' + o.duty; }).join('\n')));
    blocks.push(Utils.wrapDataBlock('teachers', P.teachers.map(function (t) { return t.subject + ' ' + t.name + '：' + t.detail; }).join('\n')));
    blocks.push(Utils.wrapDataBlock('rules', P.rules.map(function (r, i) { return (i + 1) + '. ' + r; }).join('\n')));
    blocks.push(Utils.wrapDataBlock('notices_activities',
      P.notices.map(function (n) { return Utils.resolveRelativeText(n.id + ' [' + n.tag + '] ' + n.title + '：' + n.detail); }).join('\n') + '\n' +
      P.activities.map(function (a) { return Utils.resolveRelativeText(a.id + ' ' + a.title + '：' + a.detail); }).join('\n')));
    blocks.push(Utils.wrapDataBlock('culture', P.culture.map(function (c) { return c.title + '：' + c.detail; }).join('\n')));
    if (opts.personBlock) blocks.push(Utils.wrapDataBlock('asked_person_readonly', opts.personBlock));
    return blocks.join('\n\n');
  }

  return {
    lookupPerson: lookupPerson, query: query,
    applyConversationalEdit: applyConversationalEdit,
    profileToTextBlocks: profileToTextBlocks,
    WEEKDAYS: WEEKDAYS, EDIT_VERBS: EDIT_VERBS, QUESTION_WORDS: QUESTION_WORDS
  };
});
