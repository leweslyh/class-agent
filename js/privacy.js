/* ============================================================
 * privacy.js — 写入前隐私脱敏（PII 检测 → 掩码 / 拒绝 → 再写入）
 * 设计原则：
 *   1. 原始敏感值只在本次函数调用内存在，不进入返回值、日志或存储；
 *   2. analyze() 只返回掩码后的文本、命中类别与数量；
 *   3. 所有写入（对话、记忆、班级档案）都必须先过这一层。
 * ============================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./util.js"));
  else { root.CK = root.CK || {}; root.CK.Privacy = factory(root.CK.Util); }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Util) {
  "use strict";

  // 检测前统一归一化：折叠全角、剔除零宽/不可见字符，堵住变形绕过。
  var normalize = (Util && Util.normalizeForMatch) || function (s) { return String(s == null ? "" : s); };

  var SURNAMES = "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤谷季宗柳";
  var NICK_OK = ["小智", "小慧", "小宇", "小轩", "小涵", "小泽", "小琪", "小阳", "小文", "小雅"];
  var PH = {
    idCard: "[身份证号已隐藏]",
    bankCard: "[银行卡号已隐藏]",
    phone: "[手机号已隐藏]",
    landline: "[电话已隐藏]",
    email: "[邮箱已隐藏]",
    password: "[密码已隐藏]",
    verifyCode: "[验证码已隐藏]",
    social: "[账号已隐藏]",
    studentId: "[学号已隐藏]",
    address: "[住址已隐藏]",
    name: "[姓名已隐藏]"
  };
  var TYPE_LABELS = {
    id_card: "身份证号",
    bank_card: "银行卡号",
    phone: "手机号",
    landline: "固定电话",
    email: "电子邮箱",
    password: "密码",
    verify_code: "验证码",
    social_account: "社交账号",
    student_id: "学号",
    address: "家庭住址",
    name: "姓名"
  };

  function hasDigitOrKeyword(s) {
    return /[0-9]|小区|花园|公寓|新村|家园|路|街|巷|号|栋|幢|单元|室|楼|村|镇|区/.test(s || "");
  }
  function isRealNameCandidate(name) {
    if (!name || name.length < 2) return false;
    if (NICK_OK.indexOf(name) >= 0) return false;
    if (name.charAt(0) === "小" || name.charAt(0) === "阿" || name.charAt(0) === "老") return false;
    return SURNAMES.indexOf(name.charAt(0)) >= 0;
  }

  /* 顺序敏感：长号码在前，地址上下文在泛地址前，姓名规则互不重叠 */
  var RULES = [
    {
      type: "id_card", token: PH.idCard,
      apply: function (s, hit) {
        return s.replace(/(^|[^\dA-Za-z])(\d{17}[\dXx])(?![\dA-Za-z])/g, function (m, pre) { hit(); return pre + PH.idCard; });
      }
    },
    {
      type: "bank_card", token: PH.bankCard,
      apply: function (s, hit) {
        return s.replace(/(^|[^\d])(\d{16,19})(?!\d)/g, function (m, pre) { hit(); return pre + PH.bankCard; });
      }
    },
    {
      type: "phone", token: PH.phone,
      apply: function (s, hit) {
        return s.replace(/(^|[^\d])(1[3-9]\d{9})(?!\d)/g, function (m, pre) { hit(); return pre + PH.phone; });
      }
    },
    {
      type: "landline", token: PH.landline,
      apply: function (s, hit) {
        return s.replace(/(^|[^\d])(0\d{2,3}[-\s]?\d{7,8})(?!\d)/g, function (m, pre) { hit(); return pre + PH.landline; });
      }
    },
    {
      type: "email", token: PH.email,
      apply: function (s, hit) {
        return s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, function () { hit(); return PH.email; });
      }
    },
    {
      type: "password", token: PH.password,
      apply: function (s, hit) {
        return s.replace(/((?:支付密码|登录密码|密码|口令)\s*(?:是|为|：|:)?\s*)[^\s，。；,.;!?！？]{3,}/g, function (m, pre) {
          if (pre.indexOf("已隐藏") >= 0) return m;
          hit(); return pre + PH.password;
        });
      }
    },
    {
      type: "verify_code", token: PH.verifyCode,
      apply: function (s, hit) {
        return s.replace(/((?:验证码|校验码|动态码)\s*(?:是|为|：|:)?\s*)\d{4,8}/g, function (m, pre) { hit(); return pre + PH.verifyCode; });
      }
    },
    {
      type: "social_account", token: PH.social,
      apply: function (s, hit) {
        return s.replace(/((?:QQ号?|微信号?|微信|抖音号|借书证号|读者证号)\s*(?:是|为|：|:)?\s*)[A-Za-z0-9_-]{5,20}/g, function (m, pre) {
          if (pre.indexOf("已隐藏") >= 0) return m;
          hit(); return pre + PH.social;
        });
      }
    },
    {
      type: "student_id", token: PH.studentId,
      apply: function (s, hit) {
        return s.replace(/((?:学号|考号|准考证号|座位号)\s*(?:是|为|：|:)?\s*)[A-Za-z0-9]{3,20}/g, function (m, pre) { hit(); return pre + PH.studentId; });
      }
    },
    {
      type: "address", token: PH.address,
      apply: function (s, hit) {
        // 上下文式地址：我家住在…… / 家庭住址：……
        s = s.replace(/((?:我家住在|我家住|我家在|家住|我住在|我住|我的家庭住址|家庭住址|我的住址|住址|联系地址)\s*(?:在|是|为|：|:)?\s*)([^，。；,.;!?！？\n]{2,45})/g, function (m, pre, loc) {
          if (loc.indexOf("已隐藏") >= 0) return m;
          if (!hasDigitOrKeyword(loc)) return m;
          hit(); return pre + PH.address;
        });
        // 没有上下文但明显是小区 / 门牌
        s = s.replace(/[\u4e00-\u9fa5]{2,10}(?:小区|花园|公寓|新村|家园)\s*\d{1,4}\s*(?:栋|号楼|幢|单元)?(?:\s*\d{1,4}\s*(?:单元|室|号))?/g, function () { hit(); return PH.address; });
        s = s.replace(/[\u4e00-\u9fa5]{2,8}(?:路|街|巷)\d{1,4}号(?:\d{1,4}室)?/g, function () { hit(); return PH.address; });
        return s;
      }
    },
    {
      type: "name", token: PH.name,
      apply: function (s, hit) {
        // 明确标注的真实姓名 / 全名
        s = s.replace(/((?:真实姓名|全名|姓名)\s*(?:是|叫|为|：|:)?\s*)[\u4e00-\u9fa5·]{2,6}/g, function (m, pre) { hit(); return pre + PH.name; });
        // 家人、同学等第三方姓名
        s = s.replace(/(我(?:的)?(?:妈妈|爸爸|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|同桌|同学|朋友|邻居))(?:的名字)?叫[\u4e00-\u9fa5]{2,4}/g, function (m, who) { hit(); return who + "叫" + PH.name; });
        // 自我介绍中的常见姓氏全名（昵称如“小智”不误伤）
        s = s.replace(/(我叫|我的名字是|我的名字叫)([\u4e00-\u9fa5]{2,3})/g, function (m, pre, name) {
          if (!isRealNameCandidate(name)) return m;
          hit(); return pre + PH.name;
        });
        return s;
      }
    }
  ];

  /**
   * 分析并脱敏一段文本。
   * @returns {{sanitized:string, findings:Array, hasSensitive:boolean, count:number, summary:string}}
   */
  function analyze(text) {
    // 先归一化再匹配：全角数字折叠为半角、零宽字符剔除，避免变形绕过 PII 规则。
    var src = normalize(text);
    var cur = src;
    var findings = [];
    var total = 0;

    RULES.forEach(function (rule) {
      var count = 0;
      var next = rule.apply(cur, function () { count += 1; });
      if (count > 0) {
        cur = next;
        total += count;
        findings.push({
          type: rule.type,
          label: TYPE_LABELS[rule.type] || rule.type,
          count: count,
          token: rule.token
        });
      }
    });

    var summary = summarize(findings);
    return {
      sanitized: cur,
      findings: findings,
      types: findings.map(function (f) { return f.type; }),
      labels: findings.map(function (f) { return f.label; }),
      hasSensitive: findings.length > 0,
      count: total,
      summary: summary
    };
  }

  function summarize(findings) {
    if (!findings || !findings.length) return "";
    var names = findings.map(function (f) { return f.label; });
    return names.join("、") + "（共 " + findings.reduce(function (n, f) { return n + f.count; }, 0) + " 项）";
  }

  function redact(text) { return analyze(text).sanitized; }

  function hasHiddenToken(text) {
    return /\[[^\]]{1,12}已隐藏\]/.test(String(text || ""));
  }

  /* 把已脱敏文本拆成“安全子句”：任何含隐藏占位符的子句都不进入抽取/入库 */
  function splitClauses(text) {
    var s = String(text || "");
    var out = [];
    var re = /[^，。；,.;!?！？\n]+[，。；,.;!?！？\n]?/g;
    var m;
    while ((m = re.exec(s))) {
      var c = m[0].trim();
      if (c) out.push(c);
    }
    if (!out.length && s.trim()) out.push(s.trim());
    return out;
  }

  function safeClauses(sanitized) {
    return splitClauses(sanitized).filter(function (c) { return !hasHiddenToken(c); });
  }

  function stripClausePunct(s) {
    return String(s || "").trim().replace(/^[，。；、,.;：:\s]+/, "").replace(/[，。；、,.;：:\s]+$/, "");
  }

  /* 扫描任意对象里的全部字符串（用于班级档案保存前检查） */
  function scanObject(obj) {
    var all = [];
    var seen = new WeakSet();
    (function walk(v) {
      if (v == null) return;
      if (typeof v === "string") { all.push(v); return; }
      if (typeof v === "object") {
        if (seen.has(v)) return;
        seen.add(v);
      }
      if (Array.isArray(v)) { v.forEach(walk); return; }
      if (typeof v === "object") { Object.keys(v).forEach(function (k) { walk(v[k]); }); }
    })(obj);
    var merged = {};
    all.forEach(function (t) {
      var r = analyze(t);
      r.findings.forEach(function (f) {
        if (!merged[f.type]) merged[f.type] = { type: f.type, label: f.label, count: 0, token: f.token };
        merged[f.type].count += f.count;
      });
    });
    var findings = Object.keys(merged).map(function (k) { return merged[k]; });
    return { findings: findings, hasSensitive: findings.length > 0, summary: summarize(findings) };
  }

  return {
    PH: PH,
    TYPE_LABELS: TYPE_LABELS,
    analyze: analyze,
    redact: redact,
    summarize: summarize,
    hasHiddenToken: hasHiddenToken,
    splitClauses: splitClauses,
    safeClauses: safeClauses,
    stripClausePunct: stripClausePunct,
    scanObject: scanObject
  };
});
