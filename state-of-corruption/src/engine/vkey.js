// Voice clip keys: a clip is found by hashing who says it and what they say.
// Shared by the game (src/engine/voice.js) and the recording tools (tools/voices/*.mjs) — keep it dependency-free.
export const vnorm = (t) => String(t).replace(/\s+/g, ' ').trim();
export function vkey(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
export const lineKey = (who, text) => vkey(who + '|' + vnorm(text));
export const barkKey = (voice, text) => vkey('~' + voice + '|' + vnorm(text));
