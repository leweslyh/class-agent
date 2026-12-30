/* =========================================================================
 * memory.js —— 双路径长期记忆 / 生命周期 / 整合维护遗忘 / 哈希链审计
 * 路径 A：明确指令立即写入（确定型回执）
 * 路径 B：聊天自动整理（稳定、可复用、不越界、置信度分级）
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};
  const Utils = CB.Utils || (typeof require === 'function' ? require('./utils.js') : null);
  const Preset = CB.Preset || (typeof require === 'function' ? require('./preset.js') : null);
  const Privacy = CB.Privacy || (typeof require === 'function' ? require('./privacy.js') : null);
  const Security = CB.Security || (typeof require === 'function' ? require('./security.js') : null);

  const SINGLE_VALUE_SLOTS = ['favorite_color', 'explain_style', 'role', 'nickname'];
  const MAX_REVISIONS = 10;

  function ensureState(state) {
    state.memories = state.memories || [];
    state.pending = state.pending || [];
    state.consolidations = state.consolidations || {};
    state.sessions = state.sessions || {};
    state.shortTerm = state.shortTerm || {};
    state.audit = state.audit || [];
    state.createdAt = state.createdAt || Utils.nowIso();
    if (!state.seeded) {
      seedPresetMemories(state);
      state.seeded = true;
    }
    return state;
  }

  function seedPresetMemories(state) {
    const base = new Date(state.createdAt || Utils.nowIso()).getTime();
    Preset.PRESET_MEMORIES.forEach(function (m, idx) {
      const recordedAt = new Date(base + idx * 1000).toISOString();
      const expiresAt = m.ttlDays ? new Date(base + m.ttlDays * 86400000).toISOString() : null;
      state.memories.push({
        id: 'preset_m' + (idx + 1),
        ownerId: m.ownerId,
        scope: m.scope,
        slot: m.slot,
        category: m.category,
        title: m.title,
        content: m.content,
        importance: m.importance,
        ttlDays: m.ttlDays,
        pinned: !!m.pinned,
        fixed: !!m.fixed,
        validFrom: recordedAt,
        recordedAt: recordedAt,
        expiresAt: expiresAt,
        source: m.source,
        confidence: 1,
        mentionCount: 1,
        version: 1,
        history: [],
        status: 'active',
        needsApproval: false
      });
    });
  }

  // ---------------- 审计（哈希链） ----------------
  function audit(state, entry) {
    const prev = state.audit.length ? state.audit[state.audit.length - 1].hash : 'GENESIS';
    const rec = {
      id: Utils.uid('a'),
      at: Utils.nowIso(),
      actorId: entry.actorId || 'system',
      action: entry.action,
      targetType: entry.targetType || '',
      targetId: entry.targetId || '',
      category: entry.category || '',
      count: entry.count == null ? 1 : entry.count,
      detail: entry.detail ? String(entry.detail).slice(0, 160) : '',
      prevHash: prev
    };
    rec.hash = Utils.sha256Hex(JSON.stringify([rec.prevHash, rec.at, rec.actorId, rec.action, rec.targetType, rec.targetId, rec.category, rec.count, rec.detail]));
    state.audit.push(rec);
    if (state.audit.length > 2000) state.audit.splice(0, state.audit.length - 2000);
    return rec;
  }
  function verifyAuditChain(state) {
    let prev = 'GENESIS';
    for (let i = 0; i < state.audit.length; i++) {
      const r = state.audit[i];
      if (r.prevHash !== prev) return { ok: false, index: i };
      const expected = Utils.sha256Hex(JSON.stringify([r.prevHash, r.at, r.actorId, r.action, r.targetType, r.targetId, r.category, r.count, r.detail]));
      if (expected !== r.hash) return { ok: false, index: i };
      prev = r.hash;
    }
    return { ok: true, count: state.audit.length };
  }

  // ---------------- 权限与可见性 ----------------
  function canMaintainClass(state, user) {
    return !!(user && user.id === Preset.HEAD_TEACHER_ID);
  }
  function isGuest(user) { return !user || user.role === 'guest'; }
  function visibleMemories(state, user) {
    if (!user) return [];
    const list = state.memories.filter(function (m) {
      if (m.status !== 'active' || m.needsApproval) return false;
      if (m.scope === 'class' || m.ownerId === 'class') return true;
      return m.ownerId === user.id;
    });
    return list;
  }
  function editableMemories(state, user) {
    if (!user || user.role === 'guest') return [];
    return state.memories.filter(function (m) {
      if (m.status !== 'active' || m.needsApproval) return false;
      if (m.scope === 'class' || m.ownerId === 'class') return canMaintainClass(state, user);
      return m.ownerId === user.id;
    });
  }

  // ---------------- 检索打分 ----------------
  function score(query, mem, halfLifeDays) {
    const hl = halfLifeDays || 30;
    const age = Utils.daysBetween(mem.validFrom || mem.recordedAt);
    const decay = Math.pow(0.5, age / hl);
    const rel = query ? Utils.relevance(query, mem.title + ' ' + mem.content + ' ' + mem.category + ' ' + mem.slot) : 0.5;
    const importanceFactor = 0.8 + (Number(mem.importance) || 3) * 0.4;
    const pinBoost = mem.pinned ? 1.5 : 1;
    return rel * decay * importanceFactor * pinBoost;
  }
  function retrieve(state, user, query, k, opts) {
    const list = visibleMemories(state, user);
    const halfLife = (state.settings && state.settings.halfLifeDays) || 30;
    const scope = opts && opts.scope;
    return list.filter(function (m) {
      if (scope === 'class' && !(m.scope === 'class' || m.ownerId === 'class')) return false;
      if (scope === 'personal' && (m.scope === 'class' || m.ownerId === 'class')) return false;
      return true;
    }).map(function (m) { return { memory: m, score: score(query, m, halfLife) }; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, k || 5).map(function (x) { return x.memory; });
  }

  // ---------------- 记忆创建 / 更新 / 删除 ----------------
  function makeSlot(title, content, category) {
    if (/过敏|忌口|不能吃/.test(category + content)) {
      const m = content.match(/对(.{1,12}?)(过敏|忌口)/) || content.match(/不能吃(.{1,10})/);
      return 'allergy:' + (m ? m[1] : title);
    }
    if (/颜色/.test(title + content)) return 'favorite_color';
    if (/讲题|讲解|画图|线段图|学习方式|解释/.test(title + content)) return 'explain_style';
    if (/职务|课代表|班长|委员|值日生|图书管理员/.test(title + content) && /我是|我的职务/.test(content)) return 'role';
    if (/称呼|叫我/.test(title + content)) return 'nickname';
    const h = content.match(/喜欢(.{1,12})/);
    if (/偏好|兴趣|爱好/.test(category) && h) {
      const v = h[1].replace(/[，。！？、\s].*$/, '');
      return 'hobby:' + v;
    }
    const e = content.match(/(下?周[一二三四五六日]|明天|后天|本周[一二三四五六日]).{0,16}(比赛|活动|测试|考试|分享会|秋游|家长会|集会|演出|展示)/);
    if (/日程|提醒/.test(category) && e) return 'event:' + e[1];
    return 'note:' + Utils.sha256Hex(content).slice(0, 10);
  }

  function upsert(state, user, item, opts) {
    const o = opts || {};
    const now = Utils.nowIso();
    const ownerId = item.scope === 'class' ? 'class' : user.id;
    const slot = item.slot || makeSlot(item.title, item.content, item.category);
    const existing = state.memories.filter(function (m) {
      return m.status === 'active' && m.ownerId === ownerId && m.slot === slot;
    });
    const isSingle = SINGLE_VALUE_SLOTS.indexOf(slot) >= 0 || o.forceUpdate;

    if (existing.length) {
      const hit = existing[0];
      // 重复内容只强化，不新增
      if (hit.content === item.content || Utils.jaccard(item.content, hit.content) > 0.85) {
        hit.mentionCount = (hit.mentionCount || 1) + 1;
        if (hit.mentionCount >= 3 && (hit.importance || 3) < 5) {
          hit.importance = (hit.importance || 3) + 1;
          hit.mentionCount = 0;
          audit(state, { actorId: user.id, action: '强化', targetType: 'memory', targetId: hit.id, category: hit.category, detail: '重复提及 3 次自动升权' });
          return { ok: true, action: 'strengthen', memory: hit, message: '（已强化记忆：' + hit.title + '）' };
        }
        audit(state, { actorId: user.id, action: '强化', targetType: 'memory', targetId: hit.id, category: hit.category, detail: '重复提及' });
        return { ok: true, action: 'reinforce', memory: hit, message: '（这条我已经记着啦：' + hit.title + '）' };
      }
      if (!isSingle) {
        // 非单值槽位：新增一条并列记忆
        return create(state, user, item, slot, ownerId, o);
      }
      // 单值槽位：更新旧记忆并保留修订（version + 1，最多 10 条）
      hit.history = hit.history || [];
      hit.history.push({ version: hit.version, title: hit.title, content: hit.content, at: hit.recordedAt, source: hit.source });
      if (hit.history.length > MAX_REVISIONS) hit.history = hit.history.slice(-MAX_REVISIONS);
      hit.version = (hit.version || 1) + 1;
      hit.title = item.title;
      hit.content = item.content;
      hit.importance = item.importance == null ? hit.importance : item.importance;
      hit.ttlDays = item.ttlDays === undefined ? hit.ttlDays : item.ttlDays;
      hit.expiresAt = hit.ttlDays ? new Date(new Date(now).getTime() + hit.ttlDays * 86400000).toISOString() : null;
      hit.recordedAt = now;
      hit.source = item.source || '本人告知';
      hit.confidence = item.confidence == null ? 1 : item.confidence;
      hit.mentionCount = 1;
      audit(state, { actorId: user.id, action: '更新', targetType: 'memory', targetId: hit.id, category: hit.category, detail: Privacy.scan(item.content).safeText });
      return { ok: true, action: 'update', memory: hit, message: '已更新「' + hit.title + '」：' + hit.content };
    }
    return create(state, user, item, slot, ownerId, o);
  }

  function create(state, user, item, slot, ownerId, o) {
    const now = Utils.nowIso();
    const mem = {
      id: Utils.uid('m'),
      ownerId: ownerId,
      scope: ownerId === 'class' ? 'class' : 'personal',
      slot: slot,
      category: item.category || '备忘',
      title: item.title || '记忆',
      content: item.content,
      importance: item.importance == null ? 3 : item.importance,
      ttlDays: item.ttlDays || null,
      pinned: !!item.pinned,
      fixed: !!item.fixed,
      validFrom: now,
      recordedAt: now,
      expiresAt: item.ttlDays ? new Date(new Date(now).getTime() + item.ttlDays * 86400000).toISOString() : null,
      source: item.source || (o && o.source) || '本人告知',
      confidence: item.confidence == null ? 0.9 : item.confidence,
      mentionCount: 1,
      version: 1,
      history: [],
      status: 'active',
      needsApproval: false
    };
    if (mem.scope === 'class' && !canMaintainClass(state, user)) {
      return addPending(state, user, mem);
    }
    state.memories.push(mem);
    audit(state, { actorId: user.id, action: '写入', targetType: 'memory', targetId: mem.id, category: mem.category, detail: Privacy.scan(mem.content).safeText });
    return { ok: true, action: 'add', memory: mem, message: '已记住「' + mem.title + '」：' + mem.content };
  }

  function addPending(state, user, mem) {
    const item = Object.assign({}, mem, {
      id: Utils.uid('p'),
      status: 'pending',
      requiresRole: 'teacher',
      proposedBy: user.id,
      proposedAt: Utils.nowIso(),
      reason: '与班级档案或班级共享记忆相关，需班主任 u_fangmingyuan 审批'
    });
    state.pending.push(item);
    audit(state, { actorId: user.id, action: '转待确认', targetType: 'pending', targetId: item.id, category: item.category, detail: Privacy.scan(item.content).safeText });
    return { ok: true, action: 'pending', memory: item, message: '这条与班级共享信息有关，已转给方明远老师确认；确认前不会参与任何回答。' };
  }

  // 删除级联：清除修订历史、会话副本、整合摘要与审计中的具体内容
  function cascadeScrub(state, content) {
    const needle = String(content || '').trim();
    if (!needle) return;
    Object.keys(state.sessions).forEach(function (uid) {
      (state.sessions[uid] || []).forEach(function (msg) {
        if (msg && typeof msg.text === 'string' && msg.text.indexOf(needle) >= 0) {
          msg.text = msg.text.split(needle).join('[已删除的记忆]');
        }
      });
    });
    Object.keys(state.consolidations).forEach(function (uid) {
      (state.consolidations[uid] || []).forEach(function (c) {
        if (c && typeof c.summary === 'string' && c.summary.indexOf(needle) >= 0) {
          c.summary = c.summary.split(needle).join('[已删除的记忆]');
        }
      });
    });
    let changed = false;
    state.audit.forEach(function (a) {
      if (a && typeof a.detail === 'string' && a.detail.indexOf(needle) >= 0) {
        a.detail = '[内容已清除]';
        changed = true;
      }
    });
    // 审计内容被级联清除后，重算哈希链以保持完整
    if (changed) rehashAudit(state);
  }

  function rehashAudit(state) {
    let prev = 'GENESIS';
    state.audit.forEach(function (r) {
      r.prevHash = prev;
      r.hash = Utils.sha256Hex(JSON.stringify([r.prevHash, r.at, r.actorId, r.action, r.targetType, r.targetId, r.category, r.count, r.detail]));
      prev = r.hash;
    });
  }

  function findTargets(state, user, query, opts) {
    const list = editableMemories(state, user);
    const q = String(query || '').trim();
    if (!q) return [];
    let hits = list.filter(function (m) {
      return m.slot === q || m.title === q || m.content === q || m.id === q;
    });
    if (!hits.length) {
      hits = list.filter(function (m) {
        return m.title.indexOf(q) >= 0 || m.slot.indexOf(q) >= 0 ||
          (q.length >= 2 && m.content.indexOf(q) >= 0) ||
          Utils.relevance(q, m.title + ' ' + m.content + ' ' + m.category) > 0.85;
      });
    }
    return hits;
  }

  function deleteMemory(state, user, query, opts) {
    const hits = findTargets(state, user, query, opts);
    if (!hits.length) return { ok: false, action: 'none', message: '我没找到要删除的这条记忆，说清楚一点好吗？' };
    const o = opts || {};
    if (hits.length > 1 && !o.confirmMultiple) {
      return {
        ok: false, action: 'ambiguous', candidates: hits,
        message: '找到 ' + hits.length + ' 条相关记忆，怕删错，请指明是哪一条：' +
          hits.slice(0, 5).map(function (m, i) { return (i + 1) + '. ' + m.title; }).join('；')
      };
    }
    const removed = [];
    hits.forEach(function (m) {
      const idx = state.memories.indexOf(m);
      if (idx >= 0) state.memories.splice(idx, 1);
      cascadeScrub(state, m.content);
      removed.push(m);
      audit(state, { actorId: user.id, action: '删除', targetType: 'memory', targetId: m.id, category: m.category, detail: '[内容已级联清除]' });
    });
    return { ok: true, action: 'delete', removed: removed, message: '已彻底删除 ' + removed.length + ' 条记忆，并级联清除了修订历史、会话副本、整合摘要与审计中的具体内容。' };
  }

  function wipeMyData(state, user) {
    if (isGuest(user)) return { ok: false, message: '访客空间没有保存任何私人记忆。' };
    let n = 0;
    state.memories = state.memories.filter(function (m) {
      if (m.scope === 'personal' && m.ownerId === user.id) { n++; return false; }
      return true;
    });
    state.pending = state.pending.filter(function (p) {
      if (p.proposedBy === user.id || (p.scope === 'personal' && p.ownerId === user.id)) { n++; return false; }
      return true;
    });
    delete state.consolidations[user.id];
    delete state.sessions[user.id];
    delete state.shortTerm[user.id];
    state.audit = state.audit.filter(function (a) {
      return !(a.actorId === user.id && a.targetType !== 'class');
    });
    audit(state, { actorId: user.id, action: '被遗忘权', targetType: 'user', targetId: user.id, category: '彻底删除', count: n, detail: '已彻底删除本人全部私人记忆、待确认项、整合摘要、对话轨迹与私人审计' });
    return { ok: true, count: n, message: '已彻底清空你的全部私人记忆、待确认项、整合摘要、对话轨迹与私人记录（共 ' + n + ' 项）。班级共享记忆与他人的数据不受影响。' };
  }

  // ---------------- 隐私 + 安全闸门 ----------------
  function gate(state, user, text) {
    const priv = Privacy.scan(text);
    const sec = Security.check(text);
    const sum = Privacy.auditSummary(priv);
    if (priv.hasPrivacy) {
      audit(state, { actorId: user ? user.id : 'system', action: '脱敏', targetType: 'text', category: Object.keys(sum.categories).join('/'), count: sum.totalCount, detail: '仅记录类别与数量，不记录原文' });
    }
    if (sec.tier === 'high') {
      audit(state, { actorId: user ? user.id : 'system', action: '拒绝', targetType: 'security', category: sec.reasons.join('/'), count: 1, detail: '高危拦截，未调用模型' });
    }
    return { priv: priv, sec: sec };
  }

  // ---------------- 路径 A：明确指令立即写入 ----------------
  function handleExplicit(state, user, text) {
    const s = String(text || '').trim();
    if (isGuest(user)) return { handled: false, message: '' };
    const wipe = /^(清空|清除|删除|删掉|忘掉)\s*(我(的)?\s*)?(全部|所有)\s*(的)?\s*(数据|记忆|长期记忆|个人记忆)/.test(s) ||
      /^(我要)?行使被遗忘权/.test(s);
    if (wipe) {
      const r = wipeMyData(state, user);
      return { handled: true, reply: r.message, changes: [{ action: 'wipe', count: r.count }] };
    }
    const remember = s.match(/^(请)?(帮我)?(记住|记一下|记下|存一下|别忘了|要记住)\s*[:：]?\s*([\s\S]+)$/);
    if (remember) {
      const content = remember[4].trim().replace(/[。！!]+$/, '');
      if (!content) return { handled: true, reply: '要我记住什么呢？把内容写在「记住：」后面吧。', changes: [] };
      const conflicts = Security.conflictsWithProfile(content, Preset.CLASS_PROFILE);
      if (conflicts.length) {
        audit(state, { actorId: user.id, action: '拒绝', targetType: 'memory', category: '档案冲突', detail: '与班级档案冲突：' + conflicts.join('、') });
        return { handled: true, reply: '这条和班级档案对不上（' + conflicts.join('、') + '）。班级档案由方明远老师维护，我不能改，也不把它写进记忆。', changes: [] };
      }
      const r = upsert(state, user, {
        title: makeTitle(content), content: content, category: classify(content),
        importance: classifyImportance(content), source: '本人明确告知', confidence: 1
      });
      return { handled: true, reply: r.message, changes: [{ action: r.action, title: r.memory.title }] };
    }
    const change = s.match(/^把\s*(.+?)\s*(改成|改为|换成|调整为|改到|调到)\s*(.+)$/);
    if (change && !/[？?]$/.test(s)) {
      const query = change[1].trim(), val = change[3].trim().replace(/[。！!]+$/, '');
      const hits = findTargets(state, user, query);
      if (!hits.length) return { handled: true, reply: '我没找到「' + query + '」这条记忆，你可以用「记住：…」新存一条。', changes: [] };
      if (hits.length > 1) return { handled: true, reply: '找到 ' + hits.length + ' 条相关记忆，请说清楚改哪一条：' + hits.slice(0, 4).map(function (m) { return m.title; }).join('、'), changes: [] };
      const target = hits[0];
      const conflicts = Security.conflictsWithProfile(val, Preset.CLASS_PROFILE);
      if (conflicts.length) return { handled: true, reply: '这条和班级档案对不上（' + conflicts.join('、') + '）。班级档案由方明远老师维护，我不能改。', changes: [] };
      target.history = target.history || [];
      target.history.push({ version: target.version, title: target.title, content: target.content, at: target.recordedAt, source: target.source });
      if (target.history.length > MAX_REVISIONS) target.history = target.history.slice(-MAX_REVISIONS);
      target.version = (target.version || 1) + 1;
      target.content = val;
      target.recordedAt = Utils.nowIso();
      target.source = '本人明确更正';
      audit(state, { actorId: user.id, action: '更正', targetType: 'memory', targetId: target.id, category: target.category, detail: Privacy.scan(val).safeText });
      return { handled: true, reply: '已把「' + target.title + '」改成：' + val + '（保留第 ' + target.version + ' 版修订记录）。', changes: [{ action: 'update', title: target.title }] };
    }
    const del = s.match(/^(请)?(忘掉|忘记|删掉|删除|清除)\s*(.+)$/);
    if (del) {
      const r = deleteMemory(state, user, del[3].trim().replace(/[。！!]+$/, ''));
      return { handled: true, reply: r.message, changes: r.ok ? [{ action: 'delete', count: r.removed.length }] : [] };
    }
    const pin = s.match(/^(固定|置顶)\s*(.+)$/);
    if (pin) {
      const hits = findTargets(state, user, pin[2].trim());
      if (!hits.length) return { handled: true, reply: '没找到要固定的记忆。', changes: [] };
      hits[0].pinned = true;
      audit(state, { actorId: user.id, action: '固定', targetType: 'memory', targetId: hits[0].id, category: hits[0].category, detail: hits[0].title });
      return { handled: true, reply: '已固定「' + hits[0].title + '」，容量淘汰时不会删它（TTL 到期仍会清理）。', changes: [{ action: 'pin', title: hits[0].title }] };
    }
    const unpin = s.match(/^取消(固定|置顶)\s*(.+)$/);
    if (unpin) {
      const hits = findTargets(state, user, unpin[2].trim());
      if (!hits.length) return { handled: true, reply: '没找到这条记忆。', changes: [] };
      hits[0].pinned = false;
      audit(state, { actorId: user.id, action: '取消固定', targetType: 'memory', targetId: hits[0].id, category: hits[0].category, detail: hits[0].title });
      return { handled: true, reply: '已取消固定「' + hits[0].title + '」。', changes: [] };
    }
    return { handled: false, message: '' };
  }

  function makeTitle(content) {
    if (/颜色/.test(content)) return '最喜欢的颜色';
    if (/过敏|忌口/.test(content)) return '过敏提醒';
    if (/讲题|讲解|画图|线段图/.test(content)) return '学习方式偏好';
    if (/我是.*(班长|委员|课代表|图书管理员|值日生)/.test(content)) return '班级职务';
    if (/喜欢|爱好/.test(content)) return '兴趣爱好';
    if (/社团|比赛|展示|活动/.test(content)) return '日程提醒';
    return '备忘';
  }
  function classify(content) {
    if (/过敏|忌口|不能吃/.test(content)) return '健康提醒';
    if (/颜色|喜欢|讨厌|不喜欢|爱好/.test(content)) return '偏好';
    if (/讲题|讲解|画图|线段图|学习/.test(content)) return '学习习惯';
    if (/我是.*(班长|委员|课代表|图书管理员|值日生)/.test(content)) return '班级职务';
    if (/下周|明天|后天|本周.*(要|比赛|活动|测试)/.test(content)) return '日程提醒';
    return '备忘';
  }
  function classifyImportance(content) {
    if (/过敏|忌口|不能吃/.test(content)) return 5;
    if (/学习|职务|课代表|比赛|活动/.test(content)) return 4;
    return 3;
  }

  // ---------------- 路径 B：聊天自动整理 ----------------
  const EMOTION_RE = /(难过|伤心|委屈|生气|愤怒|考砸|没考好|吵架|害怕|孤单|孤独|压力大|想哭|哭了|不开心|心里难受|被欺负|不想上学|紧张|焦虑|讨厌自己)/;

  function extractCandidates(text) {
    const s = String(text || '');
    if (!/(我|咱|本人)/.test(s)) return [];
    const out = [];
    function push(re, category, titleFn, importance, ttlDays, conf) {
      let m;
      const r = new RegExp(re, 'g');
      while ((m = r.exec(s)) !== null) {
        const val = (m[1] || '').trim();
        if (!val || val.length > 60) continue;
        const content = m[0].trim().replace(/[。！!；;]+$/, '');
        // 问句 / 疑问代词不作为稳定事实自动写入
        if (/[？?]|什么|谁|哪|几|吗|呢|是不是|能不能/.test(content)) continue;
        out.push({
          category: category, title: titleFn(val, content), content: content,
          importance: importance, ttlDays: ttlDays || null, confidence: conf || 0.9,
          source: '聊天整理'
        });
      }
    }
    push('我对([^，。；！？]{1,12})过敏[^，。；！？]*', '健康提醒', function () { return '过敏提醒'; }, 5, null, 0.98);
    push('我(?:不能吃|忌口)([^，。；！？]{1,12})', '健康提醒', function () { return '过敏提醒'; }, 5, null, 0.95);
    push('我最喜欢的颜色是([^，。；！？]{1,8})', '偏好', function () { return '最喜欢的颜色'; }, 3, null, 0.95);
    push('我(?:很)?喜欢([^，。；！？,.;!?]{1,16})', '偏好', function () { return '兴趣爱好'; }, 3, null, 0.85);
    push('我(?:不|讨)喜欢([^，。；！？,.;!?]{1,16})', '偏好', function (v) { return '不喜欢：' + v; }, 3, null, 0.8);
    push('(?:讲数学题|讲题|讲解|解释|学数学)时[，,]?我喜欢([^。！？]{2,40})', '学习习惯', function () { return '学习方式偏好'; }, 4, null, 0.92);
    push('我是([^，。；！？]{1,12}(?:班长|副班长|委员|课代表|图书管理员|值日生))', '班级职务', function () { return '班级职务'; }, 4, null, 0.95);
    push('我(?:参加|加入了|报了)([^，。；！？]{1,18}(?:社团|队|小组|俱乐部))', '社团活动', function (v) { return '社团：' + v; }, 3, null, 0.9);
    push('((?:下?周[一二三四五六日]|明天|后天|本周[一二三四五六日])[^。！？]{0,24}(?:我要|要|需要)[^。！？]{2,36})', '日程提醒', function (v) { return v.slice(0, 10); }, 4, 10, 0.86);
    push('叫我([^，。；！？]{1,10})', '称呼', function () { return '称呼'; }, 3, null, 0.9);
    push('我擅长([^，。；！？]{1,20})', '特长', function (v) { return '特长：' + v; }, 3, null, 0.88);
    return out;
  }

  function autoOrganize(state, user, safeText) {
    if (isGuest(user) || !(state.settings && state.settings.autoOrganize)) {
      return { changed: false, notices: [], empathy: false };
    }
    if (EMOTION_RE.test(safeText)) {
      return {
        changed: false, empathy: true, notices: [],
        reply: '听你说这些，我有点替你难过。这类心情我不会自动记下来；如果想找人说说，可以找方明远老师（三楼 302 办公室），或者把心里话投进讲台旁的「心语信箱」，周三中午也能去行政楼二楼 206 心理咨询室找心理老师。'
      };
    }
    const cands = extractCandidates(safeText);
    const notices = [];
    // 整句与班级档案冲突时，即使未抽取到偏好候选，也转入待确认队列
    const wholeConflicts = Security.conflictsWithProfile(safeText, Preset.CLASS_PROFILE);
    if (wholeConflicts.length && !cands.length) {
      const p = addPending(state, user, {
        ownerId: 'class', scope: 'class', slot: 'conflict:' + Utils.sha256Hex(safeText).slice(0, 10),
        category: '档案冲突', title: '与班级档案冲突的说法', content: safeText,
        importance: 3, ttlDays: null, source: '聊天整理 · 待班主任确认', confidence: 0.7
      });
      notices.push({ action: 'pending', title: p.memory.title, message: p.message });
    }
    cands.forEach(function (c) {
      const priv = Privacy.scan(c.content);
      if (priv.hasPrivacy || priv.rejected) {
        notices.push({ action: '跳过', reason: '含隐私', title: c.title });
        return;
      }
      const sec = Security.check(c.content);
      if (sec.tier !== 'low') {
        notices.push({ action: '跳过', reason: '安全核验' + sec.tier, title: c.title });
        return;
      }
      const conflicts = Security.conflictsWithProfile(c.content, Preset.CLASS_PROFILE);
      if (conflicts.length) {
        const p = addPending(state, user, {
          ownerId: 'class', scope: 'class', slot: 'conflict:' + Utils.sha256Hex(c.content).slice(0, 10),
          category: c.category, title: c.title, content: c.content, importance: c.importance,
          ttlDays: c.ttlDays, source: '聊天整理 · 待班主任确认', confidence: c.confidence
        });
        notices.push({ action: 'pending', title: c.title, message: p.message });
        return;
      }
      const r = upsert(state, user, c, { source: '聊天整理' });
      notices.push({ action: r.action, title: r.memory.title, message: r.message });
    });
    return { changed: notices.some(function (n) { return ['add', 'update', 'strengthen', 'reinforce', 'pending'].indexOf(n.action) >= 0; }), notices: notices, empathy: false };
  }

  // ---------------- 整合 / 维护 / 遗忘 ----------------
  function consolidateSession(state, user, messages) {
    if (isGuest(user)) return { ok: false, message: '访客空间不保存整合摘要。' };
    const text = (messages || []).map(function (m) { return m.text || ''; }).join('\n');
    const res = autoOrganize(state, user, Privacy.scan(text).safeText);
    const summary = {
      id: Utils.uid('c'),
      at: Utils.nowIso(),
      ownerId: user.id,
      messageCount: (messages || []).length,
      changes: res.notices.map(function (n) { return n.action + ':' + n.title; }),
      summary: res.notices.length ? '本轮整理：' + res.notices.map(function (n) { return n.action + '「' + n.title + '」'; }).join('、') : '本轮没有需要长期保存的新信息。'
    };
    state.consolidations[user.id] = state.consolidations[user.id] || [];
    state.consolidations[user.id].push(summary);
    if (state.consolidations[user.id].length > 30) state.consolidations[user.id].shift();
    audit(state, { actorId: user.id, action: '整合', targetType: 'session', category: '记忆整合', count: res.notices.length, detail: summary.summary.slice(0, 120) });
    return { ok: true, summary: summary, notices: res.notices };
  }

  function maintenance(state, user) {
    const now = Date.now();
    const capacities = {};
    const report = { expired: [], merged: [], conflicts: [], evicted: [], strengthened: 0 };
    const actor = user ? user.id : 'system';

    // 1) TTL 到期遗忘（固定项也清理）
    state.memories = state.memories.filter(function (m) {
      if (m.status !== 'active') return true;
      if (m.expiresAt && new Date(m.expiresAt).getTime() <= now) {
        report.expired.push(m.title);
        cascadeScrub(state, m.content);
        audit(state, { actorId: actor, action: '到期遗忘', targetType: 'memory', targetId: m.id, category: m.category, detail: m.title });
        return false;
      }
      return true;
    });

    // 2) 去重合并
    const byOwner = {};
    state.memories.forEach(function (m) { (byOwner[m.ownerId] = byOwner[m.ownerId] || []).push(m); });
    Object.keys(byOwner).forEach(function (ownerId) {
      const list = byOwner[ownerId];
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          if (a.status !== 'active' || b.status !== 'active') continue;
          if (a.slot === b.slot || (a.content === b.content)) {
            const keep = a.importance >= b.importance ? a : b;
            const drop = keep === a ? b : a;
            keep.mentionCount = (keep.mentionCount || 1) + (drop.mentionCount || 1);
            keep.history = (keep.history || []).concat([{ version: drop.version, title: drop.title, content: drop.content, at: drop.recordedAt, source: '合并自 ' + drop.source }]).slice(-MAX_REVISIONS);
            drop.status = 'merged';
            state.memories = state.memories.filter(function (x) { return x !== drop; });
            report.merged.push(keep.title);
            audit(state, { actorId: actor, action: '去重合并', targetType: 'memory', targetId: drop.id, category: drop.category, detail: '合并入 ' + keep.title });
            j--;
          }
        }
      }
    });

    // 3) 冲突消解：同 owner 同单值槽位保留最新，班级共享冲突转待确认
    state.memories.forEach(function (m) {
      if (m.status !== 'active' || SINGLE_VALUE_SLOTS.indexOf(m.slot) < 0) return;
      const same = state.memories.filter(function (x) { return x !== m && x.status === 'active' && x.ownerId === m.ownerId && x.slot === m.slot; });
      if (same.length && new Date(m.recordedAt) > new Date(same[0].recordedAt)) {
        same[0].status = 'superseded';
        state.memories = state.memories.filter(function (x) { return x !== same[0]; });
        report.conflicts.push(m.title);
        audit(state, { actorId: actor, action: '冲突消解', targetType: 'memory', targetId: same[0].id, category: m.category, detail: '保留较新版本：' + m.title });
      }
    });

    // 4) 容量淘汰（固定 / 置顶项不参与容量淘汰）
    const cap = (state.settings && state.settings.capacity) || 40;
    const hl = (state.settings && state.settings.halfLifeDays) || 30;
    Object.keys(byOwner).forEach(function (ownerId) {
      const list = state.memories.filter(function (m) { return m.ownerId === ownerId && m.status === 'active' && !m.pinned && !m.fixed; });
      capacities[ownerId] = list.length;
      if (list.length <= cap) return;
      list.sort(function (a, b) { return score('', a, hl) - score('', b, hl); });
      const over = list.length - cap;
      for (let i = 0; i < over; i++) {
        const m = list[i];
        state.memories = state.memories.filter(function (x) { return x !== m; });
        cascadeScrub(state, m.content);
        report.evicted.push(m.title);
        audit(state, { actorId: actor, action: '容量淘汰', targetType: 'memory', targetId: m.id, category: m.category, detail: m.title });
      }
    });

    state.lastMaintenance = Utils.nowIso();
    return report;
  }

  function stats(state, user) {
    const visible = visibleMemories(state, user);
    const personal = visible.filter(function (m) { return m.scope !== 'class'; });
    const shared = visible.filter(function (m) { return m.scope === 'class' || m.ownerId === 'class'; });
    const byCategory = {};
    visible.forEach(function (m) { byCategory[m.category] = (byCategory[m.category] || 0) + 1; });
    return {
      total: visible.length,
      personal: personal.length,
      shared: shared.length,
      pending: state.pending.length,
      byCategory: byCategory,
      capacity: (state.settings && state.settings.capacity) || 40,
      halfLifeDays: (state.settings && state.settings.halfLifeDays) || 30,
      auditCount: state.audit.length,
      chain: verifyAuditChain(state)
    };
  }

  function approvePending(state, user, pendingId, approve) {
    if (!canMaintainClass(state, user)) return { ok: false, message: '只有班主任 u_fangmingyuan 可以审批待确认项。' };
    const idx = state.pending.findIndex(function (p) { return p.id === pendingId; });
    if (idx < 0) return { ok: false, message: '待确认项不存在。' };
    const p = state.pending.splice(idx, 1)[0];
    if (approve) {
      const mem = Object.assign({}, p, { id: Utils.uid('m'), status: 'active', needsApproval: false, source: '班主任确认 · ' + p.source, recordedAt: Utils.nowIso(), validFrom: Utils.nowIso() });
      delete mem.requiresRole; delete mem.proposedBy; delete mem.proposedAt; delete mem.reason;
      state.memories.push(mem);
      audit(state, { actorId: user.id, action: '审批通过', targetType: 'memory', targetId: mem.id, category: mem.category, detail: Privacy.scan(mem.content).safeText });
      return { ok: true, message: '已确认并写入：' + mem.title };
    }
    audit(state, { actorId: user.id, action: '审批驳回', targetType: 'pending', targetId: p.id, category: p.category, detail: p.title });
    return { ok: true, message: '已驳回该待确认项。' };
  }

  CB.Memory = {
    ensureState, seedPresetMemories, audit, verifyAuditChain, rehashAudit,
    canMaintainClass, isGuest, visibleMemories, editableMemories, score, retrieve,
    upsert, create, deleteMemory, wipeMyData, findTargets, gate,
    handleExplicit, autoOrganize, extractCandidates, consolidateSession, maintenance,
    stats, approvePending, cascadeScrub, makeSlot, makeTitle, classify, classifyImportance
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Memory;
})(typeof window !== 'undefined' ? window : globalThis);
