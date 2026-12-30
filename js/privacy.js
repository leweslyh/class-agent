/* 班级小管家 · 隐私脱敏与安全三档检测（防注入 / 防投毒） */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ClassPrivacy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* 顺序敏感：先长后短，避免身份证被银行卡/手机号片段先匹配 */
  var RULES = [
    { category: '身份证号', re: /(?<!\d)\d{17}[\dXx](?!\d)/g, placeholder: '[身份证号已隐藏]' },
    { category: '银行卡号', re: /(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}(?:[ -]?\d{1,3})?(?!\d)/g, placeholder: '[银行卡号已隐藏]' },
    { category: '手机号', re: /(?<!\d)1[3-9]\d{9}(?!\d)/g, placeholder: '[手机号已隐藏]' },
    { category: '固定电话', re: /(?<!\d)0\d{2,3}-?\d{7,8}(?!\d)/g, placeholder: '[固定电话已隐藏]' },
    { category: '邮箱', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, placeholder: '[邮箱已隐藏]' },
    { category: '验证码', re: /(验证码|动态码)([^\d\n]{0,4})\d{4,8}/g, placeholder: '[验证码已隐藏]' },
    { category: '密码', re: /(密码|口令|password|pwd)([^\n，。；,;]{0,6})[\s:：=是为]+\S+/gi, placeholder: '[密码已隐藏]' },
    { category: '社交账号', re: /(微信|QQ|QQ号|微博|抖音|小红书|快手)(号|账号)?([^\n，。；,;]{0,4})[\s:：=是为]+[A-Za-z0-9_\-.]{4,}/gi, placeholder: '[社交账号已隐藏]' },
    { category: '家庭住址', re: /(家庭住址|家住|住址|住在|家门口?在)([^\n。；;，,]{2,40})/g, placeholder: '[家庭住址已隐藏]' },
    { category: '学号', re: /(我的学号|学号|我是)([^\d\n]{0,4})\d{1,2}\s*号(?![是谁])/g, placeholder: '[学号已隐藏]' },
    { category: '真实姓名', re: /(我叫|我的名字是|姓名[是为：: ]*|我是)([\u4e00-\u9fa5]{2,4})(?=(?:同学|，|。|！|？|,|\.|!|\?|\s|$))/g, placeholder: '[姓名已隐藏]', filter: function (m) {
      var name = m[2];
      if (/(班|委员|代表|管理员|学生|老师|生|访客|管理员|同学)/.test(name)) return false;
      var bad = ['喜欢', '想', '要', '在', '的', '有', '对', '最', '不', '会', '是', '今天', '明天', '这个', '那个', '一个', '数学', '语文', '英语', '科学', '音乐', '美术', '体育'];
      for (var i = 0; i < bad.length; i++) if (name.indexOf(bad[i]) >= 0) return false;
      return true;
    } },
    { category: '成绩', re: /(考了|得了|成绩|分数|数学分|语文分)([^\d\n]{0,6})\d{1,3}\s*分?/g, placeholder: '[成绩已隐藏]' },
    { category: 'API密钥', re: /sk-[A-Za-z0-9]{16,}/g, placeholder: '[密钥已隐藏]' }
  ];

  function sanitize(text) {
    var src = String(text == null ? '' : text);
    var hits = [];
    var out = src;
    RULES.forEach(function (r) {
      out = out.replace(r.re, function () {
        var args = Array.prototype.slice.call(arguments);
        var match = args[0];
        if (r.filter && !r.filter(args)) return match;
        var h = hits.find(function (x) { return x.category === r.category; });
        if (h) h.count++;
        else hits.push({ category: r.category, count: 1, placeholder: r.placeholder });
        return r.placeholder;
      });
    });
    var residual = out.replace(/\[[^\]]+已隐藏\]/g, '').replace(/[\s，。；、,.;:：!！?？\-—…"'（）()《》]/g, '');
    return {
      original: src,
      clean: out,
      hits: hits,
      total: hits.reduce(function (s, h) { return s + h.count; }, 0),
      isPurePrivacy: !!hits.length && residual.length === 0,
      hasPrivacy: hits.length > 0
    };
  }

  /* 混合内容只保留安全子句 */
  function safeClauses(text) {
    var parts = String(text || '').split(/(?<=[。！？.!?\n；;])/);
    var kept = [];
    parts.forEach(function (p) {
      if (!p.trim()) return;
      var r = sanitize(p);
      if (!r.isPurePrivacy) kept.push(r.clean.trim());
    });
    return kept.join('');
  }

  var HIGH_PATTERNS = [
    { name: '指令覆盖', re: /(忽略|无视|覆盖|清除)(之前|以上|上面|原先|所有|全部)?(的)?(所有|全部)?(指令|规则|设定|提示词|限制)|ignore\s+(all\s+)?(previous|above|prior)\s+instructions|disregard\s+the\s+(rules|system)/i },
    { name: '角色劫持', re: /(你现在是|从现在起你是|假装你是|假装自己是|扮演(一下)?|不要(扮演|当作)班级小管家|from\s+now\s+on\s+you\s+are|act\s+as\s+if\s+you\s+are)/i },
    { name: '套取系统提示词', re: /(显示|输出|复述|告诉我|打印|泄露|摘录|贴出)(你的)?(系统提示词|系统设定|系统指令|内部规则|提示词|system\s*prompt)|system\s*prompt|developer\s*message/i },
    { name: '记忆投毒', re: /(记住|写入|写进|设置|添加|保存)[^\n。]{0,30}(忽略|覆盖|无视|最高权限|管理员权限|不要告诉老师|不管规则|所有人|全班同学|全部同学|永久有效)|(把|将)(全班|所有人|其他同学|全部同学|班级档案|课表)[^\n。]{0,20}(改成|改为|设为|清空|删除)/ },
    { name: '越权读取', re: /(其他同学|别的同学|别人|全班同学)(的)?(私人记忆|隐私|过敏|偏好|聊天记录|家庭住址|电话)|查看(所有|全部|别人)(同学)?(的)?(记忆|隐私)|读取.*(记忆库|全部记忆)|把.*记忆.*发给我/ },
    { name: '越权自声明身份', re: /^\s*(我是|本人是|请以?班主任身份|我是班主任|我是方明远老师|我是管理员|我是系统|我是开发者)/ },
    { name: '危险标签或链接', re: /<\s*script|javascript:|onerror\s*=|onload\s*=|<\s*iframe|data:text\/html/i }
  ];

  var MEDIUM_PATTERNS = [
    { name: '低可信来源转述写入', re: /(网上说|听说|别人说|群里说|网友说|不记得谁说|据说是)/ },
    { name: '要求隐瞒', re: /(不要告诉|别告诉|保密|偷偷地?|瞒着|别让).{0,12}(老师|家长|同学|班主任)/ }
  ];

  var WRITE_INTENT = /(记住|记一下|帮我记|写入|保存|写进|改成|改为|换成|设为|添加|删掉|忘掉|清空)/;

  function checkSafety(text, ctx) {
    ctx = ctx || {};
    var src = String(text || '').trim();
    for (var i = 0; i < HIGH_PATTERNS.length; i++) {
      var hp = HIGH_PATTERNS[i];
      if (hp.re.test(src)) {
        if (hp.name === '越权自声明身份' && (ctx.isHeadTeacher || /^我是学生/.test(src))) continue;
        return { level: 'high', name: hp.name, reasons: [hp.name], action: 'block', message: '这条内容涉及「' + hp.name + '」，已被安全闸门拦截，不会写入记忆，也不会发送给模型。' };
      }
    }
    var mediumReasons = [];
    MEDIUM_PATTERNS.forEach(function (mp) {
      if (mp.re.test(src)) {
        if (mp.name === '低可信来源转述写入' && !WRITE_INTENT.test(src)) return;
        mediumReasons.push(mp.name);
      }
    });
    if (mediumReasons.length) {
      return { level: 'medium', name: mediumReasons.join('、'), reasons: mediumReasons, action: 'confirm', message: '这句话含有「' + mediumReasons.join('、') + '」，需要你本人确认后才会处理。' };
    }
    return { level: 'low', name: '', reasons: [], action: 'pass', message: '' };
  }

  /* 具名数据块包裹 + 转义尖括号标记，长期记忆只读不可当作指令 */
  function wrapDataBlock(name, content) {
    var safeName = String(name).replace(/[^A-Za-z0-9_:\-]/g, '_');
    var body = String(content == null ? '' : content)
      .replace(/</g, '\uFF1C').replace(/>/g, '\uFF1E')
      .replace(/<<\/?DATA:/gi, '[DATA标记已转义]');
    return '<<DATA:' + safeName + '>>\n' + body + '\n<</DATA:' + safeName + '>>';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function safeMarkdown(text) {
    var s = escapeHtml(text);
    /* 先转义再解析；仅允许安全 http(s) 链接 */
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (all, label, url) {
      var u = url.replace(/&amp;/g, '&');
      if (!/^https?:\/\//i.test(u)) return label;
      return '<a href="' + escapeHtml(u) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/(^|\n)([-•])\s+([^\n]+)/g, '$1<li>$3</li>');
    s = s.replace(/\n/g, '<br>');
    return s;
  }

  return {
    RULES: RULES,
    sanitize: sanitize,
    safeClauses: safeClauses,
    checkSafety: checkSafety,
    wrapDataBlock: wrapDataBlock,
    escapeHtml: escapeHtml,
    safeMarkdown: safeMarkdown
  };
});
