const prefix = 'framekit:1.2:';
export async function pageKey(url) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return (
    prefix + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  );
}
export function loadDraft(key) {
  const data = localStorage.getItem(key);
  if (!data) return null;
  return JSON.parse(data);
}
export function saveDraft(key, items, note) {
  if (!items.length && !note.trim()) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify({ items, note }));
}
export function codexLink(text) {
  return 'codex://new?prompt=' + encodeURIComponent(text);
}
export function mapText(model, items) {
  const text = {};
  for (const s of items.filter((s) => s.property === '@text')) {
    const i = model.texts.findIndex((t) => t.path === s.meta.path && t.value === s.meta.old);
    if (i < 0 || Object.hasOwn(text, i))
      throw Error('无法在源码中核对文案 ' + s.key + '，已停止导出。可复制清单交给 AI。');
    text[i] = s.value;
  }
  return text;
}
