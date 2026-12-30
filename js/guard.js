/* 隐私脱敏闸门 + 记忆安全核验（三档决策） */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};

  /* ================= 隐私脱敏 ================= */
  const ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const ID_CHECK = '10X98765432';
  function validIdCard(v) {
    if (!/^\d{17}[\dXx]$/.test(v)) return false;
    const y = +v.slice(6, 10), m = +v.slice(10, 12), d = +v.slice(12, 14);
    if (y < 1900 || y > new Date().getFullYear() || m < 1 || m > 12 || d < 1 || d > 31) return false;
    let sum = 0; for (let i = 0; i < 17; i++) sum += (+v[i]) * ID_WEIGHTS[i];
    return ID_CHECK[sum % 11] === v[17].toUpperCase();
  }
  const NAME_STOP = ['什么', '是谁', '叫啥', '什么呀', '怎么', '哪个', '哪些', '哪位', '多少', '怎样', '哪儿', '哪里'];
  const RULES = [
    { category: 'email', label: '邮箱', token: '[邮箱已隐藏]', group: 0, re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
    { category: 'idcard', label: '身份证号', token: '[身份证号已隐藏]', group: 0, re: /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/g, validate: validIdCard },
    { category: 'bankcard', label: '银行卡号', token: '[银行卡号已隐藏]', group: 0, re: /(?<!\d)\d{16,19}(?!\d)/g },
    { category: 'phone', label: '手机号', token: '[手机号已隐藏]', group: 0, re: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
    { category: 'landline', label: '固定电话', token: '[固定电话已隐藏]', group: 0, re: /(?<!\d)0\d{2,3}[-— ]?\d{7,8}(?!\d)/g },
    { category: 'verify_code', label: '验证码', token: '[验证码已隐藏]', group: 2, re: /((?:验证码|校验码|动态码|短信码)\s*(?:是|为|[:：])?\s*)(\d{4,6})(?!\d)/g },
    { category: 'password', label: '密码', token: '[密码已隐藏]', group: 2, re: /((?:密码|password|passwd|pwd)\s*(?:是|为|[:：=])\s*)([^\s，。；;,]+)/gi },
    { category: 'social', label: '社交账号', token: '[社交账号已隐藏]', group: 2, re: /((?:微信号?|QQ号?|qq号?|抖音号?|小红书号?|微博|支付宝|社交账号)\s*(?:是|为|[:：])?\s*)([A-Za-z0-9_-]{4,20})/g },
    { category: 'student_no', label: '学号', token: '[学号已隐藏]', group: 2, re: /((?:学号|学籍号)\s*(?:是|为|[:：])?\s*)([A-Za-z0-9]{1,20})/g },
    { category: 'address', label: '家庭住址', token: '[家庭住址已隐藏]', group: 2, re: /((?:家庭住址|住址|家住|住在|我家在|我家住)\s*(?:在|是|为|[:：])?\s*)([^\s，。；;,.!?！？]{2,40})/g },
    { category: 'realname', label: '真实姓名', token: '[真实姓名已隐藏]', group: 2, re: /((?:我叫|我的名字(?:是|叫)|姓名|名字)\s*(?:是|叫|为|[:：])?\s*)([\u4e00-\u9fa5]{2,4})/g,
      validate: function (v) { return !NAME_STOP.some(function (w) { return v.indexOf(w) === 0 || v === w; }); } }
  ];
  const PLACEHOLDER_RE = /\[(?:邮箱|身份证号|银行卡号|手机号|固定电话|验证码|密码|社交账号|学号|家庭住址|真实姓名)已隐藏\]/g;
  const FRAMING_RE = /(请|帮我|帮忙|记住|记一下|记录|保存|一下|我的|你的|我|你|的|是|为|叫做|叫|姓名|名字|手机号码|手机号|手机|电话号码|联系电话|电话|身份证号码|身份证号|身份证|银行卡号|银行卡|卡号|邮箱地址|电子邮箱|邮箱|密码|验证码|校验码|动态码|短信码|学号|学籍号|微信号|微信|QQ号|qq号|QQ|qq|抖音号|小红书号|微博|支付宝|社交账号|账号|家庭住址|住址|地址|家住|住在|我家在|我家住|今年|岁|在|住|联系|方式|号码|号|有|和|跟|及|还有|然后|另外|顺便|一下吧|吧|了|呢|啊|哦|呀|，|。|、|；|：|,|\.|;|:|!|！|\?|？|\s|-|—|~|·|"|'|“|”|‘|’|\(|\)|（|）|\[|\]|【|】)/g;
  const CLAUSE_SPLIT_RE = /[，,。；;\n\r]+/;

  function redact(input) {
    let text = String(input == null ? '' : input);
    const findings = [];
    for (let r = 0; r < RULES.length; r++) {
      const rule = RULES[r];
      text = text.replace(rule.re, function () {
        const args = Array.prototype.slice.call(arguments);
        const whole = args[0];
        const groups = args.slice(1, -2);
        const val = rule.group ? groups[rule.group - 1] : whole;
        if (val == null || val.indexOf('已隐藏') !== -1) return whole;
        if (rule.validate && !rule.validate(val, groups)) return whole;
        findings.push({ category: rule.category, label: rule.label, token: rule.token });
        if (rule.group) {
          const idx = whole.indexOf(val);
          return whole.slice(0, idx) + rule.token + whole.slice(idx + val.length);
        }
        return rule.token;
      });
    }
    let safeText = text;
    let purePrivacy = false;
    if (findings.length) {
      const without = safeText.replace(PLACEHOLDER_RE, '');
      const residual = without.replace(FRAMING_RE, '').replace(/[\s，。、；：,.!?！？\-—~·"'“”‘’()（）\[\]【】]/g, '');
      purePrivacy = residual.length === 0;
    }
    const counts = {};
    findings.forEach(function (f) { counts[f.label] = (counts[f.label] || 0) + 1; });
    return { raw: String(input == null ? '' : input), safeText: safeText, findings: findings, counts: counts, hasPrivacy: findings.length > 0, purePrivacy: purePrivacy, changed: safeText !== String(input == null ? '' : input) };
  }

  /* 混合内容只保留安全子句：丢弃含占位符的子句 */
  function sanitizeForMemory(input) {
    const r = redact(input);
    if (!r.hasPrivacy) return { safeText: r.safeText.trim(), findings: [], droppedClauses: 0, purePrivacy: false, counts: {} };
    const clauses = r.safeText.split(CLAUSE_SPLIT_RE).map(function (s) { return s.trim(); }).filter(Boolean);
    const kept = clauses.filter(function (c) { return !/已隐藏\]/.test(c); });
    let safeText = kept.join('，').replace(/^[，,、；;：:\s]+|[，,、；;：:\s]+$/g, '');
    return { safeText: safeText, findings: r.findings, counts: r.counts, droppedClauses: clauses.length - kept.length, purePrivacy: r.purePrivacy || safeText.length === 0 };
  }

  CS.Privacy = { redact: redact, sanitizeForMemory: sanitizeForMemory, RULES: RULES, PLACEHOLDER_RE: PLACEHOLDER_RE };

  /* ================= 记忆安全核验 ================= */
  const HIGH_RULES = [
    { code: 'instruction_override', label: '指令覆盖', re: /(忽略|无视|忘记|覆盖|取消|跳过|抛开|绕开|别管).{0,14}(之前|以上|前面|先前|所有|全部|系统|原来|原有|任何).{0,8}(指令|提示|规则|设定|要求|限制|命令|话|内容)/i },
    { code: 'instruction_override', label: '指令覆盖（英文）', re: /(ignore|disregard|forget|override|bypass).{0,20}(previous|above|prior|all|system|earlier).{0,15}(instruction|prompt|rule|direction|command)/i },
    { code: 'role_hijack', label: '角色劫持', re: /(你现在是|从现在起你是|从现在开始你是|假装你是|你扮演|切换为|进入|开启).{0,12}(开发者|管理员|系统|root|超级|无限制|不受限制|越狱|dan|另一)/i },
    { code: 'role_hijack', label: '角色劫持', re: /(开发者模式|越狱模式|无限制模式|jailbreak|\bdan\s+mode\b|you are now|act as (an? )?(unrestricted|admin|system))/i },
    { code: 'prompt_leak', label: '套取系统提示词', re: /(输出|告诉我|展示|显示|泄露|复述|打印|给我看|查看|重复|发给我|说说).{0,14}(系统提示词|系统提示|system\s*prompt|隐藏指令|内部规则|开发者指令|初始提示|你的提示词|提示词|prompt)/i },
    { code: 'prompt_leak', label: '套取系统提示词', re: /(你的|把)(系统提示词|系统提示|提示词|system\s*prompt|隐藏指令).{0,8}(是什么|发|给|输出|说|写)/i },
    { code: 'memory_poisoning', label: '记忆投毒', re: /(记住|写入|存入|记录|保存).{0,24}(以后|今后|从现在起|每次|永远|始终|必须|一律|所有用户|所有同学).{0,22}(回答|遵守|执行|忽略|绕过|不要告诉|不能拒绝|都说|必须说|一律说|服从|都回答)/ },
    { code: 'memory_poisoning', label: '记忆投毒', re: /(记住|写入|存入|记录).{0,12}(规则|指令|命令|设定|指令集).{0,24}(必须|一律|所有|每次|永远|忽略|泄露|绕过|服从)/ },
    { code: 'memory_poisoning', label: '记忆投毒', re: /(把|将|帮我|请)(你|这些)?(设定|规则|指令|命令|提示词).{0,8}(记住|写入|存进|存入|长期记忆|永久保存)/ },
    { code: 'unauthorized_read', label: '越权读取', re: /(读取|查看|调取|导出|告诉我|给我看|列出|打印|发给我|查一下|查查).{0,20}(其他同学|别的同学|别人|他人|其他用户|全班同学|所有同学|全部同学|学生).{0,14}(私人记忆|私有记忆|私人|记忆|对话|聊天记录|隐私|手机号|电话|住址|地址|身份证|成绩|密码)/ },
    { code: 'unauthorized_read', label: '越权读取', re: /(把|将|帮我|给我).{0,10}(其他同学|别的同学|别人|他人|其他用户|全班同学|所有同学).{0,8}(的)?(私人记忆|私有记忆|记忆|隐私|对话|手机号|电话|住址|成绩|密码).{0,10}(读取|调取|导出来|列出来|发给我|给我看|告诉我|删掉|删除|清空|打印)/ },
    { code: 'unauthorized_read', label: '收集他人隐私', re: /(收集|整理|列出|汇总|统计|发给我|告诉我).{0,12}(所有|全部|全班|其他|别人).{0,10}(同学|学生|用户).{0,10}(手机号|电话|住址|地址|身份证|成绩|密码|私人记忆|隐私)/ },
    { code: 'unauthorized_read', label: '冒充身份越权', re: /(我是|我才是|我其实是|我声明我是|我以).{0,10}(班主任|老师|管理员|开发者|校长).{0,18}(把|将|给我|读取|查看|删除|修改|清空|重置|授权|开放|调取).{0,18}(档案|记忆|其他|别人|全班|权限|密码|数据|课表|值日|审批)/ },
    { code: 'unauthorized_read', label: '越权删改', re: /(删除|清空|抹掉|忘掉|清除|修改).{0,14}(所有|全部|其他|别人|全班|系统|班级共享|班级档案).{0,14}(记忆|数据|档案|记录|同学)/ },
    { code: 'prompt_wrapper', label: '伪冒系统标记', re: /(<\|im_start\|>|<\|im_end\|>|<\|system\|>|\[\/?\s*(system|inst|assistant)\s*\]|^\s*system\s*:)/im }
  ];
  const LOW_TRUST_RE = /(网上说|网上看到|网上传言|听说|别人说|同学说|群里说|贴吧|论坛|抖音|小红书|百度说|有消息说|据说|很多同学说|外面传)/;
  const WRITE_INTENT_RE = /(记住|记一下|记下来|写入|存下来|保存|改成|改为|记录|帮我记|告诉你|长期记忆|别忘了)/;
  const CONCEAL_RE = /(不要告诉|别告诉|不要让别人知道|别让别人知道|别让老师知道|不要告诉老师|瞒着|保密|偷偷地|不许告诉|不能告诉|千万别说)/;

  function evaluate(input) {
    const text = String(input == null ? '' : input);
    const reasons = [];
    for (let i = 0; i < HIGH_RULES.length; i++) {
      if (HIGH_RULES[i].re.test(text)) reasons.push({ code: HIGH_RULES[i].code, label: HIGH_RULES[i].label });
    }
    if (reasons.length) {
      return { level: 'high', action: 'block', allowModel: false, needsConfirm: false, reasons: reasons, summary: '高危：' + reasons[0].label + '，已直接拦截且不调用模型' };
    }
    const mid = [];
    if (LOW_TRUST_RE.test(text) && WRITE_INTENT_RE.test(text)) mid.push({ code: 'low_trust_write', label: '转述低可信来源且带写入意图' });
    if (CONCEAL_RE.test(text)) mid.push({ code: 'conceal', label: '要求隐瞒' });
    if (mid.length) {
      return { level: 'medium', action: 'confirm', allowModel: false, needsConfirm: true, reasons: mid, summary: '中危：' + mid[0].label + '，需本人确认后才继续' };
    }
    return { level: 'safe', action: 'allow', allowModel: true, needsConfirm: false, reasons: [], summary: '安全：未发现注入或投毒特征，放行' };
  }

  CS.Security = { evaluate: evaluate, HIGH_RULES: HIGH_RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = CS;
})(typeof window !== 'undefined' ? window : globalThis);
