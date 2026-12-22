/* ============================================================
 * tools/memory-tools.js — 记忆写入/变更类工具
 * 所有写操作都经过本地记忆引擎（隐私/安全/权限闸门），模型只发起意图，
 * 不直接读写 state。返回统一 {ok, data, op, events, reply}。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("../memory.js"), require("../config.js"));
  } else {
    root.CK = root.CK || {}; root.CK.Tools = root.CK.Tools || {};
    root.CK.Tools.Memory = factory(root.CK.Memory, root.CK.Config);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Memory, Config) {
  "use strict";

  var schemas = [
    {
      name: "add_memory",
      description: "把一条稳定事实/偏好/安排写入长期记忆。仅在用户明确要求记住或表达稳定信息时调用。隐私信息会被拒绝。",
      parameters: {
        type: "object",
        properties: {
          content: { type: "string", description: "要记住的内容（已脱敏的自然语言）" },
          scope: { type: "string", enum: ["personal", "class"], description: "personal=我的记忆，class=班级共享（仅班主任可用）" },
          title: { type: "string", description: "可选标题" }
        },
        required: ["content"]
      }
    },
    {
      name: "update_memory",
      description: "更正已有记忆。用户说“把 X 改成 Y / 更正……”时调用。",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string", description: "要更正的目标" },
          value: { type: "string", description: "新的说法" }
        },
        required: ["target", "value"]
      }
    },
    {
      name: "delete_memory",
      description: "删除/忘记一条记忆。用户说“忘掉 X / 删掉……”时调用。班级共享记忆仅班主任可删。",
      parameters: {
        type: "object",
        properties: { target: { type: "string", description: "要忘记的内容关键词" } },
        required: ["target"]
      }
    },
    {
      name: "edit_class_profile",
      description: "修改班级档案/课表（仅班主任账号可用）。如“将周一第二节课改成语文课”“把班长换成李明”。",
      parameters: {
        type: "object",
        properties: { instruction: { type: "string", description: "完整的修改指令" } },
        required: ["instruction"]
      }
    },
    {
      name: "approve_pending",
      description: "确认或忽略一条待确认记忆（本人可处理自己的；requiresRole=teacher 的仅班主任可处理）。",
      parameters: {
        type: "object",
        properties: {
          pendingId: { type: "string", description: "待确认项 ID" },
          action: { type: "string", enum: ["approve", "reject"], description: "确认或忽略" }
        },
        required: ["pendingId", "action"]
      }
    },
    {
      name: "wipe_my_data",
      description: "彻底删除当前用户的个人数据（被遗忘权）。仅在用户明确要求时调用。",
      parameters: {
        type: "object",
        properties: { keepSession: { type: "boolean", description: "是否保留当前会话" } },
        required: []
      }
    }
  ];

  function run(ctx, name, args) {
    args = args || {};
    var state = ctx.state, userId = ctx.userId, now = ctx.now;
    var user = Memory.getUser(state, userId);
    var opts = { now: now, userId: userId, actorId: userId, privacy: ctx.privacy, security: ctx.security };

    if (name === "add_memory") {
      var scope = args.scope === "class" ? "class" : "personal";
      if (scope === "class" && !Config.isHeadTeacher(user)) return { ok: false, error: "只有班主任可以添加班级共享记忆" };
      var r = Memory.addManual(state, userId, { content: String(args.content || ""), scope: scope, title: args.title || "" }, opts);
      return { ok: r.ok, error: r.error, data: r.memory ? { id: r.memory.id, title: r.memory.title, content: r.memory.content } : null, op: r.memory ? { kind: "add", memoryId: r.memory.id, text: "已写入记忆" } : null };
    }
    if (name === "update_memory") {
      var res = Memory.handleExplicit(state, "把" + String(args.target || "") + "改成" + String(args.value || ""), opts);
      return { ok: !!(res && res.handled && !res.blocked), error: res && res.blocked ? res.reply : null, data: { reply: res && res.reply } };
    }
    if (name === "delete_memory") {
      var d = Memory.handleExplicit(state, "忘掉" + String(args.target || ""), opts);
      return { ok: !!(d && d.handled && !d.blocked), error: d && d.blocked ? d.reply : null, data: { reply: d && d.reply } };
    }
    if (name === "edit_class_profile") {
      if (!Config.isHeadTeacher(user)) return { ok: false, error: "只有班主任可以修改班级档案" };
      var e = Memory.handleExplicit(state, String(args.instruction || ""), opts);
      return { ok: !!(e && e.handled && e.command === "class_edit"), error: e && e.blocked ? e.reply : null, data: { reply: e && e.reply }, op: e && e.command === "class_edit" ? { kind: "update", text: "已更新班级档案" } : null };
    }
    if (name === "approve_pending") {
      var pid = String(args.pendingId || "");
      var a = args.action === "reject" ? Memory.rejectPending(state, userId, pid, opts) : Memory.approvePending(state, userId, pid, opts);
      return { ok: !!(a && a.ok), error: a && a.error, data: { reply: a && a.ok ? "已处理" : null } };
    }
    if (name === "wipe_my_data") {
      var w = Memory.wipeUserData(state, userId, { now: now, keepSession: !!args.keepSession });
      return { ok: w.ok, data: { removed: w.removed, reply: "已彻底删除你的个人数据" } };
    }
    return { ok: false, error: "未知记忆工具：" + name };
  }

  return { schemas: schemas, run: run, names: schemas.map(function (s) { return s.name; }) };
});
