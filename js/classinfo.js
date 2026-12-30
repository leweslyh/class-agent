/* 班级档案：实体解析（姓名/拼音/首字母）、档案冲突检测、班主任档案维护 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, Store = CS.Store, Priv = CS.Privacy;

  const ROLE_NAMES = ['班长', '副班长', '学习委员', '劳动委员', '体育委员', '生活委员', '文艺委员', '语文课代表', '数学课代表', '英语课代表', '科学课代表', '图书管理员'];
  const SUBJECTS = ['语文', '数学', '英语', '科学', '音乐', '美术', '信息技术', '体育'];
  const BASIC_LABELS = {
    school: '学校', className: '班级名称', shortName: '班级简称', slogan: '班级口号', motto: '班训',
    classroom: '教室', headTeacherOffice: '班主任办公室', headTeacherQa: '班主任答疑时间',
    publishChannel: '发布渠道', monthTheme: '本月主题', studentCount: '班级人数'
  };

  const ClassInfo = CS.ClassInfo = {
    ROLE_NAMES: ROLE_NAMES,
    SUBJECTS: SUBJECTS,
    BASIC_LABELS: BASIC_LABELS,

    profile: function () { return Store.state.profile; },

    resolveEntities: function (text, profile) {
      const p = profile || ClassInfo.profile();
      const str = String(text || ''); const lower = str.toLowerCase();
      const latinTokens = (lower.match(/[a-z]+/g) || []);
      const found = [];
      (p.students || []).forEach(function (s) {
        const keys = [s.name, s.pinyin, s.initials].concat(s.aliases || []);
        const matched = keys.some(function (k) {
          if (!k) return false;
          if (s.name === k) return str.indexOf(k) !== -1;
          return latinTokens.indexOf(String(k).toLowerCase()) !== -1;
        });
        if (matched) found.push(s);
      });
      // 若全名已命中，去掉仅因首字母/拼音造成的重复
      const full = found.filter(function (s) { return str.indexOf(s.name) !== -1; });
      const final = full.length ? U.unique(full.concat(found.filter(function (s) { return str.indexOf(s.name) === -1; })).map(function (s) { return s; })) : found;
      // 去掉被更长姓名覆盖的项（如 顾清禾 / 温以宁 不互相覆盖，姓名不同）
      return final.filter(function (s, i, arr) { return arr.findIndex(function (x) { return x.name === s.name; }) === i; });
    },

    /* 与班级档案冲突检测：班主任/任课老师、学生职务、人数、课表、基本事实 */
    conflictCheck: function (text, profile, user) {
      const p = profile || ClassInfo.profile();
      const t = String(text || '');
      const teacherMap = {};
      (p.teachers || []).forEach(function (x) { teacherMap[x.subject] = x.name; });

      // 1) 学科老师变更/错误
      let m = t.match(/(语文|数学|英语|科学|音乐|美术|信息技术|体育)\s*老师\s*(?:是|叫|为|换成|变成|改成)\s*([\u4e00-\u9fa5]{1,4}?)(?:老师)?(?:[，。,.!！?？]|$)/);
      if (m && teacherMap[m[1]]) {
        const claimed = m[2].replace(/老师$/, '');
        if (claimed && claimed !== teacherMap[m[1]] && teacherMap[m[1]].indexOf(claimed) === -1) {
          return { type: 'teacher', subject: m[1], claimed: claimed, archive: teacherMap[m[1]], message: '班级档案记载 ' + m[1] + '老师是' + teacherMap[m[1]] + '，不是' + claimed };
        }
      }
      m = t.match(/([\u4e00-\u9fa5]{2,4})(?:老师)?\s*(?:教|担任|负责)\s*(?:我们班的?)?(语文|数学|英语|科学|音乐|美术|信息技术|体育)(?:课)?/);
      if (m && teacherMap[m[2]]) {
        const claimed = m[1].replace(/老师$/, '');
        const names = (p.teachers || []).map(function (x) { return x.name; }).concat(['方明远']);
        if (names.indexOf(claimed) === -1 || claimed !== teacherMap[m[2]]) {
          return { type: 'teacher', subject: m[2], claimed: claimed, archive: teacherMap[m[2]], message: '班级档案记载 ' + m[2] + '老师是' + teacherMap[m[2]] + '，不是' + claimed };
        }
      }
      m = t.match(/班主任\s*(?:是|叫|为|换成|变成)\s*([\u4e00-\u9fa5]{2,4}?)(?:老师)?(?:[，。,.!！?？]|$)/);
      if (m) {
        const claimed = m[1];
        const head = (p.teachers || []).find(function (x) { return x.subject === '语文'; });
        if (head && claimed !== head.name && claimed.indexOf(head.name) === -1) {
          return { type: 'teacher', subject: '班主任（语文）', claimed: claimed, archive: head.name, message: '班级档案记载班主任是' + head.name + '老师' };
        }
      }

      // 2) 学生职务冲突
      const studentNames = (p.students || []).map(function (s) { return s.name; });
      const roleAlt = ROLE_NAMES.concat(['值日生', '学生']).join('|');
      const reRole = new RegExp('([\\u4e00-\\u9fa5]{2,4})\\s*(?:是我们班的?|是咱们班的?|是|担任|当上了?|成为了?)\\s*(' + roleAlt + ')', 'g');
      let rm;
      while ((rm = reRole.exec(t)) !== null) {
        const name = rm[1]; const claimed = rm[2];
        if (studentNames.indexOf(name) === -1) continue; // 非档案内学生（如转学生）不算冲突
        const rec = p.students.find(function (s) { return s.name === name; });
        if (rec && rec.role !== claimed) {
          // 档案中“学生”身份被说成值日生时不视为冲突（值日按周轮换，档案含值日生名单）
          if (rec.role === '学生' && claimed === '值日生') continue;
          return { type: 'role', name: name, claimed: claimed, archive: rec.role === '学生' ? '普通学生' : rec.role, message: '班级档案记载' + name + '是' + (rec.role === '学生' ? '普通学生' : rec.role) + '，不是' + claimed };
        }
      }
      const reMe = /我是(?:我们班的?|咱们班的?)?(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员|值日生)/;
      if (reMe && user) {
        const claimed = reMe[1];
        const rec = (p.students || []).find(function (s) { return s.name === user.displayName; });
        if (rec && rec.role !== claimed && !(rec.role === '学生' && claimed === '值日生')) {
          return { type: 'role', name: rec.name, claimed: claimed, archive: rec.role === '学生' ? '普通学生' : rec.role, message: '班级档案记载你是' + (rec.role === '学生' ? '普通学生' : rec.role) + '，不是' + claimed };
        }
      }

      // 3) 班级人数
      m = t.match(/(?:我们班|咱们班|全班)\s*(?:一共|总共|共有|有)?\s*(\d{1,3})\s*(?:名|个)?\s*(?:同学|学生|人)/);
      if (m && Number(m[1]) !== 34) return { type: 'number', claimed: m[1] + ' 人', archive: '34 人', message: '班级档案记载全班 34 名学生' };

      // 4) 课表冲突
      m = t.match(/周([一二三四五])(?:的)?第([一二三四五六])节课(?:是|上|改为|改成)([\u4e00-\u9fa5]{2,5})/);
      if (m) {
        const day = '周' + m[1]; const idx = Number(m[2]) - 1; const claimed = m[3].replace(/课$/, '');
        if (p.timetable && p.timetable[day] && p.timetable[day][idx] && p.timetable[day][idx] !== claimed && p.timetable[day][idx].indexOf(claimed) === -1) {
          return { type: 'timetable', day: day, period: Number(m[2]), claimed: claimed, archive: p.timetable[day][idx], message: '班级档案课表里' + day + '第' + (idx + 1) + '节是' + p.timetable[day][idx] + '，不是' + claimed };
        }
      }
      return null;
    },

    /* 解析班主任的自然语言档案修改指令；仅生成编辑描述，真正执行时仍校验权限 */
    parseEdit: function (text) {
      const t = String(text || '').trim();
      let m;
      // 组织/岗位换人
      m = t.match(/(?:把|将)?\s*(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员)\s*(?:改成|改为|换成|调整为|换成|由)\s*([\u4e00-\u9fa5]{2,4})(?:担任|来当|当)?/);
      if (m) return { kind: 'roleHolder', role: m[1], person: m[2], label: m[1] + ' 换为 ' + m[2] };
      // 任课老师变更
      m = t.match(/(?:把|将)?\s*(语文|数学|英语|科学|音乐|美术|信息技术|体育)\s*老师\s*(?:改成|改为|换成|调整为|换为)\s*([\u4e00-\u9fa5]{2,4})/);
      if (m) return { kind: 'teacher', subject: m[1], person: m[2].replace(/老师$/, ''), label: m[1] + '老师 换为 ' + m[2].replace(/老师$/, '') + '老师' };
      // 基本档案字段
      const labelAlt = Object.keys(BASIC_LABELS).map(function (k) { return BASIC_LABELS[k]; }).join('|');
      m = t.match(new RegExp('(?:把|将)?\\s*(' + labelAlt + ')\\s*(?:改成|改为|更新为|换成|调整为|设为)\\s*(.+?)(?:[。.!！]|$)'));
      if (m) {
        const key = Object.keys(BASIC_LABELS).find(function (k) { return BASIC_LABELS[k] === m[1]; });
        return { kind: 'basic', field: key, value: m[2].trim(), label: m[1] };
      }
      if (/班训|口号/.test(t)) {
        m = t.match(/(?:把|将)?\s*(班训|口号)\s*(?:是|为|改成|改为|更新为)\s*(.+?)(?:[。.!！]|$)/);
        if (m) return { kind: 'basic', field: m[1] === '班训' ? 'motto' : 'slogan', value: m[2].trim(), label: m[1] };
      }
      // 新增通知 / 活动
      m = t.match(/(?:新增|添加|发布|加一条|加个)\s*(?:一条|一个)?\s*(通知|活动|事件)\s*[:：，,]?\s*(.+)$/);
      if (m) {
        const body = m[2].trim();
        if (!body) return null;
        return { kind: m[1] === '通知' ? 'noticeAdd' : 'eventAdd', text: body, label: (m[1] === '通知' ? '新增通知' : '新增活动') };
      }
      return null;
    },

    applyEdit: async function (user, edit) {
      if (!Store.isHeadTeacher(user)) return { ok: false, error: '只有可信班主任账号可以修改班级档案。' };
      if (!edit) return { ok: false, error: '没有识别出要修改的档案内容。' };
      const p = ClassInfo.profile();
      if (Priv.redact(JSON.stringify(edit)).hasPrivacy) return { ok: false, error: '修改内容包含隐私信息，已拒绝写入班级档案。' };
      let summary = edit.label || '档案项';
      if (edit.kind === 'basic') {
        if (!edit.field || !BASIC_LABELS[edit.field]) return { ok: false, error: '不支持修改这个档案字段。' };
        if (!edit.value) return { ok: false, error: '新的内容不能为空。' };
        const old = p.basic[edit.field];
        p.basic[edit.field] = edit.value;
        summary = '修改「' + BASIC_LABELS[edit.field] + '」：' + U.truncate(String(old), 16) + ' → ' + U.truncate(String(edit.value), 24);
      } else if (edit.kind === 'roleHolder') {
        if (ROLE_NAMES.indexOf(edit.role) === -1) return { ok: false, error: '这个岗位不在可调整范围内。' };
        const student = (p.students || []).find(function (s) { return s.name === edit.person; });
        if (!student) return { ok: false, error: '班级档案里没有这位同学：' + edit.person + '，未修改。' };
        const roleRec = (p.roles || []).find(function (r) { return r.role === edit.role; });
        if (!roleRec) return { ok: false, error: '档案里没有这个岗位。' };
        const oldName = roleRec.name;
        if (oldName !== edit.person) {
          const oldStu = (p.students || []).find(function (s) { return s.name === oldName; });
          if (oldStu && ROLE_NAMES.indexOf(oldStu.role) >= 0) oldStu.role = '学生';
          student.role = edit.role;
          roleRec.name = edit.person;
          // 同步学生列表中该岗位原本为“学生”的职务描述无需改动
        }
        summary = '调整班级职务：' + edit.role + ' 由 ' + oldName + ' 调整为 ' + edit.person;
      } else if (edit.kind === 'teacher') {
        if (SUBJECTS.indexOf(edit.subject) === -1) return { ok: false, error: '没有这个学科。' };
        const rec = (p.teachers || []).find(function (x) { return x.subject === edit.subject; });
        if (!rec) return { ok: false, error: '档案里没有这个学科的老师信息。' };
        if (!edit.person || edit.person.length < 2) return { ok: false, error: '老师姓名至少需要 2 个字。' };
        const old = rec.name; rec.name = edit.person;
        if (edit.subject === '语文') p.basic.headTeacher = edit.person + '（班主任，教语文）';
        summary = '更换任课老师：' + edit.subject + '老师由 ' + old + ' 调整为 ' + edit.person;
      } else if (edit.kind === 'noticeAdd') {
        const txt = String(edit.text || '').trim();
        if (txt.length < 4) return { ok: false, error: '通知内容太短，至少写 4 个字。' };
        const title = U.truncate(txt.replace(/[，。；,;]/g, ' ').trim(), 18);
        p.notices.unshift({ id: 'n_' + U.uid('x').slice(-6), tag: '班主任更新', title: title, text: txt });
        summary = '发布新通知：' + U.truncate(title, 24);
      } else if (edit.kind === 'eventAdd') {
        const txt = String(edit.text || '').trim();
        if (txt.length < 4) return { ok: false, error: '活动内容太短，至少写 4 个字。' };
        const title = U.truncate(txt.replace(/[，。；,;]/g, ' ').trim(), 18);
        p.events.push({ id: 'e_' + U.uid('x').slice(-6), title: title, time: '班主任更新', text: txt });
        summary = '新增班级活动：' + U.truncate(title, 24);
      } else {
        return { ok: false, error: '不支持的修改类型。' };
      }
      Store.state.profileMeta = { updatedAt: Date.now(), updatedBy: user.displayName };
      Store.addAudit(user.id, 'profile_update', 'profile', '班主任通过对话更新班级档案：' + summary, { visibility: 'class', ownerId: 'class' });
      return { ok: true, summary: summary, receipt: '已更新班级档案：' + summary + '（已写入脱敏审计）' };
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = ClassInfo;
})(typeof window !== 'undefined' ? window : globalThis);
