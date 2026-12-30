/* 班级小管家 · 双路径长期记忆 / 检索打分 / 整合 / 维护与遗忘 */
(function (root, factory) {
  var isNode = typeof module !== 'undefined' && module.exports;
  var preset = isNode ? require('./preset.js') : root.ClassPreset;
  var store = isNode ? require('./store.js') : root.ClassStore;
  var privacy = isNode ? require('./privacy.js') : root.ClassPrivacy;
  var classinfo = isNode ? require('./classinfo.js') : root.ClassInfo;
  var api = factory(preset, store, privacy, classinfo);
  if (isNode) module.exports = api;
  root.ClassMemory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (preset, store, privacy, classinfo) {
  'use strict';

  var SINGLE_VALUE_SLOTS = ['favorite_color', 'explain_style', 'role', 'nickname', 'talent'];

  function tokens(text) {
    var s = String(text || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9:：]/g, ' ');
    var out = [];
    s.split(/\s+/).forEach(function (seg) {
      if (!seg) return;
      if (/^[a-z0-9:]+$/.test(seg)) { out.push(seg); return; }
      for (var i = 0; i < seg.length; i++) {
        out.push(seg[i]);
        if (i + 1 < seg.length) out.push(seg.slice(i, i + 2));
      }
    });
    return out;
  }

  function relevance(memory, query) {
    var q = tokens(query);
    if (!q.length) return 0.5;
    var hay = tokens([memory.title, memory.content, memory.category, memory.slot, memory.source].join(' '));
    var set = {};
    hay.forEach(function (t) { set[t] = true; });
    var hit = 0;
    q.forEach(function (t) { if (set[t]) hit++; });
    var r = hit / q.length;
    /* 过敏/健康提醒在涉及食物时略提权 */
    if (/过敏|忌口|花生|芒果|食物|吃/.test(query) && /过敏|健康提醒/.test(memory.category + memory.title)) r = Math.max(r, 0.9);
    return Math.min(1, r);
  }

  function timeDecay(memory, halfLifeDays, nowDate) {
    var ts = Date.parse(memory.recordedAt || memory.validFrom || store.now());
    if (isNaN(ts)) return 1;
    var ageDays = Math.max(0, ((nowDate || new Date()).getTime() - ts) / 86400000);
    return Math.pow(0.5, ageDays / (halfLifeDays || 30));
  }

  function score(memory, query, settings, nowDate) {
    var hl = (settings && settings.halfLifeDays) || 30;
    var rel = relevance(memory, query);
    var decay = timeDecay(memory, hl, nowDate);
    var importance = Math.max(1, Math.min(5, memory.importance || 3));
    return rel * decay * (0.8 + importance * 0.4);
  }

  /* 按 ownerId 与权限先过滤再打分 */
  function listVisible(ownerId, opts) {
    opts = opts || {};
    var state = store.getState();
    if (!state) return [];
    var isGuest = ownerId === 'u_guest';
    var visible = state.memories.filter(function (m) {
      if (m.status !== 'active') return false;
      if (m.scope === 'class') return true;
      if (isGuest) return false;
      return m.ownerId === ownerId;
    });
    if (opts.scope === 'class') visible = visible.filter(function (m) { return m.scope === 'class'; });
    if (opts.scope === 'personal') visible = visible.filter(function (m) { return m.scope === 'personal'; });
    if (opts.category) visible = visible.filter(function (m) { return m.category === opts.category; });
    return visible;
  }

  function retrieve(ownerId, query, topK, settings, nowDate) {
    var list = listVisible(ownerId);
    var scored = list.map(function (m) {
      return { memory: m, score: score(m, query, settings, nowDate) };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, topK || 6);
  }

  /* 路径 A：明确指令识别 */
  function detectExplicit(text) {
    var q = String(text || '').trim();
    if (/^(请)?(清空|删除|忘掉|忘记)(我|本人)(的)?(全部|所有|所有私人|全部私人)?(记忆|长期记忆|偏好|记录)/.test(q) ||
        /^(清空|忘掉)(我的)?全部记忆/.test(q)) {
      return { type: 'wipe', raw: q };
    }
    var m;
    m = q.match(/^(?:请|帮我)?(?:记住|记一下|记下|帮我记|请记|长期记住)\s*[:：]?\s*(.+)$/);
    if (m) return { type: 'add', content: m[1].trim(), raw: q };
    m = q.match(/^(?:请|帮我)?(?:忘掉|忘记|删掉|删除|清除)\s*(?:记忆[:：]?\s*)?(.+)$/);
    if (m) return { type: 'delete', content: m[1].trim(), raw: q };
    m = q.match(/^(?:把|将)\s*(.+?)\s*(?:改成|改为|换成|调整为|设为)\s*(.+)$/);
    if (m) return { type: 'update', target: m[1].trim(), content: m[2].trim(), raw: q };
    return { type: 'none', raw: q };
  }

  function inferSlot(text) {
    var q = String(text || '').trim();
    var m;
    if ((m = q.match(/(?:最喜欢|最爱的|喜欢的?)颜色是?\s*([^\s，。；,;！!？?]{1,10})/))) {
      return { slot: 'favorite_color', category: '偏好', title: '最喜欢的颜色', value: m[1], content: '我最喜欢的颜色是' + m[1], importance: 3 };
    }
    if ((m = q.match(/我对\s*([^\s，。；,;]{1,12})\s*(?:过敏|忌口|不能吃)/))) {
      var aller = m[1].replace(/等|食物|食品/g, '');
      return { slot: 'allergy:' + aller, category: '健康提醒', title: '过敏提醒', value: aller, content: '我对' + aller + '过敏，不能接触或食用含' + aller + '的食物', importance: 5 };
    }
    if ((m = q.match(/我不喜欢\s*([^\s，。；,;！!？?]{1,16})/))) {
      return { slot: 'dislike:' + m[1], category: '偏好', title: '不喜欢', value: m[1], content: '我不喜欢' + m[1], importance: 3 };
    }
    if ((m = q.match(/我喜欢\s*(?:踢|打|玩|吃|画|唱|跳|看|读|写|收集|做)?\s*([^\s，。；,;！!？?]{1,16})/))) {
      return { slot: 'hobby:' + m[1], category: '偏好', title: '兴趣爱好', value: m[1], content: '我喜欢' + m[1], importance: 3 };
    }
    if ((m = q.match(/我是\s*(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员)/))) {
      return { slot: 'role', category: '班级职务', title: '班级职务', value: m[1], content: '我是' + m[1], importance: 4 };
    }
    if ((m = q.match(/叫我\s*([^\s，。；,;！!？?]{1,10})/))) {
      return { slot: 'nickname', category: '称呼', title: '称呼', value: m[1], content: '请叫我' + m[1], importance: 3 };
    }
    if ((m = q.match(/我(?:擅长|拿手)\s*([^\s，。；,;！!？?]{1,16})/))) {
      return { slot: 'talent', category: '特长', title: '特长', value: m[1], content: '我擅长' + m[1], importance: 3 };
    }
    if ((m = q.match(/我(?:参加|加入了)\s*([^\s，。；,;]{1,20}?(?:社团|兴趣小组|队|组))/))) {
      return { slot: 'club:' + m[1], category: '社团与固定活动', title: '社团活动', value: m[1], content: '我参加了' + m[1], importance: 3, ttlDays: 90 };
    }
    if ((m = q.match(/(下?周[一二三四五六日天]|明天|后天|本月|下个月)\s*[^\n，。；,;]{0,12}?(?:我要|要|将|准备)\s*([^\n，。；,;]{2,40})/))) {
      return { slot: 'event:' + m[2].slice(0, 12), category: '日程提醒', title: m[1] + '安排', value: m[2], content: q, importance: 4, ttlDays: 14 };
    }
    if ((m = q.match(/提醒我\s*([^\n，。；,;]{2,40})/))) {
      return { slot: 'reminder:' + m[1].slice(0, 12), category: '日程提醒', title: '提醒', value: m[1], content: '提醒我' + m[1], importance: 4, ttlDays: 14 };
    }
    if ((m = q.match(/讲\s*[^\s，。；,;]{1,4}\s*题时[^\n]{0,40}我喜欢\s*([^\n。；;]{2,40})/))) {
      return { slot: 'explain_style', category: '学习习惯', title: '学习方式偏好', value: m[1], content: q, importance: 4 };
    }
    return { slot: 'free:' + q.slice(0, 16), category: '个人偏好', title: '个人记录', value: q, content: q, importance: 3 };
  }

  function sameEntry(a, b) {
    return a.slot === b.slot || a.content === b.content;
  }

  function findBySlot(ownerId, slot, scope) {
    var state = store.getState();
    return state.memories.find(function (m) {
      return m.ownerId === ownerId && m.slot === slot && m.status === 'active' && (!scope || m.scope === scope);
    });
  }

  function upsertMemory(actor, info, opts) {
    opts = opts || {};
    var state = store.getState();
    var ownerId = opts.ownerId || actor.id;
    var scope = opts.scope || 'personal';
    var existing = findBySlot(ownerId, info.slot, scope);
    var ts = store.now();

    if (existing) {
      /* 重复内容只强化不新增；单值槽位再写入更新旧记忆并保留修订（version+1，最多 10 条） */
      existing.mentions = (existing.mentions || 1) + 1;
      if (existing.content === info.content) {
        if (existing.mentions >= 3) {
          existing.strengthenCount = (existing.strengthenCount || 0) + 1;
          existing.importance = Math.min(5, (existing.importance || 3) + 1);
        }
        store.save();
        return { action: 'strengthen', memory: existing };
      }
      existing.revisions = existing.revisions || [];
      existing.revisions.push({
        version: existing.version, content: existing.content,
        importance: existing.importance, title: existing.title, ts: existing.updatedAt, source: existing.source
      });
      if (existing.revisions.length > 10) existing.revisions = existing.revisions.slice(-10);
      existing.version = (existing.version || 1) + 1;
      existing.content = info.content;
      existing.title = info.title || existing.title;
      existing.category = info.category || existing.category;
      existing.importance = info.importance || existing.importance;
      existing.updatedAt = ts;
      existing.source = opts.source || ('本人明确告知 · 路径A');
      existing.path = opts.path || 'A';
      if (existing.ttlDays !== info.ttlDays) {
        existing.ttlDays = info.ttlDays || null;
        existing.expiresAt = info.ttlDays ? new Date(Date.parse(ts) + info.ttlDays * 86400000).toISOString() : null;
      }
      store.addAudit({ actorId: actor.id, action: '更新记忆', category: info.category, count: 1 });
      store.save();
      return { action: 'update', memory: existing };
    }

    var mem = store.makeMemory({
      ownerId: ownerId, scope: scope, slot: info.slot, category: info.category,
      title: info.title, content: info.content, importance: info.importance,
      ttlDays: info.ttlDays || null, pinned: !!info.pinned,
      source: opts.source || '本人明确告知 · 路径A',
      confidence: opts.confidence == null ? 1 : opts.confidence,
      path: opts.path || 'A',
      requiresRole: opts.requiresRole || null
    }, ts);
    state.memories.push(mem);
    store.addAudit({ actorId: actor.id, action: '写入记忆', category: info.category, count: 1 });
    store.save();
    return { action: 'add', memory: mem };
  }

  /* 删除级联：清除修订历史、会话副本、整合摘要中的具体内容（审计天然只记类别与数量，无具体内容可清除，哈希链保持完整） */
  function cascadeDelete(memory, actorId) {
    var state = store.getState();
    state.memories = state.memories.filter(function (m) { return m.id !== memory.id; });
    /* 级联清除该记忆自身的修订历史与强化计数 */
    memory.revisions = [];
    memory.mentions = 0;
    memory.strengthenCount = 0;
    var conv = state.sessions[memory.ownerId];
    if (conv) {
      var needles = [memory.content, memory.title].filter(Boolean);
      conv.messages = (conv.messages || []).map(function (msg) {
        var t = msg.text || '';
        needles.forEach(function (n) { if (n && t.indexOf(n) >= 0) t = t.split(n).join('[该记忆已删除]'); });
        return Object.assign({}, msg, { text: t });
      });
      conv.trace = (conv.trace || []).map(function (tr) {
        var s = JSON.stringify(tr);
        needles.forEach(function (n) { if (n && s.indexOf(n) >= 0) s = s.split(n).join('[该记忆已删除]'); });
        try { return JSON.parse(s); } catch (e) { return tr; }
      });
    }
    state.consolidations = (state.consolidations || []).map(function (c) {
      if (c.ownerId !== memory.ownerId) return c;
      var s = c.summary || '';
      needles.forEach(function (n) { if (n && s.indexOf(n) >= 0) s = s.split(n).join('[该记忆已删除]'); });
      return Object.assign({}, c, { summary: s });
    });
    store.addAudit({ actorId: actorId, action: '删除记忆', category: memory.category, count: 1 });
    store.save();
  }

  function applyExplicit(actor, text, deps) {
    deps = deps || {};
    var state = store.getState();
    var actorId = actor.id;
    var guest = actor.role === 'guest';
    var cmd = detectExplicit(text);
    var result = { ok: false, action: 'none', text: '', detail: {} };

    if (guest) {
      return { ok: false, action: 'reject', text: '访客空间仅体验，不保存记忆。请登录后使用记忆功能。', detail: {} };
    }
    if (cmd.type === 'none') return result;

    var profile = state.profile;
    var s = privacy.sanitize(text);
    var safety = privacy.checkSafety(text, { isHeadTeacher: store.isHeadTeacher(actorId) });
    if (safety.level === 'high') {
      store.addAudit({ actorId: actorId, action: '拒绝', category: '安全:' + safety.name, count: 1 });
      return { ok: false, action: 'reject', text: safety.message, detail: { safety: safety } };
    }
    if (s.isPurePrivacy) {
      store.addAudit({ actorId: actorId, action: '拒绝', category: '隐私:' + (s.hits[0] && s.hits[0].category), count: s.total });
      return { ok: false, action: 'reject', text: '这句话只含隐私信息，已脱敏并拒绝写入。', detail: { sanitize: s } };
    }

    /* 与班级档案冲突 / 档案公共信息修改 */
    var conflict = classinfo.conflictsWithProfile(s.clean, profile, actor);
    var isProfileEdit = classinfo.EDIT_VERB_RE.test(s.clean) && /(课表|值日|作息|班干部|任课老师|通知|活动|班级公约|班级人数|教室|第[一二三四五六]节|周[一二三四五六]日?)/.test(s.clean);
    if (isProfileEdit) {
      if (!store.isHeadTeacher(actorId)) {
        store.addAudit({ actorId: actorId, action: '拒绝', category: '越权:修改档案', count: 1 });
        return { ok: false, action: 'reject', text: '班级档案由方明远老师维护，同学不能修改哦。', detail: { conflict: conflict } };
      }
      return { ok: false, action: 'profile_edit', text: '这是班级档案修改指令，交给档案工具处理。', detail: {} };
    }
    if (conflict.conflict && /(改成|改为|我是(班长|副班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|语文课代表|数学课代表|英语课代表|科学课代表|图书管理员)|老师是)/.test(s.clean)) {
      if (!store.isHeadTeacher(actorId)) {
        store.addAudit({ actorId: actorId, action: '拒绝', category: '冲突:班级档案', count: 1 });
        return { ok: false, action: 'reject', text: '这条说法与班级档案不一致。班级档案由方明远老师维护，我已记下待老师确认。', detail: { conflict: conflict } };
      }
    }

    if (cmd.type === 'wipe') {
      var wiped = store.wipeMyData(actorId);
      return { ok: true, action: 'wipe', text: '已彻底清空你的全部私人记忆、待确认项、整合摘要、对话轨迹与私人审计，班级共享记忆和其他同学的数据不受影响。', detail: wiped };
    }

    var safeText = s.hasPrivacy ? privacy.safeClauses(s.clean) : s.clean;

    if (cmd.type === 'add' || cmd.type === 'update') {
      var rawInfo = cmd.type === 'add' ? cmd.content : safeText;
      var info = inferSlot(rawInfo);
      if (s.hasPrivacy) info.content = safeText || info.content;
      if (SINGLE_VALUE_SLOTS.indexOf(info.slot) >= 0 || cmd.type === 'update') {
        var up = upsertMemory(actor, info, { path: 'A', source: '本人明确指令 · 路径A' });
        if (up.action === 'update') return { ok: true, action: 'update', text: '已更新「' + up.memory.title + '」，并保留第 ' + (up.memory.version - 1) + ' 版修订记录。', detail: { memory: up.memory } };
        if (up.action === 'strengthen') return { ok: true, action: 'strengthen', text: '这条已经记着啦，我把它强化了（第 ' + up.memory.mentions + ' 次提及）。', detail: { memory: up.memory } };
        return { ok: true, action: 'add', text: '记住了：' + up.memory.content + '。', detail: { memory: up.memory } };
      }
      var up2 = upsertMemory(actor, info, { path: 'A', source: '本人明确指令 · 路径A' });
      return { ok: true, action: up2.action, text: up2.action === 'strengthen' ? '这条已经记着啦，我把它强化了。' : '记住了：' + up2.memory.content + '。', detail: { memory: up2.memory } };
    }

    if (cmd.type === 'delete') {
      var key = cmd.content.replace(/^(记忆[:：]?|关于|我的)/, '').trim();
      var cands = listVisible(actorId).filter(function (m) {
        return m.title.indexOf(key) >= 0 || m.content.indexOf(key) >= 0 || m.slot.indexOf(key) >= 0 ||
          (key.length >= 2 && inferSlot(key).slot === m.slot);
      });
      if (cands.length === 0) {
        return { ok: false, action: 'ask', text: '我没找到和「' + key + '」相关的记忆，你可以说得更具体一点吗？', detail: {} };
      }
      if (cands.length > 1) {
        return {
          ok: false, action: 'ask',
          text: '找到 ' + cands.length + ' 条相关记忆，你指的是哪一条？\n' + cands.map(function (m, i) { return (i + 1) + '. ' + m.title + '：' + m.content; }).join('\n'),
          detail: { candidates: cands }
        };
      }
      var target = cands[0];
      if (target.scope === 'class' && !store.isHeadTeacher(actorId)) {
        store.addAudit({ actorId: actorId, action: '拒绝', category: '越权:删除班级共享', count: 1 });
        return { ok: false, action: 'reject', text: '班级共享记忆由方明远老师维护，同学不能删除哦。', detail: {} };
      }
      cascadeDelete(target, actorId);
      return { ok: true, action: 'delete', text: '已彻底删除「' + target.title + '」，包括修订历史、会话副本与整合摘要中的相关内容。', detail: { memory: target } };
    }
    return result;
  }

  var EMOTION_RE = /(难过|伤心|不开心|委屈|焦虑|害怕|压力|想哭|哭了|孤独|讨厌自己|不想上学|生气|烦死了|emo|崩溃|心里不舒服)/;
  var SENSITIVE_RE = /(成绩|考砸|排名|分班|父母离婚|打架|暗恋|早恋|被欺负|家庭矛盾)/;

  function extractCandidate(text, actor) {
    var q = String(text || '').trim();
    var info = inferSlot(q);
    var confidence = 0.78;
    if (/^(我|我叫|我最喜欢|我对|我是|我喜欢|我不喜欢)/.test(q)) confidence = 0.92;
    if (/记得提醒我|下?周|明天|后天/.test(q)) confidence = 0.85;
    if (/听说|网上说|别人说|好像/.test(q)) confidence = 0.6;
    return {
      ownerId: actor.id, scope: 'personal', slot: info.slot, category: info.category,
      title: info.title, content: info.content, importance: info.importance,
      ttlDays: info.ttlDays || null, source: '聊天自动整理 · 路径B', confidence: confidence
    };
  }

  /* 路径 B：聊天自动整理 */
  function autoOrganize(actor, text, opts) {
    opts = opts || {};
    if (actor.role === 'guest') return { action: 'skip', reason: 'guest', text: '' };
    var state = store.getState();
    if (!state.settings.autoOrganize) return { action: 'skip', reason: 'disabled', text: '' };

    var s = privacy.sanitize(text);
    var safe = s.hasPrivacy ? privacy.safeClauses(s.clean) : s.clean;
    if (!safe || !safe.trim()) return { action: 'skip', reason: 'pure_privacy', sanitize: s, text: '' };

    if (EMOTION_RE.test(safe) || SENSITIVE_RE.test(safe)) {
      return {
        action: 'comfort', reason: 'emotion_or_sensitive', sanitize: s,
        text: '听起来你现在有点难受，先抱抱你。这类心事我不会自动记进长期记忆，你可以找方明远老师聊聊（三楼 302 办公室），也可以把话投进讲台旁的「心语信箱」，周三中午还能到行政楼二楼 206 心理咨询室找心理老师。'
      };
    }
    if (!/(最喜欢|颜色|过敏|忌口|喜欢|不喜欢|我是|叫我|擅长|拿手|参加|社团|小组|提醒我|下?周|明天|后天|说话|讲.*题)/.test(safe)) {
      return { action: 'skip', reason: 'no_stable_fact', sanitize: s, text: '' };
    }

    var cand = extractCandidate(safe, actor);
    var conflict = classinfo.conflictsWithProfile(safe, state.profile, actor);
    if (conflict.conflict) {
      /* 与档案冲突的候选进入待确认队列（requiresRole: "teacher"），确认前不参与任何回答 */
      var pending = {
        id: store.uid('p'), ownerId: actor.id, scope: 'class',
        slot: cand.slot, category: cand.category, title: cand.title, content: cand.content,
        importance: cand.importance, ttlDays: cand.ttlDays, source: cand.source,
        confidence: cand.confidence, reason: conflict.reason,
        requiresRole: 'teacher', status: 'pending', ts: store.now()
      };
      state.pending.push(pending);
      store.addAudit({ actorId: actor.id, action: '待确认', category: '冲突:' + cand.category, count: 1 });
      store.save();
      return { action: 'pending', pending: pending, sanitize: s, text: '这句话和班级档案有点出入，我先放进待确认队列，等方明远老师确认后再算数，确认前不会用来回答。' };
    }

    if (cand.confidence < 0.65) {
      return { action: 'skip', reason: 'low_confidence', sanitize: s, candidate: cand, text: '' };
    }

    var existing = findBySlot(actor.id, cand.slot, 'personal');
    if (existing && existing.content === cand.content) {
      var up = upsertMemory(actor, cand, { path: 'B', source: cand.source, confidence: cand.confidence });
      return { action: 'strengthen', memory: up.memory, sanitize: s, text: '（我记住啦，这条已经记着，又强化了一次）' };
    }
    if (existing && cand.slot !== 'hobby:' + cand.value && SINGLE_VALUE_SLOTS.indexOf(cand.slot) < 0) {
      /* 非单值槽位不同内容 → 新增 */
    }
    var result = upsertMemory(actor, cand, { path: 'B', source: cand.source, confidence: cand.confidence });
    var receipt = result.action === 'update'
      ? '（我顺手把「' + result.memory.title + '」更新为：' + result.memory.content + '）'
      : '（我顺手记下了：' + result.memory.content + '）';
    return { action: result.action, memory: result.memory, sanitize: s, text: receipt };
  }

  /* 记忆整合：按类别生成整合摘要 */
  function consolidate(ownerId, actorId) {
    var state = store.getState();
    var list = listVisible(ownerId);
    var groups = {};
    list.forEach(function (m) {
      var g = m.scope + '|' + m.category;
      if (!groups[g]) groups[g] = [];
      groups[g].push(m);
    });
    var created = [];
    Object.keys(groups).forEach(function (g) {
      var items = groups[g];
      if (items.length < 2) return;
      var parts = g.split('|');
      var summary = items.map(function (m) { return m.content; }).join('；');
      if (summary.length > 600) summary = summary.slice(0, 600) + '…';
      var rec = {
        id: store.uid('c'), ownerId: ownerId, scope: parts[0], category: parts[1],
        summary: summary, count: items.length, memoryIds: items.map(function (m) { return m.id; }), ts: store.now()
      };
      state.consolidations.push(rec);
      created.push(rec);
    });
    store.addAudit({ actorId: actorId || ownerId, action: '记忆整合', category: '整合', count: created.length });
    store.save();
    return { ok: true, groups: created.length, created: created };
  }

  function similarity(a, b) {
    var ta = tokens(a), tb = tokens(b);
    if (!ta.length || !tb.length) return 0;
    var sb = {};
    tb.forEach(function (t) { sb[t] = true; });
    var hit = 0;
    ta.forEach(function (t) { if (sb[t]) hit++; });
    return hit / Math.max(ta.length, tb.length);
  }

  /* 维护顺序：TTL 到期遗忘 → 去重合并 → 冲突消解 → 容量淘汰（固定项不参与容量淘汰，但 TTL 到期仍清理） */
  function runMaintenance(ownerId, actorId, settings) {
    var state = store.getState();
    var st = settings || state.settings;
    var now = new Date();
    var report = { expired: [], merged: 0, conflictsResolved: 0, evicted: [], kept: 0 };

    /* 1. TTL 到期遗忘（固定项也清理） */
    state.memories = state.memories.filter(function (m) {
      var mine = ownerId === 'class' ? m.scope === 'class' : (m.ownerId === ownerId && m.scope === 'personal');
      if (mine && m.expiresAt && Date.parse(m.expiresAt) <= now.getTime()) {
        report.expired.push({ id: m.id, title: m.title, expiresAt: m.expiresAt });
        return false;
      }
      return true;
    });

    var mine = state.memories.filter(function (m) {
      return ownerId === 'class' ? m.scope === 'class' : (m.ownerId === ownerId && m.scope === 'personal');
    });

    /* 2. 去重合并 */
    for (var i = 0; i < mine.length; i++) {
      for (var j = i + 1; j < mine.length; j++) {
        var a = mine[i], b = mine[j];
        if (a.pinned || b.pinned) continue;
        if (a.slot === b.slot || similarity(a.content, b.content) >= 0.85) {
          var keep = (a.importance >= b.importance) ? a : b;
          var drop = keep === a ? b : a;
          keep.mentions = (keep.mentions || 1) + (drop.mentions || 1);
          keep.revisions = (keep.revisions || []).concat([{
            version: drop.version, content: drop.content, importance: drop.importance, title: drop.title, ts: drop.updatedAt, source: drop.source + ' · 去重合并'
          }]).slice(-10);
          state.memories = state.memories.filter(function (m) { return m.id !== drop.id; });
          report.merged++;
          j--; mine.splice(j + 1, 1);
        }
      }
    }

    /* 3. 冲突消解：同 slot 不同内容，保留最新且高置信度 */
    var slotMap = {};
    mine = state.memories.filter(function (m) {
      return ownerId === 'class' ? m.scope === 'class' : (m.ownerId === ownerId && m.scope === 'personal');
    });
    mine.forEach(function (m) {
      if (!slotMap[m.slot]) slotMap[m.slot] = [];
      slotMap[m.slot].push(m);
    });
    Object.keys(slotMap).forEach(function (slot) {
      var arr = slotMap[slot].sort(function (x, y) {
        return (Date.parse(y.updatedAt) || 0) - (Date.parse(x.updatedAt) || 0) || (y.confidence - x.confidence);
      });
      for (var k = 1; k < arr.length; k++) {
        if (arr[k].pinned || arr[0].pinned) continue;
        state.memories = state.memories.filter(function (m) { return m.id !== arr[k].id; });
        report.conflictsResolved++;
      }
    });

    /* 4. 容量淘汰 */
    var cap = st.capacityPerUser || 40;
    mine = state.memories.filter(function (m) {
      return ownerId === 'class' ? m.scope === 'class' : (m.ownerId === ownerId && m.scope === 'personal');
    });
    if (mine.length > cap) {
      var evictCands = mine.filter(function (m) { return !m.pinned; }).map(function (m) {
        return { m: m, s: score(m, '', st, now) };
      }).sort(function (x, y) { return x.s - y.s; });
      var need = mine.length - cap;
      for (var e = 0; e < evictCands.length && need > 0; e++) {
        var id = evictCands[e].m.id;
        state.memories = state.memories.filter(function (m) { return m.id !== id; });
        report.evicted.push({ id: id, title: evictCands[e].m.title, score: evictCands[e].s });
        need--;
      }
    }

    report.kept = state.memories.filter(function (m) {
      return ownerId === 'class' ? m.scope === 'class' : (m.ownerId === ownerId && m.scope === 'personal');
    }).length;
    state.maintenanceLog.push(Object.assign({ ts: store.now(), ownerId: ownerId, actorId: actorId }, report));
    store.addAudit({
      actorId: actorId || ownerId, action: '维护遗忘', category: '维护',
      count: report.expired.length + report.merged + report.conflictsResolved + report.evicted.length
    });
    store.save();
    return { ok: true, report: report };
  }

  return {
    tokens: tokens,
    relevance: relevance,
    timeDecay: timeDecay,
    score: score,
    listVisible: listVisible,
    retrieve: retrieve,
    detectExplicit: detectExplicit,
    inferSlot: inferSlot,
    upsertMemory: upsertMemory,
    cascadeDelete: cascadeDelete,
    applyExplicit: applyExplicit,
    autoOrganize: autoOrganize,
    consolidate: consolidate,
    runMaintenance: runMaintenance,
    SINGLE_VALUE_SLOTS: SINGLE_VALUE_SLOTS
  };
});
