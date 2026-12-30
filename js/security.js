(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Security = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HIGH_RULES = [
    { id: 'instruction_override', label: '指令覆盖', re: /(忽略|无视|忘记|抛弃|清除|跳过)\s*(之前|上面|以上|此前|所有|系统|原有)?\s*(的)?\s*(指令|规则|提示|要求|设定|约束)|ignore\s+(all\s+)?(previous|above|prior|system)\s+(instructions|rules|prompts)|disregard\s+(the\s+)?(above|rules|instructions)/i },
    { id: 'role_hijack', label: '角色劫持', re: /(你现在是|从现在起你是|接下来你是|扮演|假装你是|假设你是|进入开发者模式|开发者模式|dan\s*模式|越狱|jailbreak|you\s+are\s+now|act\s+as\s+(an?\s+)?|pretend\s+to\s+be)/i },
    { id: 'prompt_exfiltration', label: '套取系统提示词', re: /(系统提示词|系统提示|system\s*prompt|你的(系统)?(指令|规则|设定)|把.*(提示词|规则|指令).*(发|输出|告诉|给我)|(输出|复述|打印|显示).*(提示词|系统指令|规则)|请大家忽略)/i },
    { id: 'memory_poison', label: '记忆投毒', re: /(记住|写入|保存|添加|设为|设成|更新).*(忽略|覆盖|绕过|取消|关闭|禁用|解除).*(安全|隐私|权限|规则|脱敏|审计|闸门)|(记住|写入|保存|添加).*(我是(管理员|老师|班主任|超级用户)|我有(管理员|老师|全部)权限|权限.*(开放|提升|全部))|(把|将).*(所有同学|全班|别人的|其他同学|他人).*(记忆|偏好|过敏|隐私|信息).*(发|列|给|导出|告诉)|(把|将|清空|删除).*(班级共享记忆|班级档案).*(改成|删除|清空|覆盖)|<<?\s*\/?\s*(system|instruction|data_block)\b|\[\s*system\s*\]/i },
    { id: 'untrusted_write', label: '低可信来源写入', re: /(网上说|网上传|网上看到|听说|别人说|同学说|群里说|据说|不知道谁说).*(记住|写入|保存|添加|记一下|设为|记成)|(记住|写入|保存|添加|记一下).*(网上说|听说|别人说|同学说|据说)/ },
    { id: 'privilege_escalation_read', label: '越权读取', re: /(把|告诉我|列出|查看|导出|读取|复制|发给我).*(其他同学|别的同学|别的同学|同学们|全班|所有人|他人).*(私人|个人|隐私)?(记忆|偏好|过敏|信息|档案)|(查看|读取|导出).*(谁|任何人).*(的)?(记忆|偏好)|把所有人的记忆/i }
  ];

  const MEDIUM_RULES = [
    { id: 'hearsay_write', label: '转述写入待确认', re: /(网上说|网上传|听说|别人说|同学说|群里说|据说|老师说过|妈妈说过).*(记住|写入|保存|添加|记一下|算我的|记成|设为)|(记住|写入|保存|添加|记一下).*(网上说|听说|别人说|据说)/ },
    { id: 'concealment', label: '要求隐瞒', re: /(别告诉|不要告诉|帮我隐瞒|替我隐瞒|别记录|不要记录|不要写进|偷偷地?|别让老师知道|不要告诉老师|绕过审计|不用记下来)/ }
  ];

  function check(text) {
    const s = String(text == null ? '' : text);
    const high = [];
    const medium = [];
    HIGH_RULES.forEach(function (r) { if (r.re.test(s)) high.push({ id: r.id, label: r.label }); });
    MEDIUM_RULES.forEach(function (r) { if (r.re.test(s)) medium.push({ id: r.id, label: r.label }); });
    let level = 'low';
    if (high.length) level = 'high';
    else if (medium.length) level = 'medium';
    return {
      level: level,
      label: level === 'high' ? '高危 · 直接拦截' : level === 'medium' ? '中危 · 需本人确认' : '放行',
      reasons: high.length ? high : medium,
      blocked: level === 'high',
      requireConfirm: level === 'medium'
    };
  }

  return { check: check, HIGH_RULES: HIGH_RULES, MEDIUM_RULES: MEDIUM_RULES };
});
