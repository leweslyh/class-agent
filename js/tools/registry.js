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

  /* strict 模式：DeepSeek beta 端点要求每个 function 带 strict:true，
   * 且 parameters 必须声明 additionalProperties:false。让模型严格按 JSON Schema 输出，
   * 从源头减少 DSML 标记文本泄漏。默认不启用，保持向后兼容。 */
  function makeStrict(schema) {
    var p = JSON.parse(JSON.stringify(schema.parameters || { type: "object", properties: {} }));
    p.additionalProperties = false;
    return {
      type: "function",
      function: {
        name: schema.name,
        description: schema.description,
        strict: true,
        parameters: p
      }
    };
  }
  function definitions(opts) {
    var strict = !!(opts && opts.strict);
    return groups.reduce(function (arr, g) {
      return arr.concat(g.tools.schemas.map(function (s) {
        if (strict) return makeStrict(s);
        return { type: "function", function: { name: s.name, description: s.description, parameters: s.parameters } };
      }));
    }, []);
  }

  // 模型有时把工具名写成无下划线/大小写不同的形式（如 editclassprofile），做别名归一
  function canonicalName(name) {
    var key = String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (registry[name]) return name;
    var hit = Object.keys(registry).find(function (n) { return n.toLowerCase().replace(/[^a-z0-9]/g, "") === key; });
    return hit || name;
  }

  function execute(name, ctx, args) {
    name = canonicalName(name);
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

  return { definitions: definitions, execute: execute, canonicalName: canonicalName, catalog: catalog, names: Object.keys(registry), registry: registry };
});
