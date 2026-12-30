/* 班级档案视图：可信底座、只读展示 + 班主任草稿编辑 */
(function (global) {
  'use strict';
  const CS = global.CS, U = CS.Util, Store = CS.Store, CI = CS.ClassInfo, App = CS.App;
  const $ = App.$, $$ = App.$$;
  const V = App.V = App.V || { memScope: 'all', memCat: 'all', memSearch: '', classTab: 'basic' };
  const TABS = [
    ['basic', '基本情况'], ['periods', '课程时段'], ['timetable', '课程表'], ['schedule', '一日作息'],
    ['duty', '值日安排'], ['roles', '班干部'], ['teachers', '任课老师'], ['rules', '班级公约'],
    ['notices', '通知公告'], ['events', '班级活动'], ['culture', '班级文化'], ['students', '班级名册']
  ];
  const DAYS = ['周一', '周二', '周三', '周四', '周五'];
  const BASIC_KEYS = ['school', 'className', 'shortName', 'founded', 'slogan', 'motto', 'studentCount', 'classroom', 'headTeacher', 'headTeacherOffice', 'headTeacherQa', 'publishChannel', 'monthTheme', 'roleDistribution'];
  const BASIC_EXTRA = { founded: '建班时间', headTeacher: '班主任' };
  const WIDE = { publishChannel: 1, monthTheme: 1, roleDistribution: 1 };
  const ROLE_OPTIONS = ['班长', '副班长', '学习委员', '劳动委员', '体育委员', '生活委员', '文艺委员', '语文课代表', '数学课代表', '英语课代表', '科学课代表', '图书管理员', '值日生', '学生'];
  function h(v) { return U.escapeHtml(v == null ? '' : String(v)); }
  function labelOf(k) { return (CI.BASIC_LABELS && CI.BASIC_LABELS[k]) || BASIC_EXTRA[k] || k; }
  function currentProfile() { return V.classEditing && V.classDraft ? V.classDraft : Store.state.profile; }
  function canEdit() { return Store.isHeadTeacher(App.user); }
  function setPath(obj, path, val) {
    const parts = String(path).split('.'); let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const k = /^\d+$/.test(parts[i]) ? Number(parts[i]) : parts[i];
      if (cur[k] == null) cur[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
      cur = cur[k];
    }
    const last = parts[parts.length - 1];
    cur[/^\d+$/.test(last) ? Number(last) : last] = val;
  }
  function input(path, val, cls) {
    return '<input class="' + (cls || '') + '" data-path="' + h(path) + '" value="' + h(val) + '">';
  }
  function area(path, val, rows) {
    return '<textarea data-path="' + h(path) + '" rows="' + (rows || 2) + '">' + h(val) + '</textarea>';
  }

  /* ---------- 只读渲染 ---------- */
  function viewBasic(p) {
    const b = p.basic || {};
    return '<div class="profile-section"><h3>基本情况</h3><div class="info-grid">' + BASIC_KEYS.map(function (k) {
      return '<div class="info-item' + (WIDE[k] ? ' wide' : '') + '"><small>' + h(labelOf(k)) + '</small><b>' + h(b[k] || '—') + '</b></div>';
    }).join('') + '</div><p class="profile-note">档案内容原样内置自预设模板；班主任可通过“编辑档案”或对话指令修改，每次修改都写入脱敏审计。</p></div>';
  }
  function viewPeriods(p) {
    return '<div class="profile-section"><h3>课程时段</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>节次</th><th>名称</th><th>时间</th><th>时段</th></tr></thead><tbody>' +
      (p.periods || []).map(function (x) { return '<tr><td>' + h(x.index) + '</td><td>' + h(x.name) + '</td><td>' + h(x.time) + '</td><td>' + h(x.period) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  function viewTimetable(p) {
    const periods = p.periods || [];
    return '<div class="profile-section"><h3>课程表</h3><div class="table-wrap"><table class="data-table timetable"><thead><tr><th>节次</th>' + DAYS.map(function (d) { return '<th>' + d + '</th>'; }).join('') + '</tr></thead><tbody>' +
      periods.map(function (pr, i) {
        return '<tr><td>' + h(pr.name) + '<span class="period-time">' + h(pr.time) + '</span></td>' + DAYS.map(function (d) {
          const s = p.timetable && p.timetable[d] && p.timetable[d][i];
          return '<td>' + (s ? '<span class="subject-chip">' + h(s) + '</span>' : '—') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function viewSchedule(p) {
    return '<div class="profile-section"><h3>一日作息</h3><div class="timeline-list">' + (p.schedule || []).map(function (s) {
      return '<div class="timeline-row"><span class="timeline-time">' + h(s.time) + '</span><span>' + h(s.text) + '</span></div>';
    }).join('') + '</div></div>';
  }
  function viewDuty(p) {
    const d = p.duty || { days: {}, rule: '' };
    return '<div class="profile-section"><h3>值日安排</h3><div class="duty-grid">' + DAYS.map(function (day) {
      const names = (d.days && d.days[day]) || [];
      return '<div class="duty-day"><b>' + day + '</b>' + names.map(function (n) { return '<span>' + h(n) + '</span>'; }).join('') + '</div>';
    }).join('') + '</div><p class="profile-note" style="margin-top:10px">' + h(d.rule) + '</p></div>';
  }
  function viewRoles(p) {
    return '<div class="profile-section"><h3>班干部与岗位</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>岗位</th><th>姓名</th><th>职责</th></tr></thead><tbody>' +
      (p.roles || []).map(function (r) { return '<tr><td>' + h(r.role) + '</td><td><b>' + h(r.name) + '</b></td><td>' + h(r.duty) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  function viewTeachers(p) {
    return '<div class="profile-section"><h3>任课老师</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>学科</th><th>老师</th><th>办公室与答疑</th></tr></thead><tbody>' +
      (p.teachers || []).map(function (t) { return '<tr><td>' + h(t.subject) + '</td><td><b>' + h(t.name) + '</b></td><td>' + h(t.info) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  function viewRules(p) {
    return '<div class="profile-section"><h3>班级公约</h3><ol class="rule-list">' + (p.rules || []).map(function (r) { return '<li>' + h(r) + '</li>'; }).join('') + '</ol></div>';
  }
  function viewNotices(p) {
    return '<div class="profile-section"><h3>通知公告</h3>' + (p.notices || []).map(function (n, i) {
      return '<div class="notice-card"><span class="notice-index">' + U.pad2(i + 1) + '</span><div class="notice-body"><b>' + h(n.title) + ' <span class="pill pill-neutral">' + h(n.tag || '通知') + '</span></b><p>' + h(n.text) + '</p></div></div>';
    }).join('') + '</div>';
  }
  function viewEvents(p) {
    return '<div class="profile-section"><h3>班级活动</h3>' + (p.events || []).map(function (e, i) {
      return '<div class="event-card"><span class="notice-index">' + U.pad2(i + 1) + '</span><div class="event-body"><b>' + h(e.title) + '</b><p class="muted small">' + h(e.time) + '</p><p>' + h(e.text) + '</p></div></div>';
    }).join('') + '</div>';
  }
  function viewCulture(p) {
    return '<div class="profile-section"><h3>班级文化与支持</h3>' + (p.culture || []).map(function (c) {
      return '<h4>' + h(c.label) + '</h4><p class="profile-note">' + h(c.text) + '</p>';
    }).join('') + '</div>';
  }
  function viewStudents(p) {
    const list = p.students || [];
    return '<div class="profile-section"><h3>班级名册 <span class="pill pill-neutral">' + list.length + ' 人</span></h3><div class="roster-grid">' + list.map(function (s) {
      return '<div class="roster-item"><span class="roster-num">' + h(s.no) + '</span><span class="roster-name">' + h(s.name) + '</span><span class="roster-role">' + h(s.role) + '</span></div>';
    }).join('') + '</div><p class="profile-note">名册只用于本地展示，不会发送给外部模型；支持姓名、拼音、首字母和学号检索。</p></div>';
  }

  /* ---------- 编辑渲染（班主任草稿） ---------- */
  function editBasic(p) {
    const b = p.basic || {};
    return '<div class="profile-section"><h3>基本情况（草稿编辑）</h3><div class="edit-grid">' + BASIC_KEYS.map(function (k) {
      const full = WIDE[k] ? ' full' : '';
      return '<label class="field' + full + '"><span>' + h(labelOf(k)) + '</span>' + (WIDE[k] ? area('basic.' + k, b[k] || '', 3) : input('basic.' + k, b[k] || '')) + '</label>';
    }).join('') + '</div><p class="edit-help">保存前会做隐私检测；含手机号、住址等隐私的内容会被拒绝写入档案。</p></div>';
  }
  function editPeriods(p) {
    return '<div class="profile-section"><h3>课程时段</h3>' + (p.periods || []).map(function (x, i) {
      return '<div class="roster-edit" style="grid-template-columns:1fr 1fr 1.4fr .8fr">' + input('periods.' + i + '.index', x.index) + input('periods.' + i + '.name', x.name) + input('periods.' + i + '.time', x.time) + input('periods.' + i + '.period', x.period) + '</div>';
    }).join('') + '</div>';
  }
  function editTimetable(p) {
    const periods = p.periods || [];
    return '<div class="profile-section"><h3>课程表</h3><div class="table-wrap"><table class="timetable-edit"><thead><tr><th>节次</th>' + DAYS.map(function (d) { return '<th>' + d + '</th>'; }).join('') + '</tr></thead><tbody>' +
      periods.map(function (pr, i) {
        return '<tr><td>' + h(pr.name) + '<br><small class="muted">' + h(pr.time) + '</small></td>' + DAYS.map(function (d) {
          const v = p.timetable && p.timetable[d] && p.timetable[d][i] || '';
          return '<td>' + input('timetable.' + d + '.' + i, v) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function editSchedule(p) {
    return '<div class="profile-section"><h3>一日作息</h3>' + (p.schedule || []).map(function (s, i) {
      return '<div class="roster-edit" style="grid-template-columns:150px 1fr">' + input('schedule.' + i + '.time', s.time) + input('schedule.' + i + '.text', s.text) + '</div>';
    }).join('') + '</div>';
  }
  function editDuty(p) {
    const d = p.duty || { days: {}, rule: '' };
    return '<div class="profile-section"><h3>值日安排</h3><div class="duty-grid">' + DAYS.map(function (day) {
      const names = (d.days && d.days[day]) || ['', ''];
      return '<div class="duty-day"><b>' + day + '</b>' + input('duty.days.' + day + '.0', names[0] || '') + input('duty.days.' + day + '.1', names[1] || '') + '</div>';
    }).join('') + '</div><label class="field" style="margin-top:10px"><span>值日规则</span>' + area('duty.rule', d.rule || '', 3) + '</label></div>';
  }
  function editRoles(p) {
    return '<div class="profile-section"><h3>班干部与岗位</h3>' + (p.roles || []).map(function (r, i) {
      return '<div class="roster-edit" style="grid-template-columns:110px 100px 1fr"><input value="' + h(r.role) + '" disabled>' + input('roles.' + i + '.name', r.name) + input('roles.' + i + '.duty', r.duty) + '</div>';
    }).join('') + '</div>';
  }
  function editTeachers(p) {
    return '<div class="profile-section"><h3>任课老师</h3>' + (p.teachers || []).map(function (t, i) {
      return '<div class="roster-edit" style="grid-template-columns:90px 100px 1fr"><input value="' + h(t.subject) + '" disabled>' + input('teachers.' + i + '.name', t.name) + input('teachers.' + i + '.info', t.info) + '</div>';
    }).join('') + '</div>';
  }
  function editRules(p) {
    return '<div class="profile-section"><h3>班级公约</h3><p class="edit-help">每行一条。</p><textarea data-bulk="rules" rows="8">' + h((p.rules || []).join('\n')) + '</textarea></div>';
  }
  function editNotices(p) {
    return '<div class="profile-section"><h3>通知公告</h3>' + (p.notices || []).map(function (n, i) {
      return '<div class="notice-card" style="flex-direction:column"><div class="roster-edit" style="grid-template-columns:1fr 120px;width:100%">' + input('notices.' + i + '.title', n.title) + input('notices.' + i + '.tag', n.tag || '') + '</div>' + area('notices.' + i + '.text', n.text, 2) + '<button class="btn btn-small btn-danger-soft" data-remove="notices.' + i + '">删除这条通知</button></div>';
    }).join('') + '</div>';
  }
  function editEvents(p) {
    return '<div class="profile-section"><h3>班级活动</h3>' + (p.events || []).map(function (e, i) {
      return '<div class="event-card" style="flex-direction:column"><div class="roster-edit" style="grid-template-columns:1fr 1fr;width:100%">' + input('events.' + i + '.title', e.title) + input('events.' + i + '.time', e.time) + '</div>' + area('events.' + i + '.text', e.text, 2) + '<button class="btn btn-small btn-danger-soft" data-remove="events.' + i + '">删除这条活动</button></div>';
    }).join('') + '</div>';
  }
  function editCulture(p) {
    return '<div class="profile-section"><h3>班级文化与支持</h3>' + (p.culture || []).map(function (c, i) {
      return '<div class="field" style="margin-bottom:10px"><label class="field"><span>栏目</span>' + input('culture.' + i + '.label', c.label) + '</label>' + area('culture.' + i + '.text', c.text, 2) + '</div>';
    }).join('') + '</div>';
  }
  function editStudents(p) {
    return '<div class="profile-section"><h3>班级名册</h3>' + (p.students || []).map(function (s, i) {
      const roles = ROLE_OPTIONS.slice(); if (s.role && roles.indexOf(s.role) < 0) roles.unshift(s.role);
      const opts = roles.map(function (r) { return '<option' + (r === s.role ? ' selected' : '') + '>' + h(r) + '</option>'; }).join('');
      return '<div class="roster-edit"><input value="' + h(s.no) + '" disabled>' + input('students.' + i + '.name', s.name) + '<select data-path="students.' + i + '.role">' + opts + '</select></div>';
    }).join('') + '</div>';
  }
  const EDIT_VIEWS = { basic: editBasic, periods: editPeriods, timetable: editTimetable, schedule: editSchedule, duty: editDuty, roles: editRoles, teachers: editTeachers, rules: editRules, notices: editNotices, events: editEvents, culture: editCulture, students: editStudents };
  const VIEWS = { basic: viewBasic, periods: viewPeriods, timetable: viewTimetable, schedule: viewSchedule, duty: viewDuty, roles: viewRoles, teachers: viewTeachers, rules: viewRules, notices: viewNotices, events: viewEvents, culture: viewCulture, students: viewStudents };

  App.renderClass = function () {
    const user = App.user; if (!user) return;
    const p = currentProfile();
    if (TABS.every(function (t) { return t[0] !== V.classTab; })) V.classTab = 'basic';
    $('#class-tabs').innerHTML = TABS.map(function (t) {
      return '<button class="class-tab' + (V.classTab === t[0] ? ' active' : '') + '" data-class-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    const editing = !!V.classEditing && canEdit();
    $('#class-profile-content').innerHTML = (editing ? (EDIT_VIEWS[V.classTab] || viewBasic) : (VIEWS[V.classTab] || viewBasic))(p);
    const hint = $('#class-edit-hint');
    if (hint) hint.textContent = canEdit()
      ? (editing ? '正在编辑草稿，保存后立即生效并写入脱敏审计；可随时取消。' : '你是可信班主任账号，可以编辑班级档案或直接用对话指令修改。')
      : '档案内容原样内置自预设模板。只有可信班主任账号（u_fangmingyuan）可以修改。';
    const acts = $('#class-edit-actions');
    if (acts) {
      if (!canEdit()) acts.innerHTML = '';
      else if (!editing) acts.innerHTML = '<button class="btn btn-primary btn-small" id="class-edit-start">编辑档案</button><button class="btn btn-outline btn-small" id="class-restore-btn">恢复预设档案</button>';
      else acts.innerHTML = (V.classTab === 'notices' ? '<button class="btn btn-soft btn-small" id="class-add-notice">新增通知</button>' : '') + (V.classTab === 'events' ? '<button class="btn btn-soft btn-small" id="class-add-event">新增活动</button>' : '') + '<button class="btn btn-primary btn-small" id="class-edit-save">保存并发布</button><button class="btn btn-text btn-small" id="class-edit-cancel">取消编辑</button>';
    }
    const bar = $('#class-save-bar');
    if (bar) {
      if (editing) { bar.classList.remove('hidden'); bar.innerHTML = '<span>草稿编辑中：修改只会保留在本地草稿，点击「保存并发布」才会写入档案。</span><a href="javascript:void(0)" id="class-edit-cancel-2">取消</a>'; }
      else bar.classList.add('hidden');
    }
  };

  App.bindClass = function () {
    $('#class-tabs').addEventListener('click', function (e) {
      const b = e.target.closest('[data-class-tab]'); if (!b) return;
      V.classTab = b.getAttribute('data-class-tab'); App.renderClass();
    });
    $('#class-edit-actions').addEventListener('click', function (e) {
      if (e.target.closest('#class-edit-start')) { V.classEditing = true; V.classDraft = U.clone(Store.state.profile); App.renderClass(); return; }
      if (e.target.closest('#class-edit-cancel') || e.target.closest('#class-edit-cancel-2')) { V.classEditing = false; delete V.classDraft; App.renderClass(); App.toast('已取消编辑，档案未改动。'); return; }
      if (e.target.closest('#class-add-notice')) {
        V.classDraft.notices = V.classDraft.notices || [];
        V.classDraft.notices.unshift({ id: 'n_' + U.uid('x').slice(-6), tag: '班主任更新', title: '新通知', text: '请填写通知内容。' });
        App.renderClass(); return;
      }
      if (e.target.closest('#class-add-event')) {
        V.classDraft.events = V.classDraft.events || [];
        V.classDraft.events.push({ id: 'e_' + U.uid('x').slice(-6), title: '新活动', time: '时间待定', text: '请填写活动内容。' });
        App.renderClass(); return;
      }
      if (e.target.closest('#class-restore-btn')) {
        App.openModal('恢复预设档案', '<p>将把班级档案恢复为内置预设模板，当前通过对话或编辑做的修改会被覆盖。确认吗？</p>', '<button class="btn btn-danger-soft btn-small" id="class-restore-yes">确认恢复</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
        const yes = $('#class-restore-yes');
        if (yes) yes.onclick = function () {
          Store.state.profile = CS.DEFAULT_PROFILE();
          Store.state.profileMeta = { updatedAt: Date.now(), updatedBy: App.user.displayName };
          Store.addAudit(App.user.id, 'profile_restore', 'profile', '班主任恢复班级档案为内置预设模板', { visibility: 'class', ownerId: 'class' });
          Store.save(); App.closeModal(); App.renderClass(); App.toast('已恢复预设档案。', 'ok');
        };
        return;
      }
      if (e.target.closest('#class-edit-save')) {
        const draft = V.classDraft;
        if (!draft || !draft.basic || !String(draft.basic.school || '').trim() || !String(draft.basic.className || '').trim()) { App.toast('学校与班级名称不能为空。', 'err'); return; }
        const red = CS.Privacy.redact(JSON.stringify(draft));
        if (red.hasPrivacy) { App.toast('档案内容检测到疑似隐私信息（' + Object.keys(red.counts).join('、') + '），已拒绝保存。', 'err'); return; }
        Store.state.profile = U.clone(draft);
        Store.state.profileMeta = { updatedAt: Date.now(), updatedBy: App.user.displayName };
        Store.addAudit(App.user.id, 'profile_update', 'profile', '班主任通过档案编辑器更新班级档案（' + (TABS.find(function (t) { return t[0] === V.classTab; }) || ['', ''])[1] + '）', { visibility: 'class', ownerId: 'class' });
        Store.save(); V.classEditing = false; delete V.classDraft;
        App.renderClass(); App.toast('班级档案已保存并发布。', 'ok');
      }
    });
    const content = $('#class-profile-content');
    function applyInput(el) {
      if (!V.classEditing || !V.classDraft || !el) return;
      if (el.getAttribute('data-bulk') === 'rules') {
        V.classDraft.rules = String(el.value || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
        return;
      }
      const path = el.getAttribute('data-path'); if (!path) return;
      setPath(V.classDraft, path, el.value);
    }
    content.addEventListener('input', function (e) { applyInput(e.target); });
    content.addEventListener('change', function (e) { applyInput(e.target); });
    content.addEventListener('click', function (e) {
      const rm = e.target.closest('[data-remove]'); if (!rm || !V.classEditing || !V.classDraft) return;
      const parts = rm.getAttribute('data-remove').split('.'); const key = parts[0]; const idx = Number(parts[1]);
      if (Array.isArray(V.classDraft[key]) && !isNaN(idx)) {
        V.classDraft[key].splice(idx, 1); App.renderClass(); App.toast('已从草稿中移除，保存后生效。');
      }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
