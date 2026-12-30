/* 启动引导：初始化存储、绑定各模块事件、恢复登录态 */
(function (global) {
  'use strict';
  const CS = global.CS, Store = CS.Store, App = CS.App;
  const $ = App.$;
  function bindShell() {
    /* 主导航 */
    App.$$('.nav-btn').forEach(function (b) {
      b.addEventListener('click', function () { App.switchView(b.getAttribute('data-view')); });
    });
    /* 弹窗与抽屉关闭（委托，兼容动态插入的按钮） */
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-modal-close]')) App.closeModal();
      if (e.target.closest('[data-audit-close]')) $('#audit-drawer').classList.add('hidden');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('#modal-root').classList.contains('hidden')) App.closeModal();
        if (!$('#audit-drawer').classList.contains('hidden')) $('#audit-drawer').classList.add('hidden');
      }
    });
  }
  async function boot() {
    try {
      await Store.init();
    } catch (e) {
      const root = document.body;
      if (root) {
        const d = document.createElement('div'); d.className = 'noscript';
        d.textContent = '初始化本地存储失败：' + String(e && e.message || e); root.appendChild(d);
      }
      return;
    }
    bindShell();
    App.bindAuth();
    App.bindChat();
    App.bindMemory();
    App.bindClass();
    App.bindSecurity();
    App.bindSettings();
    /* 恢复登录态（支持 localStorage 中已有会话） */
    const user = Store.getCurrentUser();
    if (user) App.showApp(); else App.showLogin();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
