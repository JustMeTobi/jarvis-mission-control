/* JARVIS voice: speaks replies with the phone's own voice (free, offline), and listens
 * where the browser supports it (Android Chrome, desktop Chrome). On iPhone, use the
 * microphone on the keyboard to dictate into the command box instead. */
'use strict';

const Voice = (() => {
  const synth = window.speechSynthesis;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let voice = null, on = read(), rec = null, listening = false, onLevel = () => {};

  function read() { try { return localStorage.getItem('jarvis.voice') !== 'off'; } catch { return true; } }
  function pick() {
    const vs = (synth && synth.getVoices()) || [];
    voice = vs.find((v) => /Daniel|Arthur|Google UK English Male|Microsoft (Ryan|George)/i.test(v.name))
      || vs.find((v) => /en-GB/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
  }
  if (synth) { pick(); synth.onvoiceschanged = pick; }

  function speak(text, done) {
    if (!synth || !on || !text) { if (done) done(); return; }
    try { synth.cancel(); } catch { /* ignore */ }
    const u = new SpeechSynthesisUtterance(text);
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-GB';
    u.rate = 1.02; u.pitch = 0.92;
    u.onstart = () => onLevel(true);
    u.onend = u.onerror = () => { onLevel(false); if (done) done(); };
    synth.speak(u);
  }
  function stop() { try { synth && synth.cancel(); } catch { /* ignore */ } onLevel(false); }
  function setOn(v) { on = v; try { localStorage.setItem('jarvis.voice', v ? 'on' : 'off'); } catch { /* ignore */ } if (!v) stop(); }

  // iPhone's in-browser recognition is unreliable (worst in home-screen apps), so it is only offered elsewhere.
  const canListen = !!SR && !ios;
  function listen(onText, onState) {
    if (!canListen) return false;
    if (listening) { rec.stop(); return true; }
    stop();
    rec = new SR(); rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
    let final = '';
    rec.onresult = (e) => { let inter = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i][0].transcript; e.results[i].isFinal ? (final += x) : (inter += x); } onState('hearing', (final + inter).trim()); };
    rec.onerror = (e) => onState('error', e.error);
    rec.onend = () => { listening = false; onState('idle'); if (final.trim()) onText(final.trim()); };
    rec.start(); listening = true; onState('listening');
    return true;
  }

  return { speak, stop, setOn, isOn: () => on, canListen, listen, ios, onLevel: (f) => { onLevel = f; } };
})();
