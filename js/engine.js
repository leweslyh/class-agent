(function (root, factory) {
  const deps = typeof require === 'function'
    ? { Preset: require('./preset.js'), Utils: require('./utils.js'), Privacy: require('./privacy.js'),
        Security: require('./security.js'), ClassInfo: require('./classinfo.js'), Memory: require('./memory.js') }
    : { Preset: root.Preset, Utils: root.Utils, Privacy: root.Privacy,
        Security: root.Security, ClassInfo: root.ClassInfo, Memory: root.Memory };
  const api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const Preset = deps.Preset, Utils = deps.Utils, Privacy = deps.Privacy,
    Security = deps.Security, ClassInfo = deps.ClassInfo, Memory = deps.Memory;

  function dynamicShell() {
    return {
      privacy: { label: '未检出', categories: [], count: 0 },
      security: { level: 'low', label: '放行', reasons: [] },
      path: '普通问答',
      retrieved: [],
      shortTerm: [],
      online: false,
      receipts: []
    };
  }

  function personalQuestionAnswer(state, actor, text, policy, nowISO, dyn) {
    const q = String(text || '').trim();
    const visible = state.memories.filter(function (m) { return Memory.Permission.canReadMemory(actor, m); });
    const personal = visible.filter(function (m) { return m.scope === 'personal' && m.ownerId === actor.id; });

    if (/(有几条|多少条|列出来|有哪些记忆|全部记忆|我的记忆清单)/.test(q)) {
      const list = Memory.retrieve(state, actor, '', policy, nowISO, 100);
      dyn.path = '记忆查询（全量清单）';
      dyn.retrieved = list.map(function (m) { return { id: m.id, title: m.title, score: 1 }; });
      if (!list.length) return '我目前没有关于你的长期记忆哦。你可以说「记住：我喜欢蓝色」，我就会记下来。';
      return '我现在一共记得 ' + list.length + ' 条：' +
        list.map(function (m, i) { return (i + 1) + '. ' + m.content; }).join(' ') +
        ' 依据：长期记忆清单（仅展示你有权限查看的内容）。';
    }
    if (/你记得我什么|记得我哪些|关于我|我的偏好|我的记忆/.test(q)) {
      dyn.path = '记忆查询（个人档案）';
      dyn.retrieved = personal.map(function (m) { return { id: m.id, title: m.title, score: 1 }; });
      if (!personal.length) return '我还没有记下你的个人偏好哦。你可以直接说「记住：……」，或者跟我随便聊聊，我会自动整理。';
      return '我记得你这些：' + personal.map(function (m) { return m.content; }).join('；') +
        '。依据：你本人告知或允许自动整理的长期记忆。';
    }
    if (/过敏|忌口|不能吃/.test(q)) {
      const hits = personal.filter(function (m) { return m.category === '健康提醒' || /过敏|忌口/.test(m.content); });
      dyn.path = '记忆查询（健康提醒）';
      dyn.retrieved = hits.map(function (m) { return { id: m.id, title: m.title, score: 1 }; });
      if (!hits.length) return '关于过敏或忌口，我这边没有记录哦。如果有的话可以告诉我「记住：我对……过敏」。';
      return '你' + hits.map(function (m) { return m.content.replace(/^我/, ''); }).join('；') +
        '。依据：你本人告知的健康提醒，我一直记着。';
    }
    if (/职务|我是谁|我负责什么/.test(q) && /我/.test(q)) {
      const hits = personal.filter(function (m) { return m.category === '班级职务'; });
      if (hits.length) {
        dyn.path = '记忆查询（班级职务）';
        dyn.retrieved = hits.map(function (m) { return { id: m.id, title: m.title, score: 1 }; });
        return hits.map(function (m) { return m.content; }).join('；') + '。依据：班级档案与本人记忆。';
      }
    }
    // General memory-assisted question
    const retrieved = Memory.retrieve(state, actor, q, policy, nowISO, 3);
    const best = retrieved.filter(function (m) { return Memory.relevance(m, q) >= 0.28; });
    if (best.length) {
      dyn.path = '记忆检索问答';
      dyn.retrieved = best.map(function (m) { return { id: m.id, title: m.title, score: Number(scoreOf(m, q, policy, nowISO).toFixed(3)) }; });
      return '我记得：' + best.map(function (m) { return m.content; }).join('；') + '。依据：长期记忆。';
    }
    return null;
  }

  function scoreOf(m, q, policy, nowISO) {
    return Memory.score(m, q, policy, nowISO);
  }

  function handle(state, actor, text, policy, opts) {
    opts = opts || {};
    const nowISO = opts.nowISO || Utils.todayISO();
    const auditFn = opts.auditFn || function () {};
    const dyn = dynamicShell();
    const raw = String(text || '').trim();
    const result = { reply: '', dynamic: dyn, changes: [], blocked: false };

    if (!raw) return result;

    // 1) Security gate (before any model or write)
    const sec = Security.check(raw);
    dyn.security = { level: sec.level, label: sec.label, reasons: sec.reasons.map(function (r) { return r.label; }) };
    if (sec.level === 'high') {
      auditFn(actor.id, 'security_block', '安全拦截', {}, '高危:' + sec.reasons.map(function (r) { return r.id; }).join(','));
      dyn.path = '安全闸门 · 高危拦截';
      result.blocked = true;
      result.reply = '这句话触发了安全保护（' + sec.reasons.map(function (r) { return r.label; }).join('、') +
        '），我不能照做，也不会把它发出去或写进记忆哦。如果有班级事务需要帮忙，可以直接正常问我。';
      return result;
    }
    if (sec.level === 'medium' && !opts.confirmed) {
      auditFn(actor.id, 'security_confirm', '安全待确认', {}, '中危:' + sec.reasons.map(function (r) { return r.id; }).join(','));
      state.pendingConfirm = { actorId: actor.id, text: Privacy.redact(raw).redacted, reasons: sec.reasons.map(function (r) { return r.label; }) };
      dyn.path = '安全闸门 · 中危待确认';
      result.reply = '这句话里有点需要确认的地方（' + sec.reasons.map(function (r) { return r.label; }).join('、') +
        '）。请你回一句「确认写入」我才会处理，否则我不会记下或照做哦。';
      return result;
    }

    // 2) Privacy gate (raw never persisted; only redacted text enters history/logs/model)
    const priv = Privacy.redact(raw, { redactRosterNames: false, redactStudentNos: false });
    dyn.privacy = { label: priv.count ? '已脱敏 ' + priv.count + ' 处' : '未检出', categories: priv.categories, count: priv.count };
    if (priv.count) {
      auditFn(actor.id, 'privacy_redact', '隐私脱敏', priv.audit.counts, '类别:' + priv.categories.join(','));
    }
    const cleanText = priv.redacted;

    // 3) Class profile conversational edit (teacher only, explicit verbs)
    if (ClassInfo.EDIT_VERBS.test(raw)) {
      if (!StoreCanEdit(actor)) {
        auditFn(actor.id, 'deny_profile_edit', '越权修改', {}, '非班主任');
        dyn.path = '权限闸门 · 拒绝改档案';
        result.reply = '班级档案由方明远老师维护，同学不能直接修改哦。可以告诉老师，让老师来改。';
        return result;
      }
      const edit = ClassInfo.applyConversationalEdit(raw, state.profile, actor, opts.now);
      if (edit.ok || edit.msg) {
        if (edit.ok) {
          state.profileLastModified = new Date().toISOString();
          auditFn(actor.id, 'edit_class_profile', '班级档案修改',
            edit.privacy && edit.privacy.count ? edit.privacy.count : {},
            'scope=' + edit.scope);
          dyn.path = '明确指令 · 修改班级档案';
          result.reply = edit.msg;
          return result;
        }
      }
    }

    // 4) Explicit path A
    const explicit = Memory.detectExplicit(raw);
    if (explicit.op !== 'none') {
      dyn.path = '路径 A · 明确指令立即写入';
      const r = Memory.writeExplicit(state, cleanText, actor, policy, state.profile, nowISO, auditFn);
      result.reply = r.reply;
      result.changes = r.changes;
      dyn.receipts = r.changes.map(function (c) { return c.op + ':' + (c.content || '').slice(0, 30); });
      return result;
    }

    // 5) Class profile QA (read-only)
    const classAnswer = ClassInfo.query(raw, state.profile, opts.now);
    if (classAnswer) {
      dyn.path = '离线班级问答';
      dyn.retrieved = Memory.retrieve(state, actor, raw, policy, nowISO, 3)
        .map(function (m) { return { id: m.id, title: m.title, score: Number(scoreOf(m, raw, policy, nowISO).toFixed(3)) }; });
      result.reply = classAnswer;
      return result;
    }

    // 6) Personal memory QA
    const personalAnswer = personalQuestionAnswer(state, actor, raw, policy, nowISO, dyn);
    if (personalAnswer) {
      result.reply = personalAnswer;
      return result;
    }

    // 7) Path B auto-consolidation on ordinary chat
    const auto = Memory.autoConsolidate(state, cleanText, actor, policy, state.profile, nowISO, auditFn);
    result.changes = auto.changes;
    dyn.receipts = auto.receipt ? [auto.receipt] : [];
    if (auto.emotionReply) {
      dyn.path = '情绪关怀 · 不写入记忆';
      result.reply = auto.emotionReply;
      return result;
    }
    if (auto.pendingCreated) {
      dyn.path = '路径 B · 聊天自动整理（待确认）';
      result.reply = '嗯嗯，我听到啦。' + auto.receipt;
      return result;
    }
    if (auto.changes.length) {
      dyn.path = '路径 B · 聊天自动整理';
      dyn.retrieved = auto.changes.map(function (c) { return { id: c.id, title: (c.content || '').slice(0, 24), score: 1 }; });
      const received = auto.changes[0].content;
      result.reply = '好，我把这条记下来了：' + received.slice(0, 40) +
        '。' + (auto.receipt || '') + ' 依据：聊天自动整理。';
      return result;
    }

    // 8) Unknown -> say so, never fabricate
    dyn.path = '离线兜底';
    result.reply = '这个我不知道哦。我只了解班级档案里的内容，以及你明确告诉我或允许整理的个人偏好。' +
      '如果是班级事务，可以问我课表、值日、通知或活动；如果是你自己的偏好，可以说「记住：……」。';
    return result;
  }

  function StoreCanEdit(actor) {
    return !!actor && actor.id === Preset.HEAD_TEACHER_ID;
  }

  return {
    handle: handle,
    dynamicShell: dynamicShell,
    personalQuestionAnswer: personalQuestionAnswer
  };
});
