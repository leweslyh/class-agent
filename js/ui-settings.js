/* 设置视图：模型、语音、工具、记忆策略、登录保护、空间切换、导入导出 */
(function (global) {
  'use strict';
  const CS = global.CS, U = CS.Util, Store = CS.Store, M = CS.Memory, P = CS.PRESET, App = CS.App;
  const $ = App.$, $$ = App.$$;
  function h(v) { return U.escapeHtml(v == null ? '' : String(v)); }
  function bytesLabel() {
    try {
      const raw = global.localStorage.getItem(Store.STORAGE_KEY) || '';
      const kb = (raw.length * 2) / 1024;
      return '当前本地存储约 ' + (kb > 1024 ? (kb / 1024).toFixed(2) + ' MB' : kb.toFixed(1) + ' KB') + '（' + (Store.state ? Store.state.users ? Object.keys(Store.state.users).length : 0 : 0) + ' 个空间）。所有数据只保存在当前浏览器 localStorage。';
    } catch (e) { return '所有数据只保存在当前浏览器 localStorage。'; }
  }

  App.renderSettings = function () {
    const user = App.user; if (!user) return;
    const s = Store.getSettings();
    const modelSel = $('#setting-model');
    if (modelSel) {
      if (!Array.prototype.some.call(modelSel.options, function (o) { return o.value === s.model; })) {
        const o = document.createElement('option'); o.value = s.model; o.textContent = s.model; modelSel.appendChild(o);
      }
      modelSel.value = s.model || 'deepseek-flash';
    }
    if ($('#setting-deepseek-key')) $('#setting-deepseek-key').value = s.deepseekKey || '';
    if ($('#setting-siliconflow-key')) $('#setting-siliconflow-key').value = s.siliconflowKey || '';
    if ($('#setting-strict')) $('#setting-strict').checked = !!s.strictTools;
    if ($('#setting-auto-organize')) $('#setting-auto-organize').checked = !!s.autoOrganize;
    if ($('#setting-halflife')) $('#setting-halflife').value = String(s.halfLifeDays || 30);
    if ($('#setting-capacity')) $('#setting-capacity').value = String(s.capacity || 40);
    const ep = $('#endpoint-display'); if (ep) ep.textContent = Store.endpoint();
    const online = Store.hasDeepSeekKey();
    const pill = $('#online-state-pill');
    if (pill) { pill.textContent = online ? '在线增强' : '离线'; pill.className = 'pill ' + (online ? 'pill-safe' : 'pill-neutral'); }
    const sp = $('#strategy-pill');
    if (sp) { sp.textContent = (s.autoOrganize ? '自动整理：开' : '自动整理：关') + ' · 半衰期 ' + s.halfLifeDays + ' 天'; sp.className = 'pill ' + (s.autoOrganize ? 'pill-safe' : 'pill-neutral'); }
    const tl = $('#tool-list');
    if (tl && CS.LLM) {
      tl.innerHTML = CS.LLM.TOOLS.map(function (t) {
        const fn = t.function || t;
        return '<div class="tool-item"><code>' + h(fn.name) + '</code><small>' + h(fn.description || '') + '</small></div>';
      }).join('');
    }
    /* 登录保护 */
    const pw = $('#password-panel');
    if (pw) {
      if (user.hasPassword) {
        pw.innerHTML = '<div class="password-form">' +
          '<label class="field"><span>当前密码</span><input id="pw-old" type="password" maxlength="64" autocomplete="current-password" placeholder="请输入当前密码"></label>' +
          '<label class="field"><span>新密码</span><input id="pw-new" type="password" maxlength="64" autocomplete="new-password" placeholder="至少 6 位"></label>' +
          '<label class="field"><span>确认新密码</span><input id="pw-new2" type="password" maxlength="64" autocomplete="new-password" placeholder="再输入一次"></label>' +
          '<div class="pw-actions"><button class="btn btn-primary btn-small" id="password-save-btn" type="button">更新密码</button><span class="muted small">当前账号：' + h(user.username) + '</span></div></div>';
      } else {
        pw.innerHTML = '<div class="password-note">访客空间无需密码，也不能修改密码。需要密码保护请注册本地账号。</div>';
      }
    }
    /* 使用者与隔离空间 */
    const spaces = $('#user-spaces');
    if (spaces) {
      const list = Object.values(Store.state.users).sort(function (a, b) {
        const rank = function (u) { return u.permission === 'head_teacher' ? 0 : (u.id === P.GUEST_ID ? 2 : 1); };
        const r = rank(a) - rank(b); return r !== 0 ? r : String(a.displayName || '').localeCompare(String(b.displayName || ''));
      });
      spaces.innerHTML = list.map(function (u) {
        const cur = u.id === user.id;
        return '<div class="user-space-card' + (cur ? ' current' : '') + '"><div class="user-space-main"><b>' + h(u.displayName) + '</b>' + (Store.isHeadTeacher(u) ? ' <span class="pill pill-trust">班主任 · 可信</span>' : u.id === P.GUEST_ID ? ' <span class="pill pill-neutral">访客</span>' : '') +
          '<small>@' + h(u.username) + ' · ' + h(u.identity || '') + (u.hasPassword ? ' · 已设密码' : ' · 免密') + '</small></div>' +
          (cur ? '<span class="pill pill-safe">当前空间</span>' : '<button class="btn btn-small btn-soft" data-switch-user="' + h(u.id) + '">切换</button>') + '</div>';
      }).join('');
    }
    const usage = $('#storage-usage'); if (usage) usage.textContent = bytesLabel();
  };

  function switchTo(userId) {
    const target = Store.state.users[userId]; if (!target) { App.toast('目标账号不存在。', 'err'); return; }
    if (target.id === App.user.id) { App.toast('已经在这个空间了。'); return; }
    if (!target.hasPassword) {
      Store.switchUser(target.id).then(function (r) {
        if (!r.ok) { App.toast(r.error, 'err'); return; }
        Store.addAudit(r.user.id, 'switch', 'user', '切换到使用者空间「' + r.user.displayName + '」（免密空间）', { visibility: 'private', ownerId: r.user.id }); Store.save();
        App.closeModal(); App.toast('已切换到「' + r.user.displayName + '」。', 'ok'); App.showApp();
      });
      return;
    }
    App.openModal('切换身份 · ' + target.displayName, '<p class="muted small">切换到「' + h(target.displayName) + '」（@' + h(target.username) + '）需要输入该账号密码。</p><label class="field"><span>密码</span><input id="switch-password" type="password" maxlength="64" autocomplete="off" placeholder="请输入目标账号密码"></label><p id="switch-error" class="form-error"></p>', '<button class="btn btn-primary btn-small" id="switch-confirm-btn">验证并切换</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
    const doSwitch = async function () {
      const r = await Store.switchUser(target.id, $('#switch-password').value);
      if (!r.ok) { $('#switch-error').textContent = r.error; return; }
      Store.addAudit(r.user.id, 'switch', 'user', '通过密码验证切换到使用者空间「' + r.user.displayName + '」', { visibility: 'private', ownerId: r.user.id }); Store.save();
      App.closeModal(); App.toast('已切换到「' + r.user.displayName + '」。', 'ok'); App.showApp();
    };
    $('#switch-confirm-btn').onclick = doSwitch;
    const sp = $('#switch-password'); if (sp) sp.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSwitch(); });
  }
  App.openUserSwitch = function () {
    const user = App.user; if (!user) return;
    const list = Object.values(Store.state.users).filter(function (u) { return u.id !== user.id; });
    App.openModal('切换身份', '<p class="muted small">请选择要切换的使用者空间；带密码的账号需要输入目标账号密码。</p><div class="user-spaces">' + (list.length ? list.map(function (u) {
      return '<div class="user-space-card"><div class="user-space-main"><b>' + h(u.displayName) + '</b>' + (Store.isHeadTeacher(u) ? ' <span class="pill pill-trust">班主任</span>' : u.id === P.GUEST_ID ? ' <span class="pill pill-neutral">访客</span>' : '') + '<small>@' + h(u.username) + ' · ' + h(u.identity || '') + '</small></div><button class="btn btn-small btn-soft" data-modal-switch="' + h(u.id) + '">切换</button></div>';
    }).join('') : '<div class="empty-state">没有其他空间。</div>') + '</div>', '<button class="btn btn-text btn-small" data-modal-close>关闭</button>');
    $$('#modal-body [data-modal-switch]').forEach(function (b) { b.onclick = function () { switchTo(b.getAttribute('data-modal-switch')); }; });
  };

  App.bindSettings = function () {
    const toggle = function (btnId, inputId) {
      const b = $(btnId), i = $(inputId); if (!b || !i) return;
      b.addEventListener('click', function () { const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? '隐藏' : '显示'; });
    };
    toggle('#toggle-deepseek-key', '#setting-deepseek-key');
    toggle('#toggle-sf-key', '#setting-siliconflow-key');

    $('#save-model-btn').addEventListener('click', function () {
      const s = Store.getSettings();
      const model = $('#setting-model').value;
      const key = $('#setting-deepseek-key').value.trim();
      s.model = model; s.strictTools = $('#setting-strict').checked;
      if (key) { s.deepseekKey = key; Store.state.keyUpdatedAt = Date.now(); } else { delete s.deepseekKey; Store.state.keyUpdatedAt = 0; }
      Store.addAudit(App.user.id, 'settings', 'settings', '更新模型设置：模型 ' + model + '，严格工具调用 ' + (s.strictTools ? '开' : '关') + '，' + (key ? '已配置 API Key（内容不记录）' : '清除 Key，回到离线模式'), { visibility: 'private', ownerId: App.user.id });
      Store.save(); App.renderHeader(); App.renderSettings(); App.toast('模型设置已保存。', 'ok');
    });
    $('#clear-model-key-btn').addEventListener('click', function () {
      const s = Store.getSettings(); delete s.deepseekKey; Store.state.keyUpdatedAt = 0;
      Store.addAudit(App.user.id, 'settings', 'settings', '清除 DeepSeek API Key，回到离线模式', { visibility: 'private', ownerId: App.user.id });
      Store.save(); App.renderHeader(); App.renderSettings(); App.toast('已清除 Key，当前为离线模式。', 'ok');
    });
    $('#test-model-btn').addEventListener('click', async function () {
      const box = $('#model-test-result'); if (!box) return;
      const key = $('#setting-deepseek-key').value.trim() || (Store.getSettings().deepseekKey || '');
      if (!key) { box.textContent = '未填写 API Key，无法测试；当前为离线模式。'; return; }
      const model = $('#setting-model').value;
      const endpoint = $('#setting-strict').checked ? P.defaults.apiBaseStrict : P.defaults.apiBase;
      box.textContent = '正在测试 ' + model + ' …';
      const ctrl = new AbortController(); const timer = setTimeout(function () { ctrl.abort(); }, 15000);
      try {
        const resp = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key }, body: JSON.stringify({ model: model, messages: [{ role: 'user', content: '你好' }], max_tokens: 16, stream: false, temperature: 0 }), signal: ctrl.signal });
        clearTimeout(timer);
        const text = await resp.text();
        if (!resp.ok) { box.textContent = '连接失败（HTTP ' + resp.status + '）：' + text.slice(0, 160); return; }
        let data = null; try { data = JSON.parse(text); } catch (e) { /* ignore */ }
        const reply = data && data.choices && data.choices[0] && data.choices[0].message ? String(data.choices[0].message.content || '') : '';
        box.textContent = '连接成功 · ' + model + (reply ? '：' + reply.slice(0, 60) : '（返回正常）');
      } catch (e) {
        clearTimeout(timer);
        box.textContent = '连接失败：' + (e && e.name === 'AbortError' ? '请求超时（15 秒）' : String(e && e.message || e));
      }
    });
    $('#save-voice-btn').addEventListener('click', function () {
      const s = Store.getSettings(); const key = $('#setting-siliconflow-key').value.trim();
      if (key) s.siliconflowKey = key; else delete s.siliconflowKey;
      Store.addAudit(App.user.id, 'settings', 'settings', '更新语音设置：' + (key ? '已配置硅基流动 Key（内容不记录），启用双通道竞速' : '清除硅基流动 Key，仅使用本地 Web Speech'), { visibility: 'private', ownerId: App.user.id });
      Store.save(); App.toast('语音设置已保存。', 'ok');
    });
    $('#save-memory-strategy-btn').addEventListener('click', function () {
      const s = Store.getSettings();
      s.autoOrganize = $('#setting-auto-organize').checked;
      s.halfLifeDays = Number($('#setting-halflife').value) || 30;
      s.capacity = Number($('#setting-capacity').value) || 40;
      Store.addAudit(App.user.id, 'settings', 'settings', '更新记忆策略：自动整理 ' + (s.autoOrganize ? '开' : '关') + '，半衰期 ' + s.halfLifeDays + ' 天，容量 ' + s.capacity + ' 条', { visibility: 'private', ownerId: App.user.id });
      Store.save(); App.renderSettings(); App.renderMemory(); App.toast('记忆策略已保存。', 'ok');
    });
    const pwPanel = $('#password-panel');
    if (pwPanel) pwPanel.addEventListener('click', async function (e) {
      if (!e.target.closest('#password-save-btn')) return;
      const oldP = $('#pw-old').value, newP = $('#pw-new').value, newP2 = $('#pw-new2').value;
      if (!newP || newP.length < 6) { App.toast('新密码至少需要 6 位。', 'err'); return; }
      if (newP !== newP2) { App.toast('两次输入的新密码不一致。', 'err'); return; }
      const r = await Store.changePassword(App.user.id, oldP, newP);
      if (!r.ok) { App.toast(r.error, 'err'); return; }
      App.toast('登录密码已更新。', 'ok'); App.renderSettings();
    });
    const spaces = $('#user-spaces');
    if (spaces) spaces.addEventListener('click', function (e) {
      const b = e.target.closest('[data-switch-user]'); if (!b) return;
      switchTo(b.getAttribute('data-switch-user'));
    });
    $('#export-data-btn').addEventListener('click', function () {
      const json = M.exportData(App.user);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'qingjin-backup-' + U.fmtDate(Date.now()).replace(/-/g, '') + '.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      Store.addAudit(App.user.id, 'export', 'data', '导出本地备份（不含登录凭据、API Key 与审计记录）', { visibility: 'private', ownerId: App.user.id }); Store.save();
      App.toast('已导出备份文件（不含凭据与 Key）。', 'ok');
    });
    $('#import-data-btn').addEventListener('click', function () { $('#import-file').click(); });
    $('#import-file').addEventListener('change', async function (e) {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        const text = await f.text();
        const r = await M.importData(App.user, text);
        App.toast(r.ok ? r.receipt : (r.error || '导入失败'), r.ok ? 'ok' : 'err');
        if (r.ok) { Store.save(); App.showApp(); }
      } catch (err) { App.toast('读取文件失败：' + String(err && err.message || err), 'err'); }
      e.target.value = '';
    });
    $('#wipe-data-btn').addEventListener('click', function () {
      App.openModal('彻底遗忘我的数据', '<p>将删除你的<strong>全部私人记忆、待确认项、整合摘要、对话轨迹与私人审计</strong>，且不可恢复。</p><p class="muted small">不影响班级共享记忆、班级档案和其他同学的数据。</p>', '<button class="btn btn-danger-soft btn-small" id="wipe-yes">确认彻底遗忘</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
      $('#wipe-yes').onclick = function () {
        const r = M.wipeUserData(App.user);
        Store.save(); App.closeModal(); App.showApp();
        App.toast(r.receipt || (r.ok ? '已彻底遗忘。' : (r.error || '操作失败')), r.ok ? 'ok' : 'err');
      };
    });
    $('#logout-btn').addEventListener('click', function () {
      Store.logout(); App.user = null; App.view = 'chat';
      $('#messages').innerHTML = ''; App.showLogin(); App.toast('已退出当前空间。');
    });
    $('#switch-user-btn').addEventListener('click', App.openUserSwitch);
  };
})(typeof window !== 'undefined' ? window : globalThis);
