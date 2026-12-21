/* ============================================================
 * seed.js — 生成首次启动的完整状态（预设班级档案 + 示例用户 + 示例记忆）
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./config.js"), require("./util.js"), require("./privacy.js"));
  else { root.CK = root.CK || {}; root.CK.Seed = factory(root.CK.Config, root.CK.Util, root.CK.Privacy); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Config, Util, Privacy) {
  "use strict";

  var DAY = Util.DAY;

  function createSeedState(now) {
    now = now || Date.now();
    var memories = Config.SEED_MEMORIES.map(function (s, i) {
      var created = now - (s.createdDaysAgo || 0) * DAY;
      var updated = now - (s.updatedDaysAgo == null ? (s.createdDaysAgo || 0) : s.updatedDaysAgo) * DAY;
      var clean = Privacy.redact(s.content);
      return {
        id: "mem_seed_" + (i + 1),
        ownerId: s.ownerId,
        scope: s.scope,
        slot: s.slot,
        type: s.type,
        title: s.title,
        content: clean,
        importance: s.importance,
        ttlDays: s.ttlDays == null ? null : s.ttlDays,
        createdAt: created,
        updatedAt: updated,
        lastAccessedAt: updated,
        accessCount: s.accessCount || 0,
        source: { kind: "seed", label: s.sourceLabel || "预置示例", trust: 0.95 },
        path: s.path || "seed",
        confidence: 1,
        status: "active",
        pinned: !!s.pinned,
        tags: (s.tags || []).slice(),
        version: 1,
        revisions: [],
        expiresAt: s.ttlDays == null ? null : now + s.ttlDays * DAY,
        reinforceCount: 0,
        createdBy: "system",
        sessionId: null
      };
    });

    var sessions = {};
    Config.DEFAULT_USERS.forEach(function (u) {
      sessions[u.id] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
    });

    var totalSeed = memories.filter(function (m) { return m.ownerId === "user:u_jihousheng"; }).length;
    var classSeed = memories.filter(function (m) { return m.ownerId === "class"; }).length;
    var allSeed = memories.length;

    return {
      schema: 1,
      users: Util.clone(Config.DEFAULT_USERS),
      currentUserId: "u_jihousheng",
      classInfo: Util.clone(Config.DEFAULT_CLASS_INFO),
      manual: Util.clone(Config.DEFAULT_MANUAL),
      memories: memories,
      pending: [],
      audit: [
        {
          id: Util.uid("aud"), at: now - 60000, actorId: "system", actorName: "系统",
          action: "init", path: "system", scope: "class", ownerId: "class", audience: "all",
          memoryId: null, title: "初始化", summary: "已载入五一小学五年级X班班级档案、4 个用户空间与 " + allSeed + " 条示例记忆（其中当前同学 " + totalSeed + " 条、班级共享 " + classSeed + " 条）",
          status: "ok", risk: null
        }
      ],
      sessions: sessions,
      consolidations: [],
      settings: Util.clone(Config.DEFAULT_SETTINGS),
      seededAt: now,
      meta: { createdAt: now, version: 1 }
    };
  }

  return { createSeedState: createSeedState };
});
