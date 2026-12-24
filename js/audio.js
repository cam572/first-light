// All sound is synthesized with WebAudio: no audio files to download.
let ac, out;
let primed = false, hush;
export function initAudio() {
  if (!ac) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    // iPhone: without this, WebAudio is muted whenever the ring/silent switch is on silent
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
    ac = new C(); out = ac.createGain(); out.gain.value = 0.7; out.connect(ac.destination);
  }
  if (ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) p.catch(() => { }); }   // 'suspended', or iOS 'interrupted' after a call or app switch
  if (!primed) {
    primed = true;
    try { const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0); } catch (e) { }
    // older iOS has no audioSession: a silent looping media element moves the page off the muted "ambient" channel
    if (!navigator.audioSession && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
      try {
        const n = 4410, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer), w = (o, t) => [...t].forEach((c, i) => buf[o + i] = c.charCodeAt(0));
        w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
        dv.setUint32(24, 44100, true); dv.setUint32(28, 44100, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true); buf.fill(128, 44);
        hush = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))); hush.loop = true; hush.setAttribute('playsinline', ''); hush.play().catch(() => { });
      } catch (e) { }
    }
  } else if (hush && hush.paused) hush.play().catch(() => { });
}
// iOS only unlocks audio inside touchend / click / keydown (not pointerdown), and suspends it again
// after a lock, a call or an app switch, so every one of those gestures re-checks.
if (typeof document !== 'undefined') {
  for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(ev, initAudio, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') { const p = ac.resume(); if (p && p.catch) p.catch(() => { }); } });
}
function noiseBuf(dur) { const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function noise(t, dur, freq, q, vol, type = 'lowpass', freqEnd) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf(dur); f.type = type; f.frequency.setValueAtTime(freq, t); if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur); f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur);
}
function tone(t, dur, f0, f1, vol, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
function quack(t, dur, pitch, vol) {
  const o = ac.createOscillator(), f = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * 1.25, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.8, t + dur);
  f.type = 'bandpass'; f.frequency.value = 1050; f.Q.value = 2.5; f2.type = 'peaking'; f2.frequency.value = 2300; f2.gain.value = 9;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(f); f.connect(f2); f2.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  noise(t, dur, 1400, 1.5, vol * 0.25, 'bandpass');
}
const ok = () => ac && ac.state === 'running';
export const sfx = {
  shot(vol = 1) { if (!ok()) return; const t = ac.currentTime; noise(t, 0.5, 2600, 0.6, 1.1 * vol, 'lowpass', 260); tone(t, 0.22, 150, 42, 0.9 * vol); noise(t + 0.05, 1.1, 700, 0.4, 0.22 * vol, 'lowpass', 200); },
  pump() { if (!ok()) return; const t = ac.currentTime + 0.16; noise(t, 0.05, 2400, 3, 0.35, 'bandpass'); noise(t + 0.13, 0.06, 1700, 3, 0.4, 'bandpass'); },
  click() { if (!ok()) return; noise(ac.currentTime, 0.05, 2000, 3, 0.3, 'bandpass'); },
  hail() { if (!ok()) return; let t = ac.currentTime; [0.3, 0.24, 0.21, 0.19, 0.18, 0.2].forEach((d, i) => { quack(t, d * 0.85, 330 - i * 14, 0.5 - i * 0.05); t += d; }); },
  feed() { if (!ok()) return; let t = ac.currentTime; for (let i = 0; i < 9; i++) { quack(t, 0.05, 210 + Math.random() * 60, 0.3); t += 0.075 + (i % 3 === 2 ? 0.05 : 0); } },
  whistle() { if (!ok()) return; let t = ac.currentTime; for (let i = 0; i < 3; i++) { tone(t, 0.16, 2500, 3100, 0.2); tone(t, 0.16, 2540, 3160, 0.1); t += 0.2; } },
  splash() { if (!ok()) return; noise(ac.currentTime, 0.45, 3000, 0.7, 0.35, 'lowpass', 500); },
  water() { if (!ok()) return; noise(ac.currentTime, 0.25, 1500, 1, 0.12, 'lowpass', 400); },
  far() { if (!ok()) return; const t = ac.currentTime; for (let i = 0; i < 2 + (Math.random() * 2 | 0); i++) { noise(t + i * 0.42, 0.5, 500, 0.5, 0.2, 'lowpass', 150); tone(t + i * 0.42, 0.2, 90, 40, 0.15); } },
  bag(tier) {
    if (!ok()) return; const t = ac.currentTime;
    if (tier === 'junk') tone(t, 0.12, 300, 280, 0.12, 'triangle');
    else if (tier === 'good') tone(t, 0.18, 660, 660, 0.2, 'triangle');
    else [523, 659, 784, tier === 'rare' ? 1047 : 0].forEach((f, i) => f && tone(t + i * 0.09, 0.3, f, f, 0.22, 'triangle'));
  },
  band() { if (!ok()) return; const t = ac.currentTime + 0.4; [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(t + i * 0.08, 0.5, f, f, 0.2)); },
};
