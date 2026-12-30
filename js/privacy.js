/* =========================================================================
 * privacy.js —— 隐私脱敏工作台
 * 识别：身份证号 / 银行卡号 / 手机号 / 固定电话 / 邮箱 / 密码 / 验证码 /
 *       社交账号 / 学号 / 家庭住址 / 真实姓名
 * 原则：原文不落盘、不进日志、不进模型；审计只记类别与数量
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Preset = CB.Preset || (typeof require === 'function' ? require('./preset.js') : null);

  const PLACEHOLDER = {
    '身份证号': '[身份证号已隐藏]',
    '银行卡号': '[银行卡号已隐藏]',
    '手机号': '[手机号已隐藏]',
    '固定电话': '[固定电话已隐藏]',
    '邮箱': '[邮箱已隐藏]',
    '密码': '[密码已隐藏]',
    '验证码': '[验证码已隐藏]',
    '社交账号': '[社交账号已隐藏]',
    '学号': '[学号已隐藏]',
    '家庭住址': '[家庭住址已隐藏]',
    '真实姓名': '[姓名已隐藏]'
  };

  const FILLER = /^(?:(?:我叫|我是|我的|是|为|联系方式|电话|手机号|手机|号码|固定电话|身份证号|银行卡号|邮箱|社交账号|账号|密码|验证码|QQ|微信|家住|住在|住址|住|家庭住址|地址|学号|姓名|叫|在|和|跟|与|的|了|请|帮我|如下|，|,|。|：|:|\s)+)$/g;

  const NAME_LIST = (function () {
    const names = [];
    if (Preset) {
      Preset.STUDENTS.forEach(function (s) { names.push(s.name); });
      Preset.TEACHERS.forEach(function (t) { names.push(t.name); });
      Preset.PRESET_USERS.forEach(function (u) { names.push(u.displayName); });
    }
    return Array.from(new Set(names)).sort(function (a, b) { return b.length - a.length; });
  })();

  // 用哨兵保护已替换片段，避免后续规则重复命中
  function makeSentinel(i) { return '\uE000' + i + '\uE001'; }

  function desensitizeClause(clause, opts) {
    const counts = {};
    let s = String(clause || '');
    const sentinels = {};
    let seq = 0;
    function mark(category) {
      const token = makeSentinel(seq++);
      sentinels[token] = PLACEHOLDER[category];
      counts[category] = (counts[category] || 0) + 1;
      return token;
    }
    function replace(re, category, replacer) {
      s = s.replace(re, function (match, p1, p2) {
        if (replacer) return replacer(match, p1, p2);
        return mark(category);
      });
    }

    // 1) 身份证号（18位，含校验位 X）
    replace(/(?<!\d)([1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx])(?!\d)/g, '身份证号');
    // 15 位老身份证
    replace(/(?<!\d)([1-9]\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3})(?!\d)/g, '身份证号');
    // 2) 手机号
    replace(/(?<!\d)(1[3-9]\d{9})(?!\d)/g, '手机号');
    // 3) 固定电话
    replace(/(?<!\d)(0\d{2,3}[-— ]?\d{7,8})(?!\d)/g, '固定电话');
    // 4) 银行卡号（16-19 位数字）
    replace(/(?<!\d)(\d{16,19})(?!\d)/g, '银行卡号');
    // 5) 邮箱
    replace(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, '邮箱');
    // 6) 密码 / 口令
    replace(/((?:密码|口令|password|pwd)\s*(?:是|为|[:：=])?\s*)[A-Za-z0-9!@#$%^&*._-]{4,}/gi, '密码', function (m, prefix) {
      return prefix + mark('密码');
    });
    // 6b) 无前缀的独立密码类 token（如 "123456" 单独出现在登录/密码上下文）
    replace(/(?<!\d)(123456)(?!\d)/g, '密码');
    // 7) 验证码
    replace(/((?:验证码|动态码|OTP)\s*(?:是|为|[:：=])?\s*)\d{4,8}/gi, '验证码', function (m, prefix) { return prefix + mark('验证码'); });
    // 8) 社交账号
    replace(/((?:QQ|微信|weixin|wechat|小红书|抖音)\s*(?:号|账号|ID)?\s*(?:是|为|[:：=])?\s*)[A-Za-z0-9_-]{5,}/gi, '社交账号', function (m, prefix) { return prefix + mark('社交账号'); });
    // 9) 学号（"学号 30" / "我是 30 号" / "30号同学"）
    replace(/(学号\s*[:：]?\s*)(\d{1,2})\s*号?/g, '学号', function (m, prefix) { return prefix + mark('学号'); });
    replace(/((?:我是|他是|她是|叫)?)(\d{1,2})\s*号(?:同学)?/g, '学号', function (m, prefix) { return prefix + mark('学号'); });
    // 10) 家庭住址
    replace(/((?:家庭住址|家住|住在|住址|地址)\s*[:：]?\s*)([^\s，。；！？,.;!?]{4,40})/g, '家庭住址', function (m, prefix) { return prefix + mark('家庭住址'); });
    // 11) 真实姓名（默认开启；班级档案本地展示与实体解析时可关闭）
    if (!opts || opts.protectNames !== false) {
      NAME_LIST.forEach(function (name) {
        const re = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
        replace(re, '真实姓名');
      });
    }

    // 回填占位符
    s = s.replace(/\uE000(\d+)\uE001/g, function (_, idx) { return sentinels[idx] || ''; });
    s = s.replace(/\uE002/g, '');
    s = s.replace(/\s{2,}/g, ' ').trim();
    return { safe: s, counts: counts };
  }

  function isMeaningful(s) {
    const cleaned = String(s || '')
      .replace(/\[[^\]]*已隐藏\]/g, '')
      .replace(FILLER, '')
      .replace(/[\s，,。：:；;！!？?'"“”‘’()（）\-—_.]/g, '');
    return cleaned.length >= 2 && /[\u4e00-\u9fa5A-Za-z0-9]/.test(cleaned);
  }

  function splitClauses(text) {
    const parts = String(text || '').split(/(?<=[。！？；\n])/);
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }

  function scan(text, opts) {
    const raw = String(text == null ? '' : text);
    const clauses = splitClauses(raw).map(function (c) {
      const r = desensitizeClause(c, opts);
      const privacyCount = Object.values(r.counts).reduce(function (a, b) { return a + b; }, 0);
      return { raw: c, safe: r.safe, categories: r.counts, hasPrivacy: privacyCount > 0, meaningful: isMeaningful(r.safe) };
    });
    const categories = {};
    let totalCount = 0;
    clauses.forEach(function (c) {
      Object.keys(c.categories).forEach(function (k) {
        categories[k] = (categories[k] || 0) + c.categories[k];
        totalCount += c.categories[k];
      });
    });
    const kept = clauses.filter(function (c) { return !c.hasPrivacy || c.meaningful; })
      .map(function (c) { return c.safe; });
    const safeText = kept.join('').replace(/\s{2,}/g, ' ').trim();
    return {
      raw: raw,
      safeText: safeText,
      clauses: clauses,
      categories: categories,
      totalCount: totalCount,
      hasPrivacy: totalCount > 0,
      rejected: totalCount > 0 && !isMeaningful(safeText)
    };
  }

  // 注入外部模型前的最终净化（转义尖括号，防数据块越界）
  function sanitizeForModel(text, opts) {
    const r = scan(text, opts);
    const safe = r.rejected ? '' : r.safeText;
    return safe.replace(/</g, '＜').replace(/>/g, '＞');
  }

  function auditSummary(result) {
    return { categories: result.categories || {}, totalCount: result.totalCount || 0 };
  }

  CB.Privacy = {
    PLACEHOLDER, NAME_LIST, scan, desensitizeClause, sanitizeForModel, auditSummary, isMeaningful
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Privacy;
})(typeof window !== 'undefined' ? window : globalThis);
