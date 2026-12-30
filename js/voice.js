/* =========================================================================
 * voice.js —— 本地 Web Speech API + 硅基流动 SenseVoice 双通道竞速
 * 16kHz 单声道 WAV，最长 30 秒，超时 60000 ms
 * ========================================================================= */
(function (root) {
  'use strict';
  const CB = root.CB = root.CB || {};

  function encodeWav(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    function writeStr(off, s) { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    writeStr(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); writeStr(8, 'WAVE');
    writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeStr(36, 'data'); view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
    return new Blob([buffer], { type: 'audio/wav' });
  }

  async function blobTo16kMonoWav(blob) {
    const AC = root.AudioContext || root.webkitAudioContext;
    const ctx = new AC();
    try {
      const arr = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      const src = decoded.getChannelData(0);
      const targetRate = 16000;
      const ratio = decoded.sampleRate / targetRate;
      const len = Math.min(Math.floor(decoded.duration * targetRate), targetRate * 30);
      const out = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const pos = Math.floor(i * ratio);
        out[i] = src[Math.min(pos, src.length - 1)] || 0;
      }
      return encodeWav(out, targetRate);
    } finally { ctx.close().catch(function () {}); }
  }

  function createRecorder(state) {
    let active = false, settled = false, localRec = null, stream = null, mediaRec = null, chunks = [], timer = null;
    let onPhase = null, onResult = null, onError = null;
    function finish(text) {
      if (settled) return;
      settled = true; active = false;
      clearTimeout(timer);
      stopAll();
      if (text && text.trim()) onResult && onResult(text.trim());
      else onError && onError('没有听清，请再说一次。');
    }
    function stopAll() {
      try { if (localRec) localRec.stop(); } catch (e) {}
      try { if (mediaRec && mediaRec.state !== 'inactive') mediaRec.stop(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    }

    async function cloudTranscribe(blob) {
      const key = state.settings && state.settings.siliconFlowKey;
      if (!key) return;
      try {
        onPhase && onPhase('正在上传语音到云端…');
        const wav = await blobTo16kMonoWav(blob);
        onPhase && onPhase('云端正在转换为文字…');
        const fd = new FormData();
        fd.append('model', 'FunAudioLLM/SenseVoiceSmall');
        fd.append('file', wav, 'audio.wav');
        fd.append('language', 'zh');
        const res = await fetch('https://api.siliconflow.cn/v1/audio/transcriptions', {
          method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd
        });
        if (!res.ok) return;
        const json = await res.json();
        const text = json.text || (json.data && json.data.text) || '';
        if (text && !settled) finish(text);
      } catch (e) { /* 云端失败交由本地通道 */ }
    }

    return {
      isSupported: function () {
        return !!(root.SpeechRecognition || root.webkitSpeechRecognition || (navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
      },
      start: function (phaseCb, resultCb, errCb) {
        onPhase = phaseCb; onResult = resultCb; onError = errCb;
        settled = false; active = true; chunks = [];
        onPhase && onPhase('正在录音…');
        timer = setTimeout(function () { if (!settled) { stop(); } }, (state.settings && state.settings.voiceTimeoutMs) || 60000);

        const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
        if (SR) {
          try {
            localRec = new SR();
            localRec.lang = 'zh-CN';
            localRec.interimResults = false;
            localRec.continuous = false;
            localRec.onresult = function (e) {
              const t = e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript;
              if (t) finish(t);
            };
            localRec.onerror = function () { /* 竞速中，等云端 */ };
            localRec.onend = function () { /* 不立即结束，等云端结果 */ };
            localRec.start();
          } catch (e) { localRec = null; }
        }
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
            if (!active) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
            stream = s;
            const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
            try { mediaRec = new MediaRecorder(s, mime ? { mimeType: mime } : undefined); } catch (e) { return; }
            mediaRec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
            mediaRec.onstop = function () {
              if (settled || !chunks.length) return;
              const blob = new Blob(chunks, { type: mime || 'audio/webm' });
              cloudTranscribe(blob);
            };
            mediaRec.start();
            setTimeout(function () { if (active && mediaRec && mediaRec.state === 'recording') stop(); }, 30000);
          }).catch(function () { /* 无麦克风权限，仅本地通道 */ });
        }
      },
      stop: function () {
        active = false;
        clearTimeout(timer);
        try { if (localRec) localRec.stop(); } catch (e) {}
        const hasCloud = !!(state.settings && state.settings.siliconFlowKey);
        if (mediaRec && mediaRec.state === 'recording') {
          mediaRec.stop(); // onstop 触发云端转写；本地无结果时等云端
          if (!hasCloud) setTimeout(function () { if (!settled) finish(''); }, 600);
        } else if (!settled) {
          setTimeout(function () { if (!settled) finish(''); }, 400);
        }
      }
    };
  }

  CB.Voice = { createRecorder, encodeWav, blobTo16kMonoWav };
  if (typeof module !== 'undefined' && module.exports) module.exports = CB.Voice;
})(typeof window !== 'undefined' ? window : globalThis);
