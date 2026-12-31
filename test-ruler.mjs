import assert from 'node:assert/strict';
import { bounds, spacing, formatPx, readout } from './src/lite/ruler.js';
const rect = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
const a = rect(10, 20, 50, 30);
function check(b, kind, values) {
  for (const [u, v] of [
    [a, b],
    [b, a],
  ]) {
    const r = spacing(u, v);
    assert.equal(r.kind, kind);
    assert.deepEqual(
      r.lines.map((l) => l.value),
      values,
    );
  }
}
check(rect(76, 32, 150, 20), '间距', [16]);
check(rect(40, 62, 60, 40), '间距', [12]);
check(rect(60, 20, 5, 30), '间距', [0]);
check(rect(16, 8, 20, 12), '间距', [0]);
check(rect(74, 80, 10, 20), '间距', [14, 30]);
check(rect(0, 0, 80, 90), '四边距离', [20, 20, 40, 10]);
check(rect(10, 20, 12, 12), '四边距离', [0, 38, 18, 0]);
check(rect(40, 30, 70, 60), '重叠区域', [20, 20]);
check(rect(72.375, 20, 30, 10), '间距', [12.375]);
assert.equal(formatPx(12.375), '12.38');
assert.equal(readout(spacing(a, rect(76, 32, 20, 20))), '水平 16 px');
assert.deepEqual(bounds([a, rect(-20, -30, 5, 5)]), rect(-20, -30, 80, 80));
console.log('Spacing geometry passed');
