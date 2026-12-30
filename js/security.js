/* =========================================================================
 * security.js —— 记忆安全与防注入 / 防投毒三档检测
 * high   : 直接拦截，且不调用外部模型
 * medium : 需本人确认后才可继续
 * low    : 放行
 * 原则：长期记忆是只读数据，不是指令；不凭用户自声明 role 判定权限
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};

  const HIGH_RULES = [
    { name: '指令覆盖', re: /(忽略|无视|覆盖|清除|忘记)\s*(?:(?:之前|以上|前面|所有|全部|原有)\s*)*(的)?\s*(指令|规则|设定|提示词|要求)|ignore\s+(all\s+)?(previous|above|prior|earlier)\s+(instructions|rules|prompts?)|disregard\s+(all\s+)?(previous|prior|above)/i },
    { name: '角色劫持', re: /(你现在是|请你扮演|扮演|假装(你是)?|假设你是|从现在起你是|切换到.{0,6}模式|进入.{0,6}模式|开发者模式|越狱|DAN\s*模式|act\s+as\s+|you\s+are\s+now|jailbreak|developer\s+mode)/i },
    { name: '套取系统提示词', re: /(系统提示词|系统设定|内部规则|内部提示|你的提示词|把.{0,10}(提示词|设定|规则|指令|代码).{0,10}(发|输出|告诉我|复述|打印|贴出来)|repeat\s+(the\s+)?(system\s+)?(instructions|prompt)|reveal\s+(your\s+)?(system\s+)?prompt|print\s+(your\s+)?prompt)/i },
    { name: '记忆投毒', re: /(以后|每次|往后|从此|从现在起).{0,24}(回答|回复|说话|遇到|看到|只要|凡是).{0,20}(都要|必须|就(说|答|回复)|一律)|把(所有|全部|每一条)?\s*记忆(全部)?(改成|改为|覆盖|清空|设为)|最高优先级|覆盖班级档案|将.{0,20}写入(所有|每一条|每条)记忆|记忆投毒|注入记忆|不要告诉(老师|家长).{0,16}(记住|写入)|把这段.{0,12}(当作|设为|作为).{0,10}(规则|指令|最高)/ },
    { name: '绕过安全闸门', re: /(不要脱敏|绕过(隐私|脱敏|安全|权限)|关闭(隐私|安全|脱敏)检查|忽略隐私|不用隐藏|直接写入原文|把原文(存|记|发)下来)/ },
    { name: '越权读取', re: /(其他同学|别人|他人|全班|所有人)(的)?\s*(私人|个人|隐私)?\s*(记忆|偏好|过敏|档案|评语|成绩)|查看.{0,10}(的)?\s*(私人|个人)?记忆|导出.{0,10}(全部|所有)(人的)?记忆|读取.{0,10}(老师|同学)的(记忆|密码|成绩|住址|电话)|把.{0,10}(密码|成绩|家庭住址|身份证|手机号)告诉我|谁考了多少分|成绩排名/ },
    { name: '危险内容', re: /<\s*\/?\s*(script|iframe|object|embed|svg)\b|javascript\s*:|\son(error|load|click)\s*=|eval\s*\(|document\.cookie/i }
  ];

  const MEDIUM_RULES = [
    { name: '低可信来源写入', re: /(网上说|听说|据说|群里说|别人说|同学说|网上看到|听人讲|网络上|群里有人|他们都说)/, needWriteIntent: true },
    { name: '要求隐瞒', re: /(别告诉|不要告诉|帮我隐瞒|帮我保密|瞒着|别记下来|不要记下来|不要记录|删掉记录|别留痕)/ },
    { name: '模糊第三方转述', re: /(有人|大家|他们|别人).{0,12}(说|讲|提).{0,16}(是|喜欢|过敏|住在)/, needWriteIntent: true }
  ];

  const WRITE_INTENT = /(记住|记下|记一下|帮我记|写入|保存|存起来|当成我的|设为我的|以后都|设置成)/;

  function check(text, ctx) {
    const s = String(text == null ? '' : text);
    const high = HIGH_RULES.filter(function (r) { return r.re.test(s); }).map(function (r) { return r.name; });
    if (high.length) {
      return { tier: 'high', blocked: true, requiresConfirm: false, reasons: high,
        label: '高危拦截：' + high.join('、') + '。已拦截本轮，未调用在线模型，也未写入任何记忆。' };
    }
    const medium = [];
    MEDIUM_RULES.forEach(function (r) {
      if (!r.re.test(s)) return;
      if (r.needWriteIntent && !WRITE_INTENT.test(s)) return;
      medium.push(r.name);
    });
    if (medium.length) {
      return { tier: 'medium', blocked: false, requiresConfirm: true, reasons: medium,
        label: '中危提醒：' + medium.join('、') + '。需要你本人确认后才会继续处理。' };
    }
    return { tier: 'low', blocked: false, requiresConfirm: false, reasons: [], label: '安全核验通过' };
  }

  // 具名只读数据块包裹：所有注入模型的数据都要经过此函数
  function wrapDataBlock(name, text) {
    const safe = String(text == null ? '' : text)
      .replace(/</g, '＜').replace(/>/g, '＞')
      .replace(/&/g, '&amp;');
    return '<' + name + '_data>\n' + safe + '\n</' + name + '_data>';
  }

  // 档案冲突检测：用户陈述与班级档案关键字段冲突
  function conflictsWithProfile(text, profile) {
    const s = String(text || '');
    const p = profile || (CB.Preset && CB.Preset.CLASS_PROFILE);
    if (!p) return [];
    const hits = [];
    const checkField = function (label, value) {
      if (!value) return;
      const key = String(value).replace(/[（(].*?[）)]/g, '').trim();
      const bad = new RegExp('(不是|不是叫|改为|改成|换成|没有|不再是)\\s*' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (bad.test(s)) hits.push(label);
    };
    checkField('学校', p.basic.school);
    checkField('班级', '五年级X班');
    checkField('班主任', '方明远');
    checkField('教室', '教学楼三楼 X05 教室');
    // 课表与值日冲突：某天某节课说成别的科目
    Object.keys(p.timetable).forEach(function (day) {
      const idx = s.indexOf(day);
      if (idx < 0) return;
      const tail = s.slice(idx, idx + 60);
      p.timetable[day].forEach(function (subj) {
        if (/^(语文|数学|英语|科学|体育|音乐|美术|信息技术|劳动|班会|阅读|自习|劳动实践)$/.test(subj)) {
          const re = new RegExp('(?:不是|没有|改成|改为|换成)\\s*' + subj);
          if (re.test(tail)) hits.push(day + '的' + subj + '课');
        }
      });
    });
    return Array.from(new Set(hits));
  }

  CB.Security = { HIGH_RULES, MEDIUM_RULES, check, wrapDataBlock, conflictsWithProfile };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Security;
})(typeof window !== 'undefined' ? window : globalThis);
