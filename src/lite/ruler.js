import { theme } from './theme.js';
// Layout coordinates in CSS px, including transforms. Keep fractional edges until display.
export const formatPx = (n) => String(Math.round(n * 100) / 100);
export function bounds(rects) {
  if (rects.length === 1) return rects[0];
  return {
    left: Math.min(...rects.map((r) => r.left)),
    top: Math.min(...rects.map((r) => r.top)),
    right: Math.max(...rects.map((r) => r.right)),
    bottom: Math.max(...rects.map((r) => r.bottom)),
  };
}
function inside(a, b) {
  return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
}
function axis(a, b, c, d) {
  if (b <= c) return [b, c];
  if (d <= a) return [a, d];
  return null;
}
const mid = (a, b) => (a + b) / 2;
export function spacing(a, b) {
  const lines = [];
  const measure = (horizontal, label, start, end, cross) => {
    const value = Math.abs(end - start);
    lines.push({
      horizontal,
      label,
      start: Math.min(start, end),
      end: Math.max(start, end),
      cross,
      value,
    });
  };
  const x = (...args) => measure(true, ...args),
    y = (...args) => measure(false, ...args);
  if (inside(a, b) || inside(b, a)) {
    const [inner, outer] = inside(a, b) ? [a, b] : [b, a];
    const cx = mid(inner.left, inner.right),
      cy = mid(inner.top, inner.bottom);
    y('上', outer.top, inner.top, cx);
    x('右', inner.right, outer.right, cy);
    y('下', inner.bottom, outer.bottom, cx);
    x('左', outer.left, inner.left, cy);
    return { kind: '四边距离', lines };
  }
  const dx = axis(a.left, a.right, b.left, b.right),
    dy = axis(a.top, a.bottom, b.top, b.bottom);
  const left = Math.max(a.left, b.left),
    right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top),
    bottom = Math.min(a.bottom, b.bottom);
  if (dx || dy) {
    if (dx) x('水平', ...dx, dy ? dy[0] : mid(top, bottom));
    if (dy) y('垂直', ...dy, dx ? dx[1] : mid(left, right));
    return { kind: '间距', lines };
  }
  x('宽', left, right, mid(top, bottom));
  y('高', top, bottom, mid(left, right));
  return { kind: '重叠区域', lines };
}
export function readout(result) {
  return result.lines.map((l) => l.label + ' ' + formatPx(l.value) + ' px').join('   ');
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function drawSpacing(root, result) {
  const color = theme.measure;
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;';
  const used = [];
  function box(x, y, w, h, style) {
    const el = document.createElement('div');
    el.style.cssText =
      'position:absolute;box-sizing:border-box;left:' +
      x +
      'px;top:' +
      y +
      'px;width:' +
      w +
      'px;height:' +
      h +
      'px;background:' +
      color +
      ';' +
      (style || '');
    layer.append(el);
    return el;
  }
  for (const { horizontal, start, end, cross, value } of result.lines) {
    const pos = horizontal ? cross : mid(start, end);
    const center = horizontal ? mid(start, end) : cross;
    if (horizontal) {
      box(start, cross, value, 1);
      for (const v of [start, end]) box(v, cross - 3, 1, 7);
    } else {
      box(cross, start, 1, value);
      for (const v of [start, end]) box(cross - 3, v, 7, 1);
    }
    if (
      end < 0 ||
      start > (horizontal ? innerWidth : innerHeight) ||
      cross < 0 ||
      cross > (horizontal ? innerHeight : innerWidth)
    )
      continue;
    const text = formatPx(value);
    const w = Math.max(21, text.length * 7 + 10),
      h = 18;
    const cx = clamp(center, w / 2 + 3, innerWidth - w / 2 - 3),
      cy = clamp(pos, 12, innerHeight - 12);
    const options = horizontal
      ? [
          [0, -14],
          [0, 14],
          [0, -34],
          [0, 34],
        ]
      : [
          [w / 2 + 5, 0],
          [-w / 2 - 5, 0],
          [w / 2 + 5, 21],
          [-w / 2 - 5, -21],
        ];
    const candidates = options.map(([x, y]) => ({ left: cx + x - w / 2, top: cy + y - h / 2 }));
    const place =
      candidates.find(
        ({ left, top }) =>
          left >= 2 &&
          top >= 2 &&
          left + w <= innerWidth - 2 &&
          top + h <= innerHeight - 2 &&
          !used.some(
            (r) =>
              left < r.right + 2 &&
              left + w > r.left - 2 &&
              top < r.bottom + 2 &&
              top + h > r.top - 2,
          ),
      ) || candidates[0];
    const left = clamp(place.left, 2, innerWidth - w - 2),
      top = clamp(place.top, 2, innerHeight - h - 2);
    used.push({ left, top, right: left + w, bottom: top + h });
    box(
      left,
      top,
      w,
      h,
      'background:' +
        theme.measureLabel +
        ';border-radius:4px;color:white;text-align:center;font:500 11px/18px -apple-system,BlinkMacSystemFont,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 0 0 1px #fff9;',
    ).textContent = text;
  }
  root.append(layer);
}
