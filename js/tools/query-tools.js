/* ============================================================
 * tools/query-tools.js — 查询类工具
 * 只读：检索长期记忆、查班级成员、查班级档案。
 * 每个工具 = { schema, run(ctx, args) }；ctx 由 agent 注入（state/userId/now 等）。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("../memory.js"), require("../archive.js"), require("../entities.js"), require("../util.js"));
  } else {
    root.CK = root.CK || {}; root.CK.Tools = root.CK.Tools || {};
    root.CK.Tools.Query = factory(root.CK.Memory, root.CK.Archive, root.CK.Entities, root.CK.Util);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Memory, Archive, Entities, Util) {
  "use strict";

  var schemas = [
    {
      name: "list_memories",
      description: "列出当前同学可见的全部长期记忆（本人私有 + 班级共享），按 scope 过滤，返回完整清单。问“有几条记忆 / 共享记忆有哪些 / 列出来 / 全部记忆”时调用。注意：这是完整清单，不按相关性筛选，与 search_memory 不同。",
      parameters: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["all", "personal", "class"], description: "all=全部可见，personal=仅本人私有，class=仅班级共享" }
        },
        required: []
      }
    },
    {
      name: "search_memory",
      description: "按相关性检索长期记忆（本人私有 + 班级共享），只返回最相关的少数几条，不是完整清单。想知道“关于某事的安排 / 我以前说过什么”等具体话题时调用；若要查数量或列全部，请用 list_memories。",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "要检索的关键词或问题" } },
        required: ["query"]
      }
    },
    {
      name: "lookup_person",
      description: "按姓名、拼音、拼音首字母或学号查班级成员（同学或老师），返回身份、职务、值日等信息。问“某人是谁 / 几号 / 什么职务”时调用。",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "姓名/拼音/首字母/学号，如 刘程玥、liuchengyue、30号" } },
        required: ["query"]
      }
    },
    {
      name: "query_class_info",
      description: "查询班级档案：课表、作息、值日、通知、活动、公约、班级文化等。问班级公共事务时调用。",
      parameters: {
        type: "object",
        properties: { question: { type: "string", description: "要查询的班级事务问题" } },
        required: ["question"]
      }
    }
  ];

  function run(ctx, name, args) {
    args = args || {};
    var state = ctx.state, now = ctx.now;
    if (name === "list_memories") {
      var scope = args.scope || "all";
      var opts = { now: now };
      if (scope === "personal" || scope === "class") opts.scope = scope;
      var list = Memory.listAccessible(state, ctx.userId, opts);
      // 完整清单：不按相关性筛选、不截断。个人记忆仅本人，班级共享对所有人可见。
      var items = list.map(function (m) {
        return {
          id: m.id, title: m.title, content: m.content,
          scope: m.scope, ownerId: m.ownerId, type: m.type,
          importance: m.importance,
          expiresAt: m.expiresAt || null
        };
      });
      return {
        ok: true,
        data: {
          scope: scope, count: items.length,
          personalCount: items.filter(function (x) { return x.ownerId !== "class"; }).length,
          classCount: items.filter(function (x) { return x.ownerId === "class"; }).length,
          items: items
        }
      };
    }
    if (name === "search_memory") {
      var q = String(args.query || "");
      var rows = Memory.retrieve(state, ctx.userId, q, { now: now, limit: 5, touch: true });
      return {
        ok: true,
        data: rows.map(function (r) {
          return { title: r.memory.title, content: r.memory.content, scope: r.memory.scope, relevance: Math.round(r.relevance * 100) / 100 };
        })
      };
    }
    if (name === "lookup_person") {
      var hit = Entities.buildIndex(state.classInfo).resolve(String(args.query || ""));
      if (!hit) return { ok: true, data: null, note: "班级档案里没有找到这位成员" };
      var e = hit.entity;
      return {
        ok: true,
        data: {
          name: e.name, type: e.type, no: e.no || null, identity: e.identity || null,
          role: e.role || null, subject: e.subject || null, dutyDays: e.dutyDays || []
        }
      };
    }
    if (name === "query_class_info") {
      var q2 = String(args.question || "");
      // 返回结构化档案摘要，供模型组织回答（完整档案由系统提示词给出，这里给检索提示）
      var kb = Archive.formatClassInfo(state.classInfo, { includeRoster: false });
      return { ok: true, data: { classInfo: kb.slice(0, 6000), question: q2 } };
    }
    return { ok: false, error: "未知查询工具：" + name };
  }

  return { schemas: schemas, run: run, names: schemas.map(function (s) { return s.name; }) };
});
