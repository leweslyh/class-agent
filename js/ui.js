(function (root) {
  'use strict';
  const U = root.Utils, P = root.Preset, Privacy = root.Privacy;
  const esc = function (s) { return U.escapeHtml(s); };

  function toast(msg, ms) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.add('hidden'); }, ms || 2400);
  }

  function openModal(title, bodyHtml, footHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-foot').innerHTML = footHtml || '<button class="btn ghost" id="modal-cancel">关闭</button>';
    document.getElementById('modal').classList.remove('hidden');
    const cancel = document.getElementById('modal-cancel');
    if (cancel) cancel.addEventListener('click', closeModal);
  }
  function closeModal() {
    document.getElementById('modal').classList.add('hidden');
  }

  function roleBadge(actor) {
    if (!actor) return '';
    if (actor.id === P.HEAD_TEACHER_ID) return '可信班主任';
    if (actor.isGuest) return '访客（最小权限）';
    return actor.roleLabel || '学生';
  }

  function renderChat(messages, actor) {
    if (!messages.length) {
      return '<div class="empty">你好，我是班级小管家。可以问我课表、值日、通知、活动，也可以说「记住：……」让我记住你的偏好。<br>你的聊天只保存在本机浏览器，原文不落盘。</div>';
    }
    const html = [];
    messages.forEach(function (m) {
      const isUser = m.role === 'user';
      const avatar = isUser ? (actor && actor.displayName ? actor.displayName.slice(0, 1) : '我') : '管';
      const parts = [];
      const imgs = (m.runtimeImages && m.runtimeImages.length) ? m.runtimeImages : (m.images || []);
      if (imgs.length) {
        parts.push('<div class="img-refs">' + imgs.map(function (img) {
          if (img.dataUrl) return '<img src="' + esc(img.dataUrl) + '" alt="' + esc(img.name || '图片') + '" title="' + esc(img.note || '') + '">';
          return '<span class="badge">🖼 ' + esc(img.name || '图片') + '（仅元数据）</span>';
        }).join('') + '</div>');
      }
      const shownText = m.role === 'assistant' && m.runtimeText != null ? m.runtimeText : (m.text || '');
      const textHtml = m.role === 'assistant' ? U.safeMarkdown(shownText) : esc(shownText).replace(/\n/g, '<br>');
      parts.push('<div class="msg-text">' + textHtml + '</div>');
      if (m.receipt) parts.push('<div class="receipt">' + U.safeMarkdown(m.receipt) + '</div>');
      if (m.meta && m.meta.length) {
        parts.push('<div class="meta">' + m.meta.map(function (x) { return '<span class="badge ' + (x.tone || '') + '">' + esc(x.text) + '</span>'; }).join('') + '</div>');
      }
      if (m.dynamic && !isUser) {
        parts.push(renderDynamicTable(m.dynamic));
      }
      html.push('<div class="msg-row ' + (isUser ? 'user' : 'assistant') + '" data-msg-id="' + esc(m.id || '') + '">' +
        '<div class="msg-avatar">' + esc(avatar) + '</div><div class="bubble">' + parts.join('') + '</div></div>');
    });
    return html.join('');
  }

  function renderDynamicTable(dyn) {
    if (!dyn) return '';
    const rows = [];
    rows.push(['隐私', '<span class="badge ' + (dyn.privacy.count ? 'amber' : 'green') + '">' + esc(dyn.privacy.label) +
      (dyn.privacy.categories && dyn.privacy.categories.length ? '：' + esc(dyn.privacy.categories.join('、')) : '') + '</span>']);
    rows.push(['安全', '<span class="badge ' + (dyn.security.level === 'high' ? 'red' : dyn.security.level === 'medium' ? 'amber' : 'green') + '">' +
      esc(dyn.security.label) + (dyn.security.reasons && dyn.security.reasons.length ? '：' + esc(dyn.security.reasons.join('、')) : '') + '</span>']);
    rows.push(['路径', esc(dyn.path) + (dyn.online ? ' <span class="badge blue">DeepSeek 在线</span>' : '')]);
    if (dyn.retrieved && dyn.retrieved.length) {
      rows.push(['命中记忆', '<ul>' + dyn.retrieved.map(function (r) {
        return '<li>' + esc((r.title || '').slice(0, 26)) + ' <span class="muted">score ' + esc(String(r.score)) + '</span></li>';
      }).join('') + '</ul>']);
    } else {
      rows.push(['命中记忆', '<span class="muted">无</span>']);
    }
    if (dyn.receipts && dyn.receipts.length) {
      rows.push(['回执', esc(dyn.receipts.join('；'))]);
    }
    return '<table class="dyn-table">' + rows.map(function (r) {
      return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>';
    }).join('') + '</table>';
  }

  function renderDynamicPanel(dyn, shortTerm) {
    if (!dyn) return '<p class="hint">发送消息后，这里会显示隐私脱敏、安全检测、记忆路径、命中记忆与会话轨迹。</p>';
    let html = renderDynamicTable(dyn);
    html += '<h3 style="margin-top:12px">短期会话轨迹</h3>';
    const st = (shortTerm || []).slice(-8);
    if (!st.length) html += '<p class="hint">本轮还没有轨迹。</p>';
    else html += '<ul class="tips" style="padding-left:16px">' + st.map(function (x) {
      const label = x.role === 'user' ? '我' : '管';
      return '<li>' + label + '：' + esc((x.text || '').slice(0, 46)) + '</li>';
    }).join('') + '</ul>';
    return html;
  }

  function renderQuickChips() {
    const qs = ['今天下午有什么课？', '周三谁值日？', '数学老师是谁？', '苏晚晴是谁？', '明天有什么通知？', '你记得我什么？', '我有几条记忆？'];
    return qs.map(function (q) { return '<button class="chip" data-quick="' + esc(q) + '">' + esc(q) + '</button>'; }).join('');
  }

  function renderMemoryStats(st) {
    const cards = [
      ['可见记忆', st.total], ['我的私人', st.personal], ['班级共享', st.classShared],
      ['待确认', st.pending], ['7 天内到期', st.expiringSoon], ['已到期', st.expired],
      ['容量上限', st.capacity], ['审计条数', st.auditCount]
    ];
    return cards.map(function (c) {
      return '<div class="stat-card"><div class="num">' + esc(String(c[1])) + '</div><div class="lbl">' + esc(c[0]) + '</div></div>';
    }).join('');
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderMemoryCard(m, opts) {
    opts = opts || {};
    const ownerLabel = m.scope === 'class' ? '班级共享' : (m.ownerId === P.HEAD_TEACHER_ID ? '方明远老师' : '我');
    const badges = [];
    badges.push('<span class="badge blue">' + esc(m.category || '记忆') + '</span>');
    badges.push('<span class="badge ' + (m.importance >= 5 ? 'red' : m.importance >= 4 ? 'amber' : '') + '">重要度 ' + esc(String(m.importance || 3)) + '</span>');
    if (m.scope === 'class') badges.push('<span class="badge green">' + esc(ownerLabel) + '</span>');
    if (m.pinned) badges.push('<span class="badge amber">固定项</span>');
    if (m.ttlDays) badges.push('<span class="badge ' + (m.expiresAt && m.expiresAt < U.todayISO() ? 'red' : '') + '">TTL ' + esc(String(m.ttlDays)) + ' 天 · ' + esc((m.expiresAt || '').slice(0, 10)) + ' 到期</span>');
    if (m.version > 1) badges.push('<span class="badge">v' + esc(String(m.version)) + '</span>');
    if (m.mentions > 1) badges.push('<span class="badge">提及 ' + esc(String(m.mentions)) + ' 次</span>');
    const canEdit = !opts.readOnly;
    const actions = canEdit
      ? '<div class="mem-actions">' +
        '<button class="btn small ghost" data-mem-action="edit" data-id="' + esc(m.id) + '">编辑</button>' +
        '<button class="btn small ghost" data-mem-action="history" data-id="' + esc(m.id) + '">历史' + (m.revisions && m.revisions.length ? '（' + m.revisions.length + '）' : '') + '</button>' +
        '<button class="btn small ghost" data-mem-action="pin" data-id="' + esc(m.id) + '">' + (m.pinned ? '取消固定' : '固定') + '</button>' +
        '<button class="btn small ghost" data-mem-action="delete" data-id="' + esc(m.id) + '">删除</button>' +
        '</div>'
      : '<div class="mem-badges"><span class="badge">只读</span></div>';
    return '<div class="mem-card" data-mem-id="' + esc(m.id) + '">' +
      '<div class="mem-top"><div><div class="mem-title">' + esc(m.title || '记忆') + '</div>' +
      '<div class="mem-content">' + esc(m.content) + '</div>' +
      '<div class="mem-badges">' + badges.join('') + '</div></div>' + actions + '</div>' +
      '<div class="muted" style="margin-top:8px">来源：' + esc(m.source || '—') + ' · 记录于 ' + esc(fmtTime(m.recordedAt)) + '</div>' +
      '</div>';
  }

  function renderPendingCard(p, actor) {
    const isTeacher = actor && actor.id === P.HEAD_TEACHER_ID;
    const canDecide = (p.requiresRole === 'teacher' && isTeacher) || (p.requiresRole === 'self' && actor && p.ownerId === actor.id);
    const actions = canDecide
      ? '<div class="mem-actions"><button class="btn small primary" data-pending-action="approve" data-id="' + esc(p.id) + '">确认收录</button>' +
        '<button class="btn small ghost" data-pending-action="reject" data-id="' + esc(p.id) + '">驳回</button></div>'
      : '<span class="badge amber">等待' + (p.requiresRole === 'teacher' ? '班主任' : '本人') + '确认</span>';
    return '<div class="mem-card" data-pending-id="' + esc(p.id) + '">' +
      '<div class="mem-top"><div><div class="mem-title">' + esc(p.title || p.content.slice(0, 20)) + '</div>' +
      '<div class="mem-content">' + esc(p.content) + '</div>' +
      '<div class="mem-badges"><span class="badge blue">' + esc(p.category || '待确认') + '</span>' +
      '<span class="badge amber">置信度 ' + esc(String(p.confidence || '—')) + '</span>' +
      '<span class="badge">' + esc(p.reason || '待确认') + '</span></div></div>' + actions + '</div>' +
      '<div class="muted" style="margin-top:8px">提交于 ' + esc(fmtTime(p.createdAt)) + '</div></div>';
  }

  function renderProfileTab(tab, profile, canEdit) {
    const b = profile.base;
    const editHint = canEdit
      ? '<p class="hint">你是可信班主任，可以在对话里用明确修改动词调整档案，例如「把周三第五节课改成体育」「把周二值日改成方亦辰、余思齐」。</p>'
      : '<p class="hint">班级档案为只读，只有可信班主任账号可以从对话中修改。</p>';

    if (tab === 'base') {
      const kv = [
        ['学校', b.school], ['班级', b.className], ['建班时间', b.founded], ['班级人数', b.studentCount],
        ['班级口号', b.slogan], ['班训', b.motto], ['教室', b.classroom], ['班主任', b.headTeacher],
        ['班主任办公室', b.headTeacherOffice], ['班主任答疑时间', b.headTeacherHours],
        ['发布渠道', b.publishChannel], ['本月主题', U.resolveRelativeText(b.monthTheme)]
      ];
      return editHint + '<div class="kv-grid">' + kv.map(function (x) {
        return '<div class="kv"><div class="k">' + esc(x[0]) + '</div><div class="v">' + esc(x[1]) + '</div></div>';
      }).join('') + '</div>';
    }
    if (tab === 'students') {
      return '<p class="hint">共 ' + profile.students.length + ' 人（学号 / 姓名 / 身份）。姓名与学号只用于本地展示，不会整体发送给外部模型。</p>' +
        '<div class="student-grid">' + profile.students.map(function (s) {
          return '<div class="student-chip"><span class="no">' + esc(String(s.no)) + '</span>' + esc(s.name) +
            '<div class="role">' + esc(s.role) + '</div></div>';
        }).join('') + '</div>';
    }
    if (tab === 'schedule') {
      return '<p class="hint">周一至周五，每天 6 节。</p><div class="schedule-grid">' +
        Object.keys(profile.schedule).map(function (d) {
          return '<div class="day-card"><div class="day-name">' + esc(d) + '</div>' +
            profile.schedule[d].map(function (sub, i) {
              const pname = ['第一节', '第二节', '第三节', '第四节', '第五节', '第六节'][i];
              return '<span class="subj">' + esc(pname) + ' ' + esc(sub) + '</span>';
            }).join('') + '</div>';
        }).join('') + '</div>' +
        '<h3>节次与时间</h3><ul class="tips">' + profile.periods.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
    }
    if (tab === 'routine') {
      return '<h3>一日作息（' + profile.routine.length + ' 段）</h3><ul class="tips">' +
        profile.routine.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
        '<h3>值日安排</h3><div class="table-wrap"><table class="table"><thead><tr><th>日期</th><th>值日生</th><th>分工</th></tr></thead><tbody>' +
        Object.keys(profile.duty).map(function (d) {
          return '<tr><td>' + esc(d) + '</td><td>' + esc(profile.duty[d].join('、')) + '</td><td>' +
            esc((profile.duty[d][0] || '') + '：擦黑板、整理讲台；' + (profile.duty[d][1] || '') + '：扫地、倒垃圾，并负责关灯、关窗、关投影') + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<h3>轮换规则</h3><p>' + esc(profile.dutyRule) + '</p>';
    }
    if (tab === 'officers') {
      return '<div class="table-wrap"><table class="table"><thead><tr><th>岗位</th><th>姓名</th><th>职责</th></tr></thead><tbody>' +
        profile.officers.map(function (o) {
          return '<tr><td>' + esc(o.post) + '</td><td>' + esc(o.name) + '</td><td>' + esc(o.duty) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (tab === 'teachers') {
      return '<div class="table-wrap"><table class="table"><thead><tr><th>学科</th><th>老师</th><th>办公室与答疑</th></tr></thead><tbody>' +
        profile.teachers.map(function (t) {
          return '<tr><td>' + esc(t.subject) + '</td><td>' + esc(t.name) + '</td><td>' + esc(t.detail) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if (tab === 'rules') {
      return '<h3>班级公约（' + profile.rules.length + ' 条）</h3><ul class="tips">' +
        profile.rules.map(function (r, i) { return '<li>' + (i + 1) + '. ' + esc(r) + '</li>'; }).join('') + '</ul>' +
        '<h3>班级通知</h3><div class="plan-list">' + profile.notices.map(function (n) {
          return '<div class="plan-item"><b>[' + esc(n.tag) + ']</b> ' + esc(U.resolveRelativeText(n.title)) +
            '<div class="muted">' + esc(U.resolveRelativeText(n.detail)) + '</div></div>';
        }).join('') + '</div>' +
        '<h3>近期活动</h3><div class="plan-list">' + profile.activities.map(function (a) {
          return '<div class="plan-item"><b>' + esc(U.resolveRelativeText(a.title)) + '</b>' +
            '<div class="muted">' + esc(U.resolveRelativeText(a.detail)) + '</div></div>';
        }).join('') + '</div>';
    }
    if (tab === 'culture') {
      return '<div class="plan-list">' + profile.culture.map(function (c) {
        return '<div class="plan-item"><b>' + esc(c.title) + '</b><div class="muted">' + esc(c.detail) + '</div></div>';
      }).join('') + '</div>';
    }
    if (tab === 'raw') {
      return '<p class="hint">下面是内置的《预设模板内容》原文，逐字保留，未做删改。</p><pre class="raw-before">' + esc(P.RAW) + '</pre>';
    }
    return '';
  }

  function renderProfileTabs() {
    const tabs = P.PROFILE_TABS.concat([{ id: 'raw', label: '预设模板原文' }]);
    return tabs.map(function (t, i) {
      return '<button class="tab' + (i === 0 ? ' active' : '') + '" data-ptab="' + esc(t.id) + '">' + esc(t.label) + '</button>';
    }).join('');
  }

  function renderPrivacyCategories() {
    return Privacy.CATEGORIES.map(function (c) {
      return '<span title="' + esc(c.rule || '') + '">' + esc(c.label) + '</span>';
    }).join('');
  }

  const AUDIT_LABELS = {
    init: ['初始化', 'blue'], explicit_add: ['明确写入', 'green'], explicit_update: ['明确更正', 'green'],
    explicit_reinforce: ['强化记忆', 'green'], explicit_delete: ['明确删除', 'amber'], auto_add: ['自动整理', 'blue'],
    auto_update: ['自动更新', 'blue'], auto_reinforce: ['自动强化', 'blue'], pending_conflict: ['待确认·冲突', 'amber'],
    pending_low_conf: ['待确认·低置信', 'amber'], reject_privacy: ['隐私拒绝', 'red'], reject_profile_conflict: ['档案冲突拦截', 'red'],
    security_block: ['安全拦截', 'red'], security_confirm: ['安全待确认', 'amber'], privacy_redact: ['隐私脱敏', 'amber'],
    chat_turn: ['对话轮次', ''], wipe_my_data: ['被遗忘权', 'amber'], edit_class_profile: ['档案修改', 'blue'],
    deny_profile_edit: ['越权拦截', 'red'], maintenance: ['维护遗忘', 'blue'], consolidate_session: ['会话整合', 'blue'],
    approve_pending: ['待确认审批', 'blue'], login: ['登录', ''], register: ['注册', ''], logout: ['退出', ''],
    import: ['导入', 'blue'], reset: ['重置演示', 'amber'], password_change: ['修改密码', 'amber'],
    tool_security_block: ['工具安全拦截', 'red'], run_maintenance: ['手动维护', 'blue'], logout_audit: ['退出', '']
  };

  function renderAudit(entries) {
    if (!entries.length) return '<div class="empty">还没有审计记录。</div>';
    return entries.slice().reverse().slice(0, 120).map(function (e) {
      const meta = AUDIT_LABELS[e.action] || [e.action, ''];
      const counts = e.counts && Object.keys(e.counts).length ? ' · ' + JSON.stringify(e.counts) : '';
      return '<div class="audit-item"><div class="a-head"><span class="badge ' + meta[1] + '">' + esc(meta[0]) + '</span>' +
        '<span class="a-time">' + esc(fmtTime(e.ts)) + '</span>' +
        '<span class="badge">' + esc(e.actorId) + '</span>' +
        (e.category ? '<span class="badge">' + esc(e.category) + '</span>' : '') + '</div>' +
        (e.detail ? '<div class="muted">' + esc(e.detail) + counts + '</div>' : (counts ? '<div class="muted">' + esc(counts.slice(2)) + '</div>' : '')) +
        '<div class="a-hash">prev ' + esc((e.prevHash || '').slice(0, 12)) + '… → hash ' + esc((e.hash || '').slice(0, 16)) + '…</div></div>';
    }).join('');
  }

  function renderProfileUsers() {
    return P.PRESET_USERS.map(function (u) {
      return '<button class="preset-user" data-username="' + esc(u.username) + '" data-uid="' + esc(u.id) + '">' +
        '<div><div class="pu-name">' + esc(u.displayName) + ' <span class="muted">@' + esc(u.username) + '</span></div>' +
        '<div class="pu-meta">' + esc(u.roleLabel) + ' · ' + esc(u.detail) + '</div></div>' +
        '<span class="badge ' + (u.id === P.HEAD_TEACHER_ID ? 'blue' : u.id === 'u_guest' ? 'amber' : '') + '">' +
        (u.id === P.HEAD_TEACHER_ID ? '可信班主任' : u.id === 'u_guest' ? '免密' : '密码 123456') + '</span></button>';
    }).join('');
  }

  root.UI = {
    esc: esc, toast: toast, openModal: openModal, closeModal: closeModal, roleBadge: roleBadge,
    renderChat: renderChat, renderDynamicTable: renderDynamicTable, renderDynamicPanel: renderDynamicPanel,
    renderQuickChips: renderQuickChips, renderMemoryStats: renderMemoryStats, renderMemoryCard: renderMemoryCard,
    renderPendingCard: renderPendingCard, renderProfileTab: renderProfileTab, renderProfileTabs: renderProfileTabs,
    renderPrivacyCategories: renderPrivacyCategories, renderAudit: renderAudit, renderProfileUsers: renderProfileUsers,
    fmtTime: fmtTime, AUDIT_LABELS: AUDIT_LABELS
  };
})(typeof window !== 'undefined' ? window : this);
