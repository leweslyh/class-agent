(function (root, factory) {
  const deps = typeof require === 'function'
    ? { Preset: require('./preset.js'), Utils: require('./utils.js'), Privacy: require('./privacy.js') }
    : { Preset: root.Preset, Utils: root.Utils, Privacy: root.Privacy };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Store = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const Preset = deps.Preset, Utils = deps.Utils, Privacy = deps.Privacy;
  const STORAGE_KEY = 'class_steward_v1';
  const ITERATIONS = 120000;

  let state = null;
  let currentUser = null;
  const guestSession = { chats: [], dynamic: [], memories: [] };

  function emptyState(now) {
    return {
      version: 1,
      createdAt: now,
      accounts: {},
      profile: Utils.clone({
        base: Preset.PROFILE_BASE, students: Preset.STUDENTS, periods: Preset.PERIODS,
        schedule: Preset.SCHEDULE, routine: Preset.ROUTINE, duty: Preset.DUTY,
        dutyRule: Preset.DUTY_RULE, officers: Preset.OFFICERS, teachers: Preset.TEACHERS,
        rules: Preset.RULES, notices: Preset.NOTICES, activities: Preset.ACTIVITIES,
        culture: Preset.CULTURE
      }),
      memories: [],
      pending: [],
      chats: {},
      shortTerm: {},
      audit: [],
      policy: Utils.clone(Preset.DEFAULT_POLICY)
    };
  }

  function auditHash(entry, prevHash) {
    const payload = [entry.id, entry.ts, entry.actorId, entry.action, entry.category || '',
      entry.counts ? JSON.stringify(entry.counts) : '', entry.detail || '', prevHash || ''].join('|');
    return Utils.sha256Hex(payload);
  }

  function addAudit(actorId, action, category, counts, detail) {
    if (!state) return null;
    const prev = state.audit.length ? state.audit[state.audit.length - 1].hash : 'GENESIS';
    const entry = {
      id: Utils.uid('aud'),
      ts: new Date().toISOString(),
      actorId: actorId || 'system',
      action: action,
      category: category || '',
      counts: counts || {},
      detail: String(detail || '').replace(/[\r\n]/g, ' ').slice(0, 160),
      prevHash: prev
    };
    entry.hash = auditHash(entry, prev);
    state.audit.push(entry);
    if (state.audit.length > 2000) state.audit.shift();
    return entry;
  }

  function verifyAuditChain() {
    if (!state) return false;
    let prev = 'GENESIS';
    for (let i = 0; i < state.audit.length; i++) {
      const e = state.audit[i];
      if (e.prevHash !== prev) return false;
      if (e.hash !== auditHash(e, prev)) return false;
      prev = e.hash;
    }
    return true;
  }

  function persist() {
    if (typeof localStorage === 'undefined' || !state) return false;
    try {
      // Never persist original image payloads (runtimeImages holds dataUrl for the live session only).
      const json = JSON.stringify(state, function (k, v) {
        if (k === 'runtimeImages' || k === 'runtimeText') return undefined;
        return v;
      });
      localStorage.setItem(STORAGE_KEY, json);
      return true;
    } catch (e) { return false; }
  }

  function makeMemory(rec, nowISO) {
    const m = Utils.clone(rec);
    m.id = m.id || Utils.uid('mem');
    m.version = m.version || 1;
    m.revisions = m.revisions || [];
    m.mentions = m.mentions || 1;
    m.recordedAt = m.recordedAt || nowISO;
    m.validFrom = m.validFrom || nowISO;
    m.expiresAt = m.ttlDays ? Utils.isoAddDays(m.validFrom, m.ttlDays) : null;
    m.pinned = !!m.pinned;
    m.source = m.source || '本人告知';
    m.confidence = typeof m.confidence === 'number' ? m.confidence : 1;
    return m;
  }

  function presetAccounts(nowISO) {
    return Preset.PRESET_USERS.filter(function (u) { return u.password; }).map(function (u) {
      return {
        id: u.id, username: u.username, displayName: u.displayName,
        roleLabel: u.roleLabel, detail: u.detail,
        linkedStudentNo: u.linkedStudentNo,
        isPreset: true, isTeacher: u.id === Preset.HEAD_TEACHER_ID,
        salt: null, hash: null, iterations: ITERATIONS, createdAt: nowISO
      };
    });
  }

  async function init(opts) {
    opts = opts || {};
    const nowISO = Utils.todayISO();
    let loaded = false;
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.version === 1 && parsed.accounts && parsed.profile) {
            state = parsed;
            state.policy = Object.assign({}, Utils.clone(Preset.DEFAULT_POLICY), state.policy || {});
            loaded = true;
          }
        }
      } catch (e) { state = null; }
    }
    if (!loaded) {
      state = emptyState(nowISO);
      const accs = presetAccounts(nowISO);
      // Derive PBKDF2-SHA256 (120k iterations), store only salt + hash
      for (let i = 0; i < accs.length; i++) {
        const salt = Utils.randomSalt();
        accs[i].salt = salt;
        accs[i].hash = await Utils.pbkdf2(Preset.DEFAULT_PASSWORD, salt, ITERATIONS);
        state.accounts[accs[i].id] = accs[i];
      }
      state.memories = Preset.PRESET_MEMORIES.map(function (m) { return makeMemory(m, nowISO); });
      addAudit('system', 'init', 'preset', { accounts: accs.length, memories: state.memories.length }, '首次启动载入预设模板');
      persist();
    }
    // Ensure head teacher account exists and hash is valid
    const ht = state.accounts[Preset.HEAD_TEACHER_ID];
    if (ht && !ht.hash) {
      const salt = Utils.randomSalt();
      ht.salt = salt;
      ht.hash = await Utils.pbkdf2(Preset.DEFAULT_PASSWORD, salt, ITERATIONS);
      persist();
    }
    return state;
  }

  function findAccountByUsername(username) {
    if (!state) return null;
    const u = String(username || '').trim().toLowerCase();
    const list = Object.keys(state.accounts).map(function (k) { return state.accounts[k]; });
    for (let i = 0; i < list.length; i++) if (list[i].username.toLowerCase() === u) return list[i];
    return null;
  }

  function findAccountById(id) {
    return state && state.accounts[id] ? state.accounts[id] : null;
  }

  function constEq(a, b) {
    a = String(a || ''); b = String(b || '');
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  }

  async function authenticate(username, password) {
    const acc = findAccountByUsername(username);
    if (!acc) return null;
    const derived = await Utils.pbkdf2(password, acc.salt, acc.iterations || ITERATIONS);
    if (!constEq(derived, acc.hash)) return null;
    return acc;
  }

  async function register(username, password, roleLabel) {
    const uname = String(username || '').trim();
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/.test(uname)) return { ok: false, msg: '用户名需为 2—24 位字母、数字、下划线或汉字' };
    if (!password || String(password).length < 6) return { ok: false, msg: '密码至少需要 6 位' };
    if (findAccountByUsername(uname)) return { ok: false, msg: '这个用户名已经有人用了' };
    const allowed = ['学生', '老师', '其他', '自定义'];
    const label = allowed.indexOf(roleLabel) >= 0 ? roleLabel : '学生';
    const id = Utils.uid('u');
    const salt = Utils.randomSalt();
    const hash = await Utils.pbkdf2(password, salt, ITERATIONS);
    state.accounts[id] = {
      id: id, username: uname, displayName: uname,
      roleLabel: label, detail: label + '（新注册，学生权限）',
      linkedStudentNo: null, isPreset: false, isTeacher: false,
      salt: salt, hash: hash, iterations: ITERATIONS, createdAt: new Date().toISOString()
    };
    addAudit(id, 'register', '用户注册', {}, '身份仅作显示，权限为学生');
    persist();
    return { ok: true, account: state.accounts[id] };
  }

  function setCurrentUser(acc) {
    currentUser = acc ? {
      id: acc.id, username: acc.username, displayName: acc.displayName,
      roleLabel: acc.roleLabel, detail: acc.detail, linkedStudentNo: acc.linkedStudentNo,
      isTeacher: acc.id === Preset.HEAD_TEACHER_ID, isGuest: acc.id === 'u_guest'
    } : null;
    if (currentUser && !currentUser.isGuest) {
      if (!state.chats[currentUser.id]) state.chats[currentUser.id] = [];
      if (!state.shortTerm[currentUser.id]) state.shortTerm[currentUser.id] = [];
    }
    return currentUser;
  }

  function getCurrentUser() { return currentUser; }
  function logout() { currentUser = null; }

  function guestUser() {
    const g = Preset.PRESET_USERS.find(function (u) { return u.id === 'u_guest'; });
    return {
      id: g.id, username: g.username, displayName: g.displayName,
      roleLabel: g.roleLabel, detail: g.detail, linkedStudentNo: null,
      isTeacher: false, isGuest: true
    };
  }

  // Permission is strictly bound to trusted account id, never to self-declared roleLabel.
  function isHeadTeacher(acc) {
    acc = acc || currentUser;
    return !!acc && acc.id === Preset.HEAD_TEACHER_ID;
  }
  function canEditProfile(acc) { return isHeadTeacher(acc); }
  function canApprovePending(acc) { return isHeadTeacher(acc); }
  function canWriteMemory(acc, mem) {
    acc = acc || currentUser;
    if (!acc || acc.isGuest) return false;
    if (mem && mem.scope === 'class') return isHeadTeacher(acc);
    return true;
  }
  function canReadMemory(acc, mem) {
    acc = acc || currentUser;
    if (!acc) return false;
    if (mem.scope === 'class') return true;
    return mem.ownerId === acc.id;
  }
  function visibleMemories(acc) {
    acc = acc || currentUser;
    if (!acc || !state) return [];
    return state.memories.filter(function (m) { return canReadMemory(acc, m); });
  }
  function getState() { return state; }
  function getGuestSession() { return guestSession; }

  function getChats() {
    if (!currentUser) return [];
    if (currentUser.isGuest) return guestSession.chats;
    return state.chats[currentUser.id] || [];
  }
  function appendChat(entry) {
    if (!currentUser) return;
    const clean = Object.assign({}, entry, { ts: entry.ts || new Date().toISOString() });
    if (currentUser.isGuest) {
      guestSession.chats.push(clean);
      if (guestSession.chats.length > 100) guestSession.chats.shift();
    } else {
      if (!state.chats[currentUser.id]) state.chats[currentUser.id] = [];
      state.chats[currentUser.id].push(clean);
      if (state.chats[currentUser.id].length > 300) state.chats[currentUser.id].shift();
      persist();
    }
  }
  function clearChats() {
    if (!currentUser) return;
    if (currentUser.isGuest) guestSession.chats = [];
    else { state.chats[currentUser.id] = []; persist(); }
  }
  function getShortTerm() {
    if (!currentUser) return [];
    if (currentUser.isGuest) return guestSession.dynamic;
    return state.shortTerm[currentUser.id] || [];
  }
  function pushShortTerm(item) {
    if (!currentUser) return;
    const arr = currentUser.isGuest ? guestSession.dynamic : (state.shortTerm[currentUser.id] = state.shortTerm[currentUser.id] || []);
    arr.push(Object.assign({ ts: new Date().toISOString() }, item));
    if (arr.length > 30) arr.shift();
    if (!currentUser.isGuest) persist();
  }
  function clearShortTerm() {
    if (!currentUser) return;
    if (currentUser.isGuest) guestSession.dynamic = [];
    else { state.shortTerm[currentUser.id] = []; persist(); }
  }

  function getPolicy() { return state ? state.policy : Utils.clone(Preset.DEFAULT_POLICY); }
  function setPolicy(patch) {
    if (!state) return;
    Object.assign(state.policy, patch);
    persist();
  }

  // Export excludes credentials (accounts, hashes, salts, API keys) and chat history
  function exportData() {
    if (!state) return '';
    const safe = {
      format: 'class-steward-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: Utils.clone(state.profile),
      memories: state.memories.map(function (m) {
        const c = Utils.clone(m);
        c.content = Privacy.redact(c.content).redacted;
        c.title = Privacy.redact(c.title).redacted;
        return c;
      }),
      pending: Utils.clone(state.pending),
      policy: Object.assign({}, state.policy, { deepseekApiKey: '', sensevoiceApiKey: '' }),
      audit: Utils.clone(state.audit)
    };
    return JSON.stringify(safe, null, 2);
  }

  function importData(jsonText) {
    if (!isHeadTeacher()) return { ok: false, msg: '仅可信班主任账号可导入数据' };
    let data;
    try { data = JSON.parse(jsonText); } catch (e) { return { ok: false, msg: '文件格式不是合法 JSON' }; }
    if (!data || data.format !== 'class-steward-export') return { ok: false, msg: '不是班级小管家导出文件' };
    let added = 0, redacted = 0;
    if (data.profile) {
      Object.keys(data.profile).forEach(function (k) {
        if (state.profile[k] !== undefined) {
          const text = JSON.stringify(data.profile[k]);
          const rep = Privacy.redact(text);
          if (rep.count) redacted += rep.count;
          try { state.profile[k] = JSON.parse(rep.redacted); } catch (e) { /* keep original */ }
        }
      });
    }
    if (Array.isArray(data.memories)) {
      data.memories.forEach(function (m) {
        if (!m || !m.key) return;
        const scan = Privacy.scanWrite(m.content, { redactRosterNames: false });
        if (scan.action === 'reject') return;
        if (scan.action === 'trim') redacted++;
        const rec = makeMemory(Object.assign({}, m, { content: scan.text }), Utils.todayISO());
        const idx = state.memories.findIndex(function (x) { return x.id === rec.id || (x.ownerId === rec.ownerId && x.scope === rec.scope && x.key === rec.key); });
        if (idx >= 0) state.memories[idx] = rec; else state.memories.push(rec);
        added++;
      });
    }
    if (Array.isArray(data.pending)) {
      data.pending.forEach(function (p) {
        if (!p || !p.content) return;
        const scan = Privacy.scanWrite(p.content, { redactRosterNames: false });
        if (scan.action === 'reject') return;
        const rec = Object.assign({}, p, { content: scan.text, id: p.id || Utils.uid('pend') });
        if (!state.pending.some(function (x) { return x.id === rec.id; })) state.pending.push(rec);
      });
    }
    if (data.policy) {
      state.policy = Object.assign({}, state.policy, {
        autoConsolidate: !!data.policy.autoConsolidate,
        halfLifeDays: Utils.clamp(data.policy.halfLifeDays, 30, 180),
        capacityPerUser: Utils.clamp(data.policy.capacityPerUser, 20, 80)
      });
    }
    addAudit(currentUser.id, 'import', '数据导入', { memories: added, redacted: redacted }, '导入不含凭据');
    persist();
    return { ok: true, added: added, redacted: redacted };
  }

  function resetDemoData() {
    if (!isHeadTeacher()) return { ok: false, msg: '仅可信班主任账号可重置演示数据' };
    const nowISO = Utils.todayISO();
    const keepPolicy = Utils.clone(state.policy);
    const keepAccounts = Utils.clone(state.accounts);
    state = emptyState(nowISO);
    state.accounts = keepAccounts;
    state.policy = keepPolicy;
    state.memories = Preset.PRESET_MEMORIES.map(function (m) { return makeMemory(m, nowISO); });
    addAudit(currentUser.id, 'reset', '重置演示数据', { memories: state.memories.length }, '恢复预设模板');
    persist();
    return { ok: true };
  }

  function changePassword(oldPwd, newPwd) {
    if (!currentUser || currentUser.isGuest) return { ok: false, msg: '访客无法修改密码' };
    const acc = state.accounts[currentUser.id];
    if (!acc) return { ok: false, msg: '账号不存在' };
    return authenticate(acc.username, oldPwd).then(function (ok) {
      if (!ok) return { ok: false, msg: '原密码不正确' };
      if (!newPwd || String(newPwd).length < 6) return { ok: false, msg: '新密码至少 6 位' };
      const salt = Utils.randomSalt();
      return Utils.pbkdf2(newPwd, salt, ITERATIONS).then(function (hash) {
        acc.salt = salt; acc.hash = hash; acc.iterations = ITERATIONS;
        addAudit(currentUser.id, 'password_change', '修改密码', {}, '密码已重新派生');
        persist();
        return { ok: true };
      });
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY, ITERATIONS: ITERATIONS,
    init: init, makeMemory: makeMemory, addAudit: addAudit, verifyAuditChain: verifyAuditChain,
    persist: persist, authenticate: authenticate, register: register,
    setCurrentUser: setCurrentUser, getCurrentUser: getCurrentUser, guestUser: guestUser, logout: logout,
    findAccountByUsername: findAccountByUsername, findAccountById: findAccountById,
    isHeadTeacher: isHeadTeacher, canEditProfile: canEditProfile, canApprovePending: canApprovePending,
    canReadMemory: canReadMemory, canWriteMemory: canWriteMemory, visibleMemories: visibleMemories,
    getState: getState, getGuestSession: getGuestSession,
    getChats: getChats, appendChat: appendChat, clearChats: clearChats,
    getShortTerm: getShortTerm, pushShortTerm: pushShortTerm, clearShortTerm: clearShortTerm,
    getPolicy: getPolicy, setPolicy: setPolicy,
    exportData: exportData, importData: importData, resetDemoData: resetDemoData,
    changePassword: changePassword
  };
});
