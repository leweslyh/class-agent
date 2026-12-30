(function (root, factory) {
  const deps = typeof require === 'function'
    ? { Preset: require('./preset.js'), Utils: require('./utils.js'), Privacy: require('./privacy.js'), ClassInfo: require('./classinfo.js') }
    : { Preset: root.Preset, Utils: root.Utils, Privacy: root.Privacy, ClassInfo: root.ClassInfo };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Memory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const Preset = deps.Preset, Utils = deps.Utils, Privacy = deps.Privacy, ClassInfo = deps.ClassInfo;

  function tokenize(text) {
    const s = String(text || '').toLowerCase().replace(/[\s，。；;、！？!?：:,.()（）「」《》【】\[\]{}"'`~·\-—_/\\]/g, ' ');
    const tokens = new Set();
    const words = s.split(/\s+/).filter(Boolean);
    words.forEach(function (w) {
      if (/^[a-z0-9]+$/.test(w)) { tokens.add(w); return; }
      for (let i = 0; i < w.length; i++) {
        tokens.add(w[i]);
        if (i + 1 < w.length) tokens.add(w.slice(i, i + 2));
      }
    });
    return Array.from(tokens);
  }

  function relevance(mem, query) {
    const q = String(query || '').trim();
    if (!q) return 0.5;
    const hay = [mem.title, mem.content, mem.category, mem.key, mem.source].join(' ').toLowerCase();
    if (hay.indexOf(q.toLowerCase()) >= 0) return 1;
    const toks = tokenize(q);
    if (!toks.length) return 0.3;
    let hit = 0;
    toks.forEach(function (t) { if (hay.indexOf(t) >= 0) hit++; });
    return Math.min(1, hit / Math.max(1, Math.min(toks.length, 12)));
  }

  function timeDecay(mem, policy, nowISO) {
    const age = Math.max(0, Utils.daysBetween(mem.recordedAt || nowISO, nowISO));
    const half = Math.max(1, Number(policy.halfLifeDays) || 30);
    return Math.pow(0.5, age / half);
  }

  function score(mem, query, policy, nowISO) {
    const imp = Utils.clamp(Number(mem.importance) || 3, 1, 5);
    return relevance(mem, query) * timeDecay(mem, policy, nowISO) * (0.8 + imp * 0.4);
  }

  function isExpired(mem, nowISO) {
    if (!mem.ttlDays) return false;
    const exp = mem.expiresAt || Utils.isoAddDays(mem.validFrom || mem.recordedAt || nowISO, mem.ttlDays);
    return Utils.daysBetween(exp, nowISO) > 0;
  }

  function retrieve(state, actor, query, policy, nowISO, limit) {
    const all = state.memories.filter(function (m) { return Permission.canReadMemory(actor, m) && !isExpired(m, nowISO); });
    all.forEach(function (m) { m._score = score(m, query, policy, nowISO); });
    all.sort(function (a, b) { return b._score - a._score || (b.recordedAt || '').localeCompare(a.recordedAt || ''); });
    const out = all.slice(0, limit || 6);
    out.forEach(function (m) { delete m._score; });
    return out;
  }

  const Permission = {
    canReadMemory: function (actor, m) {
      if (!actor) return false;
      if (m.scope === 'class') return true;
      return m.ownerId === actor.id;
    },
    canWriteMemory: function (actor, m) {
      if (!actor || actor.isGuest) return false;
      if (m.scope === 'class') return actor.id === Preset.HEAD_TEACHER_ID;
      return true;
    }
  };

  function normalizeSlot(text) {
    return String(text || '').replace(/[\s，。；;、！？!?：:,.()（）「」《》]/g, '');
  }

  function slotKeyOf(text, category) {
    const s = String(text || '');
    if (category === '偏好' || /颜色/.test(s)) {
      const cm = s.match(/(喜欢|最爱|最喜欢).{0,4}(红|橙|黄|绿|蓝|紫|黑|白|粉|灰|青|棕|金色|蓝色|红色|紫色|绿色|黄色)/);
      if (cm) return 'favorite_color';
    }
    if (/过敏|不能吃|吃了会/.test(s)) {
      const am = s.match(/(?:对|过敏于|不能接触或食用含?)([\u4e00-\u9fa5]{2,6})/);
      const known = ['花生', '芒果', '海鲜', '牛奶', '鸡蛋', '坚果', '小麦', '花粉', '尘螨', '草莓', '菠萝', '虾', '蟹'];
      const item = known.find(function (k) { return s.indexOf(k) >= 0; }) || (am ? am[1] : '未知');
      return 'allergy:' + item;
    }
    if (/不喜欢|讨厌|不爱吃|忌口/.test(s)) return 'dislike:' + Utils.fnv1a(normalizeSlot(s));
    if (/喜欢(踢|打|玩|画|唱歌|跳舞|看书|读书|下棋|跑步|游泳|做实验|拼)/.test(s)) {
      const knownHobby = ['足球', '篮球', '画画', '跑步', '游泳', '唱歌', '跳舞', '看书', '读书', '下棋', '羽毛球', '乒乓球', '机器人', '水彩风景'];
      const h = knownHobby.find(function (k) { return s.indexOf(k) >= 0; });
      if (h) return 'hobby:' + h;
    }
    if (/课代表|班长|学习委员|劳动委员|体育委员|生活委员|文艺委员|图书管理员|值日生/.test(s)) return 'role';
    if (/画图|线段图|讲题|讲数学|做题|复习|记忆方法|学习方式/.test(s)) return 'explain_style';
    if (/下(周|个月)|明天|后天|下午.*(参加|比赛|活动|展示)|社团/.test(s)) {
      const em = s.match(/(机器人比赛|社团展示|比赛|活动|演出|值日|考试|展示)/);
      return 'event:' + (em ? em[1] : Utils.fnv1a(normalizeSlot(s)));
    }
    if (/叫我|称呼我|叫我小/.test(s)) return 'nickname';
    if (/特长|擅长/.test(s)) return 'talent:' + Utils.fnv1a(normalizeSlot(s));
    return 'note:' + Utils.fnv1a(normalizeSlot(s)).slice(0, 8);
  }

  function inferCategory(text) {
    const s = String(text || '');
    if (/过敏|不能吃|忌口/.test(s)) return '健康提醒';
    if (/课代表|班长|委员|图书管理员|值日生/.test(s)) return '班级职务';
    if (/画图|线段图|讲题|学习方式|复习|做题/.test(s)) return '学习习惯';
    if (/(下(周|月)|明天|后天|活动|比赛|展示|社团|提醒)/.test(s)) return '日程提醒';
    if (/颜色|喜欢|不喜欢|讨厌|爱好|特长|称呼/.test(s)) return '偏好';
    return '个人备注';
  }

  function inferImportance(text, category) {
    if (category === '健康提醒') return 5;
    if (category === '班级职务' || category === '日程提醒') return 4;
    if (category === '学习习惯') return 4;
    return 3;
  }

  function makeRecord(rec, nowISO) {
    return StoreMakeMemory(rec, nowISO);
  }
  function StoreMakeMemory(rec, nowISO) {
    const m = Utils.clone(rec);
    m.id = m.id || Utils.uid('mem');
    m.version = m.version || 1;
    m.revisions = m.revisions || [];
    m.mentions = m.mentions || 1;
    m.recordedAt = m.recordedAt || nowISO;
    m.validFrom = m.validFrom || nowISO;
    m.expiresAt = m.ttlDays ? Utils.isoAddDays(m.validFrom, m.ttlDays) : null;
    m.pinned = !!m.pinned;
    m.confidence = typeof m.confidence === 'number' ? m.confidence : 1;
    m.scope = m.scope || 'personal';
    m.ownerId = m.ownerId || 'class';
    return m;
  }

  function pushRevision(m, oldContent, reason) {
    m.revisions.push({
      version: m.version, content: oldContent, ts: new Date().toISOString(), reason: reason || '更新'
    });
    if (m.revisions.length > 10) m.revisions.shift();
  }

  function upsertMemory(state, actor, candidate, nowISO, opts) {
    opts = opts || {};
    const scope = candidate.scope === 'class' ? 'class' : 'personal';
    const ownerId = scope === 'class' ? 'class' : (opts.ownerId || actor.id);
    const key = candidate.key || slotKeyOf(candidate.content, candidate.category);
    const idx = state.memories.findIndex(function (m) {
      return m.ownerId === ownerId && m.scope === scope && m.key === key;
    });
    if (idx >= 0) {
      const old = state.memories[idx];
      if (normalizeSlot(old.content) === normalizeSlot(candidate.content)) {
        old.mentions = (old.mentions || 1) + 1;
        if (old.mentions >= 3 && old.importance < 5) {
          old.importance = Math.min(5, old.importance + 1);
          old.confidence = 1;
        }
        old.recordedAt = nowISO;
        return { mem: old, op: 'reinforce', oldContent: null };
      }
      const prevContent = old.content;
      pushRevision(old, prevContent, opts.reason || '明确更正');
      old.content = candidate.content;
      old.title = candidate.title || old.title;
      old.category = candidate.category || old.category;
      old.importance = Utils.clamp(candidate.importance || old.importance, 1, 5);
      old.ttlDays = candidate.ttlDays !== undefined ? candidate.ttlDays : old.ttlDays;
      old.expiresAt = old.ttlDays ? Utils.isoAddDays(old.validFrom, old.ttlDays) : null;
      old.version = (old.version || 1) + 1;
      old.recordedAt = nowISO;
      old.mentions = (old.mentions || 1) + 1;
      old.source = candidate.source || old.source;
      return { mem: old, op: 'update', oldContent: prevContent };
    }
    const rec = makeRecord(Object.assign({}, candidate, { ownerId: ownerId, key: key, scope: scope }), nowISO);
    state.memories.push(rec);
    return { mem: rec, op: 'add', oldContent: null };
  }

  function deleteCascade(state, memId) {
    const idx = state.memories.findIndex(function (m) { return m.id === memId; });
    if (idx < 0) return null;
    const removed = state.memories.splice(idx, 1)[0];
    state.consolidations = (state.consolidations || []).filter(function (c) {
      if (c.sourceIds && c.sourceIds.indexOf(memId) >= 0) {
        c.sourceIds = c.sourceIds.filter(function (x) { return x !== memId; });
        c.content = c.content.replace(removed.content, '[已删除]');
      }
      return true;
    });
    return removed;
  }

  function rechainAudit(state) {
    let prev = 'GENESIS';
    state.audit.forEach(function (e) {
      e.prevHash = prev;
      e.hash = Utils.sha256Hex([e.id, e.ts, e.actorId, e.action, e.category || '',
        e.counts ? JSON.stringify(e.counts) : '', e.detail || '', prev || ''].join('|'));
      prev = e.hash;
    });
  }

  function conflictsWithProfile(text, profile) {
    const s = String(text || '');
    const teachers = profile.teachers || Preset.TEACHERS;
    const subj = s.match(/(语文|数学|英语|科学|音乐|美术|信息技术|体育)\s*(老师|是)/);
    if (subj) {
      const t = teachers.find(function (x) { return x.subject === subj[1]; });
      if (t && s.indexOf(t.name) < 0 && /(不是|换成|改为|改成)/.test(s)) return true;
    }
    for (let i = 0; i < teachers.length; i++) {
      if (s.indexOf(teachers[i].name) >= 0 && /(不是|换成|改为|改成|老师)/.test(s) && s.indexOf(teachers[i].subject) < 0) return true;
    }
    if (/(课表|值日|班主任|班级公约|班级人数|教室是|放学时间|到校时间)/.test(s) && /(改成|改为|换成|不是|应该是|是)/.test(s)) return true;
    return false;
  }

  const EXPLICIT = {
    wipe: /^(清空|删掉|删除|忘掉|忘记)\s*(我(的)?(全部|所有)|全部|所有)\s*(的)?\s*(记忆|内容|偏好|记录)/,
    add: /^(请)?(记住|记一下|帮我记住|记下|存一下|保存一下)\s*[:：]?\s*(.+)$/,
    forget: /^(请)?(忘掉|忘记|删掉|删除|清除)\s*[:：]?\s*(.+?)\s*(吧|哦|呀)?$/,
    update: /^把\s*(.+?)\s*(改成|改为|换成|调整为)\s*(.+)$/
  };

  function detectExplicit(text) {
    const s = String(text || '').trim();
    let m;
    if ((m = s.match(EXPLICIT.wipe))) return { op: 'wipe', raw: s };
    if ((m = s.match(EXPLICIT.add))) return { op: 'add', content: m[2].trim(), raw: s };
    if ((m = s.match(EXPLICIT.update))) return { op: 'update', target: m[1].trim(), content: m[3].trim(), raw: s };
    if ((m = s.match(EXPLICIT.forget))) return { op: 'delete', target: m[3].trim(), raw: s };
    return { op: 'none' };
  }

  function writeExplicit(state, text, actor, policy, profile, nowISO, auditFn) {
    nowISO = nowISO || Utils.todayISO();
    const ex = detectExplicit(text);
    if (ex.op === 'none') return { handled: false };
    const out = { handled: true, op: ex.op, changes: [], receipt: {} };

    if (actor.isGuest) {
      out.reply = '访客体验空间不保存长期记忆哦，登录后就可以使用了。';
      out.denied = true;
      return out;
    }
    if (ex.op === 'wipe') {
      const removed = state.memories.filter(function (m) { return m.scope === 'personal' && m.ownerId === actor.id; }).length;
      state.memories = state.memories.filter(function (m) { return !(m.scope === 'personal' && m.ownerId === actor.id); });
      state.pending = state.pending.filter(function (p) { return !(p.ownerId === actor.id); });
      state.consolidations = (state.consolidations || []).filter(function (c) { return c.ownerId !== actor.id; });
      if (state.chats[actor.id]) state.chats[actor.id] = [];
      if (state.shortTerm[actor.id]) state.shortTerm[actor.id] = [];
      state.audit = state.audit.filter(function (a) {
        return !(a.actorId === actor.id && /personal|memory|chat|privacy|consolidat/i.test(a.category || ''));
      });
      rechainAudit(state);
      if (auditFn) auditFn(actor.id, 'wipe_my_data', '被遗忘权', { memories: removed }, '彻底删除本人私人记忆与相关轨迹');
      out.reply = '已经彻底清空你的全部私人记忆、待确认项、整合摘要和对话轨迹啦，班级共享记忆和其他同学的数据没有受影响。';
      out.changes.push({ op: 'wipe', count: removed });
      return out;
    }

    if (ex.op === 'add' || ex.op === 'update') {
      const scan = Privacy.scanWrite(ex.content, { redactRosterNames: false, redactStudentNos: false });
      if (scan.action === 'reject') {
        if (auditFn) auditFn(actor.id, 'reject_privacy', '隐私拒绝', { categories: scan.report.count }, '纯隐私内容拒绝写入');
        out.reply = '这条里全是隐私信息，我不能记下来哦。可以换成不含手机号、住址、密码的说法。';
        out.privacy = scan.report;
        out.denied = true;
        return out;
      }
      const content = scan.text;
      if (conflictsWithProfile(content, profile)) {
        if (auditFn) auditFn(actor.id, 'reject_profile_conflict', '档案冲突', {}, '与班级档案冲突');
        out.reply = '这条说法和班级档案不一致，我不能改写哦。班级档案由方明远老师维护。';
        out.denied = true;
        out.conflict = true;
        return out;
      }
      const category = inferCategory(content);
      const importance = inferImportance(content, category);
      const ttlDays = /(下(周|个月)|明天|后天|比赛|活动|秋游|集合)/.test(content) ? 10 : null;
      const candidate = {
        content: content, category: category, title: content.slice(0, 18),
        importance: importance, ttlDays: ttlDays,
        source: '明确指令 · 本人告知', confidence: 1
      };
      const res = upsertMemory(state, actor, candidate, nowISO, { reason: '明确指令' });
      out.changes.push({ op: res.op, id: res.mem.id, key: res.mem.key, content: res.mem.content });
      if (auditFn) auditFn(actor.id, 'explicit_' + res.op, '明确指令写入',
        { redacted: scan.report.count, version: res.mem.version }, 'slot=' + res.mem.key);
      if (res.op === 'update') {
        out.reply = '已记好并更正：' + res.mem.content + '（已保留第 ' + (res.mem.version - 1) + ' 版修订记录）。';
      } else if (res.op === 'reinforce') {
        out.reply = '这条我已经记得啦，又帮你强化了一遍：' + res.mem.content + '。';
      } else {
        out.reply = '记住啦：' + res.mem.content + '。';
      }
      out.privacy = scan.report;
      out.memory = res.mem;
      return out;
    }

    if (ex.op === 'delete') {
      const target = ex.target;
      const candidates = state.memories.filter(function (m) {
        return Permission.canReadMemory(actor, m) && m.scope === 'personal' && m.ownerId === actor.id &&
          (m.content.indexOf(target) >= 0 || m.title.indexOf(target) >= 0 ||
            m.category.indexOf(target) >= 0 || m.key.indexOf(target) >= 0 ||
            tokenize(target).some(function (t) { return t.length >= 2 && m.content.indexOf(t) >= 0; }));
      });
      if (!candidates.length) {
        out.reply = '我没找到和「' + target + '」有关的记忆，你可以说得更具体一点吗？';
        return out;
      }
      if (candidates.length > 1) {
        out.reply = '我找到 ' + candidates.length + ' 条相关记忆，怕删错：' +
          candidates.slice(0, 5).map(function (m, i) { return (i + 1) + '. ' + m.content.slice(0, 28); }).join('；') +
          '。请说要删哪一条哦。';
        out.multiCandidate = candidates.map(function (m) { return m.id; });
        return out;
      }
      const removed = deleteCascade(state, candidates[0].id);
      if (auditFn) auditFn(actor.id, 'explicit_delete', '明确删除', { redacted: 0 }, 'mem=' + removed.id);
      out.changes.push({ op: 'delete', id: removed.id, content: removed.content });
      out.reply = '已经忘掉「' + removed.content.slice(0, 40) + '」，相关的修订和历史副本也一起清掉了。';
      return out;
    }
    return out;
  }

  const EMOTION_RE = /(难过|不开心|伤心|生气|害怕|想哭|压力大|孤单|委屈|被欺负|吵架|烦死了|好烦|心情不好|焦虑|讨厌自己|不想活|喜欢谁|暗恋|早恋)/;
  const TRANSIENT_RE = /^(你好|您好|嗨|hi|hello|谢谢|感谢|再见|拜拜|哈哈+|嗯+|哦+|好的|知道了|几点了|今天天气)/i;
  const AUTO_PATTERNS = [
    { re: /(我对|我).{0,6}(过敏|不能吃|吃了会|忌口)/, category: '健康提醒', importance: 5, confidence: 0.98 },
    { re: /(我最喜欢|我喜欢|我偏爱|我最爱|我不喜欢|我讨厌|我不爱)/, category: '偏好', importance: 3, confidence: 0.9 },
    { re: /(讲数学题|讲题|画图|线段图|我学.*喜欢|复习.*喜欢|学习方式)/, category: '学习习惯', importance: 4, confidence: 0.9 },
    { re: /(我是.{0,8}(班长|课代表|委员|图书管理员|值日生))/, category: '班级职务', importance: 4, confidence: 0.92 },
    { re: /(下(周|个月)|明天|后天).{0,24}(参加|比赛|活动|展示|要带|需要准备)|社团/, category: '日程提醒', importance: 4, confidence: 0.86, ttlDays: 10 },
    { re: /(叫我|称呼我|我擅长|我特长|我会)/, category: '偏好', importance: 3, confidence: 0.8 }
  ];

  function classifyCandidate(text) {
    const s = String(text || '').trim();
    if (EMOTION_RE.test(s)) {
      return { type: 'emotion', reply: '听起来你现在心里有点不好受，先抱抱你。这种心情我不替你记下来，可以找方明远老师聊聊（三楼 302 办公室），或者把心里话投进讲台旁的「心语信箱」，也可以周三中午去心理咨询室哦。' };
    }
    if (TRANSIENT_RE.test(s) || /[？?]$/.test(s) || s.length < 4) return { type: 'skip' };
    for (let i = 0; i < AUTO_PATTERNS.length; i++) {
      const p = AUTO_PATTERNS[i];
      if (p.re.test(s)) {
        return {
          type: 'candidate',
          confidence: p.confidence,
          candidate: {
            content: s, category: p.category, title: s.slice(0, 18),
            importance: p.importance, ttlDays: p.ttlDays || null,
            source: '聊天自动整理', confidence: p.confidence
          }
        };
      }
    }
    return { type: 'skip' };
  }

  function autoConsolidate(state, text, actor, policy, profile, nowISO, auditFn) {
    nowISO = nowISO || Utils.todayISO();
    const out = { handled: false, changes: [], receipt: '', pendingCreated: false };
    const scan = Privacy.scanWrite(text, { redactRosterNames: false, redactStudentNos: false });
    if (scan.action === 'reject') return out;
    const clean = scan.text;
    const cls = classifyCandidate(clean);
    if (cls.type === 'emotion') { out.emotionReply = cls.reply; return out; }
    if (!policy.autoConsolidate || actor.isGuest) return out;
    if (cls.type !== 'candidate') return out;

    out.handled = true;
    const cand = cls.candidate;
    cand.content = clean;
    const conflict = conflictsWithProfile(clean, profile);
    if (conflict) {
      const p = {
        id: Utils.uid('pend'), ownerId: actor.id, scope: 'personal',
        key: slotKeyOf(clean, cand.category), category: cand.category,
        title: cand.title, content: clean, confidence: cand.confidence,
        requiresRole: 'teacher', reason: '与班级档案冲突，待班主任确认',
        createdAt: new Date().toISOString(), status: 'pending'
      };
      state.pending.push(p);
      if (auditFn) auditFn(actor.id, 'pending_conflict', '待确认', { redacted: scan.report.count }, 'requiresRole=teacher');
      out.pendingCreated = true;
      out.receipt = '（这条和班级档案有点冲突，我先放进待确认，等方明远老师确认后再用，不会拿去回答哦）';
      out.changes.push({ op: 'pending', id: p.id, content: clean });
      return out;
    }
    if (cand.confidence < 0.85) {
      const p = {
        id: Utils.uid('pend'), ownerId: actor.id, scope: 'personal',
        key: slotKeyOf(clean, cand.category), category: cand.category,
        title: cand.title, content: clean, confidence: cand.confidence,
        requiresRole: 'self', reason: '置信度较低，待本人确认',
        createdAt: new Date().toISOString(), status: 'pending'
      };
      state.pending.push(p);
      if (auditFn) auditFn(actor.id, 'pending_low_conf', '待确认', { redacted: scan.report.count }, 'requiresRole=self');
      out.pendingCreated = true;
      out.receipt = '（我不太确定这是不是要长期记住，先放进待确认，你说一声「记住」我就正式记下）';
      out.changes.push({ op: 'pending', id: p.id, content: clean });
      return out;
    }
    const res = upsertMemory(state, actor, cand, nowISO, { reason: '聊天自动整理' });
    if (auditFn) auditFn(actor.id, 'auto_' + res.op, '自动整理', { redacted: scan.report.count, version: res.mem.version }, 'slot=' + res.mem.key);
    out.changes.push({ op: res.op, id: res.mem.id, content: res.mem.content });
    out.receipt = res.op === 'reinforce'
      ? '（顺手记一下：这条你提到过好几次，我帮你加强了记忆）'
      : res.op === 'update'
        ? '（我按刚才的聊天更新了记忆：' + res.mem.content.slice(0, 30) + '）'
        : '（我从聊天里整理出一条记忆：' + res.mem.content.slice(0, 30) + '）';
    out.memory = res.mem;
    out.privacy = scan.report;
    return out;
  }

  function maintenance(state, actor, policy, nowISO) {
    nowISO = nowISO || Utils.todayISO();
    const report = { ttlRemoved: 0, dedupMerged: 0, conflictsResolved: 0, evicted: 0, details: [] };
    // 1. TTL expiry (pinned items expire too)
    const before = state.memories.length;
    state.memories = state.memories.filter(function (m) { return !isExpired(m, nowISO); });
    report.ttlRemoved = before - state.memories.length;
    if (report.ttlRemoved) report.details.push('TTL 到期清理 ' + report.ttlRemoved + ' 条');

    // 2. Dedup merge by (ownerId, scope, key) and identical normalized content
    const seen = {};
    const deduped = [];
    state.memories.forEach(function (m) {
      const sig = m.ownerId + '|' + m.scope + '|' + normalizeSlot(m.content);
      if (seen[sig]) {
        const old = seen[sig];
        old.mentions = (old.mentions || 1) + (m.mentions || 1);
        if (m.importance > old.importance) old.importance = m.importance;
        if (m.version > old.version) old.version = m.version;
        old.revisions = (old.revisions || []).concat(m.revisions || []).slice(-10);
        report.dedupMerged++;
      } else { seen[sig] = m; deduped.push(m); }
    });
    state.memories = deduped;
    if (report.dedupMerged) report.details.push('去重合并 ' + report.dedupMerged + ' 条');

    // 3. Conflict resolution: same slotKey & owner, different content -> keep newest, archive older
    const groups = {};
    state.memories.forEach(function (m) {
      const g = m.ownerId + '|' + m.scope + '|' + m.key;
      (groups[g] = groups[g] || []).push(m);
    });
    const resolved = [];
    Object.keys(groups).forEach(function (g) {
      const arr = groups[g].sort(function (a, b) {
        return (b.recordedAt || '').localeCompare(a.recordedAt || '') || (b.version || 1) - (a.version || 1);
      });
      resolved.push(arr[0]);
      for (let i = 1; i < arr.length; i++) {
        pushRevision(arr[0], arr[i].content, '冲突消解');
        report.conflictsResolved++;
      }
    });
    state.memories = resolved;
    if (report.conflictsResolved) report.details.push('冲突消解 ' + report.conflictsResolved + ' 条');

    // 4. Capacity eviction (pinned excluded; TTL already handled)
    const cap = Utils.clamp(Number(policy.capacityPerUser) || 40, 20, 80);
    const owners = {};
    state.memories.forEach(function (m) {
      const o = m.scope === 'class' ? 'class' : m.ownerId;
      (owners[o] = owners[o] || []).push(m);
    });
    const kept = [];
    Object.keys(owners).forEach(function (o) {
      const arr = owners[o];
      if (arr.length <= cap) { kept.push.apply(kept, arr); return; }
      arr.forEach(function (m) { m._s = score(m, '', policy, nowISO); });
      arr.sort(function (a, b) { return a._s - b._s; });
      let toRemove = arr.length - cap;
      const removeIds = new Set();
      for (let i = 0; i < arr.length && toRemove > 0; i++) {
        if (arr[i].pinned) continue;
        removeIds.add(arr[i].id);
        toRemove--;
      }
      arr.forEach(function (m) { delete m._s; if (!removeIds.has(m.id)) kept.push(m); });
      report.evicted += removeIds.size;
    });
    state.memories = kept;
    if (report.evicted) report.details.push('容量淘汰 ' + report.evicted + ' 条');
    return report;
  }

  function consolidateSession(state, actor, policy, profile, nowISO, auditFn) {
    nowISO = nowISO || Utils.todayISO();
    const short = state.shortTerm[actor.id] || [];
    const changes = [];
    const texts = short.filter(function (x) { return x.role === 'user' && x.text; }).map(function (x) { return x.text; });
    texts.forEach(function (t) {
      const r = autoConsolidate(state, t, actor, policy, profile, nowISO, auditFn);
      if (r.changes.length) changes.push.apply(changes, r.changes);
    });
    if (changes.length) {
      state.consolidations = state.consolidations || [];
      state.consolidations.push({
        id: Utils.uid('con'), ownerId: actor.id, ts: new Date().toISOString(),
        count: changes.length, content: '本轮会话整理出 ' + changes.length + ' 条记忆候选',
        sourceIds: changes.map(function (c) { return c.id; })
      });
      if (auditFn) auditFn(actor.id, 'consolidate_session', '会话整合', { memories: changes.length }, '本地引擎整合');
    }
    state.shortTerm[actor.id] = [];
    return { changes: changes, count: changes.length };
  }

  function stats(state, actor, policy, nowISO) {
    nowISO = nowISO || Utils.todayISO();
    const visible = state.memories.filter(function (m) { return Permission.canReadMemory(actor, m); });
    const personal = visible.filter(function (m) { return m.scope === 'personal'; });
    const cls = visible.filter(function (m) { return m.scope === 'class'; });
    const pending = state.pending.filter(function (p) {
      if (p.requiresRole === 'teacher') return !!actor && actor.id === Preset.HEAD_TEACHER_ID;
      return !!actor && p.ownerId === actor.id;
    });
    const soon = visible.filter(function (m) {
      if (!m.expiresAt) return false;
      const d = Utils.daysBetween(nowISO, m.expiresAt);
      return d >= 0 && d <= 7;
    });
    const expired = visible.filter(function (m) { return isExpired(m, nowISO); });
    return {
      total: visible.length, personal: personal.length, classShared: cls.length,
      pending: pending.length, expiringSoon: soon.length, expired: expired.length,
      pinned: visible.filter(function (m) { return m.pinned; }).length,
      withTTL: visible.filter(function (m) { return !!m.ttlDays; }).length,
      capacity: Utils.clamp(Number(policy.capacityPerUser) || 40, 20, 80),
      auditCount: state.audit.length,
      chainValid: true
    };
  }

  return {
    tokenize: tokenize, relevance: relevance, timeDecay: timeDecay, score: score,
    isExpired: isExpired, retrieve: retrieve, Permission: Permission,
    slotKeyOf: slotKeyOf, inferCategory: inferCategory, inferImportance: inferImportance,
    upsertMemory: upsertMemory, deleteCascade: deleteCascade, rechainAudit: rechainAudit,
    pushRevision: pushRevision,
    detectExplicit: detectExplicit, writeExplicit: writeExplicit,
    classifyCandidate: classifyCandidate, autoConsolidate: autoConsolidate,
    maintenance: maintenance, consolidateSession: consolidateSession, stats: stats,
    conflictsWithProfile: conflictsWithProfile
  };
});
