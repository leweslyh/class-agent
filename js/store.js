/* 本地存储、预设初始化、登录与账号、脱敏审计哈希链 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, P = CS.PRESET;
  const STORAGE_KEY = 'class_steward_state_v1';
  const SESSION_KEY = 'class_steward_session_uid';

  function defaultSettings() {
    return {
      model: P.defaults.model,
      strictTools: P.defaults.strictTools,
      autoOrganize: P.defaults.autoOrganize,
      halfLifeDays: P.defaults.halfLifeDays,
      capacity: P.defaults.capacity
    };
  }

  const Store = CS.Store = {
    state: null,
    STORAGE_KEY: STORAGE_KEY,

    loadRaw: function () {
      try { return JSON.parse(global.localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return null; }
    },
    save: function () {
      if (!this.state) return false;
      try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); return true; }
      catch (e) { return false; }
    },
    getSessionUid: function () {
      try { return global.localStorage.getItem(SESSION_KEY); } catch (e) { return null; }
    },
    setSessionUid: function (uid) {
      try { if (uid) global.localStorage.setItem(SESSION_KEY, uid); else global.localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    },

    /* 首次启动：原样载入预设模板、4 个预设使用者空间（含访客）、12 条示例记忆与说明书 */
    buildInitialState: async function (now) {
      const t = now == null ? Date.now() : now;
      const users = {};
      for (let i = 0; i < P.presetUsers.length; i++) {
        const pu = P.presetUsers[i];
        const rec = {
          id: pu.id, username: pu.username, displayName: pu.displayName, identity: pu.identity,
          note: pu.note, permission: pu.permission, preset: true,
          hasPassword: !!pu.password, createdAt: t
        };
        if (pu.password) {
          const h = await U.hashPassword(pu.password);
          rec.salt = h.salt; rec.hash = h.hash; rec.iterations = h.iterations; rec.algo = h.algo;
        }
        users[pu.id] = rec;
      }
      const memories = P.seedMemories.map(function (m, idx) {
        const created = t - (m.ageDays || 0) * U.DAY + idx * 1000;
        const ownerId = m.scope === 'class' ? 'class' : m.userId;
        return {
          id: 'm_seed_' + U.pad2(idx + 1), ownerId: ownerId, scope: m.scope, slot: m.slot, category: m.category,
          title: m.title, content: m.content, importance: m.importance, ttlDays: m.ttlDays || null,
          pinned: !!m.pinned, fixed: !!m.pinned, source: m.source, status: 'active', version: 1, revisions: [],
          createdAt: created, updatedAt: created, recordedAt: t, validFrom: created, lastAccessedAt: t,
          expiresAt: m.ttlDays ? t + m.ttlDays * U.DAY : null, mentionCount: 1, confidence: 1, seed: true
        };
      });
      return {
        version: 1, createdAt: t, seedAt: t, users: users, profile: CS.DEFAULT_PROFILE(),
        memories: memories, pending: [], summaries: [], audit: [], chats: {}, traces: {},
        settings: defaultSettings(), keyUpdatedAt: 0
      };
    },

    init: async function (opts) {
      const options = opts || {};
      let st = options.fresh ? null : this.loadRaw();
      if (!st || !st.users || !st.memories) {
        st = await this.buildInitialState(options.now);
        this.state = st;
        this.addAudit('system', 'init', 'system', '首次启动：载入预设班级档案、4 个预设使用者空间（含访客）、12 条示例长期记忆与说明书', { visibility: 'system' });
        this.save();
      } else {
        this.state = this.migrate(st);
      }
      return this.state;
    },
    migrate: function (st) {
      const base = defaultSettings();
      st.settings = Object.assign(base, st.settings || {});
      st.pending = st.pending || []; st.summaries = st.summaries || []; st.audit = st.audit || [];
      st.chats = st.chats || {}; st.traces = st.traces || {};
      st.memories.forEach(function (m) { m.revisions = m.revisions || []; m.version = m.version || 1; m.status = m.status || 'active'; });
      return st;
    },

    /* ---------- 账号 ---------- */
    getCurrentUser: function () {
      const uid = this.getSessionUid();
      if (!uid || !this.state || !this.state.users[uid]) return null;
      return this.state.users[uid];
    },
    publicUser: function (u) {
      if (!u) return null;
      return { id: u.id, username: u.username, displayName: u.displayName, identity: u.identity, note: u.note || '', permission: u.permission, preset: !!u.preset, hasPassword: !!u.hasPassword };
    },
    isHeadTeacher: function (user) { return !!user && user.id === P.HEAD_TEACHER_ID && user.permission === 'head_teacher'; },
    isGuest: function (user) { return !!user && user.id === P.GUEST_ID; },

    login: async function (username, password) {
      const name = String(username || '').trim();
      const users = this.state.users;
      const user = Object.values(users).find(function (u) { return u.username === name; });
      if (!user) return { ok: false, error: '用户名或密码不正确。' };
      if (!user.hasPassword) return { ok: false, error: '这个账号不需要密码，请使用访客入口。' };
      const ok = await U.verifyPassword(password || '', user);
      if (!ok) return { ok: false, error: '用户名或密码不正确。' };
      this.setSessionUid(user.id);
      return { ok: true, user: user };
    },
    loginGuest: function () {
      const guest = this.state.users[P.GUEST_ID];
      if (!guest) return { ok: false, error: '访客空间不存在。' };
      this.setSessionUid(P.GUEST_ID);
      return { ok: true, user: guest };
    },
    logout: function () { this.setSessionUid(null); },
    switchUser: async function (targetId, password) {
      const target = this.state.users[targetId];
      if (!target) return { ok: false, error: '目标账号不存在。' };
      if (!target.hasPassword) { this.setSessionUid(target.id); return { ok: true, user: target }; }
      const ok = await U.verifyPassword(password || '', target);
      if (!ok) return { ok: false, error: '目标账号密码不正确，身份未切换。' };
      this.setSessionUid(target.id);
      return { ok: true, user: target };
    },
    register: async function (data) {
      const username = String(data.username || '').trim();
      const displayName = String(data.displayName || '').trim();
      const password = String(data.password || '');
      const identityBase = ['学生', '老师', '其他', '自定义'].indexOf(data.identity) >= 0 ? data.identity : '学生';
      const identity = identityBase === '自定义' ? (String(data.customIdentity || '').trim() || '自定义') : identityBase;
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return { ok: false, error: '用户名需为 3—20 位字母、数字或下划线。' };
      if (Object.values(this.state.users).some(function (u) { return u.username.toLowerCase() === username.toLowerCase(); })) return { ok: false, error: '这个用户名已经被使用，请换一个。' };
      if (!displayName) return { ok: false, error: '请填写显示名称。' };
      if (displayName.length > 16) return { ok: false, error: '显示名称最多 16 个字。' };
      if (password.length < 6) return { ok: false, error: '密码至少需要 6 位。' };
      if (password.length > 64) return { ok: false, error: '密码最多 64 位。' };
      const h = await U.hashPassword(password);
      const id = 'u_' + U.uid('reg').replace(/[^a-z0-9_]/g, '').slice(0, 24);
      const user = {
        id: id, username: username, displayName: displayName, identity: identity, note: identity + '（本地注册）',
        permission: 'student', preset: false, hasPassword: true, salt: h.salt, hash: h.hash, iterations: h.iterations,
        algo: h.algo, createdAt: Date.now()
      };
      this.state.users[id] = user;
      this.addAudit('system', 'register', 'user', '新注册本地账号「' + displayName + '」，身份仅作显示，权限为学生', { visibility: 'class' });
      this.save();
      this.setSessionUid(id);
      return { ok: true, user: user };
    },
    changePassword: async function (userId, oldPassword, newPassword) {
      const u = this.state.users[userId];
      if (!u || !u.hasPassword) return { ok: false, error: '当前空间不支持修改密码。' };
      const ok = await U.verifyPassword(oldPassword || '', u);
      if (!ok) return { ok: false, error: '原密码不正确。' };
      if (String(newPassword || '').length < 6) return { ok: false, error: '新密码至少需要 6 位。' };
      const h = await U.hashPassword(newPassword);
      u.salt = h.salt; u.hash = h.hash; u.iterations = h.iterations; u.algo = h.algo;
      this.addAudit(userId, 'change_password', 'user', '修改了登录密码（凭据已重新派生，不记录密码内容）', { visibility: 'private', ownerId: userId });
      this.save();
      return { ok: true };
    },

    /* ---------- 脱敏审计哈希链 ---------- */
    _auditHash: function (e) {
      return U.sha256([e.prevHash, e.ts, e.actorId || '', e.action, e.targetType || '', e.targetId || '', e.summary || '', e.ownerId || '', e.visibility || ''].join('|'));
    },
    addAudit: function (actorId, action, targetType, summary, opts) {
      const o = opts || {};
      const audit = this.state.audit;
      const prevHash = audit.length ? audit[audit.length - 1].hash : 'GENESIS';
      const actor = this.state.users[actorId];
      const entry = {
        id: U.uid('a'), ts: Date.now(), actorId: actorId || 'system',
        actorName: actor ? actor.displayName : '系统',
        action: action, targetType: targetType || 'system', targetId: o.targetId || '',
        summary: String(summary || ''), ownerId: o.ownerId || null, visibility: o.visibility || 'class',
        prevHash: prevHash, hash: ''
      };
      entry.hash = this._auditHash(entry);
      audit.push(entry);
      return entry;
    },
    rebuildAuditChain: function () {
      let prev = 'GENESIS';
      this.state.audit.forEach(function (e) { e.prevHash = prev; e.hash = Store._auditHash(e); prev = e.hash; });
    },
    purgeAudit: function (predicate) {
      const before = this.state.audit.length;
      this.state.audit = this.state.audit.filter(function (e) { return !predicate(e); });
      if (this.state.audit.length !== before) { this.rebuildAuditChain(); return before - this.state.audit.length; }
      return 0;
    },
    verifyAuditChain: function () {
      const audit = this.state.audit; let prev = 'GENESIS';
      for (let i = 0; i < audit.length; i++) {
        const e = audit[i];
        if (e.prevHash !== prev) return { ok: false, index: i, reason: '第 ' + (i + 1) + ' 条记录的前序哈希不匹配' };
        if (e.hash !== this._auditHash(e)) return { ok: false, index: i, reason: '第 ' + (i + 1) + ' 条记录内容被改动' };
        prev = e.hash;
      }
      return { ok: true, count: audit.length };
    },
    visibleAudit: function (user) {
      if (!user) return [];
      return this.state.audit.filter(function (e) {
        return e.visibility !== 'private' || e.ownerId === user.id;
      });
    },

    /* ---------- 设置 ---------- */
    getSettings: function () { return this.state.settings; },
    hasDeepSeekKey: function () { return !!(this.state.settings.deepseekKey && String(this.state.settings.deepseekKey).trim()); },
    isOnline: function () { return this.hasDeepSeekKey(); },
    endpoint: function () {
      const s = this.state.settings;
      return s.strictTools ? P.defaults.apiBaseStrict : P.defaults.apiBase;
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Store;
})(typeof window !== 'undefined' ? window : globalThis);
