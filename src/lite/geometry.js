// Read geometry only for explicitly selected nodes. Parent coordinates are local to its padding box.
export function geometry(nodes, unique) {
  const rect = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  if (nodes.length > 60) return [];
  return nodes.map((el) => {
    const style = getComputedStyle(el),
      box = rect(el.getBoundingClientRect());
    const parent = el.parentElement;
    const frame =
      style.position === 'fixed' || !parent
        ? { x: 0, y: 0, w: innerWidth, h: innerHeight }
        : {
            x: parent.getBoundingClientRect().left + parent.clientLeft - parent.scrollLeft,
            y: parent.getBoundingClientRect().top + parent.clientTop - parent.scrollTop,
            w: parent.clientWidth,
            h: parent.clientHeight,
          };
    const values = {};
    for (const k of [
      'translate',
      'display',
      'position',
      'color',
      'background-color',
      'border-color',
      'border-style',
      'fill',
      'stroke',
    ])
      values[k] = style.getPropertyValue(k);
    const container = style.position === 'fixed' ? null : el.offsetParent;
    const insets =
      el instanceof HTMLElement
        ? {
            left: el.offsetLeft - (parseFloat(style.marginLeft) || 0),
            right:
              (container?.clientWidth || innerWidth) -
              el.offsetLeft -
              el.offsetWidth -
              (parseFloat(style.marginRight) || 0),
            top: el.offsetTop - (parseFloat(style.marginTop) || 0),
            bottom:
              (container?.clientHeight || innerHeight) -
              el.offsetTop -
              el.offsetHeight -
              (parseFloat(style.marginBottom) || 0),
          }
        : null;
    return {
      box,
      frame,
      insets,
      values,
      own: unique(el),
      tag: el.localName,
      inline:
        style.display === 'inline' &&
        el instanceof HTMLElement &&
        !el.matches('img,video,canvas,iframe'),
      svg: el instanceof SVGElement,
      text:
        [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) ||
        el.matches('input,textarea,select'),
    };
  });
}

export const round = (n) => Math.round(n * 100) / 100;
export function union(items) {
  const min = (a) => Math.min(...items.map((i) => i.box[a]));
  const extent = (a, d) => Math.max(...items.map((i) => i.box[a] + i.box[d])) - min(a);
  return { x: min('x'), y: min('y'), w: extent('x', 'w'), h: extent('y', 'h') };
}

export function offsets(items, axis, action, target) {
  const d = axis === 'x' ? 'w' : 'h';
  const selection = union(items);
  const frame = items.length === 1 ? items[0].frame : selection;
  if (action === 'distribute') {
    const sorted = items.slice().sort((a, b) => a.box[axis] - b.box[axis]);
    const gap = (frame[d] - sorted.reduce((sum, n) => sum + n.box[d], 0)) / (sorted.length - 1);
    let offset = frame[axis];
    return sorted.map((item) => {
      const delta = offset - item.box[axis];
      offset += item.box[d] + gap;
      return [item, round(delta)];
    });
  }
  const factor = { start: 0, center: 0.5, end: 1 }[action];
  return items.map((item) => [
    item,
    round(
      action === 'move'
        ? target + items[0].frame[axis] - selection[axis]
        : frame[axis] - item.box[axis] + (frame[d] - item.box[d]) * factor,
    ),
  ]);
}

// Independent translate avoids erasing transform matrices used by the host page.
export function moveBy(item, axis, amount) {
  const old = item.values.translate;
  const parts = old === 'none' ? [] : old.match(/calc\([^()]*\)|[^\s]+/g);
  if (!parts || parts.length > 3) return null;
  const out = [parts[0] || '0px', parts[1] || '0px', ...parts.slice(2)];
  const i = axis === 'x' ? 0 : 1;
  const src = out[i];
  if (/^-?[\d.]+px$/.test(src)) out[i] = round(parseFloat(src) + amount) + 'px';
  else if (/^(?:-?[\d.]+%|calc\([-+\d. %px]+\))$/.test(src))
    out[i] = 'calc(' + src + ' + ' + amount + 'px)';
  else return null;
  return out.every((v) => v === '0px') ? 'none' : out.join(' ');
}

export function drawGuide(el, guide) {
  const { kind, count, gap, margin } = guide;
  const style = el.style;
  if (kind === 'grid') {
    style.backgroundImage =
      'linear-gradient(to right,#ec41694d 1px,transparent 1px),linear-gradient(to bottom,#ec41694d 1px,transparent 1px)';
    style.backgroundSize = count + 'px ' + count + 'px';
  } else {
    style.display = 'flex';
    style.flexDirection = kind === 'rows' ? 'column' : 'row';
    style.boxSizing = 'border-box';
    style.padding = kind === 'rows' ? margin + 'px 0' : '0 ' + margin + 'px';
    style.gap = gap + 'px';
    style.overflow = 'hidden';
    for (let i = 0; i < count; i++) {
      const line = document.createElement('i');
      line.style.cssText = 'flex:1;background:#f228571e;box-shadow:inset 0 0 0 1px #ef34641a';
      el.append(line);
    }
  }
}
