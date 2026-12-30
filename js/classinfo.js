/* =========================================================================
 * classinfo.js —— 班级档案查询、相对日期解析、实体解析、班主任对话式修改
 * 班级档案为可信底座；仅 u_fangmingyuan 可维护，且保存前扫描隐私
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Utils = CB.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  const Preset = CB.Preset || (typeof require === 'function' ? require('./preset.js') : null);
  const Privacy = CB.Privacy || (typeof require === 'function' ? require('./privacy.js') : null);
  const Memory = CB.Memory || (typeof require === 'function' ? require('./memory.js') : null);

  const WEEKDAY_INDEX = { '周日': 0, '周一': 1, '周二': 2, '周三': 3, '周四': 4, '周五': 5, '周六': 6 };
  const EDIT_VERBS = '改成|改为|换成|改到|调整为|调到|修改为|更新为';
  const QUESTION_RE = /[？?]|吗[！!。.]?$|呢[！!。.]?$|^(谁是|什么|哪天|哪节|几点|几号|多少|为什么|怎么|有没有|是不是|能不能|可不可以|今天|明天|本周|下周)/;

  function getProfile(state) {
    const p = Utils.clone(Preset.CLASS_PROFILE);
    const edits = state && state.profileEdits;
    if (edits) {
      if (edits.basic) Object.assign(p.basic, edits.basic);
      if (edits.timetable) Object.keys(edits.timetable).forEach(function (d) { p.timetable[d] = edits.timetable[d].slice(); });
      if (edits.duty) Object.keys(edits.duty).forEach(function (d) { if (Array.isArray(edits.duty[d])) p.duty[d] = edits.duty[d].slice(); });
      if (edits.schedule) edits.schedule.forEach(function (item, i) { if (item) p.schedule[i] = item; });
      if (edits.notices) edits.notices.forEach(function (n, i) { if (n) { Object.assign(p.notices[i], n); } });
      if (edits.activities) edits.activities.forEach(function (a, i) { if (a) { Object.assign(p.activities[i], a); } });
      if (edits.rules) edits.rules.forEach(function (r, i) { if (r) p.rules[i] = r; });
      if (edits.culture) Object.assign(p.culture, edits.culture);
      if (edits.teachers) edits.teachers.forEach(function (t, i) { if (t) Object.assign(p.teachers[i], t); });
      if (edits.officers) edits.officers.forEach(function (o, i) { if (o) Object.assign(p.officers[i], o); });
    }
    return p;
  }

  function formatDate(d) {
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function weekdayChinese(d) { return Preset.WEEKDAYS[d.getDay()]; }

  // 解析「本周X / 下周X / 下周一 / 本周五 / 下周三」，追加具体日期；「本周X」已过则顺延到下周并改文案为「下周」
  function resolveRelative(label, now) {
    const base = now ? new Date(now) : new Date();
    const day = base.getDay();
    const m = String(label).match(/(本周|下周)?(周[一二三四五六日])/);
    if (!m) return { text: label, date: null };
    let prefix = m[1] || '本周';
    const target = WEEKDAY_INDEX[m[2]];
    const mondayOffset = (day === 0 ? -6 : 1 - day);
    const thisWeekTarget = new Date(base.getFullYear(), base.getMonth(), base.getDate() + mondayOffset + (target === 0 ? 6 : target - 1));
    const today = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    let date;
    if (prefix === '下周') {
      date = new Date(thisWeekTarget.getTime() + 7 * 86400000);
    } else {
      date = thisWeekTarget;
      // 「本周X」已过则顺延到下周并改文案为「下周」
      if (date.getTime() < today.getTime()) {
        date = new Date(date.getTime() + 7 * 86400000);
        prefix = '下周';
      }
    }
    const resolvedLabel = label.replace(/(本周|下周)/, prefix);
    return { text: resolvedLabel, date: date, dateText: formatDate(date), weekday: weekdayChinese(date) };
  }

  function resolveNoticesAndActivities(profile, now) {
    const items = [];
    profile.notices.forEach(function (n) {
      const r = resolveRelative(n.title, now);
      const suffix = r.date ? '（' + r.dateText + '，' + r.weekday + '）' : '';
      let detail = n.detail;
      if (/^本周/.test(n.title) && /^下周/.test(r.text)) {
        detail = detail.replace(/本周(周[一二三四五六日])/, '下周$1');
      }
      items.push({
        id: n.id, kind: '班级通知', tag: n.tag,
        title: r.text + suffix,
        detail: detail + suffix,
        date: r.date ? r.date.toISOString() : null
      });
    });
    profile.activities.forEach(function (a) {
      const r = resolveRelative(a.title, now);
      const suffix = r.date ? '（' + r.dateText + '，' + r.weekday + '）' : '';
      items.push({
        id: a.id, kind: '近期活动', tag: '',
        title: r.text + suffix,
        detail: a.detail + suffix,
        date: r.date ? r.date.toISOString() : null
      });
    });
    return items;
  }

  function lookupPerson(query, profile) {
    const p = profile || Preset.CLASS_PROFILE;
    const q = String(query || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!q) return null;
    // 学号："30号是谁" / "学号30" / "30号同学"
    let m = q.match(/(?:学号|(\d{1,2})\s*号)/);
    if (m) {
      const no = parseInt(m[1] || q.replace(/[^0-9]/g, ''), 10);
      const hit = p.students.find(function (s) { return s.no === no; });
      if (hit) return { student: hit, by: '学号 ' + no };
    }
    // 姓名 / 拼音 / 首字母
    const hit = p.students.find(function (s) {
      return q.indexOf(s.name.toLowerCase()) >= 0 || s.name.toLowerCase() === q ||
        q.indexOf(s.pinyin) >= 0 || q.indexOf(s.initials) >= 0;
    });
    if (hit) return { student: hit, by: '姓名/拼音索引' };
    // 职务
    const byRole = p.students.find(function (s) {
      return q.indexOf(s.role.toLowerCase()) >= 0 && s.role !== '学生' && s.role !== '值日生';
    });
    if (byRole) return { student: byRole, by: '职务' };
    return null;
  }

  function todayWeekday(now) {
    const d = now ? new Date(now) : new Date();
    return Preset.WEEKDAYS[d.getDay()];
  }

  // 班主任对话式修改档案：只认明确修改动词，问句一律当提问
  function isExplicitEdit(text) {
    const s = String(text || '').trim();
    if (QUESTION_RE.test(s)) return false;
    return new RegExp('^(?:把\\s*)?.+' + EDIT_VERBS).test(s);
  }

  function handleHeadTeacherEdit(state, user, text) {
    const s = String(text || '').trim();
    if (!Memory.canMaintainClass(state, user)) {
      return { handled: false, denied: true, message: '班级档案由方明远老师维护，学生无权修改。' };
    }
    if (QUESTION_RE.test(s)) return { handled: false, message: '' };
    const m = s.match(new RegExp('^(?:把\\s*)?(.+?)\\s*(' + EDIT_VERBS + ')\\s*(.+)$'));
    if (!m) return { handled: false, message: '' };
    const targetRaw = m[1].trim(), verb = m[2], val = m[3].trim().replace(/[。！!]+$/, '');
    if (/[？?]|^(什么|谁|哪|几|多少|吗|呢)/.test(val)) {
      return { handled: false, message: '' };
    }
    if (/[？?]/.test(val)) return { handled: false, message: '' };
    const priv = Privacy.scan(val, { protectNames: false });
    if (priv.hasPrivacy || priv.rejected) {
      Memory.audit(state, { actorId: user.id, action: '拒绝', targetType: 'class_profile', category: '隐私拦截', detail: '档案修改含隐私，已拒绝，仅记录类别与数量：' + Object.keys(priv.categories).join('/') });
      return { handled: true, reply: '新内容里含有隐私信息，已被脱敏闸门拒绝保存（仅记录类别与数量，不记录原文）。', changes: [] };
    }
    const safeVal = priv.safeText;
    const profile = getProfile(state);
    const edits = state.profileEdits = state.profileEdits || {};
    let desc = '';

    // 课表：把周三第六节课改成体育
    let mm = targetRaw.match(/^(周[一二三四五])\s*第?([一二三四五六1-6])\s*节(?:课)?$/);
    if (mm) {
      const day = mm[1], idxMap = { '一':0,'二':1,'三':2,'四':3,'五':4,'六':5 };
      const idx = idxMap[mm[2]] != null ? idxMap[mm[2]] : parseInt(mm[2], 10) - 1;
      if (idx >= 0 && idx < 6) {
        edits.timetable = edits.timetable || Utils.clone(Preset.TIMETABLE);
        edits.timetable[day][idx] = safeVal;
        desc = day + '第' + (idx + 1) + '节课' + verb + safeVal;
      }
    }
    // 值日：把周一值日改成梁宇航、程一诺
    if (!desc) {
      mm = targetRaw.match(/^(周[一二三四五])\s*值日(?:安排|生)?$/);
      if (mm) {
        const names = safeVal.split(/[、,，和]/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (names.length === 2) {
          edits.duty = edits.duty || Utils.clone(Preset.DUTY);
          edits.duty[mm[1]] = names;
          desc = mm[1] + '值日' + verb + names.join('、');
        }
      }
    }
    // 基础信息：口号 / 班训 / 教室 / 本月主题 / 班主任答疑时间
    if (!desc) {
      const basicMap = { '口号': 'slogan', '班训': 'classMotto', '教室': 'classroom', '本月主题': 'monthTheme', '班主任答疑时间': 'headTeacherOfficeHours', '班主任办公室': 'headTeacherOffice' };
      Object.keys(basicMap).forEach(function (k) {
        if (targetRaw.indexOf(k) >= 0) {
          edits.basic = edits.basic || {};
          edits.basic[basicMap[k]] = safeVal;
          desc = k + verb + safeVal;
        }
      });
    }
    // 通知 / 活动
    if (!desc) {
      mm = targetRaw.match(/^(n[1-5]|e[1-4])\s*(标题|详情|内容)?$/);
      if (mm) {
        const id = mm[1], field = mm[2] || '详情';
        if (id[0] === 'n') {
          const idx = parseInt(id.slice(1), 10) - 1;
          edits.notices = edits.notices || {};
          edits.notices[idx] = edits.notices[idx] || {};
          edits.notices[idx][field === '标题' ? 'title' : 'detail'] = safeVal;
          desc = id + '的' + field + verb + safeVal;
        } else {
          const idx = parseInt(id.slice(1), 10) - 1;
          edits.activities = edits.activities || {};
          edits.activities[idx] = edits.activities[idx] || {};
          edits.activities[idx][field === '标题' ? 'title' : 'detail'] = safeVal;
          desc = id + '的' + field + verb + safeVal;
        }
      }
    }
    // 任课老师答疑 / 办公室
    if (!desc) {
      mm = targetRaw.match(/^(.+?老师|.+?)\s*(答疑时间|办公室)$/);
      if (mm) {
        const t = profile.teachers.find(function (x) { return targetRaw.indexOf(x.name) >= 0 || targetRaw.indexOf(x.subject) >= 0; });
        if (t) {
          const idx = profile.teachers.indexOf(t);
          edits.teachers = edits.teachers || {};
          edits.teachers[idx] = edits.teachers[idx] || {};
          edits.teachers[idx].info = t.info.replace(mm[2], safeVal);
          desc = t.name + '的' + mm[2] + verb + safeVal;
        }
      }
    }
    // 班级公约第 N 条
    if (!desc) {
      mm = targetRaw.match(/^公约第?([1-6一二三四五六])条$/);
      if (mm) {
        const map = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6 };
        const idx = (map[mm[1]] || parseInt(mm[1], 10)) - 1;
        if (idx >= 0 && idx < 6) {
          edits.rules = edits.rules || [];
          edits.rules[idx] = (idx + 1) + '. ' + safeVal;
          desc = '公约第' + (idx + 1) + '条' + verb + safeVal;
        }
      }
    }
    void profile;
    if (!desc) return { handled: false, message: '' };
    Memory.audit(state, { actorId: user.id, action: '档案修改', targetType: 'class_profile', category: '班主任修改', detail: desc });
    return { handled: true, reply: '已按班主任指令更新班级档案：' + desc + '。', changes: [{ action: 'profile', detail: desc }] };
  }

  // 8 个分页的 UI 保存（仅班主任）
  const TAB_KEYS = ['basic', 'students', 'timetable', 'schedule', 'duty', 'officers', 'teachers', 'rules', 'notices', 'activities', 'culture'];
  function saveProfileTab(state, user, tabKey, data) {
    if (!Memory.canMaintainClass(state, user)) return { ok: false, message: '只有班主任 u_fangmingyuan 可以保存班级档案。' };
    if (TAB_KEYS.indexOf(tabKey) < 0) return { ok: false, message: '未知分页。' };
    const json = JSON.stringify(data);
    const priv = Privacy.scan(json, { protectNames: false });
    if (priv.totalCount > 0) {
      Memory.audit(state, { actorId: user.id, action: '拒绝', targetType: 'class_profile', category: '隐私拦截', detail: '保存前扫描发现隐私，仅记录类别与数量：' + Object.keys(priv.categories).join('/') });
      return { ok: false, message: '保存前扫描发现隐私信息（' + Object.keys(priv.categories).join('、') + '），已拒绝保存；原文未落盘。' };
    }
    state.profileEdits = state.profileEdits || {};
    state.profileEdits[tabKey] = data;
    Memory.audit(state, { actorId: user.id, action: '档案保存', targetType: 'class_profile', category: tabKey, detail: '保存分页：' + tabKey });
    return { ok: true, message: '班级档案「' + tabKey + '」已保存。' };
  }

  CB.ClassInfo = {
    WEEKDAY_INDEX, QUESTION_RE, getProfile, resolveRelative, resolveNoticesAndActivities,
    lookupPerson, todayWeekday, isExplicitEdit, handleHeadTeacherEdit, saveProfileTab, TAB_KEYS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.ClassInfo;
})(typeof window !== 'undefined' ? window : globalThis);
