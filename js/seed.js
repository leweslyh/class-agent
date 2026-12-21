/* ============================================================
 * seed.js — 生成首次启动的完整状态（预设班级档案 + 示例用户 + 示例记忆）
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./config.js"), require("./util.js"), require("./privacy.js"));
  else { root.CK = root.CK || {}; root.CK.Seed = factory(root.CK.Config, root.CK.Util, root.CK.Privacy); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Config, Util, Privacy) {
  "use strict";

  var DAY = Util.DAY;

  /* 把通知/活动里的相对日期（“下周三”“本周五”“本月”）解析成具体日期，
   * 追加到文案末尾，避免演示数据在非预设日期打开时长期失真。
   * 保留原有相对说法，离线问答与测试依赖这些关键词。 */
  var WEEK_CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7 };
  function resolveRelativeDate(text, now) {
    var s = String(text || "");
    var cur = Util.weekdayIndex(now);
    var m = s.match(/(下下周|下周|本周|这周)([一二三四五六日])/);
    if (m) {
      var target = WEEK_CN[m[2]];
      var diff;
      if (m[1] === "下下周") diff = (14 - cur) + target;
      else if (m[1] === "下周") diff = (7 - cur) + target;
      else { diff = target - cur; if (diff < 0) diff += 7; }
      return Util.fmtDate(Util.startOfDay(now) + diff * DAY);
    }
    if (/本月/.test(s)) {
      var d = new Date(now);
      return d.getFullYear() + "-" + Util.pad2(d.getMonth() + 1) + "-" + Util.pad2(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate());
    }
    return null;
  }
  function withConcreteDate(item, now, fields) {
    var date = resolveRelativeDate([item.title, item.when, item.detail].join(" "), now);
    if (!date) return item;
    var out = Object.assign({}, item);
    var note = "（" + date + "）";
    fields.forEach(function (f) {
      if (out[f] && out[f].indexOf(date) < 0) out[f] = out[f] + note;
    });
    return out;
  }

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

    // 访客为无密码用户，登录页可直接进入；与预设使用者一起初始化会话
    var allUsers = Config.DEFAULT_USERS.concat([Config.GUEST_USER]);
    var sessions = {};
    allUsers.forEach(function (u) {
      sessions[u.id] = { id: Util.uid("ses"), startedAt: now, messages: [], lastTurn: null };
    });

    var totalSeed = memories.filter(function (m) { return m.ownerId === "user:u_jihousheng"; }).length;
    var classSeed = memories.filter(function (m) { return m.ownerId === "class"; }).length;
    var allSeed = memories.length;

    // 通知/活动追加具体日期，保留相对说法（离线问答关键词不变）
    var classInfo = Util.clone(Config.DEFAULT_CLASS_INFO);
    classInfo.notices = (classInfo.notices || []).map(function (n) { return withConcreteDate(n, now, ["title", "detail"]); });
    classInfo.events = (classInfo.events || []).map(function (e) { return withConcreteDate(e, now, ["title", "when", "detail"]); });

    return {
      schema: 1,
      users: Util.clone(allUsers),
      // 预设使用者初始密码 123456 的凭据；用户改密后覆盖，导出/导入不携带
      credentials: Util.clone(Config.DEFAULT_CREDENTIALS),
      currentUserId: "u_jihousheng",
      classInfo: classInfo,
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
