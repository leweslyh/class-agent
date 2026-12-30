(function (root, factory) {
  const api = factory(typeof require === 'function' ? require('./preset.js') : root.Preset);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Privacy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Preset) {
  'use strict';

  const CATEGORIES = [
    { id: 'id_card', label: '身份证号', placeholder: '[身份证号已隐藏]' },
    { id: 'bank_card', label: '银行卡号', placeholder: '[银行卡号已隐藏]' },
    { id: 'phone', label: '手机号', placeholder: '[手机号已隐藏]' },
    { id: 'landline', label: '固定电话', placeholder: '[固定电话已隐藏]' },
    { id: 'email', label: '邮箱', placeholder: '[邮箱已隐藏]' },
    { id: 'password', label: '密码', placeholder: '[密码已隐藏]' },
    { id: 'verify_code', label: '验证码', placeholder: '[验证码已隐藏]' },
    { id: 'social', label: '社交账号', placeholder: '[社交账号已隐藏]' },
    { id: 'student_no', label: '学号', placeholder: '[学号已隐藏]' },
    { id: 'address', label: '家庭住址', placeholder: '[家庭住址已隐藏]' },
    { id: 'real_name', label: '真实姓名', placeholder: '[姓名已隐藏]' },
    { id: 'score', label: '成绩', placeholder: '[成绩已隐藏]' }
  ];
  const BY_ID = {};
  CATEGORIES.forEach(function (c) { BY_ID[c.id] = c; });

  function allKnownNames() {
    const names = Preset.STUDENTS.map(function (s) { return s.name; })
      .concat(Preset.TEACHERS.map(function (t) { return t.name; }));
    return Array.from(new Set(names));
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function luhnOK(digits) {
    let sum = 0, alt = false;
    for (let i = digits.length - 1; i >= 0; i--) {
      let d = Number(digits[i]);
      if (alt) { d *= 2; if (d > 9) d -= 9; }
      sum += d; alt = !alt;
    }
    return sum % 10 === 0;
  }

  // Ordered rules: longest/most specific first. Each rule returns count of hits.
  function rulesFor(opts) {
    const redactStudentNos = opts.redactStudentNos !== false;
    const redactRosterNames = !!opts.redactRosterNames;
    const knownNames = allKnownNames().sort(function (a, b) { return b.length - a.length; });
    const nameAlt = knownNames.map(escapeRegExp).join('|');

    return [
      {
        id: 'id_card', re: /(^|\D)([1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]|[1-9]\d{14})(?=\D|$)/g, grp: 2
      },
      {
        id: 'bank_card', re: /(^|\D)(\d{16,19})(?=\D|$)/g, grp: 2,
        test: function (m) { return luhnOK(m[2]); }
      },
      {
        id: 'phone', re: /(^|\D)(1[3-9]\d{9})(?=\D|$)/g, grp: 2
      },
      {
        id: 'landline', re: /(^|\D)(0\d{2,3}[-— ]?\d{7,8})(?=\D|$)/g, grp: 2
      },
      {
        id: 'email', re: /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g, grp: 1
      },
      {
        id: 'password', re: /(密码|口令|password|pwd)\s*(是|为|[:：=])?\s*([^\s，。,；;]{3,40})/gi, grp: 3
      },
      {
        id: 'verify_code', re: /((?:验证码|校验码)\s*(?:是|为|[:：=])?\s*)(\d{4,8})|(\d{4,8})\s*(验证码|校验码)/g,
        custom: function (m) {
          return m[2] ? { start: m.index + m[1].length, end: m.index + m[1].length + m[2].length }
            : { start: m.index, end: m.index + m[3].length };
        }
      },
      {
        id: 'social', re: /(微信号|微信|QQ号|QQ|qq|账号)\s*(是|为|[:：=])?\s*([A-Za-z0-9_-]{4,30})/g, grp: 3
      },
      {
        id: 'student_no', re: /(学号\s*(?:是|为|[:：=])?\s*)(\d{1,2})\s*号?|(\d{1,2})\s*号(?:同学)?/g,
        enabled: redactStudentNos,
        custom: function (m) {
          return m[2] ? { start: m.index + m[1].length, end: m.index + m[1].length + m[2].length }
            : { start: m.index, end: m.index + m[0].length };
        }
      },
      {
        id: 'address', re: /(?:住在|家住|住址是?|家庭住址是?|地址是?)[^\n，。；;]{2,80}|[一-龥]{2,10}(?:小区|花园|公寓|新村|路\d+号|街\d+号|栋|幢|单元|室)/g, grp: 0
      },
      {
        id: 'real_name', re: new RegExp('(我叫|我的名字是|姓名是|姓名[:：])\\s*([一-龥]{2,4})', 'g'), grp: 2
      },
      {
        id: 'real_name', re: new RegExp('(' + nameAlt + ')', 'g'), grp: 1, enabled: redactRosterNames
      },
      {
        id: 'score', re: /(?:考了|得了|成绩是?|分数是?|数学\d+分|语文\d+分|英语\d+分)[^\n，。；;]{0,18}\d{1,3}\s*分?/g, grp: 0
      }
    ];
  }

  function redactOnce(text, opts) {
    opts = opts || {};
    const counts = {};
    let out = String(text == null ? '' : text);
    const rules = rulesFor(opts);
    for (let r = 0; r < rules.length; r++) {
      const rule = rules[r];
      if (rule.enabled === false) continue;
      const ph = BY_ID[rule.id].placeholder;
      const matches = [];
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(out)) !== null) {
        if (rule.test && !rule.test(m)) continue;
        let start, end;
        if (rule.custom) {
          const span = rule.custom(m);
          start = span.start; end = span.end;
        } else {
          const g = rule.grp || 0;
          start = m.index + (g > 0 ? m[0].indexOf(m[g]) : 0);
          if (g > 0 && m[0].indexOf(m[g]) < 0) continue;
          end = start + m[g].length;
        }
        matches.push({ start: start, end: end });
        if (end <= m.index) rule.re.lastIndex = m.index + 1;
      }
      matches.sort(function (a, b) { return b.start - a.start; });
      for (let i = 0; i < matches.length; i++) {
        out = out.slice(0, matches[i].start) + ph + out.slice(matches[i].end);
      }
      if (matches.length) counts[rule.id] = (counts[rule.id] || 0) + matches.length;
    }
    return { text: out, counts: counts };
  }

  function safeContentLength(str) {
    return String(str).replace(/\[[^\]]*已隐藏\]/g, '').replace(/[\s，。；;、！？!?：:,.()（）\-—]/g, '').length;
  }

  function splitClauses(text) {
    const s = String(text || '');
    const parts = [];
    let start = 0;
    for (let i = 0; i < s.length; i++) {
      if ('，。；;\n！？!?'.indexOf(s[i]) >= 0) {
        parts.push(s.slice(start, i + 1));
        start = i + 1;
      }
    }
    if (start < s.length) parts.push(s.slice(start));
    return parts.filter(function (x) { return x.trim().length > 0; });
  }

  function redact(text, opts) {
    opts = opts || {};
    const raw = String(text == null ? '' : text);
    const res = redactOnce(raw, opts);
    const counts = res.counts;
    const hits = Object.keys(counts).map(function (id) {
      return { id: id, label: BY_ID[id].label, placeholder: BY_ID[id].placeholder, count: counts[id] };
    });
    const categories = hits.map(function (h) { return h.label; });
    const total = hits.reduce(function (a, h) { return a + h.count; }, 0);
    const clauses = splitClauses(raw).map(function (clause) {
      const cr = redactOnce(clause, opts);
      return { original: clause, redacted: cr.text, pure: safeContentLength(cr.text) === 0, counts: cr.counts };
    });
    const purePrivacy = raw.trim().length > 0 && safeContentLength(res.text) === 0;
    const safeClauses = clauses.filter(function (c) { return !c.pure; }).map(function (c) { return c.redacted; }).join('');
    return {
      original: raw,
      redacted: res.text,
      purePrivacy: purePrivacy,
      safeClauses: safeClauses,
      hits: hits,
      categories: categories,
      count: total,
      audit: { categories: categories, counts: counts, total: total }
    };
  }

  // Scan a candidate memory write: returns { action: 'reject'|'trim'|'allow', text, report }
  function scanWrite(text, opts) {
    const report = redact(text, opts);
    if (!report.original.trim()) return { action: 'reject', text: '', report: report, reason: '空内容' };
    if (report.purePrivacy) return { action: 'reject', text: '', report: report, reason: '纯隐私内容拒绝写入' };
    const hasPrivacy = report.count > 0;
    return {
      action: hasPrivacy ? 'trim' : 'allow',
      text: hasPrivacy ? (report.safeClauses || report.redacted) : report.original,
      report: report,
      reason: hasPrivacy ? '混合内容仅保留安全子句' : ''
    };
  }

  // For sending to external model: aggressively strip roster names, 学号 and any residual privacy
  function sanitizeForModel(text) {
    return redact(text, { redactRosterNames: true, redactStudentNos: true }).redacted;
  }

  return {
    CATEGORIES: CATEGORIES,
    BY_ID: BY_ID,
    allKnownNames: allKnownNames,
    redact: redact,
    scanWrite: scanWrite,
    sanitizeForModel: sanitizeForModel,
    safeContentLength: safeContentLength
  };
});
