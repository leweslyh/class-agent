/* =========================================================================
 * auth.js —— 本地登录、PBKDF2-SHA256(120000)、用户隔离、数据导入导出
 * 凭据只存盐与哈希；导出/导入不含凭据；不凭用户自声明 role 判定权限
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Utils = CB.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  const Preset = CB.Preset || (typeof require === 'function' ? require('./preset.js') : null);
  const Memory = CB.Memory || (typeof require === 'function' ? require('./memory.js') : null);

  const ITERATIONS = 120000;
  const SESSION_KEY = 'class_butler_session_v1';

  function makeCredential(password) {
    const salt = Utils.randomHex(16);
    return Utils.pbkdf2Sha256(password, salt, ITERATIONS).then(function (hash) {
      return { salt: salt, hash: hash, iterations: ITERATIONS };
    });
  }
  async function verifyCredential(password, cred) {
    if (!cred || !cred.salt || !cred.hash) return false;
    const h = await Utils.pbkdf2Sha256(password, cred.salt, cred.iterations || ITERATIONS);
    return h === cred.hash;
  }

  async function createFreshState() {
    const st = {
      schemaVersion: 1,
      createdAt: Utils.nowIso(),
      seeded: false,
      credentials: {},
      users: {},
      profileEdits: {},
      memories: [],
      pending: [],
      consolidations: {},
      sessions: {},
      shortTerm: {},
      audit: [],
      settings: Utils.clone(Preset.DEFAULT_SETTINGS)
    };
    for (const u of Preset.PRESET_USERS) {
      st.credentials[u.id] = await makeCredential(u.initialPassword);
      st.users[u.id] = { id: u.id, displayName: u.displayName, identity: u.identity, detail: u.detail, role: u.role, createdAt: st.createdAt };
    }
    st.users[Preset.GUEST_USER.id] = Object.assign({}, Preset.GUEST_USER, { createdAt: st.createdAt });
    Memory.ensureState(st);
    Memory.audit(st, { actorId: 'system', action: '初始化', targetType: 'system', category: '预设模板载入', count: Preset.PRESET_MEMORIES.length, detail: '班级档案、4 个预设使用者空间、12 条示例记忆与说明书三句话已按模板原样载入' });
    return st;
  }

  async function initState() {
    let st = Utils.Store.read();
    if (!st || st.schemaVersion !== 1 || !st.credentials) {
      st = await createFreshState();
      Utils.Store.write(st);
    } else {
      st.settings = Object.assign({}, Utils.clone(Preset.DEFAULT_SETTINGS), st.settings || {});
      Memory.ensureState(st);
    }
    return st;
  }

  function findUser(state, identifier) {
    const key = String(identifier || '').trim().toLowerCase();
    if (!key) return null;
    const ids = Object.keys(state.users || {});
    let id = ids.find(function (uid) { return uid.toLowerCase() === key; });
    if (!id) id = ids.find(function (uid) {
      const u = state.users[uid];
      return u.displayName && u.displayName.toLowerCase() === key;
    });
    if (!id) return null;
    return Object.assign({}, state.users[id]);
  }

  async function login(state, identifier, password) {
    const user = findUser(state, identifier);
    if (!user || user.role === 'guest') return { ok: false, message: '账号或密码不对，请重新输入。' };
    const ok = await verifyCredential(password, state.credentials[user.id]);
    if (!ok) return { ok: false, message: '账号或密码不对，请重新输入。' };
    saveSession(user.id);
    return { ok: true, user: user };
  }

  async function register(state, username, password, identity) {
    const name = String(username || '').trim();
    if (name.length < 2 || name.length > 20) return { ok: false, message: '用户名长度请控制在 2—20 个字符。' };
    if (String(password || '').length < 6) return { ok: false, message: '密码至少 6 位。' };
    if (findUser(state, name)) return { ok: false, message: '这个用户名已经有人用了，换一个吧。' };
    if (name === '访客' || name.toLowerCase() === 'u_guest') return { ok: false, message: '该用户名不可用。' };
    if (/^u_/.test(name)) return { ok: false, message: '用户名不能以 u_ 开头。' };
    const id = Utils.uid('u');
    state.credentials[id] = await makeCredential(password);
    state.users[id] = {
      id: id, displayName: name, identity: identity || '学生', detail: '新注册用户',
      role: 'student', createdAt: Utils.nowIso()
    };
    Memory.audit(state, { actorId: id, action: '注册', targetType: 'user', targetId: id, category: identity || '学生', detail: '新注册用户一律学生权限' });
    Utils.Store.write(state);
    saveSession(id);
    return { ok: true, user: Object.assign({}, state.users[id]) };
  }

  function guestLogin(state) {
    saveSession(Preset.GUEST_USER.id);
    return Object.assign({}, state.users[Preset.GUEST_USER.id] || Preset.GUEST_USER);
  }

  function saveSession(userId) {
    try { if (root.sessionStorage) root.sessionStorage.setItem(SESSION_KEY, userId); } catch (e) {}
  }
  function loadSession(state) {
    let id = null;
    try { if (root.sessionStorage) id = root.sessionStorage.getItem(SESSION_KEY); } catch (e) {}
    if (!id) return null;
    const u = state.users && state.users[id];
    if (!u) return null;
    if (u.role === 'guest') return Object.assign({}, u);
    return null; // 非访客刷新后仍需重新登录，保障本地登录保护
  }
  function logout() {
    try { if (root.sessionStorage) root.sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function exportData(state) {
    const copy = Utils.clone(state);
    delete copy.credentials; // 不含凭据
    if (copy.settings) { delete copy.settings.apiKey; delete copy.settings.siliconFlowKey; }
    return JSON.stringify({ exportedAt: Utils.nowIso(), app: '班级小管家', data: copy }, null, 2);
  }
  function importData(state, jsonText) {
    let parsed;
    try { parsed = JSON.parse(jsonText); } catch (e) { return { ok: false, message: '文件格式不是有效的 JSON。' }; }
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || !Array.isArray(data.memories) || !data.settings) return { ok: false, message: '不是本应用导出的有效数据文件。' };
    // 导入不含凭据：保留当前设备的凭据，不覆盖账号密码
    const credentials = state.credentials;
    const users = Object.assign({}, data.users || {}, state.users || {});
    state.memories = data.memories;
    state.pending = data.pending || [];
    state.consolidations = data.consolidations || {};
    state.sessions = data.sessions || {};
    state.shortTerm = data.shortTerm || {};
    state.audit = data.audit || [];
    state.profileEdits = data.profileEdits || {};
    state.createdAt = data.createdAt || state.createdAt;
    state.seeded = true;
    state.settings = Object.assign({}, Utils.clone(Preset.DEFAULT_SETTINGS), data.settings);
    delete state.settings.apiKey;
    delete state.settings.siliconFlowKey;
    state.credentials = credentials;
    state.users = users;
    Memory.audit(state, { actorId: 'system', action: '导入', targetType: 'system', category: '数据导入', count: state.memories.length, detail: '导入不含凭据，API Key 不进入导出文件' });
    Utils.Store.write(state);
    return { ok: true, message: '数据导入完成（凭据与 API Key 未被覆盖）。' };
  }

  CB.Auth = {
    ITERATIONS, makeCredential, verifyCredential, createFreshState, initState,
    findUser, login, register, guestLogin, saveSession, loadSession, logout,
    exportData, importData
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Auth;
})(typeof window !== 'undefined' ? window : globalThis);
