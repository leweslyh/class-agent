(function () {
  'use strict';
  const S = window.Store, M = window.Memory, P = window.Preset, U = window.Utils, UI = window.UI,
    Privacy = window.Privacy;
  const $ = function (id) { return document.getElementById(id); };
  const App = function () { return window.App; };

  let activeMemoryTab = 'personal';
  let activeProfileTab = 'base';

  function st() { return App().st(); }
  function actor() { return App().actor(); }
  function policy() { return App().policy(); }
  function isTeacher() { return App().isTeacher(); }
  function audit(a, b, c, d, e) { return App().audit(a, b, c, d, e); }

  /* ================= memories ================= */
  function renderMemories() {
    const s = st(), p = policy(), a = actor();
    const stats = M.stats(s, a, p, U.todayISO());
    stats.chainValid = S.verifyAuditChain();
    $('memory-stats').innerHTML = UI.renderMemoryStats(stats);
    document.querySelectorAll('#memory-tabs .tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === activeMemoryTab);
    });
    const listEl = $('memory-list'), pendEl = $('pending-list'), note = $('memory-scope-note');
    if (activeMemoryTab === 'pending') {
      listEl.classList.add('hidden'); pendEl.classList.remove('hidden');
      note.textContent = '待确认项不参与正常回答，需班主任或本人确认后才会生效。';
      const pend = s.pending.filter(function (x) {
        if (x.requiresRole === 'teacher') return isTeacher();
        return x.ownerId === a.id;
      });
      pendEl.innerHTML = pend.length ? pend.map(function (x) { return UI.renderPendingCard(x, a); }).join('')
        : '<div class="empty">待确认队列是空的。</div>';
      return;
    }
    pendEl.classList.add('hidden'); listEl.classList.remove('hidden');
    if (activeMemoryTab === 'class') {
      note.textContent = isTeacher() ? '班级共享记忆：可信班主任可以编辑和删除。' : '班级共享记忆为只读，只有可信班主任可以修改。';
      const items = s.memories.filter(function (m) { return m.scope === 'class'; });
      listEl.innerHTML = items.length ? items.map(function (m) { return UI.renderMemoryCard(m, { readOnly: !isTeacher() }); }).join('')
        : '<div class="empty">还没有班级共享记忆。</div>';
    } else {
      note.textContent = '我的私人记忆只属于当前账号，其他同学和老师都看不到。';
      const items = s.memories.filter(function (m) { return m.scope === 'personal' && m.ownerId === a.id; });
      listEl.innerHTML = items.length ? items.map(function (m) { return UI.renderMemoryCard(m, { readOnly: false }); }).join('')
        : '<div class="empty">还没有私人记忆。可以在对话里说「记住：我喜欢蓝色」，或点上方「新增记忆」。</div>';
    }
  }

  function findMemory(id) {
    return st().memories.find(function (m) { return m.id === id; });
  }

  function openMemoryEditor(mem) {
    const isNew = !mem;
    const m = mem || { content: '', category: '偏好', importance: 3, pinned: false, ttlDays: null };
    const cats = ['偏好', '健康提醒', '学习习惯', '班级职务', '日程提醒', '班级通知', '个人备注'];
    if (cats.indexOf(m.category) < 0) cats.push(m.category);
    UI.openModal(isNew ? '新增记忆' : '编辑记忆',
      '<label class="field"><span>内容</span><textarea id="me-content" rows="3">' + UI.esc(m.content) + '</textarea></label>' +
      '<label class="field"><span>分类</span><select id="me-cat">' + cats.map(function (c) {
        return '<option ' + (c === m.category ? 'selected' : '') + '>' + UI.esc(c) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="field"><span>重要度（1—5）</span><input id="me-imp" type="number" min="1" max="5" value="' + UI.esc(String(m.importance || 3)) + '"></label>' +
      '<label class="switch-row"><span>固定项（不参与容量淘汰，但 TTL 到期仍清理）</span><input id="me-pin" type="checkbox" ' + (m.pinned ? 'checked' : '') + '></label>' +
      '<label class="field"><span>TTL 天数（留空表示长期有效）</span><input id="me-ttl" type="number" min="1" max="365" value="' + (m.ttlDays || '') + '"></label>' +
      '<p class="hint">写入前会做隐私脱敏与安全核验；修改会保留历史修订。</p>',
      '<button class="btn ghost" id="modal-cancel">取消</button><button class="btn primary" id="me-save">保存</button>');
    $('me-save').addEventListener('click', function () {
      const content = $('me-content').value.trim();
      const category = $('me-cat').value;
      const importance = U.clamp(Number($('me-imp').value) || 3, 1, 5);
      const pinned = $('me-pin').checked;
      const ttlRaw = $('me-ttl').value.trim();
      const ttlDays = ttlRaw ? U.clamp(Number(ttlRaw) || 10, 1, 365) : null;
      if (!content) { UI.toast('内容不能为空'); return; }
      const scan = Privacy.scanWrite(content, { redactRosterNames: false, redactStudentNos: false });
      if (scan.action === 'reject') { UI.toast('这条内容全是隐私信息，不能保存到记忆'); return; }
      const safe = scan.text;
      if (isNew) {
        const r = M.writeExplicit(st(), '记住：' + safe, actor(), policy(), st().profile, U.todayISO(), audit);
        const created = r.changes && r.changes[0];
        if (!created) { UI.toast(r.reply || '未写入'); return; }
        const rec = findMemory(created.id);
        if (rec) {
          rec.category = category; rec.importance = importance; rec.pinned = pinned;
          rec.ttlDays = ttlDays;
          rec.expiresAt = ttlDays ? U.isoAddDays(rec.validFrom || U.todayISO(), ttlDays) : null;
        }
        S.persist();
        UI.toast('已记好');
      } else {
        if (mem.scope === 'class' && !isTeacher()) { UI.toast('班级共享记忆只有班主任可以修改'); return; }
        M.pushRevision(mem, mem.content, '手动编辑');
        mem.content = safe; mem.title = safe.slice(0, 18);
        mem.category = category; mem.importance = importance; mem.pinned = pinned;
        mem.ttlDays = ttlDays;
        mem.expiresAt = ttlDays ? U.isoAddDays(mem.validFrom || U.todayISO(), ttlDays) : null;
        mem.version = (mem.version || 1) + 1;
        mem.recordedAt = new Date().toISOString();
        audit(actor().id, 'explicit_update', '手动编辑', { redacted: scan.report.count, version: mem.version }, 'id=' + mem.id);
        S.persist();
        UI.toast('已保存修改');
      }
      UI.closeModal();
      renderMemories(); renderProfile(); renderPrivacy(); renderSettings();
    });
  }

  function openMemoryHistory(id) {
    const mem = findMemory(id);
    if (!mem) return;
    const revs = (mem.revisions || []).slice().reverse();
    UI.openModal('修订历史 · ' + (mem.title || '记忆'),
      '<p class="hint">当前版本 v' + UI.esc(String(mem.version || 1)) + '：' + UI.esc(mem.content) + '</p>' +
      (revs.length ? '<div class="plan-list">' + revs.map(function (r) {
        return '<div class="plan-item"><b>v' + UI.esc(String(r.version)) + '</b> · ' + UI.esc(UI.fmtTime(r.ts)) +
          ' · ' + UI.esc(r.reason || '') + '<div class="muted">' + UI.esc(r.content) + '</div></div>';
      }).join('') + '</div>' : '<div class="empty">这条记忆还没有历史版本。</div>'));
  }

  function confirmModal(title, msg, onOk, okLabel) {
    UI.openModal(title, '<p>' + UI.esc(msg) + '</p>',
      '<button class="btn ghost" id="modal-cancel">取消</button><button class="btn danger" id="modal-ok">' + UI.esc(okLabel || '确定') + '</button>');
    $('modal-ok').addEventListener('click', function () { UI.closeModal(); onOk(); });
  }

  function onMemoryAction(action, id) {
    const mem = findMemory(id);
    if (!mem) return;
    if (mem.scope === 'class' && !isTeacher()) { UI.toast('班级共享记忆只有班主任可以修改'); return; }
    if (mem.scope === 'personal' && mem.ownerId !== actor().id) return;
    if (action === 'edit') { openMemoryEditor(mem); return; }
    if (action === 'history') { openMemoryHistory(id); return; }
    if (action === 'pin') {
      mem.pinned = !mem.pinned;
      mem.recordedAt = new Date().toISOString();
      audit(actor().id, 'explicit_update', '固定项调整', { version: mem.version || 1 }, 'pinned=' + mem.pinned);
      S.persist(); renderMemories(); renderPrivacy();
      UI.toast(mem.pinned ? '已设为固定项（不参与容量淘汰）' : '已取消固定');
      return;
    }
    if (action === 'delete') {
      confirmModal('删除记忆', '删除「' + (mem.title || mem.content).slice(0, 30) + '」及其全部修订与副本？', function () {
        M.deleteCascade(st(), id);
        audit(actor().id, 'explicit_delete', '手动删除', { redacted: 0 }, 'id=' + id);
        S.persist(); renderMemories(); renderPrivacy();
        UI.toast('已删除');
      }, '删除');
    }
  }

  function onPendingAction(action, id) {
    const p = st().pending.find(function (x) { return x.id === id; });
    if (!p) return;
    const a = actor();
    const can = (p.requiresRole === 'teacher' && isTeacher()) || (p.requiresRole === 'self' && p.ownerId === a.id);
    if (!can) { UI.toast(p.requiresRole === 'teacher' ? '这条需要班主任确认' : '这条需要本人确认'); return; }
    if (action === 'approve') {
      M.upsertMemory(st(), a, {
        content: p.content, category: p.category, title: p.title,
        importance: 3, source: '待确认通过'
      }, U.todayISO(), { reason: '待确认通过', ownerId: p.ownerId });
      st().pending = st().pending.filter(function (x) { return x.id !== id; });
      audit(a.id, 'approve_pending', '待确认通过', { redacted: 0 }, 'id=' + id);
      UI.toast('已确认收录');
    } else {
      st().pending = st().pending.filter(function (x) { return x.id !== id; });
      audit(a.id, 'approve_pending', '待确认驳回', { redacted: 0 }, 'id=' + id);
      UI.toast('已驳回');
    }
    S.persist(); renderMemories(); renderPrivacy();
  }

  /* ================= profile ================= */
  function renderProfile() {
    document.querySelectorAll('#profile-tabs .tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-ptab') === activeProfileTab);
    });
    $('profile-content').innerHTML = UI.renderProfileTab(activeProfileTab, st().profile, isTeacher());
  }

  /* ================= privacy ================= */
  function renderPrivacy() {
    $('privacy-categories').innerHTML = UI.renderPrivacyCategories();
    const ok = S.verifyAuditChain();
    const pill = $('audit-chain-pill');
    pill.textContent = ok ? '哈希链校验通过 · ' + st().audit.length + ' 条' : '哈希链校验失败，可能被篡改';
    pill.className = 'pill ' + (ok ? 'ok' : 'bad');
    $('audit-list').innerHTML = UI.renderAudit(st().audit);
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ================= settings ================= */
  function renderSettings() {
    const p = policy();
    $('set-auto').checked = !!p.autoConsolidate;
    $('set-half').value = p.halfLifeDays;
    $('set-cap').value = p.capacityPerUser;
    $('set-voice').value = p.voiceChannel || 'race';
    $('set-sense-key').value = p.sensevoiceApiKey || '';
    $('set-online').checked = !!p.onlineEnabled;
    $('set-ds-key').value = p.deepseekApiKey || '';
    $('set-model').value = p.defaultModel || '';
    $('set-fallback').value = (p.fallbackModels || []).join(',');
    $('set-apibase').value = p.apiBase || '';
    $('set-strictbase').value = p.strictApiBase || '';
    $('set-strict').checked = !!p.strictTools;
    $('set-tools').checked = p.toolCallsEnabled !== false;
    $('set-rounds').value = p.maxToolRounds || 4;
  }

  function saveVoiceSettings() {
    const p = st().policy;
    p.voiceChannel = $('set-voice').value;
    p.sensevoiceApiKey = $('set-sense-key').value.trim();
    S.persist();
  }

  function savePolicy() {
    const p = st().policy;
    p.autoConsolidate = $('set-auto').checked;
    p.halfLifeDays = U.clamp(Number($('set-half').value) || 30, 30, 180);
    p.capacityPerUser = U.clamp(Number($('set-cap').value) || 40, 20, 80);
    saveVoiceSettings();
    S.persist();
    UI.toast('记忆策略与语音设置已保存');
  }

  function saveOnline() {
    const p = st().policy;
    p.onlineEnabled = $('set-online').checked;
    p.deepseekApiKey = $('set-ds-key').value.trim();
    p.defaultModel = $('set-model').value.trim() || 'deepseek-chat';
    p.fallbackModels = $('set-fallback').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    p.apiBase = $('set-apibase').value.trim() || 'https://api.deepseek.com/v1/chat/completions';
    p.strictApiBase = $('set-strictbase').value.trim() || 'https://api.deepseek.com/beta/chat/completions';
    p.strictTools = $('set-strict').checked;
    p.toolCallsEnabled = $('set-tools').checked;
    p.maxToolRounds = U.clamp(Number($('set-rounds').value) || 4, 1, 8);
    S.persist();
    App().renderOnlinePill();
    UI.toast('在线设置已保存');
  }

  /* ================= events ================= */
  function bind() {
    document.querySelectorAll('#memory-tabs .tab').forEach(function (b) {
      b.addEventListener('click', function () { activeMemoryTab = b.getAttribute('data-tab'); renderMemories(); });
    });
    $('memory-list').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-mem-action]');
      if (btn) onMemoryAction(btn.getAttribute('data-mem-action'), btn.getAttribute('data-id'));
    });
    $('pending-list').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-pending-action]');
      if (btn) onPendingAction(btn.getAttribute('data-pending-action'), btn.getAttribute('data-id'));
    });
    $('btn-add-memory').addEventListener('click', function () {
      if (App().isGuest()) { UI.toast('访客不保存长期记忆，请先登录'); return; }
      openMemoryEditor(null);
    });
    $('btn-consolidate').addEventListener('click', function () {
      if (App().isGuest()) { UI.toast('访客不保存长期记忆，请先登录'); return; }
      const r = M.consolidateSession(st(), actor(), policy(), st().profile, U.todayISO(), audit);
      S.persist(); renderMemories(); renderPrivacy(); App().renderDynamicSide();
      UI.toast(r.count ? '会话整合出 ' + r.count + ' 条记忆' : '本轮没有可长期保留的信息');
    });
    $('btn-maintenance').addEventListener('click', function () {
      if (App().isGuest()) { UI.toast('访客仅使用内存会话，不触发长期记忆维护'); return; }
      const rep = M.maintenance(st(), actor(), policy(), U.todayISO());
      audit(actor().id, 'maintenance', '手动维护', { ttl: rep.ttlRemoved, dedup: rep.dedupMerged, evicted: rep.evicted }, '维护顺序执行');
      S.persist(); renderMemories(); renderPrivacy();
      UI.toast(rep.details.length ? rep.details.join('；') : '没有需要遗忘或淘汰的记忆');
    });
    $('profile-tabs').addEventListener('click', function (ev) {
      const b = ev.target.closest('[data-ptab]');
      if (!b) return;
      activeProfileTab = b.getAttribute('data-ptab');
      renderProfile();
    });
    $('btn-privacy-demo').addEventListener('click', function () {
      const raw = $('privacy-demo-input').value || '';
      const r = Privacy.redact(raw, { redactRosterNames: false, redactStudentNos: false });
      $('privacy-demo-out').textContent = r.count
        ? '检出 ' + r.count + ' 处（' + r.categories.join('、') + '），可安全保存的文本：' + r.redacted
        : '没有检出隐私内容，可以原样保存（仍会先经安全检测）。';
    });
    $('btn-verify-audit').addEventListener('click', function () {
      const ok = S.verifyAuditChain();
      audit(actor().id, 'verify_audit', '校验审计链', {}, ok ? '通过' : '失败');
      S.persist(); renderPrivacy();
      UI.toast(ok ? '哈希链完整，未被篡改' : '哈希链校验失败，数据可能被改动');
    });
    $('btn-export-audit').addEventListener('click', function () {
      downloadText('audit-log.json', JSON.stringify(st().audit, null, 2));
    });
    $('btn-wipe').addEventListener('click', function () {
      if (App().isGuest()) { UI.toast('访客没有本地数据'); return; }
      confirmModal('被遗忘权', '将彻底删除你的全部私人记忆、待确认项、整合摘要、修订历史和个人轨迹，且不可恢复；班级共享记忆不受影响。确定继续？', function () {
        const r = M.writeExplicit(st(), '清空我的全部记忆', actor(), policy(), st().profile, U.todayISO(), audit);
        S.persist(); App().rerender();
        UI.toast(r.reply || '已彻底删除');
      }, '彻底删除');
    });
    $('btn-save-policy').addEventListener('click', savePolicy);
    $('btn-save-online').addEventListener('click', saveOnline);
    $('btn-export').addEventListener('click', function () {
      downloadText('class-steward-export.json', S.exportData());
      UI.toast('已导出（不含凭据、对话历史与其他同学私人记忆）');
    });
    $('input-import').addEventListener('change', function (ev) {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () {
        const r = S.importData(String(reader.result || ''));
        if (!r.ok) UI.toast(r.msg);
        else { S.persist(); App().rerender(); UI.toast('已导入数据'); }
      };
      reader.readAsText(f);
      ev.target.value = '';
    });
    $('btn-reset').addEventListener('click', function () {
      if (!isTeacher()) { UI.toast('仅可信班主任账号可重置演示数据'); return; }
      confirmModal('重置演示数据', '将清空全部记忆、待确认、对话与审计（保留账号与策略），恢复为内置预设状态。确定？', function () {
        const r = S.resetDemoData();
        if (!r.ok) { UI.toast(r.msg); return; }
        App().logout();
        UI.toast('已重置为预设演示数据');
      }, '重置');
    });
    $('btn-changepwd').addEventListener('click', async function () {
      const oldp = $('set-oldpwd').value, newp = $('set-newpwd').value;
      const r = await S.changePassword(oldp, newp);
      UI.toast(r.msg || (r.ok ? '密码已修改' : '修改失败'));
      if (r.ok) { $('set-oldpwd').value = ''; $('set-newpwd').value = ''; App().renderPrivacy(); }
    });
  }

  window.Views = {
    renderMemories: renderMemories, renderProfile: renderProfile, renderPrivacy: renderPrivacy,
    renderSettings: renderSettings, bind: bind, renderOnlinePill: function () {}
  };
})();
