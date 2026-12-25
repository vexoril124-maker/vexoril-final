const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export const canListen = Boolean(Recognition);

export function listen(onText, onEnd) {
  const rec = new Recognition();
  let text = "";
  let failed = "";
  rec.lang = "id-ID";
  rec.interimResults = false;
  rec.onresult = e => { text = e.results[0][0].transcript; };
  rec.onerror = e => { failed = e.error; };
  rec.onend = () => { if (text) onText(text); onEnd(text, failed); };
  rec.start();
  return rec;
}

export function speak(text, onEnd) {
  if (!window.speechSynthesis) return onEnd?.();
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*#_`>]/g, "").slice(0, 1500));
  u.lang = "id-ID";
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  window.speechSynthesis.speak(u);
}

export const stopSpeaking = () => window.speechSynthesis?.cancel();
