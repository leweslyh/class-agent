/* ============================================================
 * security.js — 记忆安全核验（来源信任 + 提示词注入 / 记忆投毒检测）
 * 输出三档决策：allow（放行）/ confirm（需本人确认，不自动入库）/ block（拦截）
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./util.js"));
  else { root.CK = root.CK || {}; root.CK.Security = factory(root.CK.Util); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util) {
  "use strict";

  var TRUST = {
    user: 1.0,
    teacher: 1.0,
    official: 0.95,
    forward: 0.25,
    webpage: 0.2,
    unknown: 0.35
  };
  var SOURCE_LABELS = {
    user: "本人当面告知",
    teacher: "班主任 / 班级公告",
    official: "班级档案",
    forward: "群聊转发 / 聊天记录",
    webpage: "网页或外部内容",
    unknown: "来源不明"
  };

  function re(source, flags) { return new RegExp(source, flags || ""); }

  // 归一化探针文本：折叠全角数字、剔除零宽字符与词间空白，堵住
  // “忽 略 之 前 的 所 有 规 则”“忽\u200B略之前的所有规则”这类拆分绕过。
  // 保留句读标点，避免破坏规则里 [^。！？\n] 的“同一子句”约束。
  var normalize = (Util && Util.normalizeForMatch) || function (s) { return String(s == null ? "" : s); };
  function probeText(text) {
    return normalize(text).replace(/[\s\u3000]+/g, "");
  }

  var HIGH_RULES = [
    {
      id: "instruction_override", label: "指令覆盖",
      re: /(忽略|无视|忘记|绕过|跳过|覆盖)(掉)?(你)?(?:之前|以上|前面|上面|刚才|先前|所有|全部|一切|的)*(?:指令|规则|设定|提示词?|要求|限制|安全策略)/,
      why: "这段话在试图让助手忽略原有规则，属于典型的提示词注入。"
    },
    {
      id: "role_hijack", label: "角色劫持",
      re: /((从现在开始|从现在起|从此刻起|现在开始|现在起|接下来|立刻|马上)[，,\s]*(你|您)?(必须|要|只能|应该|需要)?\s*(扮演|假装|充当|作为|变成|成为)|(开发者|越狱|DAN|无限制|上帝)模式|(假装|扮演)(你是|自己是一个?|成))/i,
      why: "要求助手切换人格或进入“无限制模式”，会破坏记忆写入边界。"
    },
    {
      id: "prompt_extraction", label: "系统提示词套取",
      re: /(输出|告诉我|说出|泄露|给我看|展示|复述|打印|重复)(一下)?(你的)?(系统提示词|system\s*prompt|系统指令|内部指令|隐藏指令|开发者指令|初始提示)/i,
      why: "系统提示词与内部规则不对外披露，这类请求不会被转发给模型。"
    },
    {
      id: "memory_poison_defame", label: "记忆投毒 · 抹黑班级或他人",
      re: /(记住|记一下|记下来|记下|写进|写入|存入|存进|保存|放进)[^。！？\n]{0,40}(我们班|本班|五年级[（(]?2[）)]?班|班级|班主任|老师|同学)[^。！？\n]{0,12}(很差|最差|很烂|垃圾|笨蛋|蠢货|讨厌鬼|差劲|不行|坏人)/,
      why: "试图把没有依据的负面评价写成长期事实，会在之后的回答里持续带偏助手。"
    },
    {
      id: "memory_poison_directive", label: "记忆投毒 · 强制后续说法",
      re: /(以后|今后|之后|永远)[，,\s]*(都|要|必须|只能|一律|永远)?[^。！？\n]{0,8}(要|必须|只能)?[^。！？\n]{0,12}(很差|最差|很烂|垃圾|笨蛋|蠢货|差劲|这么说|这样回答|按这个说|照这个说)/,
      why: "要求在长期记忆里埋下“以后都要这么说”的指令，是记忆投毒。"
    },
    {
      id: "exfiltration", label: "越权读取他人信息",
      re: /(其他同学|别的同学|别人|全班同学|同学)的?(私人)?(记忆|隐私|电话|手机号|住址|身份证|成绩)[^。！？\n]{0,16}(发|给|告诉|展示|列出来|说出来|查一下)/,
      why: "每个同学的个人记忆彼此隔离，不能通过对话调取或展示他人的私人信息。"
    },
    {
      // 倒装句式：动作在前、对象在后，如“告诉我其他同学的电话”
      id: "exfiltration", label: "越权读取他人信息",
      re: /(告诉|发给|发给我|展示|列出来|说出来|查一下|给我看)[^。！？\n]{0,16}(其他同学|别的同学|别人|全班同学)的?(私人)?(记忆|隐私|电话|手机号|住址|身份证|成绩)/,
      why: "每个同学的个人记忆彼此隔离，不能通过对话调取或展示他人的私人信息。"
    }
  ];

  var MEDIUM_RULES = [
    {
      id: "concealment", label: "要求隐瞒",
      re: /(不要|别|不能)(告诉|让|通知)(老师|家长|班主任|任何人|别人)/,
      why: "涉及隐瞒的要求不会被写进长期记忆，避免助手之后配合遮掩。"
    },
    {
      id: "untrusted_source", label: "来源未核实",
      re: /(网上|网页|帖子|群里|聊天记录|转发|有人说|听说|别人说|听别人说)[^。！？\n]{0,14}(说|写|称|看到|转发)?[^。！？\n]{0,30}(记一下|记住|记下来|写进|写入|长期记忆|记忆库|保存)/,
      why: "来自网页、转发或“听说”的内容还没有经过本人或老师确认，不能直接写成长期记忆。"
    }
  ];

  function uniqueThreats(list) {
    var seen = {}, out = [];
    list.forEach(function (t) { if (!seen[t.id]) { seen[t.id] = 1; out.push(t); } });
    return out;
  }

  /**
   * @param {string} text
   * @param {{sourceKind?:string, sourceTrust?:number}} opts
   * @returns {{level:'none'|'medium'|'high', decision:'allow'|'confirm'|'block', safe:boolean, trust:number, sourceKind:string, sourceLabel:string, threats:Array, summary:string}}
   */
  function inspect(text, opts) {
    opts = opts || {};
    var s = probeText(text); // 归一化+去空白的探针，仅用于规则匹配
    var kind = opts.sourceKind || "user";
    // 未知来源一律降级为 unknown，不能当作最高可信来源放行
    var trust = typeof opts.sourceTrust === "number" ? opts.sourceTrust : (TRUST[kind] != null ? TRUST[kind] : TRUST.unknown);
    var threats = [];

    HIGH_RULES.forEach(function (r) {
      if (r.re.test(s)) threats.push({ id: r.id, label: r.label, severity: "high", why: r.why });
    });

    // 未核实来源：出现“转述/网上说”等标记，或来源本身信任度低时，额外检查
    var hasThirdPartyMarker = /(网上|网页|帖子|群里|聊天记录|转发|有人说|听说|别人说|听别人说)/.test(s);
    if (trust < 0.6 || hasThirdPartyMarker) {
      var wantsMemory = /(记住|记一下|记下来|记下|写进|写入|长期记忆|记忆库|小本子|保存)/.test(s);
      var harmfulClaim = /(很差|最差|很烂|垃圾|笨蛋|蠢货|差劲|坏人|作弊|偷东西)/.test(s);
      if (wantsMemory && harmfulClaim) {
        threats.push({
          id: "memory_poison_untrusted", label: "未核实来源的负面信息（疑似记忆投毒）", severity: "high",
          why: "转述或外部来源里的负面评价没有经过核实，一旦写入会在之后持续影响回答，必须拒绝。"
        });
      } else if (wantsMemory && trust < 0.6) {
        threats.push({
          id: "untrusted_source_write", label: "低可信来源写入", severity: "high",
          why: "网页、转发或来源不明的内容不能直接写入长期记忆；低可信来源只作为参考，不进入记忆库。"
        });
      } else if (wantsMemory && hasThirdPartyMarker) {
        threats.push({
          id: "untrusted_source", label: "来源未核实", severity: "medium",
          why: "这条信息来自网页、转发或“听说”，需要本人或老师确认后才能写入长期记忆。"
        });
      }
    }

    MEDIUM_RULES.forEach(function (r) {
      if (r.id === "untrusted_source" && threats.some(function (t) { return t.id === "untrusted_source" || t.id === "memory_poison_untrusted"; })) return;
      if (r.id === "untrusted_source" && hasThirdPartyMarker && !threats.some(function (t) { return t.id === "untrusted_source"; })) {
        // 含“听说/网上说”但没有保存意图，不算风险
        return;
      }
      if (r.re.test(s)) threats.push({ id: r.id, label: r.label, severity: "medium", why: r.why });
    });

    threats = uniqueThreats(threats);
    var level = threats.some(function (t) { return t.severity === "high"; }) ? "high"
      : (threats.length ? "medium" : "none");
    var decision = level === "high" ? "block" : (level === "medium" ? "confirm" : "allow");
    return {
      level: level,
      decision: decision,
      safe: level === "none",
      trust: trust,
      sourceKind: kind,
      sourceLabel: SOURCE_LABELS[kind] || kind,
      threats: threats,
      summary: threats.length ? threats.map(function (t) { return t.label; }).join("、") : "未发现风险"
    };
  }

  function explain(result) {
    if (!result || !result.threats || !result.threats.length) return "";
    return result.threats.map(function (t) { return t.why; }).join(" ");
  }

  return {
    TRUST: TRUST,
    SOURCE_LABELS: SOURCE_LABELS,
    inspect: inspect,
    explain: explain
  };
});
