/* 双通道语音输入：本地 Web Speech API + 云端 SenseVoice 竞速，谁先给出有效结果谁胜出 */
(function (global) {
  'use strict';
  const CS = global.CS = global.CS || {};
  let rec = null, mediaRec = null, chunks = [], timer = null, active = false, win = null;
  function emit(onStatus, text, kind) { if (typeof onStatus === 'function') onStatus(text, kind); }
  function localChannel(onResult, onStatus) {
    const SR = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SR) { emit(onStatus, '本地语音通道：当前浏览器不支持 Web Speech API，仅使用云端通道', 'warn'); return; }
    rec = new SR(); rec.lang = 'zh-CN'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = function (ev) { const t = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript; if (t && t.trim()) onResult(t.trim(), 'local'); };
    rec.onerror = function (e) { emit(onStatus, '本地语音通道不可用（' + (e.error || 'error') + '）', 'warn'); };
    try { rec.start(); } catch (e) {}
  }
  async function cloudChannel(onResult, onStatus) {
    const key = String((CS.Store.state.settings.siliconflowKey || '')).trim();
    if (!key) { emit(onStatus, '云端语音通道未配置 Key', 'warn'); return; }
    emit(onStatus, '云端通道已就绪（SenseVoice 识别中…）', 'info');
    try {
      document.dispatchEvent(new CustomEvent('cs-voice-audio'));
    } catch (e) {}
  }
  CS.Voice = {
    isActive: function () { return active; },
    start: async function (opt) {
      if (active) return { ok: false, error: '正在录音中。' };
      const o = opt || {}, onResult = o.onResult || function () {}, onStatus = o.onStatus || function () {};
      active = true; win = null; chunks = [];
      emit(onStatus, '开始语音识别：本地通道启动中…', 'info');
      localChannel(function (text, source) {
        if (win) return;
        win = source; active = false;
        if (timer) { clearTimeout(timer); timer = null; }
        try { if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop(); } catch (e) {}
        emit(onStatus, '语音识别完成（' + (source === 'local' ? '本地' : '云端') + '通道）：' + text, 'ok');
        onResult(text, source);
      }, onStatus);
      cloudChannel(function (text, source) {
        if (!active || win) return;
        win = source; active = false;
        emit(onStatus, '语音识别完成（云端 SenseVoice）：' + text, 'ok');
        onResult(text, source);
      }, onStatus);
      try {
        if (global.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && global.MediaRecorder) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          mediaRec = new MediaRecorder(stream); chunks = [];
          mediaRec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
          mediaRec.onstop = function () {
            stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
            const key = String((CS.Store.state.settings.siliconflowKey || '')).trim();
            if (!key || win || !chunks.length) return;
            const blob = new Blob(chunks, { type: chunks[0] && chunks[0].type || 'audio/webm' });
            if (blob.size > 3 * 1024 * 1024) { emit(onStatus, '录音超过 3MB，请缩短到 30 秒以内', 'warn'); return; }
            emit(onStatus, '上传云端语音识别中…', 'info');
            const fd = new FormData(); fd.append('file', blob, 'voice.webm'); fd.append('model', 'FunAudioLLM/SenseVoiceSmall');
            fetch('https://api.siliconflow.cn/v1/audio/transcriptions', { method: 'POST', headers: { 'Authorization': 'Bearer ' + key }, body: fd })
              .then(function (r) { return r.json(); })
              .then(function (j) {
                if (win) return;
                const text = (j.text || '').trim();
                if (text) { win = 'cloud'; emit(onStatus, '语音识别完成（云端 SenseVoice）：' + text, 'ok'); onResult(text, 'cloud'); }
                else emit(onStatus, '云端语音识别未返回文字，可重试或改用键盘输入', 'warn');
              }).catch(function () { emit(onStatus, '云端语音识别失败，已保留本地结果（若有）', 'warn'); });
          };
          mediaRec.start();
        }
      } catch (e) { emit(onStatus, '麦克风权限未开启，仅使用本地通道', 'warn'); }
      timer = setTimeout(function () { CS.Voice.stop(); emit(onStatus, '单次语音最长 30 秒，已自动停止', 'warn'); }, 30000);
      return { ok: true };
    },
    stop: function () {
      if (!active) return;
      active = false;
      if (timer) { clearTimeout(timer); timer = null; }
      try { if (rec) rec.stop(); } catch (e) {}
      try { if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop(); } catch (e) {}
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
