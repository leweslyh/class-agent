/* 记忆中心视图 */
(function (global) {
  'use strict';
  const CS = global.CS, U = CS.Util, Store = CS.Store, M = CS.Memory, App = CS.App;
  const $ = App.$, $$ = App.$$;
  const V = App.V = App.V || { memScope: 'all', memCat: 'all', memSearch: '', classTab: 'basic' };
  function h(v) { return U.escapeHtml(v == null ? '' : String(v)); }

  App.openAudit = function () {
    $('#audit-drawer').classList.remove('hidden');
    App.renderAuditList($('#audit-list'), 100);
    $('#verify-audit-btn-2').onclick = function () { const r = Store.verifyAuditChain(); $('#audit-integrity').textContent = r.ok ? '哈希链完整 ✓（' + r.count + ' 条）' : '哈希链校验失败 ×'; };
  };
  App.renderAuditList = function (el, limit) {
    if (!el) return;
    const rows = Store.visibleAudit(App.user).slice(-limit).reverse();
    el.innerHTML = rows.length ? rows.map(function (a) {
      return '<div class="audit-item"><div class="audit-top"><span class="pill pill-neutral">' + h(a.action) + '</span><span class="muted small">' + U.fmtShort(a.ts) + '</span><code class="audit-hash" title="哈希链">' + h(String(a.hash || '').slice(0, 10)) + '…</code></div><div class="audit-summary">' + h(a.summary) + '</div></div>';
    }).join('') : '<div class="empty-state">暂无操作记录。</div>';
  };

  App.renderMemory = function () {
    const user = App.user; if (!user) return;
    const stats = M.getStats(user);
    const cards = [
      ['可见记忆', stats.total, '含私人 ' + stats.personal + ' · 班级 ' + stats.class],
      ['已固定', stats.pinned, '固定项不参与容量淘汰'],
      ['待确认', stats.pending, '确认前不参与回答'],
      ['3 天内到期', stats.expiring, '容量上限 ' + stats.capacity + ' 条/人']
    ];
    $('#memory-stats').innerHTML = cards.map(function (c) { return '<div class="stat-card"><div class="stat-top"><span>' + c[0] + '</span></div><div class="stat-num">' + c[1] + '</div><div class="stat-sub">' + c[2] + '</div></div>'; }).join('');
    $('#path-policy-pill').textContent = '自动整理：' + (Store.state.settings.autoOrganize ? '开' : '关');
    const allVis = M.listVisible(user, { scope: (V.memScope === 'all' || V.memScope === 'pending') ? null : V.memScope });
    const cats = U.unique(allVis.map(function (m) { return m.category; }));
    if (V.memCat !== 'all' && cats.indexOf(V.memCat) < 0) V.memCat = 'all';
    $('#memory-category-filter').innerHTML = '<option value="all">全部类别</option>' + cats.map(function (c) { return '<option value="' + h(c) + '"' + (V.memCat === c ? ' selected' : '') + '>' + h(c) + '</option>'; }).join('');
    const list = $('#memory-list');
    if (V.memScope === 'pending') {
      const pends = M.visiblePending(user);
      list.innerHTML = pends.length ? pends.map(function (p) {
        return '<div class="memory-card pending-card" data-id="' + p.id + '"><div class="memory-main"><div class="memory-top"><span class="tag class">待确认</span><span class="tag">' + h(p.category) + '</span><span class="muted small">' + U.fmtShort(p.createdAt) + '</span></div><div class="memory-content">' + h(p.content) + '</div><div class="memory-meta"><span>原因：' + h(p.reason || '') + '</span><span>需' + (p.requiresRole === 'teacher' ? '班主任' : '本人') + '确认</span></div></div><div class="memory-actions"><button class="btn btn-small btn-primary" data-pending-ok="' + p.id + '">确认写入</button><button class="btn btn-small btn-text" data-pending-no="' + p.id + '">驳回</button></div></div>';
      }).join('') : '<div class="empty-state">当前没有待确认项。</div>';
    } else {
      const mems = M.listVisible(user, { scope: V.memScope === 'all' ? null : V.memScope, category: V.memCat, search: V.memSearch });
      list.innerHTML = mems.length ? mems.map(function (m) {
        const locked = m.scope === 'class' && !Store.isHeadTeacher(user);
        return '<div class="memory-card" data-id="' + m.id + '"><div class="memory-main"><div class="memory-top"><span class="tag ' + m.scope + '">' + (m.scope === 'class' ? '班级共享' : '私人') + '</span><span class="tag">' + h(m.category) + '</span>' + (m.pinned ? '<span class="tag pin">置顶</span>' : '') + (m.expiresAt ? '<span class="tag ttl">' + U.fmtDate(m.expiresAt) + ' 到期</span>' : '') + '<span class="muted small">重要度 ' + m.importance + ' · v' + (m.version || 1) + '</span></div><div class="memory-title">' + h(m.title || '（无标题）') + '</div><div class="memory-content">' + h(m.content) + '</div><div class="memory-meta"><span>来源：' + h(m.source || '未知') + '</span><span>更新：' + U.fmtShort(m.updatedAt || m.createdAt) + '</span><span>修订 ' + (m.revisions ? m.revisions.length : 0) + ' 条</span></div></div><div class="memory-actions">' + (locked ? '<span class="muted small">仅班主任可改</span>' : '<button class="btn btn-small btn-text" data-pin="' + m.id + '">' + (m.pinned ? '取消固定' : '固定') + '</button><button class="btn btn-small btn-soft" data-edit="' + m.id + '">编辑</button><button class="btn btn-small btn-danger-soft" data-del="' + m.id + '">删除</button>') + '</div></div>';
      }).join('') : '<div class="empty-state">没有符合条件的记忆。试试切换范围，或在对话里说「记住：……」。</div>';
    }
    const sums = Store.state.summaries.filter(function (s) { return s.ownerId === user.id && s.scope === 'personal'; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    $('#summary-list').innerHTML = sums.length ? sums.map(function (s) { return '<div class="summary-item"><div class="summary-title">' + h(s.title) + '</div><div class="summary-text">' + h(s.text) + '</div></div>'; }).join('') : '<div class="empty-state">还没有摘要，点击「整合当前会话」生成。</div>';
    $('#maintenance-info').innerHTML = '<div class="kv-grid"><div><small>策略</small><b>TTL → 去重 → 冲突 → 容量</b></div><div><small>半衰期</small><b>' + Store.state.settings.halfLifeDays + ' 天</b></div><div><small>容量上限</small><b>' + Store.state.settings.capacity + ' 条</b></div><div><small>上次维护</small><b>' + (Store.state.lastMaintenance ? U.fmtShort(Store.state.lastMaintenance) : '尚未运行') + '</b></div></div>';
  };

  App.bindMemory = function () {
    $$('#memory-scope-filter button').forEach(function (b) {
      b.addEventListener('click', function () { V.memScope = b.getAttribute('data-scope'); $$('#memory-scope-filter button').forEach(function (x) { x.classList.toggle('active', x === b); }); App.renderMemory(); });
    });
    $('#memory-category-filter').addEventListener('change', function (e) { V.memCat = e.target.value; App.renderMemory(); });
    $('#memory-search').addEventListener('input', function (e) { V.memSearch = e.target.value; App.renderMemory(); });
    $('#memory-list').addEventListener('click', async function (e) {
      const user = App.user;
      const ok = e.target.closest('[data-pending-ok]'), no = e.target.closest('[data-pending-no]');
      if (ok || no) { const id = (ok || no).getAttribute(ok ? 'data-pending-ok' : 'data-pending-no'); const r = await M.approvePending(user, id, !!ok); App.toast(r.receipt || r.error, r.ok ? 'ok' : 'err'); Store.save(); App.renderMemory(); return; }
      const pin = e.target.closest('[data-pin]');
      if (pin) { const id = pin.getAttribute('data-pin'), m = Store.state.memories.find(function (x) { return x.id === id; }); if (m) { await M.setPinned(user, id, !m.pinned); Store.save(); App.renderMemory(); } return; }
      const ed = e.target.closest('[data-edit]');
      if (ed) {
        const id = ed.getAttribute('data-edit'), m = Store.state.memories.find(function (x) { return x.id === id; }); if (!m) return;
        App.openModal('编辑记忆', '<label class="field"><span>内容（修改后仍过隐私与冲突闸门）</span><textarea id="edit-mem-content" rows="4">' + h(m.content) + '</textarea></label><p class="muted small">当前版本 v' + (m.version || 1) + '，修订历史会保留。</p>', '<button class="btn btn-primary btn-small" id="edit-mem-save">保存修改</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
        $('#edit-mem-save').onclick = async function () { const r = await M.updateMemoryById(user, id, { content: $('#edit-mem-content').value }); App.toast(r.receipt || r.error, r.ok ? 'ok' : 'err'); Store.save(); App.closeModal(); App.renderMemory(); };
        return;
      }
      const del = e.target.closest('[data-del]');
      if (del) {
        const id = del.getAttribute('data-del');
        App.openModal('彻底删除并遗忘', '<p>删除后会同时清除该记忆的修订历史、相关摘要与审计中的具体内容，且不可恢复。确认吗？</p>', '<button class="btn btn-danger-soft btn-small" id="del-mem-yes">确认彻底删除</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
        $('#del-mem-yes').onclick = async function () { const r = await M.deleteMemory(user, id); App.toast(r.receipt || r.error, r.ok ? 'ok' : 'err'); Store.save(); App.closeModal(); App.renderMemory(); };
      }
    });
    $('#add-memory-btn').addEventListener('click', function () {
      App.openModal('新增记忆', '<label class="field"><span>内容</span><textarea id="new-mem-content" rows="3" placeholder="例如：我每周三放学后要参加合唱团训练"></textarea></label><div class="field-row"><label class="field"><span>类别</span><input id="new-mem-cat" value="其他" maxlength="10"></label><label class="field"><span>重要度（1—5）</span><select id="new-mem-imp"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option></select></label></div>' + (Store.isHeadTeacher(App.user) ? '<label class="field"><span>归属范围</span><select id="new-mem-scope"><option value="personal">我的私人记忆</option><option value="class">班级共享记忆</option></select></label>' : ''), '<button class="btn btn-primary btn-small" id="new-mem-save">写入记忆</button><button class="btn btn-text btn-small" data-modal-close>取消</button>');
      $('#new-mem-save').onclick = async function () {
        const content = $('#new-mem-content').value.trim(); if (!content) { App.toast('请填写记忆内容。', 'err'); return; }
        const res = await M.addMemory(App.user, { content: content, title: content.slice(0, 18), category: $('#new-mem-cat').value.trim() || '其他', importance: Number($('#new-mem-imp').value), scope: ($('#new-mem-scope') && $('#new-mem-scope').value) || 'personal', source: '手动新增' }, { mode: 'manual' });
        App.toast(res.receipt || res.error, res.ok ? 'ok' : 'err'); Store.save(); App.closeModal(); App.renderMemory();
      };
    });
    $('#consolidate-btn').addEventListener('click', async function () { const r = await M.consolidateSession(App.user); App.toast(r.receipt || r.error, r.ok ? 'ok' : 'err'); Store.save(); App.renderMemory(); });
    $('#maintenance-btn').addEventListener('click', async function () {
      const r = await M.runMaintenance(App.user); Store.state.lastMaintenance = Date.now();
      Store.addAudit(App.user.id, 'maintenance', 'memory', '手动维护完成：到期遗忘私人 ' + r.expiredPersonal + ' / 班级 ' + r.expiredClass + '，合并 ' + r.merged + '，冲突 ' + r.conflicts + '，容量淘汰 ' + r.evicted, { visibility: 'private', ownerId: App.user.id });
      Store.save(); App.toast('维护完成：合并 ' + r.merged + '，容量淘汰 ' + r.evicted + '。', 'ok'); App.renderMemory();
    });
    $('#open-audit-btn').addEventListener('click', App.openAudit);
    $('#open-audit-btn-2').addEventListener('click', App.openAudit);
  };
})(typeof window !== 'undefined' ? window : globalThis);
