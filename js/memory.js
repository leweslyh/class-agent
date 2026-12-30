/* 长期记忆核心：作用域隔离、CRUD、修订、检索打分 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, Store = CS.Store, Priv = CS.Privacy;
  const SINGLE_SLOTS = ['favorite_color', 'explain_style', 'role', 'nickname', 'favorite_food', 'favorite_subject', 'birthday', 'seat', 'commute'];
  const CATEGORIES = ['偏好', '健康提醒', '学习习惯', '班级职务', '日程提醒', '班级通知', '称呼', '特长', '其他'];
  const CAT_IMP = { '偏好': 3, '健康提醒': 5, '学习习惯': 4, '班级职务': 4, '日程提醒': 4, '班级通知': 4, '称呼': 2, '特长': 3, '其他': 3 };

  function state() { return Store.state; }
  function active() { return state().memories.filter(function (m) { return m.status === 'active'; }); }
  function isTeacher(u) { return Store.isHeadTeacher(u); }
  function auditScope(m) { return m.scope === 'class' ? { visibility: 'class', ownerId: 'class' } : { visibility: 'private', ownerId: m.ownerId }; }
  function multiSlot(slot) { return slot.indexOf(':') > 0 || SINGLE_SLOTS.indexOf(slot) === -1; }
  function cleanField(val, fallback) {
    const s = String(val == null ? '' : val).trim();
    if (!s) return fallback || '';
    const scan = Priv.sanitizeForMemory(s);
    return scan.safeText || fallback || '';
  }

  const Memory = CS.Memory = {
    SINGLE_SLOTS: SINGLE_SLOTS,
    CATEGORIES: CATEGORIES,

    canView: function (user, m) {
      if (!user || !m) return false;
      return m.scope === 'class' || m.ownerId === user.id;
    },
    canEdit: function (user, m) {
      if (!user || !m) return false;
      return m.scope === 'class' ? isTeacher(user) : m.ownerId === user.id;
    },

    listVisible: function (user, filters) {
      const f = filters || {}; const now = Date.now();
      return active().filter(function (m) {
        if (!Memory.canView(user, m)) return false;
        if (m.expiresAt && m.expiresAt <= now) return false;
        if (f.scope === 'personal' && m.scope !== 'personal') return false;
        if (f.scope === 'class' && m.scope !== 'class') return false;
        if (f.category && f.category !== 'all' && m.category !== f.category) return false;
        if (f.search) {
          const q = U.norm(f.search);
          const hay = U.norm([m.content, m.title, m.slot, m.category, m.source].join(' '));
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      }).sort(function (a, b) {
        if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
    },

    getStats: function (user) {
      const now = Date.now();
      const vis = active().filter(function (m) { return Memory.canView(user, m) && !(m.expiresAt && m.expiresAt <= now); });
      return {
        total: vis.length,
        personal: vis.filter(function (m) { return m.scope === 'personal' && m.ownerId === user.id; }).length,
        class: vis.filter(function (m) { return m.scope === 'class'; }).length,
        pinned: vis.filter(function (m) { return m.pinned; }).length,
        pending: Memory.visiblePending(user).length,
        expiring: vis.filter(function (m) { return m.expiresAt && m.expiresAt - now <= 3 * U.DAY; }).length,
        capacity: state().settings.capacity
      };
    },

    visiblePending: function (user) {
      if (!user) return [];
      return state().pending.filter(function (p) {
        if (p.ownerId === user.id) return true;
        return isTeacher(user) && p.requiresRole === 'teacher';
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    },

    addMemory: async function (user, data, opts) {
      const o = opts || {};
      if (!user) return { ok: false, action: 'rejected', reason: 'login', receipt: '请先登录。' };
      if (Store.isGuest(user)) return { ok: false, action: 'rejected', reason: 'guest', receipt: '访客空间只用于体验，不保存长期记忆；登录后我才能记住你的偏好。' };
      const st = state();
      const raw = String(data.content == null ? '' : data.content).trim();
      if (!raw) return { ok: false, action: 'rejected', reason: 'empty', receipt: '内容是空的，没有写入。' };
      const red = Priv.redact(raw);
      const scan = Priv.sanitizeForMemory(raw);
      if (red.purePrivacy || !scan.safeText) {
        return { ok: false, action: 'rejected', reason: 'privacy', privacy: red, receipt: '这段内容只有隐私信息，已拒绝写入；原文没有保存。' };
      }
      let content = scan.findings.length ? scan.safeText : raw;
      const scopeWanted = data.scope === 'class' ? 'class' : 'personal';
      if (scopeWanted === 'class' && !isTeacher(user)) {
        return { ok: false, action: 'rejected', reason: 'permission', receipt: '班级共享记忆只有班主任（u_fangmingyuan）可以维护。' };
      }
      const scope = scopeWanted;
      const ownerId = scope === 'class' ? 'class' : user.id;
      const category = CATEGORIES.indexOf(data.category) >= 0 ? data.category : '其他';
      const title = cleanField(data.title, category) || category;
      let slot = cleanField(data.slot, '').replace(/\s+/g, '_');
      if (!slot) slot = 'note:' + U.truncate(title.replace(/\s+/g, '_'), 12);
      const now = Date.now();
      const ttlNum = (data.ttlDays == null || data.ttlDays === '') ? null : Number(data.ttlDays);
      const ttlDays = (ttlNum != null && isFinite(ttlNum) && ttlNum > 0) ? ttlNum : null;
      const importance = Math.max(1, Math.min(5, Number(data.importance) || CAT_IMP[category] || 3));
      const source = cleanField(data.source, '') || (o.mode === 'explicit' ? '本人明确指令' : o.mode === 'manual' ? '手动添加' : o.mode === 'pending' ? '待确认项确认' : o.mode === 'import' ? '数据导入' : '聊天自动整理');
      const pool = active().filter(function (m) { return m.ownerId === ownerId && m.scope === scope; });

      const dup = pool.find(function (m) { return U.norm(m.content) === U.norm(content) || (m.slot === slot && U.norm(m.content).indexOf(U.norm(content)) !== -1); });
      if (dup) {
        dup.mentionCount = (dup.mentionCount || 1) + 1;
        const before = dup.importance;
        if (dup.mentionCount % 3 === 0 && dup.importance < 5) dup.importance = Math.min(5, dup.importance + 1);
        dup.updatedAt = now; dup.lastAccessedAt = now;
        if (!o.silentAudit) {
          const ao = auditScope(dup);
          Store.addAudit(user.id, 'strengthen', 'memory', '重复提及，强化【' + dup.category + '】记忆（第 ' + dup.mentionCount + ' 次）' + (dup.importance > before ? '，重要度升至 ' + dup.importance : ''), { visibility: ao.visibility, ownerId: ao.ownerId, targetId: dup.id });
        }
        return { ok: true, action: 'strengthened', memory: dup, receipt: '这条我已经记住了，已为它加强印象（第 ' + dup.mentionCount + ' 次提及）。' };
      }
      if (!multiSlot(slot)) {
        const old = pool.find(function (m) { return m.slot === slot; });
        if (old) {
          return Memory.updateMemoryById(user, old.id, { content: content, title: title, category: category, importance: importance, ttlDays: ttlDays, source: source }, { silentAudit: o.silentAudit });
        }
      }
      const mem = {
        id: U.uid('m'), ownerId: ownerId, scope: scope, slot: slot, category: category, title: title,
        content: content, importance: importance, ttlDays: ttlDays, pinned: !!data.pinned, fixed: !!data.pinned,
        source: source, status: 'active', version: 1, revisions: [],
        createdAt: now, updatedAt: now, recordedAt: now, validFrom: now, lastAccessedAt: now,
        expiresAt: ttlDays ? now + ttlDays * U.DAY : null, mentionCount: 1,
        confidence: data.confidence == null ? 1 : data.confidence, seed: false
      };
      st.memories.push(mem);
      if (!o.silentAudit) {
        const ao = auditScope(mem);
        Store.addAudit(user.id, 'add', 'memory', '写入【' + category + '】记忆（' + (scope === 'class' ? '班级共享' : '本人私人') + '，槽位 ' + slot + '）', { visibility: ao.visibility, ownerId: ao.ownerId, targetId: mem.id });
      }
      return { ok: true, action: 'added', memory: mem, receipt: '已写入【' + category + '】记忆：' + U.truncate(mem.content, 36) + (mem.expiresAt ? '（' + mem.ttlDays + ' 天后到期自动遗忘）' : '') };
    },

    updateMemoryById: async function (user, id, patch, opts) {
      const o = opts || {};
      const mem = state().memories.find(function (m) { return m.id === id && m.status === 'active'; });
      if (!mem) return { ok: false, action: 'rejected', reason: 'not_found', receipt: '没有找到这条记忆。' };
      if (!Memory.canEdit(user, mem)) return { ok: false, action: 'rejected', reason: 'permission', receipt: mem.scope === 'class' ? '班级共享记忆只有班主任可以修改。' : '别人的私人记忆不能查看或修改。' };
      const now = Date.now();
      const p = patch || {};
      let content = p.content == null ? mem.content : String(p.content).trim();
      if (!content) return { ok: false, action: 'rejected', reason: 'empty', receipt: '新内容是空的，没有修改。' };
      if (p.content != null) {
        const red = Priv.redact(content); const scan = Priv.sanitizeForMemory(content);
        if (red.purePrivacy || !scan.safeText) return { ok: false, action: 'rejected', reason: 'privacy', receipt: '新内容只有隐私信息，已拒绝保存；原文没有落盘。' };
        if (scan.findings.length) content = scan.safeText;
      }
      let title = p.title == null ? mem.title : cleanField(p.title, mem.title);
      let slot = p.slot == null ? mem.slot : (cleanField(p.slot, mem.slot).replace(/\s+/g, '_'));
      mem.revisions.push({ version: mem.version, content: mem.content, title: mem.title, slot: mem.slot, category: mem.category, importance: mem.importance, ttlDays: mem.ttlDays, source: mem.source, changedAt: now, changedBy: user.displayName });
      if (mem.revisions.length > 10) mem.revisions = mem.revisions.slice(-10);
      mem.version = (mem.version || 1) + 1;
      mem.content = content; mem.title = title; mem.slot = slot;
      if (p.category && CATEGORIES.indexOf(p.category) >= 0) mem.category = p.category;
      if (p.importance != null) mem.importance = Math.max(1, Math.min(5, Number(p.importance) || mem.importance));
      if (p.ttlDays !== undefined) {
        const t = (p.ttlDays === null || p.ttlDays === '' || isNaN(Number(p.ttlDays))) ? null : Number(p.ttlDays);
        mem.ttlDays = t; mem.expiresAt = t ? now + t * U.DAY : null;
      }
      if (p.pinned !== undefined) { mem.pinned = !!p.pinned; mem.fixed = !!p.pinned; }
      if (p.source) mem.source = cleanField(p.source, mem.source);
      mem.updatedAt = now; mem.lastAccessedAt = now; mem.recordedAt = mem.recordedAt || now;
      if (!o.silentAudit) {
        const ao = auditScope(mem);
        Store.addAudit(user.id, 'update', 'memory', '修订【' + mem.category + '】记忆至第 ' + mem.version + ' 版（槽位 ' + mem.slot + '，修订历史保留最近 10 条）', { visibility: ao.visibility, ownerId: ao.ownerId, targetId: mem.id });
      }
      return { ok: true, action: 'updated', memory: mem, receipt: '已更新为第 ' + mem.version + ' 版：' + U.truncate(mem.content, 36) + '（旧版本已存入修订记录）' };
    },

    setPinned: async function (user, id, pinned) {
      return Memory.updateMemoryById(user, id, { pinned: !!pinned }, {});
    },

    _purgeCopies: function (mem) {
      const st = state(); let summaries = 0;
      Object.keys(st.traces || {}).forEach(function (uid) {
        const tr = st.traces[uid]; if (!tr) return;
        ['retrieved', 'retrievedBefore'].forEach(function (key) {
          if (Array.isArray(tr[key])) tr[key] = tr[key].filter(function (r) { return r.id !== mem.id; });
        });
      });
      st.pending = st.pending.filter(function (p) { return p.sourceMemoryId !== mem.id; });
      st.summaries = st.summaries.filter(function (s) {
        if (Array.isArray(s.memoryIds) && s.memoryIds.indexOf(mem.id) >= 0) { summaries++; return false; }
        return true;
      });
      return { summaries: summaries };
    },

    deleteMemory: async function (user, id) {
      const st = state();
      const idx = st.memories.findIndex(function (m) { return m.id === id; });
      if (idx < 0) return { ok: false, action: 'rejected', reason: 'not_found', receipt: '没有找到这条记忆，可能已经被遗忘了。' };
      const mem = st.memories[idx];
      if (!Memory.canEdit(user, mem)) return { ok: false, action: 'rejected', reason: 'permission', receipt: mem.scope === 'class' ? '班级共享记忆只有班主任可以删除。' : '别人的私人记忆不能查看或删除。' };
      const copy = Memory._purgeCopies(mem);
      const revCount = (mem.revisions || []).length;
      st.memories.splice(idx, 1);
      const auditPurged = Store.purgeAudit(function (e) { return e.targetId === id; });
      const ao = auditScope(mem);
      Store.addAudit(user.id, 'delete', 'memory', '删除并彻底清除一条【' + mem.category + '】' + (mem.scope === 'class' ? '班级共享' : '私人') + '记忆（含 ' + revCount + ' 条修订、' + copy.summaries + ' 条整合摘要、' + auditPurged + ' 条相关审计）', { visibility: ao.visibility, ownerId: ao.ownerId });
      return { ok: true, action: 'deleted', memory: mem, purged: { revisions: revCount, summaries: copy.summaries, audit: auditPurged }, receipt: '已删除并彻底遗忘：' + U.truncate(mem.title, 16) + '（修订历史、摘要与审计中的具体内容已一并清除）' };
    },

    /* ---------- 检索：先按空间过滤，再按 相关度 × 时间衰减 × (0.8 + 重要度×0.4) 打分 ---------- */
    tokenize: function (text) {
      const STOP = /(请问|请帮我|帮我|告诉我|一下|你知道|你还记得|还记得|记得|关于|什么|哪些|哪个|是谁|怎么|怎样|多少|几条|几号|时候|我们|咱们|我的|你的|他的|她的|请问|请|我|你|他|她|它|的|了|吗|呢|吧|啊|呀|是|有|在|对|和|与|及|跟|还|也|就|很|最|能|可以|会|要|想|都|一个|这个|那个|一条|说说|查一下|查查|查询|看看)/g;
      const cleaned = String(text == null ? '' : text).toLowerCase()
        .replace(/[，。！？、；：,.!?;:"'“”‘’（）()\[\]【】《》<>~—\-\s]+/g, ' ')
        .replace(STOP, ' ').trim();
      const tokens = [];
      cleaned.split(/\s+/).filter(Boolean).forEach(function (seg) {
        if (/^[a-z0-9]+$/.test(seg)) { if (seg.length >= 2) tokens.push(seg); return; }
        const chars = seg.match(/[\u4e00-\u9fa5]|[a-z0-9]+/g) || [];
        if (chars.length === 1) { tokens.push(chars[0]); return; }
        for (let i = 0; i < chars.length - 1; i++) tokens.push(chars[i] + chars[i + 1]);
        if (chars.length <= 8) tokens.push(seg);
      });
      return U.unique(tokens);
    },
    scoreMemory: function (m, tokens, cleaned, now, halfLife) {
      if (!tokens.length) return 0;
      const hay = U.norm([m.content, m.title, m.slot, m.category].join(' '));
      let hit = 0;
      tokens.forEach(function (t) { if (hay.indexOf(U.norm(t)) !== -1) hit++; });
      let rel = hit / tokens.length;
      if (cleaned && cleaned.length >= 2 && hay.indexOf(cleaned) !== -1) rel = Math.min(1, rel + 0.25);
      if (rel < 0.34) return 0;
      const base = m.validFrom || m.createdAt || now;
      const ageDays = Math.max(0, (now - base) / U.DAY);
      const half = Math.max(1, Number(halfLife) || state().settings.halfLifeDays || 30);
      const decay = Math.max(0.05, Math.pow(0.5, ageDays / half));
      const impFactor = 0.8 + (Number(m.importance) || 3) * 0.4;
      return Math.round(rel * decay * impFactor * 1000) / 1000;
    },
    retrieve: async function (user, query, opts) {
      const o = opts || {};
      if (!user || !query) return [];
      const now = Date.now();
      const tokens = Memory.tokenize(query);
      if (!tokens.length) return [];
      const cleaned = U.norm(String(query).replace(/[，。！？、；：,.!?;:"'“”‘’（）()\[\]【】《》<>~\s]+/g, ''));
      const half = state().settings.halfLifeDays;
      const topK = o.topK || 6;
      return active().filter(function (m) {
        if (!Memory.canView(user, m)) return false;
        if (m.status !== 'active') return false;
        if (m.expiresAt && m.expiresAt <= now) return false;
        return true;
      }).map(function (m) {
        return { memory: m, score: Memory.scoreMemory(m, tokens, cleaned, now, half) };
      }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; }).slice(0, topK);
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Memory;
})(typeof window !== 'undefined' ? window : globalThis);
