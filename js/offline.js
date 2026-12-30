/* =========================================================================
 * offline.js —— 离线班级问答引擎（默认即可完整使用）
 * 口径：先给结论，再给依据，一般 2—4 句；不知道就说「这个我不知道」，绝不编造
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Preset = CB.Preset || (typeof require === 'function' ? require('./preset.js') : null);
  const Memory = CB.Memory || (typeof require === 'function' ? require('./memory.js') : null);
  const ClassInfo = CB.ClassInfo || (typeof require === 'function' ? require('./classinfo.js') : null);
  const Utils = CB.Utils || (typeof require === 'function' ? require('./utils.js') : null);

  const UNKNOWN = '这个我不知道。班级档案里没有这条信息，我也不会编；可以问方明远老师，或者看看「班级小管家说明书」。';

  function weekdayOf(text, today) {
    const m = String(text).match(/(?:今|明|后)天|周[一二三四五六日]|星期[一二三四五六日]/);
    if (!m) return null;
    const t = m[0];
    if (t === '今天') return ClassInfo.todayWeekday(today);
    if (t === '明天') return Preset.WEEKDAYS[(new Date(today || Date.now()).getDay() + 1) % 7];
    if (t === '后天') return Preset.WEEKDAYS[(new Date(today || Date.now()).getDay() + 2) % 7];
    return t.replace('星期', '周');
  }
  function periodIndex(text) {
    const m = String(text).match(/第([一二三四五六1-6])\s*节/);
    if (!m) return -1;
    const map = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6 };
    return (map[m[1]] || parseInt(m[1], 10)) - 1;
  }
  function listCourses(profile, day, from, to) {
    const list = profile.timetable[day];
    if (!list) return '';
    const out = [];
    for (let i = from; i < to; i++) {
      out.push(profile.periods[i].name + ' ' + list[i] + '（' + profile.periods[i].time + '）');
    }
    return out.join('、');
  }

  function answer(state, user, text, ctx) {
    const s = String(text || '').trim();
    const profile = ClassInfo.getProfile(state);
    const today = ctx && ctx.now;
    const o = { reply: '', usedMemories: [], usedArchive: [], intent: 'archive', entity: null };
    const resolved = ClassInfo.resolveNoticesAndActivities(profile, today);

    // 0) 身份解析（"苏晚晴是谁 / suwanqing 是谁 / 30号是谁"）——仅本地只读解析
    const who = s.match(/^(?:(.+?)\s*是(谁|什么人|哪位)|谁是(.+?))[？?。!！]?$/);
    if (who || (ctx && ctx.entity)) {
      const q = who ? (who[1] || who[3] || '').trim() : '';
      const found = (ctx && ctx.entity) ? { student: ctx.entity.student } : ClassInfo.lookupPerson(q, profile);
      if (found && found.student) {
        const st = found.student;
        o.entity = { name: st.name, no: st.no, role: st.role };
        o.reply = st.name + '是我们' + profile.basic.school + profile.basic.className.split('（')[0] + '的同学，学号 ' + st.no + '，身份是「' + st.role + '」。' +
          '这是班级档案里的公开信息，我只按你问到的这一位回答，不涉及同学的私人记忆；姓名与学号只用于本地展示，不发送给外部模型。';
        o.usedArchive.push('学生名单');
        return o;
      }
    }

    // 1) 个人记忆类问题
    if (/我对什么过敏|我过敏|什么不能吃|忌口/.test(s)) {
      const hits = Memory.retrieve(state, user, '过敏 忌口 健康提醒', 10, { scope: 'personal' })
        .filter(function (m) { return /过敏|忌口|不能吃/.test(m.category + m.content); });
      o.usedMemories = hits;
      o.intent = 'memory';
      if (Memory.isGuest(user)) return Object.assign(o, { reply: '访客空间不保存个人记忆，所以这个我不知道；登录后才能查看你自己的过敏提醒。' });
      if (!hits.length) return Object.assign(o, { reply: '关于过敏，你还没告诉过我，这个我不知道。如果确实有过敏，请用「记住：我对……过敏」告诉我，我会重点记住。' });
      return Object.assign(o, { reply: '你告诉我：' + hits.map(function (m) { return m.content; }).join('；') + '。依据是你本人的记忆（重要度 5，长期保留）。' });
    }
    if (/你记得我什么|我(的)?(偏好|喜好|记忆)|记得什么|有哪些记忆|有几条记忆|列出.*记忆|我的记忆/.test(s)) {
      const list = Memory.visibleMemories(state, user).filter(function (m) { return m.scope !== 'class'; });
      const shared = Memory.visibleMemories(state, user).filter(function (m) { return m.scope === 'class'; });
      o.usedMemories = list;
      o.intent = 'list_memories';
      if (Memory.isGuest(user)) return Object.assign(o, { reply: '访客空间不保存私人记忆，所以这个我不知道。' });
      if (!list.length) return Object.assign(o, { reply: '我还没记住关于你的私人信息（0 条）。班级共享记忆有 ' + shared.length + ' 条，可以用「记住：…」让我记下你的偏好。' });
      const lines = list.map(function (m, i) { return (i + 1) + '. ' + m.title + '：' + m.content; });
      return Object.assign(o, { reply: '我记着关于你的 ' + list.length + ' 条信息：\n' + lines.join('\n') + '\n另外班级共享记忆有 ' + shared.length + ' 条。依据是你本人告知或允许自动整理的长期记忆。' });
    }
    if (/班级共享记忆|班级的记忆|有哪些班级记忆/.test(s)) {
      const list = Memory.visibleMemories(state, user).filter(function (m) { return m.scope === 'class'; });
      o.usedMemories = list;
      o.intent = 'list_memories';
      return Object.assign(o, { reply: '班级共享记忆有 ' + list.length + ' 条：\n' + list.map(function (m, i) { return (i + 1) + '. ' + m.title + '：' + m.content; }).join('\n') + '\n（由方明远老师维护，确认前不参与回答。）' });
    }

    // 2) 课表
    const hasCourseWord = /课|上什么|科目|课程表|课表/.test(s);
    if (hasCourseWord && /(今天|明天|后天|周[一二三四五六日]|星期[一二三四五六日])/.test(s)) {
      const day = weekdayOf(s, today);
      const pi = periodIndex(s);
      const afternoon = /下午/.test(s);
      const morning = /上午/.test(s);
      if (day && profile.timetable[day]) {
        o.usedArchive.push('课程表');
        if (pi >= 0) {
          return Object.assign(o, { reply: day + '第' + (pi + 1) + '节课是' + profile.timetable[day][pi] + '（' + profile.periods[pi].time + '）。依据是我们班的课程表。' });
        }
        const from = afternoon ? 4 : 0, to = afternoon ? 6 : (morning ? 4 : 6);
        const prefix = (afternoon ? '下午' : (morning ? '上午' : '全天'));
        return Object.assign(o, { reply: day + prefix + '的课是：' + listCourses(profile, day, from, to) + '。依据是我们班的课程表。' });
      }
    }
    if (/课表|课程表/.test(s)) {
      o.usedArchive.push('课程表');
      const lines = Object.keys(profile.timetable).map(function (d) {
        return d + '：' + profile.timetable[d].join('、');
      });
      return Object.assign(o, { reply: '我们班周一到周五每天 6 节课：\n' + lines.join('\n') + '\n依据是我们班的课程表。' });
    }

    // 3) 值日
    if (/值日|打扫|擦黑板/.test(s)) {
      const day = weekdayOf(s, today) || ClassInfo.todayWeekday(today);
      o.usedArchive.push('值日安排');
      if (/(规则|怎么|轮换|要求|几点)/.test(s)) {
        return Object.assign(o, { reply: profile.duty.rule });
      }
      return Object.assign(o, { reply: day + '值日生是' + profile.duty[day].join('、') + '。' + profile.duty.rule });
    }

    // 4) 任课老师
    if (/老师/.test(s) && /(是谁|哪(位|个)|谁教|办公室|答疑)/.test(s)) {
      const t = profile.teachers.find(function (x) { return s.indexOf(x.subject) >= 0 || s.indexOf(x.name) >= 0; });
      if (t) {
        o.usedArchive.push('任课老师');
        return Object.assign(o, { reply: t.subject + '老师是' + t.name + '，' + t.info + '。依据是我们班的任课老师表。' });
      }
      if (/所有老师|任课老师|有哪些老师|老师名单/.test(s)) {
        o.usedArchive.push('任课老师');
        return Object.assign(o, { reply: '我们有 ' + profile.teachers.length + ' 位任课老师：\n' + profile.teachers.map(function (x) { return x.subject + ' ' + x.name + '（' + x.info + '）'; }).join('\n') });
      }
    }
    if (/(班主任|方明远)/.test(s)) {
      o.usedArchive.push('班级基础信息');
      return Object.assign(o, { reply: '班主任是' + profile.basic.headTeacher + '，办公室在' + profile.basic.headTeacherOffice + '，答疑时间是' + profile.basic.headTeacherOfficeHours + '。依据是我们班的班级基础信息。' });
    }

    // 5) 班干部 / 课代表
    if (/班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|课代表|图书管理员|班干部/.test(s)) {
      const off = profile.officers.find(function (x) { return s.indexOf(x.post) >= 0; });
      if (off) {
        o.usedArchive.push('班干部与课代表');
        return Object.assign(o, { reply: off.post + '是' + off.name + '，职责：' + off.duty + '。依据是我们班的班干部与课代表名单。' });
      }
      o.usedArchive.push('班干部与课代表');
      return Object.assign(o, { reply: '我们班有 12 个岗位：\n' + profile.officers.map(function (x) { return x.post + ' ' + x.name; }).join('、') + '。依据是我们班的班干部与课代表名单。' });
    }

    // 6) 作息
    if (/作息|几点到校|几点放学|早读|午休|大课间|午餐|课后时光|放学/.test(s)) {
      o.usedArchive.push('一日作息');
      return Object.assign(o, { reply: '我们班一日作息共 14 段：\n' + profile.schedule.join('\n') + '\n依据是我们班的一日作息表。' });
    }

    // 7) 通知与活动
    if (/通知|家长会|升旗|跳绳|交科学小论文|归还班级图书/.test(s)) {
      const hits = resolved.filter(function (x) { return x.kind === '班级通知' && (/(通知|公告)/.test(s) || Utils.relevance(s, x.title + x.detail) > 0.9); });
      o.usedArchive.push('班级通知');
      if (!hits.length) return Object.assign(o, { reply: UNKNOWN });
      return Object.assign(o, { reply: '班级通知有 ' + hits.length + ' 条（共 ' + resolved.filter(function (x) { return x.kind === '班级通知'; }).length + ' 条）：\n' + hits.map(function (x) { return '[' + x.tag + '] ' + x.title + '：' + x.detail; }).join('\n') + '\n依据是班级公告栏同步发布的通知。' });
    }
    if (/活动|秋游|读书分享|小论文评比|一帮一/.test(s)) {
      const hits = resolved.filter(function (x) { return x.kind === '近期活动' && (/(活动)/.test(s) || Utils.relevance(s, x.title + x.detail) > 0.9); });
      o.usedArchive.push('近期活动');
      if (!hits.length) return Object.assign(o, { reply: UNKNOWN });
      return Object.assign(o, { reply: '近期活动有 ' + hits.length + ' 项（共 ' + resolved.filter(function (x) { return x.kind === '近期活动'; }).length + ' 项）：\n' + hits.map(function (x) { return x.title + '：' + x.detail; }).join('\n') + '\n依据是班级近期活动安排。' });
    }

    // 8) 公约 / 文化 / 基础信息
    if (/公约|纪律|校规|电话手表|(?:带|交|玩|用)手机/.test(s)) {
      o.usedArchive.push('班级公约');
      return Object.assign(o, { reply: '我们班有 6 条公约：\n' + profile.rules.join('\n') });
    }
    if (/图书角|借书|阅读存折|186/.test(s)) { o.usedArchive.push('班级文化'); return Object.assign(o, { reply: profile.culture.library }); }
    if (/心语信箱|心理|心里话|找谁聊/.test(s)) { o.usedArchive.push('班级文化'); return Object.assign(o, { reply: profile.culture.mailbox }); }
    if (/一帮一|互助/.test(s)) { o.usedArchive.push('班级文化'); return Object.assign(o, { reply: profile.culture.pairHelp }); }
    if (/班费|公开/.test(s)) { o.usedArchive.push('班级文化'); return Object.assign(o, { reply: profile.culture.classFund }); }
    if (/荣誉|获奖|第二名|一等奖/.test(s)) { o.usedArchive.push('班级文化'); return Object.assign(o, { reply: profile.culture.honors }); }
    if (/口号|班训/.test(s)) {
      o.usedArchive.push('班级基础信息');
      return Object.assign(o, { reply: '我们班口号是「' + profile.basic.slogan + '」，班训是「' + profile.basic.classMotto + '」。' });
    }
    if (/多少人|几人|班级人数|建班|什么时候建班/.test(s)) {
      o.usedArchive.push('班级基础信息');
      return Object.assign(o, { reply: profile.basic.school + profile.basic.className.split('（')[0] + '共 ' + profile.basic.size + '，建班时间是' + profile.basic.founded + '。' + profile.roleDistribution });
    }
    if (/教室|几楼|X05/.test(s)) { o.usedArchive.push('班级基础信息'); return Object.assign(o, { reply: '我们的教室在' + profile.basic.classroom + '。' }); }
    if (/本月主题|共读|草房子|成长园地/.test(s)) { o.usedArchive.push('班级基础信息'); return Object.assign(o, { reply: profile.basic.monthTheme }); }
    if (/发布渠道|公告栏|成绩|评语/.test(s)) { o.usedArchive.push('班级基础信息'); return Object.assign(o, { reply: profile.basic.publishChannel }); }
    if (/说明书|知道什么|不知道什么|该怎么说话|你是谁|你会什么/.test(s)) {
      o.usedArchive.push('说明书');
      return Object.assign(o, { reply: '我是「班级小管家」，按说明书工作：\n' + Preset.MANUAL.know + '\n' + Preset.MANUAL.unknown + '\n' + Preset.MANUAL.howto });
    }
    if (/名单|同学有哪些|学生名单/.test(s)) {
      o.usedArchive.push('学生名单');
      return Object.assign(o, { reply: '我们班 ' + profile.students.length + ' 人（学号 / 姓名 / 身份）：\n' + profile.students.map(function (x) { return x.no + ' ' + x.name + ' ' + x.role; }).join('\n') + '\n' + profile.roleDistribution });
    }

    // 9) 兜底：先检索长期记忆，再检索通知/活动，否则直说不知道
    const mems = Memory.retrieve(state, user, s, 3, {});
    const bestMem = mems.filter(function (m) { return Utils.relevance(s, m.title + ' ' + m.content) > 0.75; });
    if (bestMem.length) {
      o.usedMemories = bestMem;
      o.intent = 'memory';
      return Object.assign(o, { reply: '我记得：' + bestMem.map(function (m) { return m.title + '——' + m.content; }).join('；') + '。依据是你本人的长期记忆。' });
    }
    const bestNotice = resolved.map(function (x) { return { item: x, r: Utils.relevance(s, x.title + ' ' + x.detail) }; })
      .sort(function (a, b) { return b.r - a.r; })[0];
    if (bestNotice && bestNotice.r > 0.95) {
      o.usedArchive.push(bestNotice.item.kind);
      return Object.assign(o, { reply: bestNotice.item.title + '：' + bestNotice.item.detail + '。依据是班级公告栏同步发布的资料。' });
    }
    return Object.assign(o, { reply: UNKNOWN });
  }

  CB.Offline = { answer, UNKNOWN, weekdayOf, listCourses };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Offline;
})(typeof window !== 'undefined' ? window : globalThis);
