/* 班级小管家 · 启动与流程协调 */
(function (root) {
  'use strict';
  var store = root.ClassStore, engine = root.ClassEngine, ui = root.ClassUI, privacy = root.ClassPrivacy;
  function $(id) { return document.getElementById(id); }

  var currentUser = null;

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 3200);
  }

  function showLogin(err) {
    currentUser = null;
    $('main-view').hidden = true;
    $('login-view').hidden = false;
    $('login-pass').value = '';
    var e = $('login-error');
    e.textContent = err || '';
    e.hidden = !err;
  }

  function enterMain(user) {
    currentUser = user;
    store.setSessionUser(user);
    $('login-view').hidden = true;
    $('main-view').hidden = false;
    ui.updateHeader();
    ui.renderAll();
  }

  function sendMessage(text, images) {
    if (!currentUser) return;
    var conv = store.getConversation(currentUser.id);
    conv.messages.push({ role: 'user', text: text, images: images || [], ts: store.now(), _temp: true });
    ui.renderChatMessages();
    $('dynamic-content').innerHTML = '<p class="muted">正在处理：隐私检测 → 安全核验 → 双路径判定 → 记忆检索…</p>';

    engine.handle(currentUser, text, {}).then(function (res) {
      conv.messages = conv.messages.filter(function (m) { return !m._temp; });
      ui.renderChatMessages();
      ui.renderDynamic(res);
    }).catch(function (err) {
      conv.messages = conv.messages.filter(function (m) { return !m._temp; });
      ui.renderChatMessages();
      toast('处理出错：' + (err.message || '未知错误'));
    });
  }

  function bindLogin() {
    $('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var u = $('login-user').value.trim(), p = $('login-pass').value;
      store.authenticate(u, p).then(function (r) {
        if (!r.ok) { showLogin(r.error); return; }
        enterMain(r.user);
      });
    });
    $('btn-register').addEventListener('click', function () {
      $('register-error').hidden = true;
      $('register-modal').hidden = false;
    });
    $('reg-cancel').addEventListener('click', function () { $('register-modal').hidden = true; });
    $('register-form').addEventListener('submit', function (e) {
      e.preventDefault();
      store.register($('reg-user').value.trim(), $('reg-pass').value, $('reg-role').value).then(function (r) {
        if (!r.ok) { $('register-error').textContent = r.error; $('register-error').hidden = false; return; }
        $('register-modal').hidden = true;
        $('reg-pass').value = '';
        enterMain(r.user);
      });
    });
    $('btn-guest').addEventListener('click', function () {
      enterMain(store.guestUser());
    });
    $('btn-switch').addEventListener('click', function () {
      $('switch-error').hidden = true;
      $('switch-user').value = '';
      $('switch-pass').value = '';
      $('switch-modal').hidden = false;
    });
    $('switch-cancel').addEventListener('click', function () { $('switch-modal').hidden = true; });
    $('switch-form').addEventListener('submit', function (e) {
      e.preventDefault();
      store.authenticate($('switch-user').value.trim(), $('switch-pass').value).then(function (r) {
        if (!r.ok) { $('switch-error').textContent = r.error; $('switch-error').hidden = false; return; }
        $('switch-modal').hidden = true;
        $('switch-pass').value = '';
        enterMain(r.user);
        toast('已切换到 ' + r.user.name);
      });
    });
    $('btn-logout').addEventListener('click', function () {
      store.clearSession();
      showLogin('');
    });
  }

  function boot() {
    store.init().then(function () {
      ui.bind({
        get currentUser() { return currentUser; },
        sendMessage: sendMessage,
        toast: toast,
        refresh: function () { ui.renderAll(); }
      });
      bindLogin();
      var saved = store.getSavedSession();
      var user = saved && store.findUser(saved.id);
      if (user) enterMain(store.publicUser(user));
      else showLogin('');
    }).catch(function (e) {
      showLogin('初始化失败：' + (e.message || '浏览器不支持 localStorage'));
    });
  }

  /* 供自动化测试访问的只读句柄 */
  root.ClassButlerApp = {
    get currentUser() { return currentUser; },
    sendMessage: sendMessage,
    toast: toast
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
