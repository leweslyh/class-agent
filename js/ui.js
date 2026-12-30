/* 界面层核心：登录、顶栏、对话、路由 */
(function (global) {
  'use strict';
  const CS = global.CS, U = CS.Util, Store = CS.Store, Priv = CS.Privacy;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  const App = CS.App = {
    $: $, $$: $$, user: null, view: 'chat', pendingConfirm: null, attachedImages: [], sending: false, voiceActive: false
  };

  App.toast = function (msg, kind) {
    const root = $('#toast-root'); if (!root) return;
    const d = document.createElement('div'); d.className = 'toast ' + (kind || ''); d.textContent = msg; root.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 3200);
  };
  App.openModal = function (title, body, foot) {
    $('#modal-title').textContent = title; $('#modal-body').innerHTML = body; $('#modal-foot').innerHTML = foot || '';
    $('#modal-root').classList.remove('hidden');
  };
  App.closeModal = function () { $('#modal-root').classList.add('hidden'); };
  App.showLogin = function () { $('#login-view').classList.remove('hidden'); $('#app').classList.add('hidden'); };

  App.refreshUser = function () {
    App.user = Store.getCurrentUser();
    if (!App.user) { App.showLogin(); return false; }
    App.renderHeader(); return true;
  };
  App.showApp = function () {
    if (!App.refreshUser()) return;
    $('#login-view').classList.add('hidden'); $('#app').classList.remove('hidden');
    App.renderHeader(); App.renderChat(); App.renderMemory(); App.renderClass(); App.renderSecurity(); App.renderSettings();
    App.switchView(App.view);
  };
  App.renderHeader = function () {
    const user = App.user; if (!user) return;
    $('#user-name').textContent = user.displayName;
    $('#user-role').textContent = user.identity + (Store.isHeadTeacher(user) ? ' · 班主任' : Store.isGuest(user) ? ' · 仅体验' : ' · 学生权限');
    $('#user-avatar').textContent = (user.displayName || '访').slice(0, 1);
    const online = Store.hasDeepSeekKey();
    const badge = $('#mode-badge');
    badge.textContent = online ? '在线增强' : '离线模式'; badge.className = 'mode-badge ' + (online ? 'online' : 'offline');
    const hint = $('#chat-mode-hint'); if (hint) hint.textContent = online ? '在线增强：DeepSeek 通过 13 个本地工具读写，失败自动降级离线。' : '离线模式：班级问答、记忆写入与安全核验都在本地完成。';
    const ep = $('#endpoint-display'); if (ep) ep.textContent = Store.endpoint();
  };
  App.switchView = function (name) {
    App.view = name;
    $$('.nav-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-view') === name); });
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    if (name === 'memory' && App.renderMemory) App.renderMemory();
    if (name === 'class' && App.renderClass) App.renderClass();
    if (name === 'security' && App.renderSecurity) App.renderSecurity();
    if (name === 'settings' && App.renderSettings) App.renderSettings();
    if (name === 'chat' && App.user) App.renderTrace(Store.state.traces[App.user.id]);
  };

  /* 登录 / 注册 */
  App.bindAuth = function () {
    $$('.login-tab').forEach(function (b) {
      b.addEventListener('click', function () {
        const tab = b.getAttribute('data-login-tab');
        $$('.login-tab').forEach(function (x) { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', String(x === b)); });
        $('#login-form').classList.toggle('hidden', tab !== 'login');
        $('#register-form').classList.toggle('hidden', tab !== 'register');
      });
    });
    $('#login-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      const r = await Store.login($('#login-username').value, $('#login-password').value);
      if (!r.ok) { $('#login-error').textContent = r.error; return; }
      $('#login-error').textContent = ''; $('#login-password').value = ''; App.showApp();
      Store.addAudit(r.user.id, 'login', 'user', '登录成功', { visibility: 'private', ownerId: r.user.id }); Store.save();
    });
    $('#guest-login-btn').addEventListener('click', function () {
      const r = Store.loginGuest(); if (r.ok) { App.showApp(); } else App.toast(r.error || '访客登录失败', 'err');
    });
    $('#reg-identity').addEventListener('change', function () { $('#reg-custom-wrap').classList.toggle('hidden', $('#reg-identity').value !== '自定义'); });
    $('#register-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      if ($('#reg-password').value !== $('#reg-password2').value) { $('#register-error').textContent = '两次输入的密码不一致。'; return; }
      const r = await Store.register({ username: $('#reg-username').value, displayName: $('#reg-displayname').value, identity: $('#reg-identity').value, customIdentity: $('#reg-custom-identity').value, password: $('#reg-password').value });
      if (!r.ok) { $('#register-error').textContent = r.error; return; }
      $('#register-error').textContent = ''; App.showApp();
    });
    $('#back-to-login-btn').addEventListener('click', function () { $$('.login-tab')[0].click(); });
  };

  /* 对话 */
  const ROUTE_LABELS = { path_a_add: '路径 A · 明确写入', path_a_update: '路径 A · 明确修改', path_a_delete: '路径 A · 明确删除', path_a_clear: '路径 A · 清空记忆', archive_edit: '班主任 · 修改档案', question_guard: '问句保护', emotion: '情绪共情', crisis: '危机支持', privacy_gate: '隐私拦截', privacy_query: '隐私类提问', memory_list: '记忆清单', memory_retrieve: '记忆检索', class_qa: '离线班级问答', fallback: '离线兜底', online: '在线增强', security_block: '高危拦截', security_confirm: '中危待确认', online_fallback: '在线降级离线' };
  App.routeLabel = function (route) { return ROUTE_LABELS[route] || route || '等待提问'; };
  App.ensureWelcome = function () {
    const box = $('#messages'); if (box.children.length) return;
    const w = document.createElement('div'); w.className = 'msg assistant';
    w.innerHTML = '<div class="msg-avatar">衿</div><div class="msg-body"><div class="msg-bubble">你好，我是青衿。可以问我班级课表、值日、老师、通知和活动，也可以说「记住：我最喜欢的颜色是蓝色」。<br><span class="muted small">我只根据班级档案和当前空间可见的记忆回答，不知道就直说不知道。</span></div></div>';
    box.appendChild(w);
  };
  App.appendBubble = function (role, text, route, images) {
    App.ensureWelcome();
    const box = $('#messages'), row = document.createElement('div'); row.className = 'msg ' + role;
    const av = document.createElement('div'); av.className = 'msg-avatar'; av.textContent = role === 'user' ? (App.user.displayName || '我').slice(0, 1) : '衿';
    const body = document.createElement('div'); body.className = 'msg-body';
    const bubble = document.createElement('div'); bubble.className = 'msg-bubble'; bubble.innerHTML = U.safeMarkdown(text || '');
    if (images && images.length) {
      const imgs = document.createElement('div'); imgs.className = 'msg-images';
      images.forEach(function (src) { const im = document.createElement('img'); im.src = src; im.alt = '对话图片'; im.className = 'msg-image'; imgs.appendChild(im); });
      bubble.appendChild(imgs);
    }
    body.appendChild(bubble);
    if (route && role === 'assistant') { const meta = document.createElement('div'); meta.className = 'msg-meta muted small'; meta.textContent = App.routeLabel(route); body.appendChild(meta); }
    row.appendChild(av); row.appendChild(body); box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  };
  App.renderChat = function () {
    const box = $('#messages'); box.innerHTML = ''; App.ensureWelcome();
    (Store.state.chats[App.user.id] || []).forEach(function (m) { App.appendBubble(m.role, m.content, m.route, []); });
    App.renderTrace(Store.state.traces[App.user.id]);
    box.scrollTop = box.scrollHeight;
  };
  App.renderTrace = function (trace) {
    const panel = $('#trace-panel'), pill = $('#trace-state'); if (!panel) return;
    if (!trace) { pill.textContent = '等待提问'; pill.className = 'pill pill-neutral'; return; }
    const route = trace.route || '';
    pill.textContent = App.routeLabel(route);
    pill.className = 'pill ' + (/security|crisis|privacy/.test(route) ? 'pill-high' : /online/.test(route) ? 'pill-trust' : /command|path_a|archive/.test(route) ? 'pill-safe' : 'pill-neutral');
    const sec = trace.security || {}, priv = trace.privacy || {}, lines = [];
    lines.push('<div class="trace-row"><b>隐私检测</b><span>' + (priv.hasPrivacy ? '检测到 ' + Object.keys(priv.counts || {}).join('、') + '，已脱敏' : '未检测到隐私信息') + '</span></div>');
    lines.push('<div class="trace-row"><b>安全核验</b><span>' + U.escapeHtml(((sec.reasons || []).map(function (r) { return r.label; }).join('、')) || '安全放行') + '</span></div>');
    lines.push('<div class="trace-row"><b>判定路径</b><span>' + U.escapeHtml(App.routeLabel(route)) + '</span></div>');
    if (trace.retrieved && trace.retrieved.length) lines.push('<div class="trace-row"><b>调取记忆</b><div class="trace-mems">' + trace.retrieved.map(function (m) { return '<div class="trace-mem"><span class="tag ' + m.scope + '">' + U.escapeHtml(m.category || '') + '</span> ' + U.escapeHtml(U.truncate(m.content || m.title || '', 46)) + (m.score != null ? ' <small>得分 ' + m.score + '</small>' : '') + '</div>'; }).join('') + '</div></div>');
    if (trace.tools && trace.tools.length) lines.push('<div class="trace-row"><b>工具调用</b><span>' + trace.tools.map(function (t) { return U.escapeHtml(t.name) + (t.ok ? ' ✓' : ' ×'); }).join('、') + '</span></div>');
    if (trace.model) lines.push('<div class="trace-row"><b>模型</b><span>' + U.escapeHtml(trace.model) + (trace.fallback ? '（已降级）' : '') + '</span></div>');
    if (trace.input) lines.push('<div class="trace-row"><b>脱敏输入</b><span>' + U.escapeHtml(U.truncate(trace.input, 70)) + '</span></div>');
    panel.innerHTML = lines.join('');
  };
  App.renderImagePreview = function () {
    const box = $('#image-preview'); if (!box) return;
    if (!App.attachedImages.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = App.attachedImages.map(function (src, i) { return '<div class="image-thumb-wrap"><img src="' + src + '" class="image-thumb" alt="待发送图片"><button class="image-remove" data-img-remove="' + i + '" aria-label="移除图片">×</button></div>'; }).join('') + '<span class="muted small">图片只保留在本次气泡，不写长期记忆、不发在线模型</span>';
  };
  App.sendMessage = async function (text, confirmed) {
    if (App.sending) return;
    const content = String(text == null ? '' : text).trim();
    if (!content && !App.attachedImages.length) return;
    if (!confirmed && content) App.appendBubble('user', content, null, App.attachedImages);
    const imgs = App.attachedImages.slice(); App.attachedImages = []; App.renderImagePreview();
    App.sending = true; $('#send-btn').disabled = true;
    try {
      const res = await CS.Engine.handle(App.user, content, { confirmed: !!confirmed });
      if (res.mode === 'confirm') {
        App.pendingConfirm = content;
        const bar = $('#confirm-bar'); bar.classList.remove('hidden');
        bar.innerHTML = '<div><strong>需要确认</strong>：' + U.escapeHtml(res.reply) + '</div><div class="inline-actions"><button class="btn btn-small btn-primary" id="confirm-yes">确认继续</button><button class="btn btn-small btn-text" id="confirm-no">取消</button></div>';
        $('#confirm-yes').onclick = function () { bar.classList.add('hidden'); const c = App.pendingConfirm; App.pendingConfirm = null; App.sendMessage(c, true); };
        $('#confirm-no').onclick = function () { bar.classList.add('hidden'); App.pendingConfirm = null; App.toast('已取消，不会写入或处理。'); };
        return;
      }
      App.appendBubble('assistant', res.reply, res.trace && res.trace.route, []);
      if (imgs.length) App.appendBubble('user', '（本次附带 ' + imgs.length + ' 张图片；仅显示在本次会话，不写入记忆、不发送在线模型）', null, []);
      App.renderTrace(res.trace); App.renderHeader();
      if (App.renderMemory) App.renderMemory();
      if (App.renderSecurity) App.renderSecurity();
    } catch (e) {
      App.appendBubble('assistant', '抱歉，本次处理出现异常：' + U.escapeHtml(String(e && e.message || e)), 'fallback', []);
    } finally { App.sending = false; $('#send-btn').disabled = false; const inp = $('#chat-input'); if (inp) inp.focus(); }
  };
  App.bindChat = function () {
    const input = $('#chat-input');
    input.addEventListener('input', function () { input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const t = input.value; input.value = ''; App.sendMessage(t); } });
    $('#send-btn').addEventListener('click', function () { const t = input.value; input.value = ''; App.sendMessage(t); });
    $('#quick-memory-btn').addEventListener('click', function () { App.sendMessage('你记得我什么'); });
    $('#clear-chat-btn').addEventListener('click', function () { if (App.user) { delete Store.state.chats[App.user.id]; Store.save(); } $('#messages').innerHTML = ''; App.ensureWelcome(); App.toast('已清空当前对话显示（长期记忆保留）。', 'ok'); });
    $('#image-btn').addEventListener('click', function () { $('#image-input').click(); });
    $('#image-input').addEventListener('change', function (e) {
      const files = Array.prototype.slice.call(e.target.files || []);
      if (App.attachedImages.length + files.length > 4) { App.toast('最多添加 4 张图片。', 'err'); e.target.value = ''; return; }
      files.forEach(function (f) {
        if (!/^image\//.test(f.type)) { App.toast('只支持图片文件。', 'err'); return; }
        if (f.size > 8 * 1024 * 1024) { App.toast('单张图片不能超过 8 MB。', 'err'); return; }
        const fr = new FileReader(); fr.onload = function () { App.attachedImages.push(fr.result); App.renderImagePreview(); }; fr.readAsDataURL(f);
      });
      e.target.value = '';
    });
    $('#image-preview').addEventListener('click', function (e) { const b = e.target.closest('[data-img-remove]'); if (!b) return; App.attachedImages.splice(Number(b.getAttribute('data-img-remove')), 1); App.renderImagePreview(); });
    const voiceStatus = $('#voice-status');
    const finishVoice = function (delay) {
      App.voiceActive = false;
      setTimeout(function () { if (!App.voiceActive && voiceStatus) { voiceStatus.classList.add('hidden'); voiceStatus.textContent = ''; } }, delay || 1800);
    };
    $('#voice-btn').addEventListener('click', async function () {
      if (!App.voiceActive) {
        App.voiceActive = true; voiceStatus.classList.remove('hidden'); voiceStatus.textContent = '开始语音识别…'; voiceStatus.dataset.kind = 'info';
        await CS.Voice.start({
          onStatus: function (text, kind) { voiceStatus.textContent = text; voiceStatus.dataset.kind = kind || ''; },
          onResult: function (text) {
            input.value = (input.value ? input.value + ' ' : '') + text; input.dispatchEvent(new Event('input'));
            voiceStatus.textContent = '语音识别完成：' + text; voiceStatus.dataset.kind = 'ok'; finishVoice(1800);
          }
        });
      } else { CS.Voice.stop(); voiceStatus.textContent = '已停止录音，正在等待转写结果…'; finishVoice(5000); }
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
