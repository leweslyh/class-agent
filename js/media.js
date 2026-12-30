(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Media = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_VOICE_MS = 30000;
  const CLOUD_TIMEOUT_MS = 60000;
  const SENSEVOICE_URL = 'https://api.siliconflow.cn/v1/audio/transcriptions';
  const SENSEVOICE_MODEL = 'FunAudioLLM/SenseVoiceSmall';

  function encodeWAV(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    function writeStr(off, str) { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
    return new Blob([view], { type: 'audio/wav' });
  }

  function downsample(buffer, inRate, outRate) {
    if (inRate === outRate) return buffer;
    const ratio = inRate / outRate;
    const outLen = Math.round(buffer.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const i0 = Math.floor(pos);
      const i1 = Math.min(buffer.length - 1, i0 + 1);
      const frac = pos - i0;
      out[i] = buffer[i0] * (1 - frac) + buffer[i1] * frac;
    }
    return out;
  }

  async function transcribeSenseVoice(wavBlob, apiKey, onStage) {
    if (onStage) onStage('正在上传语音到云端…');
    const fd = new FormData();
    fd.append('file', wavBlob, 'voice.wav');
    fd.append('model', SENSEVOICE_MODEL);
    fd.append('language', 'zh');
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, CLOUD_TIMEOUT_MS);
    try {
      if (onStage) onStage('云端正在转换为文字…');
      const resp = await fetch(SENSEVOICE_URL, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + apiKey },
        body: fd, signal: ctrl ? ctrl.signal : undefined
      });
      if (!resp.ok) throw new Error('SenseVoice HTTP ' + resp.status);
      const data = await resp.json();
      return String((data && data.text) || '').trim();
    } finally { clearTimeout(timer); }
  }

  function createVoiceController(cfg) {
    cfg = cfg || {};
    const apiKey = cfg.sensevoiceApiKey || '';
    const channel = cfg.voiceChannel || 'race';
    const onStage = cfg.onStage || function () {};
    const onResult = cfg.onResult || function () {};
    const onError = cfg.onError || function () {};
    const onDone = cfg.onDone || function () {};

    let active = false, finalized = false, stopped = false;
    let recognition = null, mediaStream = null, audioCtx = null, proc = null, srcNode = null;
    let chunks = [], sampleRate = 16000, stopTimer = null, cloudTimer = null, localDone = false, cloudDone = false;

    function finish(text, via) {
      if (finalized) return;
      finalized = true;
      cleanup();
      onResult({ text: text, via: via });
      onDone();
    }
    function fail(msg) {
      if (finalized) return;
      finalized = true;
      cleanup();
      onError(msg);
      onDone();
    }
    function cleanup() {
      active = false;
      if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
      if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
      try { if (recognition) recognition.stop(); } catch (e) { /* ignore */ }
      recognition = null;
      try { if (proc) proc.disconnect(); if (srcNode) srcNode.disconnect(); } catch (e) { /* ignore */ }
      proc = null; srcNode = null;
      try { if (mediaStream) mediaStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      mediaStream = null;
      try { if (audioCtx && audioCtx.state !== 'closed') audioCtx.close(); } catch (e) { /* ignore */ }
      audioCtx = null;
    }

    function startLocal() {
      const SR = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (!SR) { localDone = true; return; }
      try {
        recognition = new SR();
        recognition.lang = 'zh-CN';
        recognition.interimResults = false;
        recognition.continuous = false;
        recognition.maxAlternatives = 1;
        recognition.onresult = function (ev) {
          let text = '';
          try { text = ev.results[0][0].transcript || ''; } catch (e) { text = ''; }
          localDone = true;
          if (text && channel === 'race') finish(text, 'Web Speech API');
          else if (text && channel === 'local') finish(text, 'Web Speech API');
        };
        recognition.onerror = function () { localDone = true; maybeResolveOnStop(); };
        recognition.onend = function () { localDone = true; maybeResolveOnStop(); };
        recognition.start();
      } catch (e) { localDone = true; }
    }

    function startCloud() {
      if (!apiKey || (typeof navigator === 'undefined') || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        cloudDone = true; return;
      }
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        if (finalized) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        mediaStream = stream;
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
        sampleRate = audioCtx.sampleRate;
        srcNode = audioCtx.createMediaStreamSource(stream);
        proc = audioCtx.createScriptProcessor(4096, 1, 1);
        chunks = [];
        proc.onaudioprocess = function (ev) {
          if (!active) return;
          const input = ev.inputBuffer.getChannelData(0);
          chunks.push(new Float32Array(input));
        };
        srcNode.connect(proc);
        proc.connect(audioCtx.destination);
      }).catch(function () { cloudDone = true; onStage('本地语音不可用，已切换为文字输入'); });
    }

    function maybeResolveOnStop() {
      // On stop: if local speech returned nothing and cloud is pending, wait for cloud result.
      if (!stopped || finalized) return;
      if (localDone && cloudDone && channel !== 'race') fail('没有识别到语音，请再试一次或直接打字');
    }

    function start() {
      if (active) return { ok: false, msg: '已经在录音了' };
      active = true; finalized = false; stopped = false; localDone = false; cloudDone = false;
      onStage('正在录音…（最长 30 秒）');
      if (channel === 'local') startLocal();
      else if (channel === 'cloud') startCloud();
      else { startLocal(); startCloud(); }
      stopTimer = setTimeout(function () { stop(); }, MAX_VOICE_MS);
      return { ok: true };
    }

    function stop() {
      if (!active || stopped) return;
      stopped = true;
      onStage('正在识别语音…');
      if (channel === 'local') {
        if (recognition) { try { recognition.stop(); } catch (e) { /* ignore */ } }
        setTimeout(function () { if (!finalized && localDone) fail('没有识别到语音，请再试一次或直接打字'); }, 1200);
        return;
      }
      // Cloud channel: assemble WAV from recorded chunks
      if (audioCtx && proc) {
        try {
          proc.onaudioprocess = null;
          proc.disconnect(); srcNode.disconnect();
        } catch (e) { /* ignore */ }
      }
      let total = 0;
      chunks.forEach(function (c) { total += c.length; });
      const merged = new Float32Array(total);
      let off = 0;
      chunks.forEach(function (c) { merged.set(c, off); off += c.length; });
      try { if (mediaStream) mediaStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
      const targetRate = 16000;
      const pcm = downsample(merged, sampleRate || targetRate, targetRate);
      const wav = encodeWAV(pcm, targetRate);
      if (!apiKey || pcm.length < 800) {
        cloudDone = true;
        if (channel === 'race') {
          setTimeout(function () { if (!finalized) fail('没有识别到语音，请再试一次或直接打字'); }, 1200);
        } else fail('没有识别到语音，请再试一次或直接打字');
        return;
      }
      const p = transcribeSenseVoice(wav, apiKey, onStage);
      cloudTimer = setTimeout(function () {
        if (!finalized) {
          cloudDone = true;
          if (channel === 'race' && !localDone) fail('语音识别超时，请重试或直接打字');
          else if (channel === 'cloud') fail('语音识别超时，请重试或直接打字');
        }
      }, CLOUD_TIMEOUT_MS);
      p.then(function (text) {
        if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
        cloudDone = true;
        if (text && !finalized) finish(text, 'SenseVoice 云端');
        else if (!finalized) fail('没有识别到语音，请再试一次或直接打字');
      }).catch(function (err) {
        if (cloudTimer) { clearTimeout(cloudTimer); cloudTimer = null; }
        cloudDone = true;
        if (!finalized && channel !== 'race') fail('语音识别失败：' + (err && err.message ? err.message : '网络错误'));
      });
    }

    function cancel() {
      if (finalized) return;
      finalized = true; cleanup(); onDone();
    }

    return { start: start, stop: stop, cancel: cancel, isActive: function () { return active; } };
  }

  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () { resolve({ img: img, dataUrl: reader.result }); };
        img.onerror = function () { reject(new Error('图片无法解码')); };
        img.src = reader.result;
      };
      reader.onerror = function () { reject(new Error('图片读取失败')); };
      reader.readAsDataURL(file);
    });
  }

  async function compressImages(files, opts) {
    opts = opts || {};
    const maxCount = opts.maxCount != null ? opts.maxCount : 4;
    const maxBytes = opts.maxBytes != null ? opts.maxBytes : 8 * 1024 * 1024;
    const maxDim = opts.maxDim || 1280;
    const list = Array.prototype.slice.call(files || []).slice(0, maxCount);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(f.type)) continue;
      if (f.size > maxBytes) throw new Error('单张图片不能超过 8MB');
      const loaded = await loadImageFile(f);
      const w = loaded.img.naturalWidth || loaded.img.width;
      const h = loaded.img.naturalHeight || loaded.img.height;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(loaded.img, 0, 0, cw, ch);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      out.push({
        name: f.name || '图片', size: Math.round(dataUrl.length * 0.75),
        width: cw, height: ch, dataUrl: dataUrl,
        note: '图片仅作为本次对话附件识别使用，不自动写入长期记忆'
      });
    }
    return out;
  }

  return {
    MAX_VOICE_MS: MAX_VOICE_MS, CLOUD_TIMEOUT_MS: CLOUD_TIMEOUT_MS,
    encodeWAV: encodeWAV, downsample: downsample,
    createVoiceController: createVoiceController,
    compressImages: compressImages, transcribeSenseVoice: transcribeSenseVoice
  };
});
