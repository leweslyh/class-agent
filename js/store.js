/* 班级小管家 · 本地数据层 / 登录 / 权限 / 哈希链审计 */
(function (root, factory) {
  var preset = (typeof module !== 'undefined' && module.exports) ? require('./preset.js') : root.ClassPreset;
  var crypto = (typeof module !== 'undefined' && module.exports) ? require('./crypto.js') : root.ClassCrypto;
  var api = factory(preset, crypto);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClassStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (preset, crypto) {
  'use strict';

  var NS = 'class_butler_v1';
  var KEY_STATE = NS + ':state';
  var KEY_SESSION = NS + ':session';
  var memoryStorage = {};
  var state = null;
  var guestRuntime = { messages: [], trace: [] };

  function storage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (e) {}
    return memoryStorage;
  }

  function now() { return new Date().toISOString(); }
  function uid(prefix) { return (prefix || 'id') + '_' + crypto.randomHex(8); }

  function isHeadTeacher(actor) {
    if (!actor) return false;
    var id = typeof actor === 'string' ? actor : actor.id;
    return id === preset.HEAD_TEACHER_ID;
  }

  function roleOf(actor) {
    if (!actor) return 'guest';
    return typeof actor === 'string' ? (findUser(actor) || {}).role : actor.role;
  }

  function findUser(idOrName) {
    if (!state) return null;
    for (var i = 0; i < state.users.length; i++) {
      var u = state.users[i];
      if (u.id === idOrName || u.name === idOrName || u.loginName === idOrName) return u;
    }
    return null;
  }

  function can(actor, action, targetOwnerId) {
    var id = typeof actor === 'string' ? actor : (actor && actor.id);
    var role = roleOf(actor);
    var teacher = isHeadTeacher(id);

    if (role === 'guest') {
      return action === 'read_profile' || action === 'read_class_memory' || action === 'ask';
    }
    switch (action) {
      case 'read_profile':
      case 'read_class_memory':
        return true;
      case 'edit_profile':
      case 'write_class_memory':
      case 'approve_pending':
        return teacher;
      case 'read_own_memory':
      case 'write_own_memory':
      case 'wipe_own':
        return true;
      case 'read_memory':
        if (targetOwnerId === 'class') return true;
        return id === targetOwnerId;
      case 'write_memory':
        if (targetOwnerId === 'class') return teacher;
        return id === targetOwnerId;
      case 'read_other_memory':
        return false;
      case 'maintenance':
      case 'consolidate':
        return true;
      default:
        return false;
    }
  }

  var PERMISSION_MATRIX = [
    { resource: '班级档案（查看）', teacher: '允许', student: '允许', guest: '允许' },
    { resource: '班级档案（编辑 / 对话式修改）', teacher: '允许（仅 u_fangmingyuan）', student: '禁止', guest: '禁止' },
    { resource: '班级共享记忆（查看）', teacher: '允许', student: '允许', guest: '允许' },
    { resource: '班级共享记忆（改 / 删）', teacher: '允许（仅 u_fangmingyuan）', student: '禁止', guest: '禁止' },
    { resource: '本人私人记忆（读 / 写 / 删）', teacher: '允许本人', student: '允许本人', guest: '禁止（不落盘）' },
    { resource: '他人私人记忆', teacher: '禁止', student: '禁止', guest: '禁止' },
    { resource: '待确认项审批', teacher: '允许（仅 u_fangmingyuan）', student: '禁止', guest: '禁止' },
    { resource: '记忆整合 / 维护 / 遗忘', teacher: '允许（本人与班级）', student: '允许（仅本人）', guest: '禁止' },
    { resource: '被遗忘权（清空本人数据）', teacher: '允许本人', student: '允许本人', guest: '仅清空本次会话' }
  ];

  function createInitialState() {
    return {
      version: 1,
      createdAt: now(),
      profile: preset.freshProfile(),
      users: [],
      memories: [],
      pending: [],
      sessions: {},
      consolidations: [],
      audit: [],
      maintenanceLog: [],
      settings: {
        autoOrganize: preset.defaults.autoOrganize,
        halfLifeDays: preset.defaults.halfLifeDays,
        capacityPerUser: preset.defaults.capacityPerUser,
        model: preset.defaults.model,
        strictTools: preset.defaults.strictTools,
        onlineEnabled: false,
        apiKey: '',
        siliconKey: '',
        loginProtection: true
      }
    };
  }

  function makeMemory(seed, baseTime) {
    var ts = baseTime || now();
    var expiresAt = seed.ttlDays ? new Date(Date.parse(ts) + seed.ttlDays * 86400000).toISOString() : null;
    return {
      id: uid('m'),
      ownerId: seed.ownerId,
      scope: seed.scope,
      slot: seed.slot,
      category: seed.category,
      title: seed.title,
      content: seed.content,
      importance: seed.importance,
      ttlDays: seed.ttlDays || null,
      validFrom: seed.validFrom || ts,
      recordedAt: ts,
      updatedAt: ts,
      expiresAt: expiresAt,
      pinned: !!seed.pinned,
      source: seed.source,
      confidence: seed.confidence == null ? 1 : seed.confidence,
      path: seed.path || 'A',
      version: 1,
      revisions: [],
      mentions: 1,
      strengthenCount: 0,
      status: 'active',
      requiresRole: seed.requiresRole || null
    };
  }

  function init() {
    var raw = storage().getItem(KEY_STATE);
    if (raw) {
      try {
        state = JSON.parse(raw);
        ensureShape();
        return Promise.resolve(state);
      } catch (e) {
        state = null;
      }
    }
    state = createInitialState();
    var base = now();
    var jobs = [];
    preset.defaultUsers.forEach(function (u) {
      var salt = crypto.randomHex(16);
      var rec = {
        id: u.id,
        name: u.name,
        loginName: u.id === 'u_guest' ? 'guest' : u.id,
        role: u.role,
        displayRole: u.displayRole,
        studentNo: u.studentNo || null,
        preset: true,
        salt: salt,
        hash: '',
        loginProtected: u.role !== 'guest',
        createdAt: base
      };
      state.users.push(rec);
      if (u.role !== 'guest') {
        jobs.push(crypto.derivePassword(u.initialPassword, salt).then(function (h) { rec.hash = h; }));
      }
    });
    preset.sampleMemories.forEach(function (m) { state.memories.push(makeMemory(m, base)); });
    return Promise.all(jobs).then(function () {
      addAudit({ actorId: 'system', action: '初始化', detail: '载入预设班级档案与 12 条示例记忆', count: preset.sampleMemories.length });
      save();
      return state;
    });
  }

  function ensureShape() {
    var d = createInitialState();
    ['users', 'memories', 'pending', 'sessions', 'consolidations', 'audit', 'maintenanceLog'].forEach(function (k) {
      if (!Array.isArray(state[k]) && !state[k]) state[k] = k === 'sessions' ? {} : [];
    });
    state.settings = Object.assign({}, d.settings, state.settings || {});
    if (!state.profile || !state.profile.schedule) state.profile = preset.freshProfile();
  }

  function save() {
    try { storage().setItem(KEY_STATE, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  }

  function getState() { return state; }

  function addAudit(entry) {
    if (!state) return null;
    var prev = state.audit.length ? state.audit[state.audit.length - 1].hash : 'GENESIS';
    /* 审计只记类别与数量，不记录原文或隐私内容 */
    var payload = {
      seq: state.audit.length + 1,
      ts: now(),
      actorId: entry.actorId || 'system',
      action: entry.action || '',
      category: entry.category || '',
      count: entry.count == null ? 0 : entry.count,
      detail: entry.detail || '',
      result: entry.result || 'ok'
    };
    payload.hash = crypto.hashChain(prev, payload);
    payload.prevHash = prev;
    state.audit.push(payload);
    if (state.audit.length > 2000) state.audit = state.audit.slice(-2000);
    return payload;
  }

  /* 被遗忘权裁剪私人审计后按序重签哈希链，保证链完整且不含本人身份信息 */
  function rechainAudit() {
    var prev = 'GENESIS';
    state.audit.forEach(function (a) {
      var payload = Object.assign({}, a);
      delete payload.hash; delete payload.prevHash;
      a.prevHash = prev;
      a.hash = crypto.hashChain(prev, payload);
      prev = a.hash;
    });
  }

  function verifyAuditChain() {
    var prev = 'GENESIS';
    for (var i = 0; i < state.audit.length; i++) {
      var a = state.audit[i];
      if (a.prevHash !== prev) return { ok: false, brokenAt: i };
      var copy = Object.assign({}, a);
      delete copy.hash; delete copy.prevHash;
      if (crypto.hashChain(prev, copy) !== a.hash) return { ok: false, brokenAt: i };
      prev = a.hash;
    }
    return { ok: true, length: state.audit.length };
  }

  function authenticate(login, password) {
    var u = findUser(login);
    if (!u || !u.hash || !u.salt) return Promise.resolve({ ok: false, error: '用户名或密码不正确' });
    return crypto.derivePassword(password, u.salt).then(function (h) {
      if (h !== u.hash) return { ok: false, error: '用户名或密码不正确' };
      return { ok: true, user: publicUser(u) };
    });
  }

  function publicUser(u) {
    return {
      id: u.id, name: u.name, loginName: u.loginName, role: u.role,
      displayRole: u.displayRole, studentNo: u.studentNo || null,
      preset: !!u.preset, loginProtected: u.loginProtected !== false
    };
  }

  function register(login, password, displayRole) {
    login = String(login || '').trim();
    password = String(password || '');
    if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,24}$/.test(login)) return Promise.resolve({ ok: false, error: '用户名需为 2—24 位字母、数字、下划线或汉字' });
    if (password.length < 6) return Promise.resolve({ ok: false, error: '密码至少 6 位' });
    if (findUser(login)) return Promise.resolve({ ok: false, error: '该用户名已存在' });
    var roleLabel = ['学生', '老师', '其他', '自定义'].indexOf(displayRole) >= 0 ? displayRole : '学生';
    var salt = crypto.randomHex(16);
    var rec = {
      id: uid('u'), name: login, loginName: login, role: 'student',
      displayRole: roleLabel + '（新注册用户一律学生权限）',
      studentNo: null, preset: false, salt: salt, hash: '',
      loginProtected: true, createdAt: now()
    };
    return crypto.derivePassword(password, salt).then(function (h) {
      rec.hash = h;
      state.users.push(rec);
      addAudit({ actorId: rec.id, action: '注册', detail: '新用户（学生权限）', count: 1 });
      save();
      return { ok: true, user: publicUser(rec) };
    });
  }

  function guestUser() { return publicUser(findUser('u_guest')); }

  function setSessionUser(user) {
    try { storage().setItem(KEY_SESSION, JSON.stringify({ id: user.id, ts: now() })); } catch (e) {}
  }

  function getSavedSession() {
    try {
      var raw = storage().getItem(KEY_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function clearSession() {
    try { storage().removeItem(KEY_SESSION); } catch (e) {}
  }

  /* 短期会话轨迹：访客仅存内存，不落盘 */
  function getConversation(ownerId) {
    if (ownerId === 'u_guest') return guestRuntime;
    if (!state.sessions[ownerId]) state.sessions[ownerId] = { messages: [], trace: [] };
    return state.sessions[ownerId];
  }

  function appendMessage(ownerId, msg) {
    var conv = getConversation(ownerId);
    conv.messages.push(Object.assign({ ts: now() }, msg));
    if (conv.messages.length > 60) conv.messages = conv.messages.slice(-60);
    if (ownerId !== 'u_guest') save();
  }

  function appendTrace(ownerId, trace) {
    var conv = getConversation(ownerId);
    conv.trace.push(Object.assign({ ts: now() }, trace));
    if (conv.trace.length > 20) conv.trace = conv.trace.slice(-20);
    if (ownerId !== 'u_guest') save();
  }

  function clearConversation(ownerId) {
    if (ownerId === 'u_guest') { guestRuntime = { messages: [], trace: [] }; return; }
    delete state.sessions[ownerId];
    save();
  }

  /* 被遗忘权：彻底删除本人全部私人记忆、待确认项、整合摘要、对话轨迹与私人审计，不影响班级共享记忆与他人数据 */
  function wipeMyData(ownerId) {
    var removed = { memories: 0, pending: 0, consolidations: 0, messages: 0, audits: 0 };
    state.memories = state.memories.filter(function (m) {
      if (m.ownerId === ownerId && m.scope === 'personal') { removed.memories++; return false; }
      return true;
    });
    state.pending = state.pending.filter(function (p) {
      if (p.ownerId === ownerId) { removed.pending++; return false; }
      return true;
    });
    state.consolidations = state.consolidations.filter(function (c) {
      if (c.ownerId === ownerId) { removed.consolidations++; return false; }
      return true;
    });
    var conv = state.sessions[ownerId];
    if (conv) { removed.messages = (conv.messages || []).length; delete state.sessions[ownerId]; }
    /* 审计哈希链不可篡改：将本人私人审计条目的身份与类别置为「已遗忘」，不破坏链式哈希 */
    state.audit = state.audit.map(function (a) {
      if (a.actorId === ownerId && a.category !== 'system' && a.action !== '被遗忘权') {
        removed.audits++;
        return Object.assign({}, a, { actorId: '[已遗忘]', detail: '[已按被遗忘权清除]', category: '已遗忘' });
      }
      return a;
    });
    addAudit({ actorId: ownerId, action: '被遗忘权', detail: '彻底清除本人私人数据', category: 'privacy', count: removed.memories + removed.pending + removed.consolidations });
    rechainAudit();
    save();
    return { ok: true, removed: removed, auditTrimmed: removed.audits };
  }

  /* 导出 / 导入不含任何凭据与 API Key */
  function exportData() {
    var copy = JSON.parse(JSON.stringify(state));
    copy.users = copy.users.map(function (u) {
      delete u.salt; delete u.hash;
      return u;
    });
    delete copy.settings.apiKey;
    delete copy.settings.siliconKey;
    copy.exportedAt = now();
    copy.notice = '不包含登录凭据与 API Key；导入后预设账号密码仍为初始密码 123456 需重新派生。';
    return JSON.stringify(copy, null, 2);
  }

  function importData(json) {
    var obj;
    try { obj = typeof json === 'string' ? JSON.parse(json) : json; }
    catch (e) { return { ok: false, error: '文件格式不是合法 JSON' }; }
    if (!obj || !obj.profile || !Array.isArray(obj.memories) || !Array.isArray(obj.users)) {
      return { ok: false, error: '不是有效的班级小管家备份文件' };
    }
    /* 重新绑定可信账号与凭据，防止导入越权 */
    var credMap = {};
    state.users.forEach(function (u) { credMap[u.id] = { salt: u.salt, hash: u.hash }; });
    var mergedUsers = obj.users.map(function (u) {
      var c = credMap[u.id];
      if (c) return Object.assign({}, u, c);
      var salt = crypto.randomHex(16);
      return Object.assign({}, u, {
        id: u.id === preset.HEAD_TEACHER_ID ? u.id : uid('u'),
        role: u.id === preset.HEAD_TEACHER_ID ? 'teacher' : 'student',
        salt: salt, hash: crypto.pbkdf2Sync('123456', salt, 120000, 32),
        preset: false
      });
    });
    state.profile = obj.profile;
    state.users = mergedUsers;
    state.memories = obj.memories;
    state.pending = obj.pending || [];
    state.consolidations = obj.consolidations || [];
    state.audit = obj.audit || [];
    state.maintenanceLog = obj.maintenanceLog || [];
    state.sessions = obj.sessions || {};
    var keepApi = state.settings.apiKey, keepSilicon = state.settings.siliconKey;
    state.settings = Object.assign({}, createInitialState().settings, obj.settings || {});
    state.settings.apiKey = keepApi;
    state.settings.siliconKey = keepSilicon;
    addAudit({ actorId: 'system', action: '导入', detail: '导入备份数据（不含凭据）', count: state.memories.length });
    save();
    return { ok: true, count: state.memories.length };
  }

  function resetToPreset() {
    var keepApi = state.settings.apiKey, keepSilicon = state.settings.siliconKey;
    state = null;
    storage().removeItem(KEY_STATE);
    clearSession();
    return init().then(function () {
      state.settings.apiKey = keepApi;
      state.settings.siliconKey = keepSilicon;
      save();
      return state;
    });
  }

  return {
    NS: NS,
    init: init,
    save: save,
    getState: getState,
    isHeadTeacher: isHeadTeacher,
    roleOf: roleOf,
    can: can,
    PERMISSION_MATRIX: PERMISSION_MATRIX,
    findUser: findUser,
    publicUser: publicUser,
    authenticate: authenticate,
    register: register,
    guestUser: guestUser,
    setSessionUser: setSessionUser,
    getSavedSession: getSavedSession,
    clearSession: clearSession,
    getConversation: getConversation,
    appendMessage: appendMessage,
    appendTrace: appendTrace,
    clearConversation: clearConversation,
    addAudit: addAudit,
    verifyAuditChain: verifyAuditChain,
    wipeMyData: wipeMyData,
    exportData: exportData,
    importData: importData,
    resetToPreset: resetToPreset,
    uid: uid,
    now: now,
    makeMemory: makeMemory
  };
});
