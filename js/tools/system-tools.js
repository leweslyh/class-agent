/* ============================================================
 * tools/system-tools.js — 系统维护类工具
 * 整理会话、运行维护、查看记忆统计。只读或系统级操作。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("../memory.js"));
  } else {
    root.CK = root.CK || {}; root.CK.Tools = root.CK.Tools || {};
    root.CK.Tools.System = factory(root.CK.Memory);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Memory) {
  "use strict";

  var schemas = [
    {
      name: "consolidate_session",
      description: "整理本次会话，把聊天里稳定的信息提炼进长期记忆。用户说“整理一下 / 整理本次会话”时调用。",
      parameters: { type: "object", properties: {}, required: [] }
    },
    {
      name: "run_maintenance",
      description: "运行记忆维护：清理过期记忆、合并重复、消解冲突、容量淘汰。用户说“维护记忆 / 清理过期”时调用。",
      parameters: { type: "object", properties: {}, required: [] }
    },
    {
      name: "memory_stats",
      description: "查看当前用户的记忆统计（条数、待确认、冲突等）。用户问“我记了多少条 / 记忆概况”时调用。",
      parameters: { type: "object", properties: {}, required: [] }
    }
  ];

  function run(ctx, name, args) {
    var state = ctx.state, now = ctx.now, userId = ctx.userId;
    if (name === "consolidate_session") {
      var r = Memory.consolidateSession(state, userId, { now: now, trigger: "manual" });
      return { ok: true, data: { added: r.added, updated: r.updated, skipped: r.skipped, pending: r.pending, message: r.message }, op: { kind: "consolidate", text: "已整理会话" } };
    }
    if (name === "run_maintenance") {
      var m = Memory.runMaintenance(state, { now: now, viewerId: userId });
      return { ok: true, data: { counts: m.counts, message: m.message }, op: { kind: "maintain", text: "已维护记忆" } };
    }
    if (name === "memory_stats") {
      var st = Memory.memoryStats(state, userId, now);
      // 只回传干净统计字段，剔除 session 全文等噪音，避免模型把历史消息误当记忆
      return { ok: true, data: {
        total: st.total, personal: st.personal, class: st.class,
        pending: st.pending, expiring: st.expiring,
        byPath: st.byPath, ops: st.ops,
        capacity: st.capacity,
        note: "这是数量统计。若要列出具体内容（如班级共享记忆有哪些），请调用 list_memories。"
      } };
    }
    return { ok: false, error: "未知系统工具：" + name };
  }

  return { schemas: schemas, run: run, names: schemas.map(function (s) { return s.name; }) };
});
