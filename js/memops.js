/* 记忆运营：待确认队列、维护遗忘（TTL→去重→冲突→容量）、彻底遗忘、整合、导出导入 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, Store = CS.Store, Priv = CS.Privacy, M = CS.Memory;

  function st() { return Store.state; }
  function isT(u) { return Store.isHeadTeacher(u); }
  function active() { return st().memories.filter(function (m) { return m.status === 'active'; }); }
  function ao(m) { return m.scope === 'class' ? { visibility: 'class', ownerId: 'class' } : { visibility: 'private', ownerId: m.ownerId }; }

  Object.assign(M, {
    addPending: function (user, cand) {
      const list = st().pending;
      const norm = U.norm(cand.content);
      if (list.some(function (p) { return p.ownerId === user.id && U.norm(p.content) === norm; })) return null;
      const item = {
        id: U.uid('p'), ownerId: user.id, ownerName: user.displayName,
        slot: cand.slot || 'note', category: cand.category || '其他', title: cand.title || '待确认信息',
        content: cand.content, importance: cand.importance || 3, ttlDays: cand.ttlDays || null,
        scope: cand.requiresRole === 'teacher' ? 'class' : 'personal',
        confidence: cand.confidence == null ? 0.7 : cand.confidence,
        reason: cand.reason || '由聊天自动提取，需确认后才参与回答',
        requiresRole: cand.requiresRole || 'user', status: 'pending', createdAt: Date.now()
      };
      list.push(item);
      Store.addAudit(user.id, 'pending_add', 'memory', '新增 1 条待确认候选【' + item.category + '】，确认前不参与回答', { visibility: item.requiresRole === 'teacher' ? 'class' : 'private', ownerId: item.requiresRole === 'teacher' ? 'class' : user.id });
      return item;
    },

    approvePending: async function (user, id, approve) {
      const idx = st().pending.findIndex(function (p) { return p.id === id; });
      if (idx < 0) return { ok: false, error: '这条待确认项已经处理过了。' };
      const p = st().pending[idx];
      const allowed = p.requiresRole === 'teacher' ? isT(user) : p.ownerId === user.id;
      if (!allowed) return { ok: false, error: p.requiresRole === 'teacher' ? '这条候选与班级档案冲突，只有班主任可以确认。' : '只能确认自己的待确认项。' };
      st().pending.splice(idx, 1);
      const vis = p.requiresRole === 'teacher' ? 'class' : 'private';
      const own = p.requiresRole === 'teacher' ? 'class' : p.ownerId;
      if (!approve) {
        Store.addAudit(user.id, 'pending_reject', 'memory', '驳回 1 条【' + p.category + '】待确认候选，不写入长期记忆', { visibility: vis, ownerId: own });
        return { ok: true, action: 'rejected', receipt: '已驳回，这条信息不会进入记忆。' };
      }
      const res = await M.addMemory(user, {
        content: p.content, title: p.title, category: p.category, slot: p.slot, importance: p.importance,
        ttlDays: p.ttlDays, scope: p.requiresRole === 'teacher' ? 'class' : 'personal', source: '待确认项确认'
      }, { mode: 'pending' });
      Store.addAudit(user.id, 'pending_approve', 'memory', '确认 1 条【' + p.category + '】待确认候选并写入' + (p.requiresRole === 'teacher' ? '班级共享记忆' : '本人记忆'), { visibility: vis, ownerId: own });
      return Object.assign({}, res, { receipt: '已确认：' + (res.receipt || '') });
    },

    /* ---------- 维护与遗忘 ---------- */
    runMaintenance: async function (user) {
      const now = Date.now(); const s = st();
      const teacher = isT(user);
      const result = { expired: 0, expiredPersonal: 0, expiredClass: 0, merged: 0, conflicts: 0, evicted: 0, remaining: 0, at: now };
      const expiredIds = active().filter(function (m) {
        if (!m.expiresAt || m.expiresAt > now) return false;
        if (m.ownerId === user.id) return true;
        return m.scope === 'class';
      }).map(function (m) { return m.id; });
      expiredIds.forEach(function (id) {
        const i = s.memories.findIndex(function (m) { return m.id === id; });
        if (i < 0) return;
        const m = s.memories[i];
        M._purgeCopies(m);
        if (m.scope === 'class') result.expiredClass++; else result.expiredPersonal++;
        s.memories.splice(i, 1);
      });
      result.expired = result.expiredPersonal + result.expiredClass;

      function dedupe(ownerId) {
        const groups = {};
        active().filter(function (m) { return m.ownerId === ownerId && m.scope === (ownerId === 'class' ? 'class' : 'personal'); })
          .forEach(function (m) { const k = m.slot + '||' + U.norm(m.content); (groups[k] = groups[k] || []).push(m); });
        Object.values(groups).forEach(function (g) {
          if (g.length < 2) return;
          g.sort(function (a, b) { return (Number(!!b.pinned) - Number(!!a.pinned)) || (b.importance - a.importance) || ((b.updatedAt || 0) - (a.updatedAt || 0)); });
          const keep = g[0];
          g.slice(1).forEach(function (m) {
            keep.mentionCount = (keep.mentionCount || 1) + (m.mentionCount || 1);
            keep.pinned = keep.pinned || m.pinned; keep.fixed = keep.fixed || m.fixed;
            keep.expiresAt = keep.expiresAt == null ? m.expiresAt : (m.expiresAt == null ? keep.expiresAt : Math.max(keep.expiresAt, m.expiresAt));
            keep.createdAt = Math.min(keep.createdAt, m.createdAt);
            const seen = {};
            keep.revisions.concat(m.revisions || []).forEach(function (r) { seen[(r.version || 0) + '|' + r.content] = r; });
            keep.revisions = Object.values(seen).sort(function (a, b) { return (a.version || 0) - (b.version || 0); }).slice(-10);
            const i = s.memories.indexOf(m); if (i >= 0) s.memories.splice(i, 1);
            result.merged++;
          });
        });
      }
      function resolveConflicts(ownerId) {
        const singles = M.SINGLE_SLOTS;
        const groups = {};
        active().filter(function (m) { return m.ownerId === ownerId && m.scope === 'personal'; })
          .forEach(function (m) { if (singles.indexOf(m.slot) >= 0) (groups[m.slot] = groups[m.slot] || []).push(m); });
        Object.values(groups).forEach(function (g) {
          if (g.length < 2) return;
          g.sort(function (a, b) { return ((b.updatedAt || 0) - (a.updatedAt || 0)) || (b.importance - a.importance); });
          g.slice(1).forEach(function (m) { const i = s.memories.indexOf(m); if (i >= 0) { s.memories.splice(i, 1); result.conflicts++; } });
        });
      }
      dedupe(user.id); resolveConflicts(user.id);
      if (teacher) { dedupe('class'); }

      // 容量淘汰：仅本人私人记忆；固定项不参与；按重要度升序、最久未访问优先
      const cap = Math.max(5, Number(s.settings.capacity) || 40);
      let mine = active().filter(function (m) { return m.ownerId === user.id && m.scope === 'personal'; });
      if (mine.length > cap) {
        const victims = mine.filter(function (m) { return !m.pinned && !m.fixed; }).sort(function (a, b) {
          return (a.importance - b.importance) || ((a.lastAccessedAt || a.updatedAt || 0) - (b.lastAccessedAt || b.updatedAt || 0));
        });
        while (mine.length > cap && victims.length) {
          const v = victims.shift(); const i = s.memories.indexOf(v);
          if (i >= 0) { M._purgeCopies(v); s.memories.splice(i, 1); result.evicted++; mine = active().filter(function (m) { return m.ownerId === user.id && m.scope === 'personal'; }); }
        }
      }
      if (result.expiredClass > 0) {
        Store.addAudit('system', 'expire', 'memory', '到期自动遗忘 ' + result.expiredClass + ' 条班级共享记忆（TTL 到期）', { visibility: 'class', ownerId: 'class' });
      }
      Store.addAudit(user.id, 'maintenance', 'memory', '维护完成：到期遗忘 ' + result.expiredPersonal + ' 条私人/' + result.expiredClass + ' 条班级，去重合并 ' + result.merged + ' 条，冲突消解 ' + result.conflicts + ' 条，容量淘汰 ' + result.evicted + ' 条（顺序：TTL 到期 → 去重 → 冲突 → 容量）', { visibility: 'private', ownerId: user.id });
      result.remaining = active().filter(function (m) { return M.canView(user, m); }).length;
      return result;
    },

    /* ---------- 彻底遗忘（不影响班级共享与他人） ---------- */
    wipeUserData: function (user) {
      if (!user) return { ok: false, error: '未登录' };
      if (!isT(user) && user.id === CS.PRESET.GUEST_ID) return { ok: true, memories: 0, pending: 0, summaries: 0, audit: 0, traces: 0, receipt: '访客空间没有保存长期数据，无需清理。' };
      const s = st();
      const mine = s.memories.filter(function (m) { return m.scope === 'personal' && m.ownerId === user.id; });
      const ids = new Set(mine.map(function (m) { return m.id; }));
      s.memories = s.memories.filter(function (m) { return !(m.scope === 'personal' && m.ownerId === user.id); });
      const pendingBefore = s.pending.length;
      s.pending = s.pending.filter(function (p) { return p.ownerId !== user.id && !ids.has(p.sourceMemoryId); });
      const sumBefore = s.summaries.length;
      s.summaries = s.summaries.filter(function (sm) { return sm.ownerId !== user.id; });
      const traceBefore = s.traces[user.id] ? 1 : 0;
      delete s.traces[user.id]; delete s.chats[user.id];
      const auditBefore = s.audit.length;
      Store.purgeAudit(function (e) { return e.ownerId === user.id || ids.has(e.targetId); });
      const auditPurged = auditBefore - s.audit.length;
      Store.addAudit('system', 'wipe', 'system', '有使用者执行了彻底遗忘：其私人记忆、待确认项、整合摘要、会话轨迹与相关私人审计均已清除（不影响班级共享记忆）', { visibility: 'system' });
      return {
        ok: true, memories: mine.length, pending: pendingBefore - s.pending.length, summaries: sumBefore - s.summaries.length,
        audit: auditPurged, traces: traceBefore,
        receipt: '彻底遗忘完成：清除私人记忆 ' + mine.length + ' 条、待确认项 ' + (pendingBefore - s.pending.length) + ' 条、整合摘要 ' + (sumBefore - s.summaries.length) + ' 条、私人审计 ' + auditPurged + ' 条，并重置了会话轨迹；班级共享记忆与其他同学空间不受影响。'
      };
    },

    consolidateSession: async function (user) {
      const s = st();
      const msgs = (s.chats[user.id] || []).filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant'); });
      if (!msgs.length) return { ok: false, error: '当前会话还没有可整合的消息。' };
      await M.runMaintenance(user).catch(function () {});
      const mine = active().filter(function (m) { return m.ownerId === user.id && m.scope === 'personal'; });
      const userMsgs = msgs.filter(function (m) { return m.role === 'user'; }).slice(-6);
      const topics = userMsgs.map(function (m) { return U.truncate(Priv.redact(String(m.content || '')).safeText.replace(/\s+/g, ' '), 26); }).filter(Boolean);
      const byCat = {};
      mine.forEach(function (m) { byCat[m.category] = (byCat[m.category] || 0) + 1; });
      const catText = Object.keys(byCat).map(function (k) { return k + ' ' + byCat[k] + ' 条'; }).join('、') || '暂无';
      const text = '【本会话摘要】共 ' + msgs.length + ' 条消息' + (topics.length ? '；近期话题：' + topics.join('；') : '') + '。\n当前本人长期记忆 ' + mine.length + ' 条（' + catText + '），已在整合前完成一次去重与维护。';
      const existing = s.summaries.filter(function (x) { return x.ownerId === user.id && x.scope === 'personal'; });
      const summary = {
        id: U.uid('s'), ownerId: user.id, scope: 'personal', title: '会话摘要 · ' + U.fmtShort(Date.now()),
        text: text, memoryIds: mine.map(function (m) { return m.id; }), messageCount: msgs.length,
        createdAt: Date.now(), version: existing.length + 1
      };
      s.summaries.push(summary);
      const all = s.summaries.filter(function (x) { return x.ownerId === user.id && x.scope === 'personal'; });
      if (all.length > 5) { all.sort(function (a, b) { return b.createdAt - a.createdAt; }); const drop = all.slice(5).map(function (x) { return x.id; }); s.summaries = s.summaries.filter(function (x) { return drop.indexOf(x.id) < 0; }); }
      Store.addAudit(user.id, 'consolidate', 'memory', '整合当前会话：生成 1 条摘要（覆盖 ' + mine.length + ' 条本人记忆，保留最近 5 条摘要）', { visibility: 'private', ownerId: user.id });
      return { ok: true, summary: summary, receipt: '已将当前会话整合为摘要，并保留最近 5 条摘要。' };
    },

    exportData: function (user) {
      const s = st();
      const clone = U.clone;
      const mems = active().filter(function (m) { return M.canView(user, m); }).map(function (m) {
        const x = clone(m); delete x.ownerId; return x;
      });
      const data = {
        app: 'class-steward', version: 1, exportedAt: new Date().toISOString(), exportedBy: { id: user.id, displayName: user.displayName },
        profile: clone(s.profile), memories: mems,
        summaries: s.summaries.filter(function (x) { return x.ownerId === user.id; }).map(clone),
        chats: (s.chats[user.id] || []).map(function (m) { const c = clone(m); delete c.images; return c; }),
        settings: { halfLifeDays: s.settings.halfLifeDays, capacity: s.settings.capacity, autoOrganize: s.settings.autoOrganize, model: s.settings.model, strictTools: s.settings.strictTools }
      };
      return JSON.stringify(data, null, 2);
    },

    importData: async function (user, jsonText) {
      let data;
      try { data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText; } catch (e) { return { ok: false, error: 'JSON 解析失败，请检查文件格式。' }; }
      if (!data || data.app !== 'class-steward' || !Array.isArray(data.memories)) return { ok: false, error: '这不是有效的青衿导出文件（缺少 app/version/memories）。' };
      const teacher = isT(user);
      let added = 0, skipped = 0, profileApplied = false, profileRejected = false;
      const profileCheck = Priv.redact(JSON.stringify(data.profile || {}));
      const profileValid = data.profile && typeof data.profile === 'object' && Array.isArray(data.profile.students) && data.profile.basic && data.profile.timetable;
      if (profileValid) {
        if (teacher) {
          if (profileCheck.hasPrivacy) { profileRejected = true; } else { st().profile = U.clone(data.profile); profileApplied = true; }
        }
      }
      const items = data.memories.slice(0, 300);
      for (let i = 0; i < items.length; i++) {
        const m = items[i] || {};
        const wantScope = m.scope === 'class' ? 'class' : 'personal';
        if (wantScope === 'class' && !teacher) { skipped++; continue; }
        if (!m.content || typeof m.content !== 'string') { skipped++; continue; }
        const scan = Priv.sanitizeForMemory(m.content);
        if (Priv.redact(m.content).purePrivacy || !scan.safeText) { skipped++; continue; }
        const res = await M.addMemory(user, {
          content: m.content, title: m.title, category: m.category, slot: m.slot, importance: m.importance,
          ttlDays: m.ttlDays, pinned: !!m.pinned, scope: wantScope, source: '数据导入', confidence: m.confidence
        }, { mode: 'import', silentAudit: true });
        if (res.ok) added++; else skipped++;
      }
      const classTouched = teacher && (profileApplied || items.some(function (x) { return x && x.scope === 'class'; }));
      Store.addAudit(user.id, 'import', 'data', '导入本地备份：新增/更新 ' + added + ' 条记忆，跳过 ' + skipped + ' 条（隐私或越权）' + (profileApplied ? '，应用了班级档案' : profileRejected ? '，档案因含隐私被拒绝' : ''), { visibility: classTouched ? 'class' : 'private', ownerId: classTouched ? 'class' : user.id });
      return { ok: true, added: added, skipped: skipped, profileApplied: profileApplied, profileRejected: profileRejected, receipt: '导入完成：写入 ' + added + ' 条，跳过 ' + skipped + ' 条；凭据、密钥、审计与用户账号不会从备份导入。' };
    }
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = M;
})(typeof window !== 'undefined' ? window : globalThis);
