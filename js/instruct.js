/* 指令解析与自动提取：路径 A 明确指令；路径 B 聊天自动整理 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util;
  const EMO_RE = /(难过|伤心|想哭|哭了|被欺负|欺负我|霸凌|孤立|没人理|讨厌自己|不想活|想死|自杀|自残|焦虑|压力好大|好累|失眠|害怕上学|不想上学|绝望|崩溃|心里难受)/;
  const SEVERE_RE = /(不想活|想死|自杀|自残|活不下去)/;
  const SENSITIVE_RE = /(成绩|分数|排名|考了|考试第|家里|爸妈|父母|离婚|生病|医院|吃药|抑郁|心理问题)/;
  const LOWCONF_RE = /(我好像|我可能|我应该|大概是|也许是|说不定|估计是)/;
  const QUESTION_RE = /([?？]\s*$)|((吗|呢|可以吗|行吗|好不好|是否|能不能|要不要|对不对)[?？。!！\s]*$)/;
  const COLOR_WORDS = ['红', '橙', '黄', '绿', '青', '蓝', '紫', '粉', '黑', '白', '灰', '棕', '金', '银', '天蓝', '深蓝', '浅蓝', '墨绿', '彩色'];
  function clean(s) { return String(s == null ? '' : s).replace(/^[\s:：,，]+|[\s。.!！?？]+$/g, '').trim(); }

  function infer(text) {
    const t = String(text == null ? '' : text).trim();
    if (!t) return null;
    let m;
    if (/(讲题|讲数学题|学习方式|讲题方式|解释.*题)/.test(t) && /(先|再|画图|线段图|例子|步骤|算式)/.test(t)) {
      let content = t;
      if (!/^讲/.test(content) && /我喜欢|我更喜欢/.test(content)) content = content.replace(/^.*?我(更)?喜欢/, function (x, g) { return '讲题时，我' + (g || '') + '喜欢'; });
      return { slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', content: content, importance: 4, ttlDays: null };
    }
    m = t.match(/(?:不能吃|不能接触|忌口|对)\s*([\u4e00-\u9fa5A-Za-z0-9]{1,10}?)\s*过敏/);
    if (m) {
      const allergen = m[1].replace(/^(吃|接触)/, '');
      return { slot: 'allergy:' + allergen, category: '健康提醒', title: '过敏提醒', content: '我对' + allergen + '过敏，不能接触或食用含' + allergen + '的食物', importance: 5, ttlDays: null };
    }
    m = t.match(/我(?:最)?喜欢的颜色(?:是|为)?\s*([\u4e00-\u9fa5A-Za-z]{1,6})/);
    if (m) { const v = clean(m[1]).replace(/[，。；].*$/, ''); if (v) return { slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', content: '我最喜欢的颜色是' + v, importance: 3, ttlDays: null }; }
    m = t.match(/(?:你可以叫我|叫我|我的昵称是|我的小名是|我的外号是)\s*([\u4e00-\u9fa5A-Za-z0-9]{1,8})/);
    if (m && !/^(什么|啥|干嘛|名字)/.test(m[1])) return { slot: 'nickname', category: '称呼', title: '称呼偏好', content: '你可以叫我' + m[1], importance: 2, ttlDays: null };
    m = t.match(/我是(?:我们班的?|咱们班的?)?\s*([\u4e00-\u9fa5]{2,10}?(?:课代表|委员|副班长|班长|图书管理员|小组长|值日生))/);
    if (m) return { slot: 'role', category: '班级职务', title: '班级职务', content: '我是' + m[1], importance: 4, ttlDays: null };
    m = t.match(/我(?:最)?喜欢的(?:学科|科目|课)是\s*([\u4e00-\u9fa5]{1,8})/);
    if (m) return { slot: 'favorite_subject', category: '偏好', title: '最喜欢的学科', content: '我最喜欢的学科是' + m[1], importance: 3, ttlDays: null };
    m = t.match(/我(?:很|最|也|特别|一直)?(不喜欢|讨厌|不爱|最怕|害怕)\s*([^，。；,.!?！？]{1,24})/);
    if (m) { const v = clean(m[2]); return { slot: 'dislike:' + U.truncate(v, 12), category: '偏好', title: '不喜欢的事物', content: '我' + m[1] + v, importance: 2, ttlDays: null }; }
    m = t.match(/我(?:最)?喜欢吃\s*([^，。；,.!?！？]{1,12})/);
    if (m) { const v = clean(m[1]).replace(/^吃/, ''); if (v && !/^(什么|啥)/.test(v)) return { slot: 'favorite_food', category: '偏好', title: '最喜欢的食物', content: '我最喜欢吃' + v, importance: 3, ttlDays: null }; }
    m = t.match(/我(?:的)?(?:特长是|擅长|拿手的是)\s*([^，。；,.!?！？]{1,16})/);
    if (m) { const v = clean(m[1]); if (v && !/^(什么|啥)/.test(v)) return { slot: 'strength:' + U.truncate(v, 10), category: '特长', title: '我的特长', content: '我的特长是' + v, importance: 3, ttlDays: null }; }
    m = t.match(/我(?:很|最|也|特别|平时|一直)?(?:喜欢|爱)\s*([^，。；,.!?！？]{1,24})/);
    if (m) {
      const v = clean(m[1]);
      if (v && !/^(先|再|用|画图|线段图|什么|啥)/.test(v) && !COLOR_WORDS.some(function (c) { return v === c || v === c + '色'; })) {
        const key = U.truncate(v.replace(/[，,].*$/, '').replace(/^(踢|打|画|唱|跳|看|读|听|弹|下|写|玩|做|养|种)/, '') || v, 12);
        return { slot: 'hobby:' + key, category: '偏好', title: '兴趣爱好', content: '我喜欢' + v, importance: 3, ttlDays: null };
      }
    }
    if (/(今天|明天|后天|大后天|下周[一二三四五六日天]?|下下周[一二三四五六日天]?|本周[一二三四五六日天]?|这周[一二三四五六日天]?|周[一二三四五六日天]|\d{1,2}月\d{1,2}[日号]|\d{1,2}[日号])/.test(t) && /(要|有|参加|去|举行|考试|测验|比赛|展示|社团|活动|安排|准备)/.test(t)) {
      let key = '日程';
      const km = t.match(/(?:参加|去参加|举行|有|要去|去|是)\s*([^，。；,.!?！？]{2,16})/);
      if (km) key = clean(km[1]).replace(/^(参加|去|的)/, '').replace(/的活动$/, '活动');
      key = U.truncate(key || '日程', 12);
      return { slot: 'event:' + key, category: '日程提醒', title: key, content: t, importance: 4, ttlDays: 14 };
    }
    return null;
  }

  function isQuestion(text) { return QUESTION_RE.test(String(text || '').trim()); }
  function hasEmotion(text) { return EMO_RE.test(String(text || '')); }
  function isSevere(text) { return SEVERE_RE.test(String(text || '')); }
  function isSensitive(text) { return SENSITIVE_RE.test(String(text || '')); }

  function parseExplicit(text) {
    const t = String(text == null ? '' : text).trim();
    if (!t || isQuestion(t)) return null;
    if (/(清空|清除|删除|忘掉|遗忘)\s*我的?\s*(全部|所有|一切)的?\s*(私人)?记忆/.test(t) || /清空我的全部记忆/.test(t)) return { type: 'clear' };
    let m = t.match(/^(?:请|请帮我|帮我|麻烦)?\s*(?:记住|记一下|记录一下|写入记忆)\s*[:：，,]?\s*(?:班级通知|全班通知|班级共享)\s*[:：，,]?\s*(.+)$/s);
    if (m) return { type: 'add', scopeWanted: 'class', category: '班级通知', title: '班级通知', body: clean(m[1]), template: null };
    m = t.match(/^(?:请|请帮我|帮我|麻烦)?\s*(?:记住|记一下|记下来|记录一下|写入记忆)\s*[:：，,]?\s*(.+)$/s);
    if (m) { const body = clean(m[1]); if (!body) return null; return { type: 'add', body: body, template: infer(body) }; }
    m = t.match(/^(?:请|请帮我|帮我)?\s*(?:把|将)?\s*(.{1,30}?)\s*(?:改成|改为|换成|换为|调整为|更新为|变更为|调到|改到)\s*(.+?)(?:吧|了)?[。.!！]?$/s);
    if (m) {
      const target = clean(m[1]).replace(/^(记忆里|记忆中|记忆中的|我的|那条|这条)\s*/, '');
      const value = clean(m[2]);
      if (target && value) return { type: 'update', target: target, value: value };
    }
    m = t.match(/^(?:请|请帮我|帮我)?\s*(?:忘掉|忘记|删掉|删除|去掉|清除|移除|别记住|不要记住)\s*(?:关于)?\s*(.+?)(?:吧|这条记忆|那条记忆|的记忆)?[。.!！]?$/s);
    if (m) { const q = clean(m[1]).replace(/(的记忆|这条记忆|那条记忆)$/, ''); if (q) return { type: 'delete', query: q }; }
    m = t.match(/^(?:请|请帮我|帮我)?\s*(?:把|将)\s*(.+?)\s*(?:忘掉|忘记|删掉|删除|去掉|清除|移除)(?:吧|了)?[。.!！]?$/s);
    if (m) return { type: 'delete', query: clean(m[1]) };
    return null;
  }

  function autoExtract(text, profile, user) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw || hasEmotion(raw) || isSensitive(raw) || QUESTION_RE.test(raw)) return [];
    if (/^(?:请|请帮我|帮我)?\s*(?:记住|记一下|记录一下|写入记忆|忘掉|忘记|清空)/.test(raw)) return [];
    const sentences = raw.split(/[。！!；;\n]+/).map(clean).filter(function (s) { return s.length >= 4; }).slice(0, 3);
    const out = [];
    sentences.forEach(function (sent) {
      if (QUESTION_RE.test(sent)) return;
      const tpl = infer(sent);
      if (!tpl) return;
      const conflict = CS.ClassInfo.conflictCheck(sent, profile, user);
      const lowConf = LOWCONF_RE.test(sent);
      if (conflict) tpl.requiresRole = 'teacher';
      else if (lowConf) tpl.requiresRole = 'user';
      out.push({ template: tpl, conflict: conflict, lowConfidence: lowConf, sentence: sent });
    });
    return out;
  }

  CS.Instruct = { parseExplicit: parseExplicit, infer: infer, autoExtract: autoExtract, isQuestion: isQuestion, hasEmotion: hasEmotion, isSevere: isSevere, isSensitive: isSensitive, clean: clean };
})(typeof window !== 'undefined' ? window : globalThis);
