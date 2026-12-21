/* ============================================================
 * store.js — 浏览器本地持久化（localStorage）
 * 应用状态与 API Key 分开存放；导出数据永不包含密钥。
 * 导入时逐条过隐私与安全闸门，防止把 PII 或投毒内容带回来。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./config.js"), require("./util.js"), require("./privacy.js"), require("./security.js"), require("./seed.js"), require("./archive.js"), require("./memory.js"));
  } else {
    root.CK = root.CK || {};
    root.CK.Store = factory(root.CK.Config, root.CK.Util, root.CK.Privacy, root.CK.Security, root.CK.Seed, root.CK.Archive, root.CK.Memory);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Config, Util, Privacy, Security, Seed, Archive, Memory) {
  "use strict";

  var STATE_KEY = "class_keeper_state_v1";
  var KEY_KEY = "class_keeper_api_v1";

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object") return null;
    if (!Array.isArray(raw.users) || !raw.classInfo || !Array.isArray(raw.memories)) return null;
    var now = Date.now();
    var state = Util.clone(raw);
    state.schema = 1;
    if (!state.users.some(function (u) { return u.id === state.currentUserId; })) state.currentUserId = state.users[0].id;
    state.classInfo = Object.assign({}, Util.clone(Config.DEFAULT_CLASS_INFO), state.classInfo);
    state.manual = Object.assign({}, Util.clone(Config.DEFAULT_MANUAL), state.manual || {});
    state.settings = Object.assign({}, Util.clone(Config.DEFAULT_SETTINGS), state.settings || {});
    state.memories = (state.memories || []).filter(function (m) { return m && m.id && m.ownerId && m.slot; }).map(function (m) {
      m.type = m.type || "note"; m.title = m.title || "记忆"; m.importance = m.importance || 3;
      m.tags = Array.isArray(m.tags) ? m.tags : []; m.revisions = Array.isArray(m.revisions) ? m.revisions : [];
      m.status = m.status || "active"; m.version = m.version || 1; m.scope = m.ownerId === "class" ? "class" : "personal";
      m.createdAt = m.createdAt || now; m.updatedAt = m.updatedAt || m.createdAt; m.lastAccessedAt = m.lastAccessedAt || m.updatedAt;
      m.accessCount = m.accessCount || 0; m.reinforceCount = m.reinforceCount || 0;
      m.source = m.source || { kind: m.path || "manual", label: Config.PATH_LABELS[m.path] || "记忆", trust: 0.9 };
      return m;
    });
    state.pending = Array.isArray(state.pending) ? state.pending : [];
    state.audit = Array.isArray(state.audit) ? state.audit : [];
    state.consolidations = Array.isArray(state.consolidations) ? state.consolidations : [];
    state.sessions = state.sessions && typeof state.sessions === "object" ? state.sessions : {};
    state.users.forEach(function (u) {
      if (!state.sessions[u.id] || !Array.isArray(state.sessions[u.id].messages)) {
        state.sessions[u.id] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
      }
    });
    return state;
  }

  function load() {
    try {
      var raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var state = normalizeState(parsed);
        if (state) return state;
      }
    } catch (e) { /* 损坏则重建 */ }
    var fresh = Seed.createSeedState(Date.now());
    save(fresh);
    return fresh;
  }

  function save(state) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: "本地存储写入失败（可能空间已满）：" + (e && e.message ? e.message : e) };
    }
  }

  function loadKey() {
    try {
      var raw = localStorage.getItem(KEY_KEY);
      if (!raw) return { key: "", remember: false };
      var obj = JSON.parse(raw);
      return { key: obj.key || "", remember: !!obj.key };
    } catch (e) { return { key: "", remember: false }; }
  }
  function saveKey(key) {
    try {
      if (!key) localStorage.removeItem(KEY_KEY);
      else localStorage.setItem(KEY_KEY, JSON.stringify({ key: key }));
      return true;
    } catch (e) { return false; }
  }

  function exportPayload(state) {
    var clean = Util.clone(state);
    delete clean.credentials;
    return {
      app: "班级小管家智能体",
      schema: 1,
      exportedAt: new Date().toISOString(),
      note: "导出内容已不含 API Key 与用户密码凭据；所有记忆内容在写入前均已脱敏。",
      state: clean
    };
  }

  function importPayload(jsonText) {
    var parsed;
    try { parsed = JSON.parse(String(jsonText)); } catch (e) { return { ok: false, error: "文件不是有效的 JSON。" }; }
    var raw = parsed && parsed.state ? parsed.state : parsed;
    var state = normalizeState(raw);
    if (!state) return { ok: false, error: "文件结构不符合班级小管家数据格式（缺少 users / classInfo / memories）。" };
    delete state.credentials; // 密码凭据不随导入恢复
    // 班级档案与用户资料也属于可信底座，导入前同样做隐私扫描
    var classScan = Privacy.scanObject(state.classInfo);
    if (classScan.hasSensitive) {
      return { ok: false, error: "导入被拒绝：文件中的班级档案包含" + classScan.summary + "等隐私信息，请先清理后再导入。" };
    }
    var userScan = Privacy.scanObject(state.users.map(function (u) { return { name: u.name, title: u.title, avatar: u.avatar }; }));
    if (userScan.hasSensitive) {
      return { ok: false, error: "导入被拒绝：文件中的使用者资料包含" + userScan.summary + "等隐私信息。" };
    }
    var report = { total: state.memories.length, imported: 0, droppedPii: 0, droppedSafety: 0, droppedPending: state.pending.length };
    var now = Date.now();
    var kept = [];
    state.memories.forEach(function (m) {
      var pri = Privacy.analyze([m.content || "", m.title || "", (m.tags || []).join(" "), m.value || ""].join(" "));
      if (pri.hasSensitive) { report.droppedPii += 1; return; }
      var sec = Security.inspect([m.content || "", m.title || ""].join(" "), { sourceKind: "user" });
      if (sec.decision !== "allow") { report.droppedSafety += 1; return; }
      m.content = Privacy.analyze(m.content || "").sanitized;
      if (m.ownerId !== "class" && !/^user:/.test(m.ownerId)) { report.droppedSafety += 1; return; }
      m.tags = (m.tags || []).map(function (t) { return String(t).replace(/[\[\]]/g, "").slice(0, 12); });
      kept.push(m);
      report.imported += 1;
    });
    state.memories = kept;
    state.pending = []; // 待确认项不随导入恢复，避免绕过审核
    var droppedAudit = 0;
    state.audit = state.audit.filter(function (e) {
      var txt = (e.summary || "") + " " + (e.title || "");
      if (Privacy.analyze(txt).hasSensitive) { droppedAudit += 1; return false; }
      return true;
    }).slice(0, 300).map(function (e) {
      return {
        id: e.id || Util.uid("aud"), at: e.at || now, actorId: e.actorId || "system", actorName: e.actorName || "系统",
        action: e.action || "note", path: e.path || "system", scope: e.scope === "class" ? "class" : "personal",
        ownerId: e.ownerId || "system", audience: e.audience || e.ownerId || "system", memoryId: e.memoryId || null,
        title: String(e.title || "").slice(0, 80), summary: String(e.summary || "").slice(0, 260),
        status: e.status || "ok", risk: e.risk || null
      };
    });
    report.droppedAudit = droppedAudit;
    state.consolidations = [];
    state.users.forEach(function (u) {
      state.sessions[u.id] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
    });
    report.auditKept = state.audit.length;
    return { ok: true, state: state, report: report };
  }

  function resetAll() {
    try { localStorage.removeItem(STATE_KEY); } catch (e) { /* ignore */ }
  }

  return {
    STATE_KEY: STATE_KEY,
    KEY_KEY: KEY_KEY,
    normalizeState: normalizeState,
    load: load,
    save: save,
    loadKey: loadKey,
    saveKey: saveKey,
    exportPayload: exportPayload,
    importPayload: importPayload,
    resetAll: resetAll
  };
});
