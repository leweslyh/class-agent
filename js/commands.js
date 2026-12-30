/* 路径 A 指令执行：记住 / 修改 / 忘掉 / 清空；更新保留修订，删除级联清理 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  const U = CS.Util, Store = CS.Store, M = CS.Memory, CI = CS.ClassInfo;
  const ALIASES = [
    { base: 'favorite_color', re: /(最喜欢的|喜欢的)?颜色|最爱颜色/ },
    { base: 'allergy:', re: /过敏|忌口|过敏原|不能吃/ },
    { base: 'explain_style', re: /(学习|讲题)方式|讲题|学习方法/ },
    { base: 'role', re: /班级职务|职务|班干部|岗位/ },
    { base: 'hobby:', re: /兴趣爱好|兴趣|爱好|喜好/ },
    { base: 'dislike:', re: /不喜欢|讨厌|害怕|不爱/ },
    { base: 'nickname', re: /昵称|称呼|小名|外号/ },
    { base: 'favorite_food', re: /最喜欢的食物|喜欢的食物|爱吃/ },
    { base: 'favorite_subject', re: /最喜欢的学科|学科|科目/ },
    { base: 'event:', re: /日程提醒|日程|提醒|安排|计划/ }
  ];
  function active() { return Store.state.memories.filter(function (m) { return m.status === 'active'; }); }
  function normTarget(q) {
    return U.norm(String(q || '').replace(/^(记忆里|记忆中|记忆中的|关于|那条|这条|我的|我)\s*/, '').replace(/(这条记忆|那条记忆|的记忆)$/, ''));
  }
  function matches(user, query) {
    const q = normTarget(query);
    const pool = active().filter(function (m) {
      if (!(m.expiresAt && m.expiresAt <= Date.now()) && m.scope === 'class') return true;
      return m.scope === 'personal' && m.ownerId === user.id;
    });
    const alias = ALIASES.find(function (a) { return a.re.test(query) || a.re.test(q); });
    const scored = [];
    pool.forEach(function (m) {
      let score = 0;
      const hay = U.norm([m.title, m.slot, m.content, m.category].join(' '));
      if (alias) {
        if (alias.base.slice(-1) === ':') { if (m.slot.indexOf(alias.base) === 0) score = 3; }
        else if (m.slot === alias.base || m.slot.indexOf(alias.base) === 0) score = 3;
      }
      if (q && hay.indexOf(q) !== -1) score += 2;
      if (q && U.norm(m.title).indexOf(q) !== -1) score += 1;
      if (q.length >= 2) {
        const toks = M.tokenize(q);
        const hits = toks.filter(function (t) { return hay.indexOf(U.norm(t)) !== -1; }).length;
        if (toks.length && hits / toks.length >= 0.5) score += 1;
      }
      if (score > 0) scored.push({ m: m, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    const top = scored.length ? scored[0].score : 0;
    return scored.filter(function (x) { return x.score >= Math.max(2, top - 1); }).map(function (x) { return x.m; });
  }

  function valueToMemory(old, value, target) {
    const base = old.slot.indexOf(':') > 0 ? old.slot.split(':')[0] + ':' : old.slot;
    let content = value; let slot = old.slot;
    if (base === 'favorite_color') content = '我最喜欢的颜色是' + value;
    else if (base === 'nickname') content = '你可以叫我' + value;
    else if (base === 'favorite_food') content = '我最喜欢吃' + value;
    else if (base === 'favorite_subject') content = '我最喜欢的学科是' + value;
    else if (base === 'explain_style') content = /讲/.test(value) ? value : '讲题时，我喜欢' + value;
    else if (base === 'role') content = /^我是/.test(value) ? value : '我是' + value;
    else if (base === 'hobby:') { content = /^我/.test(value) ? value : '我喜欢' + value; slot = 'hobby:' + U.truncate(value.replace(/^我?(很|最|也|特别|平时)?(喜欢|爱)/, ''), 12); }
    else if (base === 'dislike:') { content = /^我/.test(value) ? value : '我不喜欢' + value; slot = 'dislike:' + U.truncate(value.replace(/^我?(很|最|也|特别|一直)?(不喜欢|讨厌|不爱)/, ''), 12); }
    else if (base === 'allergy:') {
      const v = value.replace(/^(对)?|过敏$/g, '');
      content = /过敏/.test(value) ? value : '我对' + v + '过敏，不能接触或食用含' + v + '的食物';
      slot = 'allergy:' + U.truncate(v, 12);
    } else if (base === 'event:') {
      content = /^我|要|参加|有/.test(value) && value.length > 8 ? value : old.content.replace(/[^，。；]*$/, '') + value;
    } else {
      content = /^我/.test(value) ? value : value;
    }
    return { content: content, slot: slot };
  }

  async function applyUpdate(user, target, value) {
    const cands = matches(user, target);
    const own = cands.filter(function (m) { return m.scope === 'personal' && m.ownerId === user.id; });
    const cls = cands.filter(function (m) { return m.scope === 'class'; });
    const pool = Store.isHeadTeacher(user) ? own.concat(cls) : own;
    if (!pool.length) {
      if (cls.length && !Store.isHeadTeacher(user)) return { ok: false, action: 'permission', receipt: '这条属于班级共享记忆，只有班主任可以修改；你的私人记忆里没有找到「' + target + '」。' };
      return { ok: false, action: 'not_found', receipt: '没有找到与「' + target + '」对应的记忆，未做修改。可以说「记住：……」来新增。' };
    }
    if (pool.length > 1) {
      return { ok: false, action: 'ambiguous', candidates: pool, receipt: '我找到了 ' + pool.length + ' 条可能相关的记忆：\n' + pool.slice(0, 3).map(function (m) { return '- ' + m.title + '：' + U.truncate(m.content, 24); }).join('\n') + '\n请说得更具体些（例如带上槽位或完整标题），我不会一次改动多条。' };
    }
    const old = pool[0];
    const built = valueToMemory(old, value, target);
    const conflict = CI.conflictCheck(built.content, null, user);
    if (conflict) return { ok: false, action: 'conflict', conflict: conflict, receipt: '这与班级档案不一致：' + conflict.message + '。我没有修改这条记忆；班级档案需由班主任通过档案维护指令更新。' };
    const res = await M.updateMemoryById(user, old.id, { content: built.content, slot: built.slot });
    if (!res.ok) return res;
    res.receipt = '已将「' + old.title + '」从「' + U.truncate(old.content, 24) + '」修订为「' + U.truncate(built.content, 30) + '」（第 ' + res.memory.version + ' 版，旧版本已存档）。';
    return res;
  }

  async function applyDelete(user, query) {
    const cands = matches(user, query);
    const own = cands.filter(function (m) { return m.scope === 'personal' && m.ownerId === user.id; });
    const cls = cands.filter(function (m) { return m.scope === 'class'; });
    const pool = Store.isHeadTeacher(user) ? own.concat(cls) : own;
    if (!pool.length) {
      if (cls.length && !Store.isHeadTeacher(user)) return { ok: false, action: 'permission', receipt: '「' + query + '」属于班级共享记忆，只有班主任可以删除；我不能替你忘掉班级公共信息。' };
      return { ok: false, action: 'not_found', receipt: '没有找到关于「' + query + '」的记忆，可能已经忘记了。' };
    }
    if (pool.length > 1) {
      return { ok: false, action: 'ambiguous', candidates: pool, receipt: '找到多条相关记忆：\n' + pool.slice(0, 4).map(function (m) { return '- ' + m.title + '：' + U.truncate(m.content, 24); }).join('\n') + '\n请说得更具体些（例如「忘掉最喜欢的颜色」），我没有删除任何一条。' };
    }
    return M.deleteMemory(user, pool[0].id);
  }

  async function applyAdd(user, cmd) {
    let data;
    if (cmd.template) {
      data = Object.assign({}, cmd.template);
    } else {
      data = { content: cmd.body, title: '个人记忆', category: cmd.category || '其他', slot: cmd.slot || ('note:' + U.truncate(cmd.body.replace(/\s+/g, '_'), 12)), importance: 3 };
    }
    if (cmd.body) data.content = cmd.body;
    if (cmd.scopeWanted === 'class') {
      data.scope = 'class'; data.title = cmd.title || '班级通知'; data.category = cmd.category || '班级通知';
      data.slot = 'notice:' + U.truncate(cmd.body.replace(/[，。；,;]/g, '_'), 12); data.importance = 4;
    } else {
      const known = /我喜欢|我不喜欢|我对.*过敏|叫我|我是.*(课代表|委员|班长|图书管理员|值日生)|最喜欢的颜色|讲题|下(周|下周)|明天|后天/.test(cmd.body);
      data.scope = 'personal';
      if (!cmd.template && known) data.category = '其他';
    }
    const conflict = CI.conflictCheck(data.content, null, user);
    if (conflict) {
      return { ok: false, action: 'conflict', conflict: conflict, receipt: '这与班级档案不一致：' + conflict.message + '。我没有写入这条记忆；如果档案需要更新，请班主任用档案维护指令修改。' };
    }
    const res = await M.addMemory(user, data, { mode: 'explicit' });
    if (!res.ok && res.privacy) {
      res.receipt = '这段内容包含隐私信息，我只记类别、不记原文；已拒绝写入。' + (res.privacy.detected || []).length ? '检测到：' + res.privacy.detected.map(function (f) { return f.type; }).join('、') : '';
    }
    return res;
  }

  async function applyClear(user) {
    return M.wipeUserData(user);
  }

  CS.Commands = { matches: matches, applyUpdate: applyUpdate, applyDelete: applyDelete, applyAdd: applyAdd, applyClear: applyClear, valueToMemory: valueToMemory };
})(typeof window !== 'undefined' ? window : globalThis);
