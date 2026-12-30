/* 离线班级问答：只依据内置班级档案与当前可见的班级共享记忆回答，不编造 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util;
  const DAY_MAP = { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 0: '周日' };
  const WD_RE = /周([一二三四五六日天])/;

  function weekdayOf(ts) { return DAY_MAP[new Date(ts).getDay()]; }
  function parseDay(text, now) {
    let m = text.match(WD_RE);
    if (m && /周[一二三四五六日天]/.test(text)) {
      const d = m[1] === '天' ? '日' : m[1];
      return '周' + d;
    }
    if (/后天/.test(text)) return weekdayOf(now + 2 * U.DAY);
    if (/明天/.test(text)) return weekdayOf(now + U.DAY);
    if (/今天|今日/.test(text)) return weekdayOf(now);
    return null;
  }
  function isWeekend(day) { return day === '周六' || day === '周日'; }
  function roleOf(p, name) {
    const s = (p.students || []).find(function (x) { return x.name === name; });
    if (!s) return '';
    return s.role === '学生' ? '普通学生' : s.role;
  }
  function pickSchedule(p, kw) {
    return (p.schedule || []).filter(function (s) { return s.text.indexOf(kw) !== -1 || (kw === '午餐' && /午餐|吃饭/.test(s.text)); });
  }

  async function answer(user, text, opts) {
    const o = opts || {};
    const p = CS.ClassInfo.profile();
    const t = String(text || '').trim();
    if (!t) return null;
    const now = o.now || Date.now();
    const ns = []; // 来源
    const done = function (body, source) { if (source) ns.push(source); return { handled: true, text: body, sources: ns, topic: 'class' }; };

    // 隐私类问题不在离线班级档案回答范围
    if (/(手机号|电话号码|电话是多少|住址|家庭地址|家住|身份证|成绩|分数|排名|密码|账号|家长电话)/.test(t)) return null;

    // 自我介绍 / 帮助
    if (/^(你好|您好|嗨|hi|hello|在吗|你是谁|你能做什么|你会什么|怎么用|使用说明|帮助)[!！。.?？\s]*$/i.test(t) || /^(你能做什么|你会什么|怎么用|使用说明)/.test(t)) {
      return done('我是青衿，只根据内置的班级档案、你本人的长期记忆和班级共享记忆回答，不知道的会直接说不知道。\n- 问班级：课表、作息、值日、班干部、老师、通知、活动、班级公约等\n- 记忆：说「记住：……」立即写入；「把……改成……」修订；「忘掉……」删除；「你记得我什么」查看\n- 权限：同学只能看自己的私人记忆；班级共享记忆只有班主任可维护\n- 隐私：手机号、住址、身份证、密码等不会写入或外传', '内置说明书');
    }

    // 课表
    const asksTimetable = /(课表|课程表|有什么课|上什么课|哪些课|第[一二三四五六]节|上午.*课|下午.*课|几点上课)/.test(t);
    if (asksTimetable) {
      if (/几点上课|上课时间/.test(t) && !/第[一二三四五六]节/.test(t)) {
        return done('第一节课 08:30—09:10，第二节课 09:20—10:00，第三节课 10:30—11:10，第四节课 11:20—12:00；下午第五节课 13:40—14:20，第六节课 14:30—15:10。', '班级档案 · 作息时间');
      }
      const day = parseDay(t, now);
      if (!day) {
        if (/课表|课程表/.test(t)) {
          const rows = Object.keys(p.timetable).map(function (d) {
            return d + '：' + p.timetable[d].map(function (s, i) { return '第' + (i + 1) + '节' + s; }).join('、');
          });
          return done('本周课表（每天 6 节）：\n' + rows.join('\n'), '班级档案 · 课程表');
        }
      }
      if (day) {
        if (isWeekend(day)) return done(day + '是周末，不上课哦；周一至周五按课表上课。', '班级档案 · 课程表');
        if (!p.timetable[day]) return done('班级档案里没有' + day + '的课表。', '班级档案 · 课程表');
        const subs = p.timetable[day];
        let idxs = [0, 1, 2, 3, 4, 5];
        const pm = t.match(/第([一二三四五六])节/);
        if (pm) idxs = [['一', '二', '三', '四', '五', '六'].indexOf(pm[1])];
        else if (/下午/.test(t)) idxs = [4, 5];
        else if (/上午/.test(t)) idxs = [0, 1, 2, 3];
        const parts = idxs.map(function (i) { return p.periods[i].name + '（' + p.periods[i].time + '）' + subs[i]; });
        if (pm || /有什么课|上什么课/.test(t) && idxs.length <= 2) return done(day + '：' + parts.join('；') + '。', '班级档案 · 课程表');
        return done(day + '课表：' + parts.join('；') + '。', '班级档案 · 课程表');
      }
    }

    // 作息
    if (/(到校|早读|大课间|跑操|广播操|午餐|午饭|午休|放学|课后时光|作息|时间表|几点到校|几点放学)/.test(t)) {
      if (/放学/.test(t)) {
        const fri = /周五/.test(t);
        return done(fri ? '周五 15:40 放学（比平时提前）。' : '周一至周四 16:30 放学，周五 15:40 放学。', '班级档案 · 一日作息');
      }
      if (/作息|时间表/.test(t)) {
        return done('一日作息：\n' + p.schedule.map(function (s) { return s.time + ' ' + s.text; }).join('\n'), '班级档案 · 一日作息');
      }
      const kws = ['到校', '早读', '大课间', '午餐', '午休', '课后时光'];
      for (let i = 0; i < kws.length; i++) {
        if (t.indexOf(kws[i]) !== -1) {
          const rows = p.schedule.filter(function (s) { return s.text.indexOf(kws[i]) !== -1; });
          if (rows.length) return done(rows.map(function (s) { return s.time + ' ' + s.text; }).join('；') + '。', '班级档案 · 一日作息');
        }
      }
      const rows2 = p.schedule.filter(function (s) { return t.indexOf(s.text.slice(0, 2)) !== -1; });
      if (rows2.length) return done(rows2.map(function (s) { return s.time + ' ' + s.text; }).join('；') + '。', '班级档案 · 一日作息');
    }

    // 值日
    if (/值日/.test(t)) {
      if (/值日生.*(谁|哪|哪两位|名单)|谁值日|今天.*值日|明天.*值日|周[一二三四五].*值日|值日安排/.test(t)) {
        const day = parseDay(t, now);
        if (day) {
          if (isWeekend(day)) return done(day + '是周末，没有安排值日。', '班级档案 · 值日表');
          const names = p.duty.days[day];
          if (names) {
            const me = user && names.indexOf(user.displayName) !== -1;
            return done(day + '值日生是' + names.join('、') + '。16:00 开始，16:30 前完成并请班主任检查。' + (me ? '今天轮到你值日。' : ''), '班级档案 · 值日表');
          }
        }
        if (/今天/.test(t)) {
          const today = weekdayOf(now);
          if (isWeekend(today)) return done('今天是' + today + '，周末没有安排值日。', '班级档案 · 值日表');
          const names = p.duty.days[today];
          return done('今天是' + today + '，值日生是' + names.join('、') + '。' + (user && names.indexOf(user.displayName) !== -1 ? '今天轮到你值日。' : ''), '班级档案 · 值日表');
        }
        return done('值日按学号顺序轮流，每天 2 人：' + Object.keys(p.duty.days).map(function (d) { return d + ' ' + p.duty.days[d].join('、'); }).join('；') + '。', '班级档案 · 值日表');
      }
      if (/我是.*值日|轮到我/.test(t) && user) {
        const today = weekdayOf(now);
        const names = p.duty.days[today] || [];
        return done(names.indexOf(user.displayName) !== -1 ? '今天是' + today + '，值日名单里有你：' + names.join('、') + '。' : '今天（' + today + '）的值日生是' + names.join('、') + '，名单里没有你。', '班级档案 · 值日表');
      }
      return done('值日规则：' + p.duty.rule + '\n本周安排：' + Object.keys(p.duty.days).map(function (d) { return d + ' ' + p.duty.days[d].join('、'); }).join('；'), '班级档案 · 值日表');
    }

    // 班干部 / 岗位 / 学生查询
    const entities = CS.ClassInfo.resolveEntities(t, p);
    if (entities.length) {
      const s = entities[0];
      if (/学号|几号|学籍号/.test(t)) return done(s.name + '的学号是 ' + s.no + ' 号。', '班级档案 · 学生名册');
      if (/在哪个班|哪个学校|几年级|哪个年级/.test(t)) return done(s.name + '是' + p.basic.school + p.basic.className + '的学生，学号 ' + s.no + '。', '班级档案 · 学生名册');
      if (/职务|岗位|班干部|班委|课代表|负责什么|职责|是班长|是谁/.test(t)) {
        const r = (p.roles || []).find(function (x) { return x.name === s.name; });
        if (r) return done(s.name + '是' + r.role + '，职责：' + r.duty + '。（学号 ' + s.no + '）', '班级档案 · 班干部与职责');
        return done(s.name + '是' + (s.role === '学生' || s.role === '值日生' ? '普通学生（学号 ' + s.no + '）' : s.role + '（学号 ' + s.no + '）') + '。', '班级档案 · 学生名册');
      }
      return done(s.name + '：学号 ' + s.no + '，' + (s.role === '学生' ? '普通学生' : s.role) + '。', '班级档案 · 学生名册');
    }

    // 班干部列表 / 具体岗位
    if (/(班干部|班委|班干部有哪些|谁负责|岗位)/.test(t) && !/值日/.test(t)) {
      return done('班干部与课代表：' + p.roles.map(function (r) { return r.name + '（' + r.role + '）'; }).join('、') + '。', '班级档案 · 班干部与职责');
    }
    for (let i = 0; i < CS.ClassInfo.ROLE_NAMES.length; i++) {
      const role = CS.ClassInfo.ROLE_NAMES[i];
      if (t.indexOf(role) !== -1) {
        const rec = p.roles.find(function (r) { return r.role === role; });
        if (rec) return done(role + '是' + rec.name + '，职责：' + rec.duty + '。', '班级档案 · 班干部与职责');
      }
    }

    // 老师
    const subjects = CS.ClassInfo.SUBJECTS;
    if (/老师|班主任/.test(t)) {
      if (/班主任/.test(t)) {
        const head = p.teachers.find(function (x) { return x.subject === '语文'; });
        const body = '班主任是' + p.basic.headTeacher + '。办公室：' + p.basic.headTeacherOffice + '；答疑时间：' + p.basic.headTeacherQa + '。';
        return done(body, '班级档案 · 任课老师');
      }
      for (let i = 0; i < subjects.length; i++) {
        if (t.indexOf(subjects[i]) !== -1) {
          const rec = p.teachers.find(function (x) { return x.subject === subjects[i]; });
          if (rec) return done(subjects[i] + '老师是' + rec.name + '。' + rec.info + '。', '班级档案 · 任课老师');
        }
      }
      const teacher = (p.teachers || []).find(function (x) { return t.indexOf(x.name) !== -1; });
      if (teacher) return done(teacher.name + '老师教' + teacher.subject + '。' + teacher.info + '。', '班级档案 · 任课老师');
      if (/老师.*(有哪|哪些|名单|谁教)/.test(t)) {
        return done('任课老师：' + p.teachers.map(function (x) { return x.subject + ' ' + x.name; }).join('、') + '。', '班级档案 · 任课老师');
      }
    }

    // 通知
    if (/通知|公告|家长会|小论文|升旗|跳绳|还书|归还.*图书/.test(t)) {
      const keys = ['家长会', '小论文', '升旗', '跳绳', '图书'];
      let matched = p.notices.filter(function (n) { return keys.some(function (k) { return t.indexOf(k) !== -1 && (n.title + n.text + n.tag).indexOf(k) !== -1; }); });
      if (!matched.length && /家长会|小论文|升旗|跳绳|还书|图书/.test(t) && !/通知|公告/.test(t)) {
        matched = p.notices.filter(function (n) { return keys.some(function (k) { return t.indexOf(k) !== -1 && (n.title + n.text + n.tag).indexOf(k) !== -1; }); });
      }
      if (matched.length) {
        return done(matched.map(function (n) { return n.title + '：' + n.text; }).join('\n'), '班级档案 · 班级通知');
      }
      if (/通知|公告/.test(t)) {
        return done('班级公告栏与班级群同步发布的最新通知：\n' + p.notices.map(function (n, i) { return (i + 1) + '. ' + n.title + '：' + n.text; }).join('\n'), '班级档案 · 班级通知');
      }
    }

    // 活动
    if (/秋游|读书分享会|科学小论文评比|一帮一|班级活动|活动安排|有什么活动/.test(t)) {
      if (/一帮一|互助/.test(t)) {
        const ev = p.events.find(function (e) { return e.title.indexOf('一帮一') !== -1; });
        return done((ev ? ev.time + '，' + ev.text : '') + ' 语文找何书宁，数学找陆景行，英语找江予辰。', '班级档案 · 班级活动');
      }
      const keys = ['秋游', '读书分享会', '科学小论文'];
      const matched = p.events.filter(function (e) { return keys.some(function (k) { return t.indexOf(k) !== -1 && (e.title + e.text).indexOf(k) !== -1; }); });
      if (matched.length) {
        let body = matched.map(function (e) { return e.title + '（' + e.time + '）：' + e.text; }).join('\n');
        return await withClassMemory(user, t, body, '班级档案 · 班级活动', ns);
      }
      if (/活动|活动安排/.test(t)) {
        return done('班级活动：\n' + p.events.map(function (e) { return e.title + '（' + e.time + '）：' + e.text; }).join('\n'), '班级档案 · 班级活动');
      }
    }

    // 班级公约
    if (/公约|班规|班级规则|纪律|带手机|电话手表|手机|校服|红领巾/.test(t)) {
      if (/手机|电话手表/.test(t)) return done('班级公约规定：' + p.rules[5], '班级档案 · 班级公约');
      if (/校服|红领巾/.test(t)) {
        const n = p.notices.find(function (x) { return /升旗/.test(x.title); });
        return done('升旗仪式要求：' + n.text, '班级档案 · 班级通知');
      }
      if (/公约|班规|规则|纪律/.test(t)) {
        return done('班级公约（' + p.rules.length + ' 条）：\n' + p.rules.map(function (r, i) { return (i + 1) + '. ' + r; }).join('\n'), '班级档案 · 班级公约');
      }
    }

    // 班级文化与基本档案
    if (/心语信箱|心理|心理咨询|心里话/.test(t)) {
      const c = p.culture.find(function (x) { return /心语信箱/.test(x.label); });
      return done(c.text, '班级档案 · 班级文化');
    }
    if (/图书角|借书|借阅|阅读存折|书的数量/.test(t)) {
      const c = p.culture.find(function (x) { return /图书角/.test(x.label); });
      return done(c.text, '班级档案 · 班级文化');
    }
    if (/班费/.test(t)) {
      const c = p.culture.find(function (x) { return /班费/.test(x.label); });
      return done(c.text, '班级档案 · 班级文化');
    }
    if (/荣誉|运动会|最美教室|诵读|得奖|获奖/.test(t)) {
      const c = p.culture.find(function (x) { return /荣誉/.test(x.label); });
      return done('班级荣誉：' + c.text, '班级档案 · 班级文化');
    }
    if (/班级主题|本月主题|月主题/.test(t)) return done(p.basic.monthTheme, '班级档案 · 基本档案');
    if (/班训/.test(t)) return done('班训：' + p.basic.motto, '班级档案 · 基本档案');
    if (/口号/.test(t)) return done('班级口号：' + p.basic.slogan, '班级档案 · 基本档案');
    if (/教室在哪|教室位置|在哪上课|班级教室/.test(t)) return done('教室在' + p.basic.classroom + '。', '班级档案 · 基本档案');
    if (/发布渠道|通知在哪|消息在哪|群里公布|成绩.*公布|排名.*公布/.test(t)) return done(p.basic.publishChannel, '班级档案 · 基本档案');
    if (/多少人|几位同学|人数|多少名同学|几个同学/.test(t)) {
      return done('全班 ' + p.basic.studentCount + '。' + p.basic.roleDistribution, '班级档案 · 基本档案');
    }
    if (/哪个学校|什么学校|学校名称|几年级几班|哪个班|班级名称|班级简介|介绍一下我们班|介绍班级/.test(t)) {
      return done(p.basic.school + p.basic.className + '，' + p.basic.founded + '成立，班训是「' + p.basic.motto + '」，口号是「' + p.basic.slogan + '」。' + p.basic.monthTheme, '班级档案 · 基本档案');
    }
    if (/班主任办公室|办公室在哪/.test(t)) return done('班主任办公室在' + p.basic.headTeacherOffice + '。', '班级档案 · 基本档案');
    if (/班主任.*答疑|班主任.*什么时候|班主任.*几点/.test(t)) return done('班主任答疑时间：' + p.basic.headTeacherQa + '，地点 ' + p.basic.headTeacherOffice + '。', '班级档案 · 基本档案');
    if (/名册|全班同学名单|同学名单|有哪些同学/.test(t)) return done('班级名册（共 34 人）：' + p.students.map(function (s) { return s.no + '.' + s.name; }).join('、'), '班级档案 · 学生名册');

    return null;
  }

  async function withClassMemory(user, query, baseBody, baseSource, ns) {
    if (!user || !CS.Memory || !CS.Memory.retrieve) return { handled: true, text: baseBody, sources: [baseSource], topic: 'class' };
    try {
      const hits = (await CS.Memory.retrieve(user, query, { topK: 4 })).filter(function (h) { return h.memory.scope === 'class' && h.score >= 0.45; });
      if (!hits.length) return { handled: true, text: baseBody, sources: [baseSource], topic: 'class' };
      const extra = hits.slice(0, 2).filter(function (h) { return baseBody.indexOf(h.memory.content.slice(0, 8)) === -1; });
      if (!extra.length) return { handled: true, text: baseBody, sources: [baseSource], topic: 'class' };
      ns.push('班级共享记忆');
      return { handled: true, text: baseBody + '\n补充（班级共享记忆）：' + extra.map(function (h) { return h.memory.content; }).join('；'), sources: [baseSource].concat(ns), topic: 'class' };
    } catch (e) {
      return { handled: true, text: baseBody, sources: [baseSource], topic: 'class' };
    }
  }

  CS.ClassQA = { answer: answer, weekdayOf: weekdayOf, parseDay: parseDay };
})(typeof window !== 'undefined' ? window : globalThis);
