/* ============================================================
 * tools/registry.js — 工具注册表（Function Calling 中枢）
 * 汇总各工具文件的 schema 与执行器，提供：
 *   - definitions()：给大模型 OpenAI tools 格式的定义
 *   - execute(name, ctx, args)：统一分发 + 权限校验
 *   - catalog()：给设置页展示的工具清单（方便理解/修改）
 * 新增工具：在某个 *-tools.js 里加 schema + run 分支，然后在此注册。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./query-tools.js"), require("./memory-tools.js"), require("./system-tools.js"));
  } else {
    root.CK = root.CK || {}; root.CK.Tools = root.CK.Tools || {};
    root.CK.Tools.Registry = factory(root.CK.Tools.Query, root.CK.Tools.Memory, root.CK.Tools.System);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (QueryTools, MemoryTools, SystemTools) {
  "use strict";

  var groups = [
    { group: "查询", tools: QueryTools },
    { group: "记忆变更", tools: MemoryTools },
    { group: "系统维护", tools: SystemTools }
  ];

  // 工具名 → 执行器（含所属分组，便于审计）
  var registry = {};
  groups.forEach(function (g) {
    g.tools.names.forEach(function (name) {
      registry[name] = { group: g.group, run: g.tools.run, schema: g.tools.schemas.find(function (s) { return s.name === name; }) };
    });
  });

  // 只有班主任可用的工具
  var HEAD_ONLY = { edit_class_profile: true };

  function definitions() {
    return groups.reduce(function (arr, g) {
      return arr.concat(g.tools.schemas.map(function (s) {
        return { type: "function", function: { name: s.name, description: s.description, parameters: s.parameters } };
      }));
    }, []);
  }

  function execute(name, ctx, args) {
    var tool = registry[name];
    if (!tool) return { ok: false, error: "工具不存在：" + name };
    // 权限闸门：模型发起的调用也要过本地权限校验
    if (HEAD_ONLY[name] && ctx.user && !ctx.isHead) {
      return { ok: false, error: "权限不足：该操作只有班主任可以执行" };
    }
    try {
      var r = tool.run(ctx, name, args);
      r = r || {};
      r.tool = name;
      r.group = tool.group;
      return r;
    } catch (e) {
      return { ok: false, error: "工具执行失败：" + (e && e.message ? e.message : String(e)), tool: name };
    }
  }

  function catalog() {
    return groups.map(function (g) {
      return { group: g.group, tools: g.tools.schemas.map(function (s) { return { name: s.name, description: s.description, params: s.parameters }; }) };
    });
  }

  return { definitions: definitions, execute: execute, catalog: catalog, names: Object.keys(registry), registry: registry };
});
