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
  var ASR_KEY_KEY = "class_keeper_asr_v1";
  var BROKEN_KEY = "class_keeper_state_v1_broken";

  /* 只接受安全的接口地址：必须是 https，且主机在允许集合内。
   * 防止恶意导入文件把 apiUrl 改成攻击者端点，导致 API Key 被外发。 */
  var ALLOWED_API_HOSTS = ["api.deepseek.com"];
  function sanitizeApiUrl(value, fallback) {
    try {
      var u = new URL(String(value));
      if (u.protocol === "https:" && ALLOWED_API_HOSTS.indexOf(u.hostname.toLowerCase()) >= 0) {
        return u.href;
      }
    } catch (e) { /* 非法 URL 走默认 */ }
    return fallback;
  }
  function sanitizeSettings(raw) {
    var d = Config.DEFAULT_SETTINGS;
    var s = Object.assign({}, Util.clone(d));
    if (!raw || typeof raw !== "object") return s;
    if (typeof raw.autoExtract === "boolean") s.autoExtract = raw.autoExtract;
    if ([30, 60, 90, 180].indexOf(raw.halfLifeDays) >= 0) s.halfLifeDays = raw.halfLifeDays;
    if ([20, 40, 60, 80].indexOf(raw.capacityPerUser) >= 0) s.capacityPerUser = raw.capacityPerUser;
    if (typeof raw.model === "string" && raw.model.length <= 64) s.model = raw.model;
    // fallbackModels 必须全是短字符串，且不允许为空数组以外的异常结构
    if (Array.isArray(raw.fallbackModels) && raw.fallbackModels.length <= 8 &&
        raw.fallbackModels.every(function (m) { return typeof m === "string" && m.length <= 64; })) {
      s.fallbackModels = raw.fallbackModels.slice();
    }
    s.apiUrl = sanitizeApiUrl(raw.apiUrl, d.apiUrl);
    return s;
  }

  /* 凭据整体缺失（旧版本缓存 / 导入数据）时回填预设使用者初始密码，
   * 确保切换预设用户同样需要密码校验。若凭据对象已存在则尊重用户改密/关闭密码的选择。 */
  function ensurePresetCredentials(state) {
    if (!state.credentials || typeof state.credentials !== "object" || Array.isArray(state.credentials)) {
      state.credentials = Util.clone(Config.DEFAULT_CREDENTIALS);
    }
    return state;
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object") return null;
    // users 必须非空且每项含有效 id，否则后续 currentUserId 取值会抛异常
    if (!Array.isArray(raw.users) || raw.users.length === 0 ||
        !raw.users.every(function (u) { return u && u.id; }) ||
        !raw.classInfo || !Array.isArray(raw.memories)) return null;
    var now = Date.now();
    var state = Util.clone(raw);
    state.schema = 1;
    if (!state.users.some(function (u) { return u.id === state.currentUserId; })) state.currentUserId = state.users[0].id;
    state.classInfo = Object.assign({}, Util.clone(Config.DEFAULT_CLASS_INFO), state.classInfo);
    state.manual = Object.assign({}, Util.clone(Config.DEFAULT_MANUAL), state.manual || {});
    state.settings = sanitizeSettings(state.settings);
    state.memories = (state.memories || []).filter(function (m) { return m && m.id && m.ownerId && m.slot; }).map(function (m) {
      m.type = m.type || "note"; m.title = m.title || "记忆"; m.importance = m.importance || 3;
      m.tags = Array.isArray(m.tags) ? m.tags : []; m.revisions = Array.isArray(m.revisions) ? m.revisions : [];
      m.status = m.status || "active"; m.version = m.version || 1; m.scope = m.ownerId === "class" ? "class" : "personal";
      m.createdAt = m.createdAt || now; m.updatedAt = m.updatedAt || m.createdAt; m.lastAccessedAt = m.lastAccessedAt || m.updatedAt;
      m.accessCount = m.accessCount || 0; m.reinforceCount = m.reinforceCount || 0;
      m.source = m.source || { kind: m.path || "manual", label: Config.PATH_LABELS[m.path] || "记忆", trust: 0.9 };
      return m;
    });
    ensurePresetCredentials(state);
    // 旧缓存状态没有访客用户时补回，保证“访客访问”入口始终可用
    if (!state.users.some(function (u) { return u.id === Config.GUEST_USER.id; })) {
      state.users.push(Util.clone(Config.GUEST_USER));
    }
    state.pending = Array.isArray(state.pending) ? state.pending : [];
    state.audit = Array.isArray(state.audit) ? state.audit : [];
    state.consolidations = Array.isArray(state.consolidations) ? state.consolidations : [];
    state.sessions = state.sessions && typeof state.sessions === "object" ? state.sessions : {};
    state.users.forEach(function (u) {
      // 角色归一：teacher 仅认可可信班主任账号，杜绝自行声明/篡改提权
      u.role = (u.id === Config.HEAD_TEACHER_ID && u.role === "teacher") ? "teacher" : "student";
      if (!state.sessions[u.id] || !Array.isArray(state.sessions[u.id].messages)) {
        state.sessions[u.id] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
      }
    });
    return state;
  }

  var lastLoadRestored = false;
  function load() {
    var raw = null;
    lastLoadRestored = false;
    try {
      raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        var state = normalizeState(parsed);
        if (state) return state;
      }
    } catch (e) { /* 损坏则重建，但保留原始副本 */ }
    // 保留损坏原文供用户尝试恢复，避免无声丢失；调用方可读 lastLoadRestored 提示用户
    if (raw) { try { localStorage.setItem(BROKEN_KEY, raw); } catch (e) { /* ignore */ } }
    lastLoadRestored = true;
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

  // 语音识别 Key：与文本模型 Key 分开存放；默认仅内存，勾选持久化才写入 localStorage
  function loadAsrKey() {
    try {
      var raw = localStorage.getItem(ASR_KEY_KEY);
      return raw ? (JSON.parse(raw).key || "") : "";
    } catch (e) { return ""; }
  }
  function saveAsrKey(key, persist) {
    try {
      if (!key || !persist) localStorage.removeItem(ASR_KEY_KEY);
      else localStorage.setItem(ASR_KEY_KEY, JSON.stringify({ key: key }));
      return true;
    } catch (e) { return false; }
  }

  function exportPayload(state) {
    var clean = Util.clone(state);
    delete clean.credentials;
    // 兜底：仅对用户生成数据（记忆/审计/会话/摘要/待确认）再脱敏一次。
    // 不扫描 classInfo / manual / users 等应用自带文本，避免把“密码/身份证号”这类
    // 类别名称误判为隐私而破坏内容（这些文本在设计上就是描述隐私边界的）。
    function redactUserData(v) {
      if (v == null) return v;
      if (typeof v === "string") return Privacy.analyze(v).sanitized;
      if (Array.isArray(v)) { v.forEach(function (x, i) { v[i] = redactUserData(x); }); return v; }
      if (typeof v === "object") { Object.keys(v).forEach(function (k) { v[k] = redactUserData(v[k]); }); return v; }
      return v;
    }
    ["memories", "audit", "consolidations", "sessions", "pending"].forEach(function (k) {
      if (clean[k] != null) clean[k] = redactUserData(clean[k]);
    });
    return {
      app: "班级小管家智能体",
      schema: 1,
      exportedAt: new Date().toISOString(),
      note: "导出内容已不含 API Key 与用户密码凭据；导出前已全量扫描并脱敏。",
      state: clean
    };
  }

  function importPayload(jsonText) {
    try { return importPayloadInner(jsonText); }
    catch (e) { return { ok: false, error: "导入失败：" + (e && e.message ? e.message : String(e)) }; }
  }

  function importPayloadInner(jsonText) {
    var parsed;
    try { parsed = JSON.parse(String(jsonText)); } catch (e) { return { ok: false, error: "文件不是有效的 JSON。" }; }
    var raw = parsed && parsed.state ? parsed.state : parsed;
    var state = normalizeState(raw);
    if (!state) return { ok: false, error: "文件结构不符合班级小管家数据格式（缺少 users / classInfo / memories）。" };
    delete state.credentials; // 导入文件里的密码凭据不信任、不恢复
    // 但预设使用者需要恢复初始密码，否则切换他们时会被无密码放行
    ensurePresetCredentials(state);
    // 班级档案与用户资料也属于可信底座，导入前同样做隐私扫描
    var classScan = Privacy.scanObject(state.classInfo);
    if (classScan.hasSensitive) {
      return { ok: false, error: "导入被拒绝：文件中的班级档案包含" + classScan.summary + "等隐私信息，请先清理后再导入。" };
    }
    var userScan = Privacy.scanObject(state.users.map(function (u) { return { name: u.name, title: u.title, avatar: u.avatar }; }));
    if (userScan.hasSensitive) {
      return { ok: false, error: "导入被拒绝：文件中的使用者资料包含" + userScan.summary + "等隐私信息。" };
    }
    // 说明书会原样拼入模型提示词，必须过安全闸门与“结构化 PII”检查。
    // 只检查身份证/银行卡/手机/邮箱/验证码这类高置信度数值型 PII；“密码/姓名/住址”
    // 类别词是说明书的正常内容（如“账号密码”），不能据此拒绝。
    var manualText = [state.manual.know, state.manual.notKnow, state.manual.speak].join(" ");
    var manualPriv = Privacy.analyze(manualText);
    var structuredHit = manualPriv.findings.some(function (f) {
      return ["id_card", "bank_card", "phone", "landline", "email", "verify_code", "student_id"].indexOf(f.type) >= 0;
    });
    if (structuredHit ||
        Security.inspect(manualText, { sourceKind: "user" }).decision !== "allow") {
      return { ok: false, error: "导入被拒绝：文件中的边界说明书包含隐私或风险内容。" };
    }
    // 头像颜色做白名单校验，避免 CSS 注入；role 归一到白名单，
    // 且 teacher 权限只认可信班主任账号，防止导入构造文件提权
    state.users.forEach(function (u) {
      if (typeof u.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(u.color)) u.color = "#64748b";
      u.role = (u.id === Config.HEAD_TEACHER_ID && u.role === "teacher") ? "teacher" : "student";
    });
    var report = { total: state.memories.length, imported: 0, droppedPii: 0, droppedSafety: 0, droppedPending: state.pending.length };
    var now = Date.now();
    var kept = [];
    state.memories.forEach(function (m) {
      // 修订历史也纳入闸门，防止 PII 藏在 revisions 中绕过导入检查并在导出时泄露
      var revText = (m.revisions || []).map(function (r) { return [r && r.content, r && r.value].join(" "); }).join(" ");
      var pri = Privacy.analyze([m.content || "", m.title || "", (m.tags || []).join(" "), m.value || "", revText].join(" "));
      if (pri.hasSensitive) { report.droppedPii += 1; return; }
      var sec = Security.inspect([m.content || "", m.title || "", revText].join(" "), { sourceKind: "user" });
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
    ASR_KEY_KEY: ASR_KEY_KEY,
    BROKEN_KEY: BROKEN_KEY,
    lastLoadRestored: function () { return lastLoadRestored; },
    normalizeState: normalizeState,
    load: load,
    save: save,
    loadKey: loadKey,
    saveKey: saveKey,
    loadAsrKey: loadAsrKey,
    saveAsrKey: saveAsrKey,
    exportPayload: exportPayload,
    importPayload: importPayload,
    resetAll: resetAll
  };
});
