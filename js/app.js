(function () {
  'use strict';
  const S = window.Store, E = window.Engine, O = window.Online, M = window.Memory,
    P = window.Preset, U = window.Utils, UI = window.UI, Privacy = window.Privacy, Media = window.Media;
  const $ = function (id) { return document.getElementById(id); };

  let actor = null;
  let turnCount = 0;
  let pendingImages = [];
  let voiceCtl = null;
  let sending = false;
  let pendingMediumConfirm = null;
  let lastDynamic = null;
  let streamingEl = null;

  function st() { return S.getState(); }
  function policy() { return S.getPolicy(); }
  function isGuest() { return !!(actor && actor.isGuest); }
  function isTeacher() { return !!(actor && actor.id === P.HEAD_TEACHER_ID); }
  function audit(actorId, action, category, counts, detail) {
    return S.addAudit(actorId, action, category, counts, detail);
  }

  function guestState() {
    const real = st();
    return {
      version: real.version, createdAt: real.createdAt, accounts: {}, profile: real.profile,
      memories: real.memories.filter(function (m) { return m.scope === 'class'; }),
      pending: [], chats: { u_guest: S.getGuestSession().chats }, shortTerm: { u_guest: S.getGuestSession().dynamic },
      audit: real.audit, policy: real.policy
    };
  }
  function activeState() { return isGuest() ? guestState() : st(); }

  /* ---------- boot & auth ---------- */
  async function boot() {
    await S.init();
    $('preset-users').innerHTML = UI.renderProfileUsers();
    $('preset-users').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-username]');
      if (!btn) return;
      if (btn.getAttribute('data-uid') === 'u_guest') { enterAsGuest(); return; }
      $('login-username').value = btn.getAttribute('data-username');
      $('login-password').value = P.DEFAULT_PASSWORD;
      $('login-msg').textContent = '';
    });
    $('btn-login').addEventListener('click', doLogin);
    $('btn-register').addEventListener('click', doRegister);
    $('btn-guest').addEventListener('click', enterAsGuest);
    $('login-password').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doLogin(); });
    $('login-username').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doLogin(); });
    Views.bind();
    bindCoreEvents();
    $('chat-quick').innerHTML = UI.renderQuickChips();
    $('privacy-categories').innerHTML = UI.renderPrivacyCategories();
    $('profile-tabs').innerHTML = UI.renderProfileTabs();
  }

  async function doLogin() {
    const uname = $('login-username').value.trim();
    const pwd = $('login-password').value;
    if (!uname || !pwd) { $('login-msg').textContent = '请输入用户名和密码。'; return; }
    $('login-msg').textContent = '正在本地校验…';
    const acc = await S.authenticate(uname, pwd);
    if (!acc) { $('login-msg').textContent = '用户名或密码不正确。预设账号初始密码为 123456。'; return; }
    $('login-msg').textContent = '';
    S.setCurrentUser(acc);
    actor = S.getCurrentUser();
    audit(actor.id, 'login', '登录', {}, '本地 PBKDF2 校验通过');
    S.persist();
    enterApp();
  }

  async function doRegister() {
    const uname = $('login-username').value.trim();
    const pwd = $('login-password').value;
    const r = await S.register(uname, pwd, '学生');
    if (!r.ok) { $('login-msg').textContent = r.msg; return; }
    $('login-msg').textContent = '';
    S.setCurrentUser(r.account);
    actor = S.getCurrentUser();
    enterApp();
  }

  function enterAsGuest() {
    S.setCurrentUser(S.guestUser());
    actor = S.getCurrentUser();
    audit('u_guest', 'login', '访客进入', {}, '免密 · 仅内存会话');
    enterApp();
  }

  function enterApp() {
    turnCount = 0; pendingImages = []; pendingMediumConfirm = null; lastDynamic = null;
    M.maintenance(st(), actor, policy(), U.todayISO());
    $('login-screen').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('user-badge').textContent = (actor ? actor.displayName : '') + ' · ' + UI.roleBadge(actor);
    const badge = $('profile-edit-badge');
    badge.textContent = isTeacher() ? '可信班主任可修改' : '只读';
    badge.className = 'pill ' + (isTeacher() ? 'ok' : '');
    renderOnlinePill();
    renderChat();
    Views.renderMemories(); Views.renderProfile(); Views.renderPrivacy(); Views.renderSettings();
    renderDynamicSide();
  }

  function logout() {
    if (actor) audit(actor.id, 'logout', '退出', {}, '');
    S.persist();
    S.logout();
    actor = null;
    if (voiceCtl) { try { voiceCtl.cancel(); } catch (e) { /* ignore */ } voiceCtl = null; }
    $('app').classList.add('hidden');
    $('login-screen').classList.remove('hidden');
    $('login-password').value = '';
    $('login-msg').textContent = '';
  }

  function renderOnlinePill() {
    const p = policy();
    const on = p.onlineEnabled && !!p.deepseekApiKey && !isGuest();
    const el = $('online-pill');
    el.textContent = on ? '在线增强 · ' + (p.defaultModel || 'deepseek') : '离线模式';
    el.className = 'pill ' + (on ? 'online' : 'offline');
    el.title = on ? 'DeepSeek 在线增强已启用，失败会自动回退本地引擎' : '当前使用本地离线引擎';
  }

  function rerender() {
    renderChat();
    Views.renderMemories(); Views.renderProfile(); Views.renderPrivacy(); Views.renderSettings();
    renderDynamicSide();
  }

  /* ---------- chat ---------- */
  function renderChat() {
    const box = $('chat-messages');
    box.innerHTML = UI.renderChat(S.getChats(), actor);
    box.scrollTop = box.scrollHeight;
  }

  function renderDynamicSide(dyn, stList) {
    $('turn-dynamic').innerHTML = UI.renderDynamicPanel(dyn || lastDynamic, stList || S.getShortTerm());
  }

  function visibleTextForStore(text) {
    // 历史记录只保存脱敏后的文本（含姓名与学号）
    return Privacy.redact(text, { redactRosterNames: true, redactStudentNos: true }).redacted;
  }

  function pushShort(role, text) {
    S.pushShortTerm({ role: role, text: (text || '').slice(0, 200) });
  }

  function buildMeta(dyn) {
    const meta = [];
    if (dyn.privacy && dyn.privacy.count) meta.push({ text: '已脱敏 ' + dyn.privacy.count + ' 处', tone: 'amber' });
    if (dyn.security && dyn.security.level === 'medium') meta.push({ text: '中危待确认', tone: 'amber' });
    if (dyn.security && dyn.security.level === 'high') meta.push({ text: '高危拦截', tone: 'red' });
    if (dyn.path) meta.push({ text: dyn.path, tone: 'blue' });
    if (dyn.online) meta.push({ text: 'DeepSeek 在线', tone: 'green' });
    return meta;
  }

  async function handleSend() {
    if (sending) return;
    const input = $('chat-input');
    const raw = input.value.trim();
    const imgs = pendingImages.slice();
    if (!raw && !imgs.length) return;
    sending = true;
    $('btn-send').disabled = true;
    input.value = '';
    input.style.height = 'auto';
    pendingImages = [];
    renderImagePreview();

    const baseISO = U.todayISO();
    const transcript = visibleTextForStore(raw);
    const imgMeta = imgs.map(function (i) { return { name: i.name, note: i.note, width: i.width, height: i.height }; });
    S.appendChat({
      id: U.uid('c'), role: 'user', text: transcript, ts: new Date().toISOString(),
      images: imgMeta.length ? imgMeta : undefined, runtimeImages: imgs.length ? imgs : undefined
    });
    if (raw) pushShort('user', transcript);
    renderChat();
    renderDynamicSide();

    let confirmed = false;
    let engineText = raw;
    if (pendingMediumConfirm && pendingMediumConfirm.actorId === actor.id && /^(确认|确认写入|同意|确定)[。!！]?$/.test(raw)) {
      confirmed = true;
      engineText = pendingMediumConfirm.text || raw;
    }
    pendingMediumConfirm = null;

    let result;
    if (!raw && imgs.length) {
      result = {
        reply: '',
        dynamic: {
          privacy: { label: '未检出', categories: [], count: 0 },
          security: { level: 'low', label: '放行', reasons: [] },
          path: '图片输入 · 仅本次会话', retrieved: [], shortTerm: [], receipts: [], online: false
        },
        changes: []
      };
    } else {
      result = E.handle(activeState(), actor, engineText || '（发送了图片）', policy(), {
        nowISO: baseISO, now: Date.now(), confirmed: confirmed, auditFn: audit
      });
      if (result.dynamic.path === '安全闸门 · 中危待确认') pendingMediumConfirm = { actorId: actor.id, text: engineText };
    }

    const finalDyn = result.dynamic;
    let reply = result.reply;
    let onlineUsed = false;

    if (policy().onlineEnabled && policy().deepseekApiKey && !isGuest() &&
        (finalDyn.path === '离线兜底' || finalDyn.path === '情绪关怀 · 不写入记忆')) {
      const bubbleId = appendStreamingBubble();
      try {
        const on = await O.chat(st(), actor, engineText || '（用户发送了图片）', policy(), {
          nowISO: baseISO, now: Date.now(), auditFn: audit,
          onDelta: function (delta) { updateStreamingBubble(bubbleId, delta); }
        });
        if (on && on.available && on.reply) {
          reply = on.reply; onlineUsed = true; finalDyn.online = true;
          if (on.changes && on.changes.length) {
            on.changes.forEach(function (c) { finalDyn.receipts.push(c.message || c.tool); });
          }
          if (on.retrieved && on.retrieved.length) {
            finalDyn.retrieved = on.retrieved.map(function (m) {
              return { id: m.id, title: m.title, score: 1 };
            });
          }
        } else removeStreamingBubble(bubbleId);
      } catch (e) { removeStreamingBubble(bubbleId); }
      clearStreamingBubbles();
    }

    if (imgs.length) {
      reply = '我收到 ' + imgs.length + ' 张图片了（' + imgs.map(function (i) { return i.name; }).join('、') +
        '）。图片只用于本次对话识别，不会自动写入长期记忆，也不会保留原图。\n' + reply;
      finalDyn.path = '图片输入 · 仅本次会话';
    }

    S.appendChat({
      id: U.uid('c'), role: 'assistant', text: visibleTextForStore(reply), runtimeText: reply, ts: new Date().toISOString(),
      meta: buildMeta(finalDyn),
      receipt: finalDyn.receipts && finalDyn.receipts.length ? finalDyn.receipts.join(' ') : '',
      dynamic: finalDyn
    });
    pushShort('assistant', visibleTextForStore(reply).slice(0, 120));
    lastDynamic = finalDyn;
    S.persist();
    audit(actor.id, 'chat_turn', '对话', {
      privacy: finalDyn.privacy.count, security: finalDyn.security.level,
      retrieved: finalDyn.retrieved.length, online: onlineUsed ? 1 : 0
    }, 'path=' + finalDyn.path);
    S.persist();

    turnCount++;
    if (turnCount % 5 === 0) {
      const rep = M.maintenance(st(), actor, policy(), baseISO);
      if (rep.ttlRemoved || rep.dedupMerged || rep.conflictsResolved || rep.evicted) {
        audit(actor.id, 'maintenance', '自动维护', {
          ttl: rep.ttlRemoved, dedup: rep.dedupMerged, evicted: rep.evicted
        }, '每 5 轮自动维护');
        S.persist();
      }
    }

    sending = false;
    $('btn-send').disabled = false;
    renderChat();
    Views.renderMemories(); Views.renderPrivacy();
    renderDynamicSide(finalDyn, S.getShortTerm());
    input.focus();
  }

  function appendStreamingBubble() {
    const box = $('chat-messages');
    const id = 'stream-' + Date.now();
    const row = document.createElement('div');
    row.className = 'msg-row assistant';
    row.id = id;
    row.innerHTML = '<div class="msg-avatar">管</div><div class="bubble"><div class="msg-text">…</div></div>';
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
    streamingEl = { id: id, text: '' };
    return id;
  }
  function updateStreamingBubble(id, delta) {
    if (!streamingEl || streamingEl.id !== id) return;
    streamingEl.text += delta;
    const el = document.querySelector('#' + id + ' .msg-text');
    if (el) el.innerHTML = U.safeMarkdown(streamingEl.text);
    const box = $('chat-messages');
    box.scrollTop = box.scrollHeight;
  }
  function removeStreamingBubble(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
    if (streamingEl && streamingEl.id === id) streamingEl = null;
  }
  function clearStreamingBubbles() {
    if (streamingEl) removeStreamingBubble(streamingEl.id);
  }

  function renderImagePreview() {
    const box = $('image-preview');
    if (!pendingImages.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    box.innerHTML = pendingImages.map(function (img, i) {
      return '<div class="img-item"><img src="' + img.dataUrl + '" alt="' + UI.esc(img.name) + '">' +
        '<button class="img-remove" data-img-remove="' + i + '" title="移除">×</button>' +
        '<span class="img-cap">' + UI.esc(img.name) + '</span></div>';
    }).join('');
  }

  async function onPickImages(ev) {
    const files = ev.target.files;
    if (!files || !files.length) return;
    try {
      const out = await Media.compressImages(files, { maxCount: 4 - pendingImages.length, maxBytes: 8 * 1024 * 1024, maxDim: 1280 });
      if (!out.length) { UI.toast('没有可用的图片（支持 png / jpg / webp / gif）'); return; }
      pendingImages = pendingImages.concat(out);
      renderImagePreview();
      UI.toast('已添加 ' + out.length + ' 张图片，仅作本次识别，不自动写入记忆');
    } catch (e) {
      UI.toast(e && e.message ? e.message : '图片处理失败');
    }
    ev.target.value = '';
  }

  /* ---------- voice ---------- */
  function toggleVoice() {
    const p = policy();
    if (voiceCtl && voiceCtl.isActive()) { voiceCtl.stop(); return; }
    if (voiceCtl) { try { voiceCtl.cancel(); } catch (e) { /* ignore */ } voiceCtl = null; }
    voiceCtl = Media.createVoiceController({
      sensevoiceApiKey: p.sensevoiceApiKey, voiceChannel: p.voiceChannel || 'race',
      onStage: function (stage) { showVoiceStage(stage); },
      onResult: function (r) {
        const input = $('chat-input');
        input.value = (input.value ? input.value + ' ' : '') + r.text;
        input.focus();
        showVoiceStage('识别完成（来源：' + r.via + '）');
        setTimeout(hideVoiceStage, 1500);
      },
      onError: function (msg) { showVoiceStage(msg); UI.toast(msg); setTimeout(hideVoiceStage, 2200); },
      onDone: function () { $('btn-voice').textContent = '🎙'; $('btn-voice').classList.remove('primary'); }
    });
    const r = voiceCtl.start();
    if (r.ok) { $('btn-voice').textContent = '⏹'; $('btn-voice').classList.add('primary'); }
    else UI.toast(r.msg);
  }
  function showVoiceStage(msg) {
    const el = $('voice-stage');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function hideVoiceStage() { $('voice-stage').classList.add('hidden'); }

  /* ---------- core events ---------- */
  function bindCoreEvents() {
    $('btn-logout').addEventListener('click', logout);
    $('nav').addEventListener('click', function (ev) {
      const b = ev.target.closest('.nav-btn');
      if (!b) return;
      const view = b.getAttribute('data-view');
      document.querySelectorAll('.nav-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + view); });
      if (view === 'memories') Views.renderMemories();
      if (view === 'profile') Views.renderProfile();
      if (view === 'privacy') Views.renderPrivacy();
      if (view === 'settings') Views.renderSettings();
    });
    $('btn-send').addEventListener('click', handleSend);
    $('chat-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); handleSend(); }
    });
    $('chat-input').addEventListener('input', function () {
      const el = $('chat-input');
      el.style.height = 'auto';
      el.style.height = Math.min(140, el.scrollHeight) + 'px';
    });
    $('chat-quick').addEventListener('click', function (ev) {
      const chip = ev.target.closest('[data-quick]');
      if (!chip) return;
      $('chat-input').value = chip.getAttribute('data-quick');
      handleSend();
    });
    $('btn-voice').addEventListener('click', toggleVoice);
    $('input-images').addEventListener('change', onPickImages);
    $('image-preview').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-img-remove]');
      if (!btn) return;
      pendingImages.splice(Number(btn.getAttribute('data-img-remove')), 1);
      renderImagePreview();
    });
    $('modal-close').addEventListener('click', UI.closeModal);
    $('modal').addEventListener('click', function (ev) { if (ev.target.id === 'modal') UI.closeModal(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') UI.closeModal(); });
  }

  window.App = {
    st: st, policy: policy, actor: function () { return actor; },
    isTeacher: isTeacher, isGuest: isGuest, audit: audit,
    rerender: rerender, logout: logout, renderOnlinePill: renderOnlinePill,
    renderDynamicSide: renderDynamicSide, renderPrivacy: function () { Views.renderPrivacy(); }
  };

  window.addEventListener('DOMContentLoaded', boot);
})();
