import { styleSheet } from './sheet.js';
export { styleSheet };
import { parse } from 'parse5';

// Never serialize the live DOM. Splice only the ranges we own in the original source.
export function readSource(source) {
  if (source.includes('name="framekit-application"'))
    throw Error('这是编辑器本身，请选择要设计的 HTML。');
  let html = source,
    wrap = (s) => s,
    assets = [];
  const marker = 'let content=',
    start = source.indexOf(marker),
    end = source.indexOf(';\nresources.forEach(', start);
  if (start >= 0 && end > start && source.includes('document.write(content)')) {
    assets = JSON.parse(
      source
        .slice(source.indexOf('const resources=') + 16, start)
        .trim()
        .replace(/;$/, ''),
    );
    html = JSON.parse(source.slice(start + marker.length, end));
    wrap = (s) =>
      source.slice(0, start + marker.length) +
      JSON.stringify(s).replaceAll('</script', '<\\/script') +
      source.slice(end);
  }
  if (typeof html !== 'string' || !/<[a-z][^>]*>/i.test(html)) throw Error('没有找到 HTML 元素');
  let styles = [];
  const block = /<style id="framekit-edits">\/\*fk:([a-z0-9%._!~*'()-]+)\*\/[\s\S]*?<\/style>/i;
  const match = html.match(block);
  if (match) {
    styles = JSON.parse(decodeURIComponent(match[1]));
    if (
      !Array.isArray(styles) ||
      styles.some((x) => !x || !['key', 'property', 'value'].every((k) => typeof x[k] === 'string'))
    )
      throw Error('修改记录损坏');
    html = html.replace(block, '');
  }
  const ast = parse(html, { sourceCodeLocationInfo: true }),
    nodes = [],
    texts = [],
    deps = [];
  let head,
    body,
    docType = 0;
  function visit(n, path = '') {
    const loc = n.sourceCodeLocation,
      t = n.tagName;
    if (t === 'head') head = loc;
    if (t === 'body') body = loc;
    if (n.nodeName === '#documentType') docType = loc?.endOffset || 0;
    if (t && loc?.startTag) {
      if (
        n.attrs.some(
          (a) => ['href', 'src'].includes(a.name) && !/^#|^(blob|data):/.test(a.value),
        ) &&
        ['script', 'link', 'img', 'video'].includes(t)
      )
        deps.push(t);
      if (
        loc.endTag &&
        n.childNodes.length === 1 &&
        n.childNodes[0].nodeName === '#text' &&
        n.childNodes[0].value.trim() &&
        !/^(script|style|textarea|option|title|noscript|template|iframe|xmp|svg)$/.test(t)
      ) {
        texts.push({
          path,
          at: loc.startTag.endOffset - 1,
          start: loc.startTag.endOffset,
          end: loc.endTag.startOffset,
          value: n.childNodes[0].value,
        });
      }
      if (
        t === 'meta' &&
        n.attrs.some(
          (a) => a.name === 'http-equiv' && /refresh|content-security-policy/i.test(a.value),
        )
      )
        nodes.push([loc.startOffset, loc.endOffset, '']);
    }
    const counts = new Map();
    for (const child of n.childNodes || []) {
      if (!child.tagName) {
        visit(child, path);
        continue;
      }
      const tag = child.tagName;
      const index = (counts.get(tag) || 0) + 1;
      counts.set(tag, index);
      visit(child, path + '/' + tag + ':' + index);
    }
  }
  visit(ast);
  const before = head?.startTag?.endOffset ?? body?.startTag?.startOffset ?? docType;
  const after = head?.endTag?.startOffset ?? before;
  function splice(items) {
    let chunks = [],
      last = 0;
    for (const [a, b, v] of items.sort((a, b) => a[0] - b[0])) {
      if (a < last) throw Error('源码定位冲突，已停止写入');
      chunks.push(html.slice(last, a), v);
      last = b;
    }
    return chunks.join('') + html.slice(last);
  }
  return {
    styles,
    texts,
    deps: deps.length,
    packed: html !== source && end > start,
    preview(bridge, token = '') {
      const policy =
        "default-src 'none'; script-src 'unsafe-inline' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; media-src blob: data:; font-src blob: data:; connect-src blob: data:; base-uri 'none'; form-action 'none'";
      const init =
        '<meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '"><script data-fk="' +
        token +
        '">' +
        bridge.replace(/<\/script/gi, '<\\/script') +
        '</script>';
      const edits = texts.map(({ at }, i) => [at, at, ' data-fk-text="' + i + '"']);
      const preview = splice([[before, before, init], ...nodes, ...edits]);
      return !assets.length
        ? preview
        : preview.replace(/__RESOURCE_(\d+)__/g, (token, i) => {
            const a = assets[i];
            return a && /^image\/[a-z0-9+.-]+$/i.test(a.mime) && /^[a-z0-9+/=]+$/i.test(a.base64)
              ? 'data:' + a.mime + ';base64,' + a.base64
              : token;
          });
    },
    save(state) {
      const changes = [];
      for (const [id, val] of Object.entries(state.text)) {
        const { start, end } = texts[id];
        if (!val) throw Error('文本不可为空');
        changes.push([
          start,
          end,
          val.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
        ]);
      }
      if (state.styles.length) {
        const css = styleSheet(state.styles);
        changes.push([
          after,
          after,
          '<style id="framekit-edits">/*fk:' +
            encodeURIComponent(JSON.stringify(state.styles)).replaceAll('*', '%2A') +
            '*/\n' +
            css +
            '\n</style>',
        ]);
      }
      return wrap(splice(changes));
    },
  };
}
