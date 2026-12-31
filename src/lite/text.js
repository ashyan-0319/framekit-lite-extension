import { theme } from './theme.js';
// Track text nodes by identity. Never replace an element or override a site's rerender.
function address(el) {
  let path = '';
  for (let node = el; node; node = node.parentElement) {
    let i = 1;
    for (let s = node.previousElementSibling; s; s = s.previousElementSibling)
      if (s.localName === node.localName) i++;
    path = '/' + node.localName + ':' + i + path;
  }
  return path;
}
function plain(el) {
  return (
    el instanceof HTMLElement &&
    !el.isContentEditable &&
    !el.closest(
      'input,textarea,select,option,script,style,noscript,template,iframe,object,title,pre,code,[role=textbox],[contenteditable]',
    ) &&
    el.childNodes.length === 1 &&
    el.firstChild.nodeType === 3 &&
    el.firstChild.data.trim() &&
    el.firstChild.length <= 2000
  );
}
export function textEngine(shadow, send) {
  const applied = new Map();
  let editor;
  function clear() {
    for (const [node, item] of applied) if (node.data === item.value) node.data = item.meta.old;
    applied.clear();
  }
  function apply(items) {
    for (const [node, item] of applied) {
      if (
        node.isConnected &&
        node.data === item.value &&
        items.some((entry) => entry.key === item.key && entry.value === item.value)
      )
        continue;
      if (node.data === item.value) node.data = item.meta.old;
      applied.delete(node);
    }
    let missing = 0;
    for (const item of items) {
      const nodes = document.querySelectorAll(item.key),
        el = nodes[0];
      if (nodes.length === 1 && applied.get(el.firstChild)?.key === item.key) continue;
      if (
        nodes.length !== 1 ||
        !plain(el) ||
        address(el) !== item.meta.path ||
        el.firstChild.data !== item.meta.old
      ) {
        missing++;
        continue;
      }
      applied.set(el.firstChild, item);
      el.firstChild.data = item.value;
    }
    if (missing)
      send('warning', { message: missing + ' 处原文或结构已变化，文案未套用，请核对清单' });
  }
  function finish(commit = false) {
    const current = editor;
    if (!current) return;
    editor = null;
    const { input, el, start, info, path } = current;
    const value = input.value;
    input.remove();
    if (!commit || value === start) return;
    if (!value.trim()) return send('warning', { message: '文案不能为空' });
    if (!el.isConnected || !plain(el) || el.firstChild.data !== start || address(el) !== path)
      return send('warning', { message: '页面内容已变化，请重新双击' });
    send('text', { info, value, original: start, path });
  }
  function edit(el, info) {
    if (!plain(el)) return send('warning', { message: '请双击单独的纯文字，复杂内容可添加批注' });
    const input = document.createElement('textarea'),
      r = el.getBoundingClientRect(),
      css = getComputedStyle(el);
    const w = Math.min(innerWidth - 16, Math.max(r.width + 12, 128)),
      h = Math.min(innerHeight - 16, Math.max(38, Math.min(220, r.height + 16)));
    input.style.cssText =
      'position:fixed;z-index:1;pointer-events:auto;resize:none;box-sizing:border-box;border:0;padding:6px;outline:2px solid ' +
      theme.selection +
      ';border-radius:3px;background:white;color:#161616;box-shadow:0 0 0 3px #fffd,0 4px 18px #0002;';
    Object.assign(input.style, {
      left: Math.max(8, Math.min(r.left - 6, innerWidth - w - 8)) + 'px',
      top: Math.max(8, Math.min(r.top - 6, innerHeight - h - 8)) + 'px',
      width: w + 'px',
      height: h + 'px',
      fontFamily: css.fontFamily,
      fontSize: css.fontSize,
      fontWeight: css.fontWeight,
      lineHeight: css.lineHeight,
      textAlign: css.textAlign,
    });
    input.setAttribute('aria-label', '修改文案，回车确认，Esc 取消');
    input.maxLength = 2000;
    input.value = el.firstChild.data;
    editor = { input, el, info, path: address(el), start: input.value };
    input.onblur = () => finish(true);
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (!e.isComposing && (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey))) {
        e.preventDefault();
        finish(e.key === 'Enter');
      }
    };
    shadow.append(input);
    input.focus({ preventScroll: true });
    input.select();
  }
  return { apply, clear, edit, finish };
}
