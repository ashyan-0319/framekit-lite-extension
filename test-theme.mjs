import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { theme } from './src/lite/theme.js';

function luminance(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((pair) => {
      const v = parseInt(pair, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(ink, background, minimum = 4.5) {
  const a = luminance(theme[ink]),
    b = luminance(theme[background]);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  assert.ok(
    ratio >= minimum,
    ink + ' on ' + background + ' has contrast ' + ratio.toFixed(2) + ' below ' + minimum,
  );
}
for (const [name, value] of Object.entries(theme)) assert.match(value, /^#[\da-f]{6}$/i, name);
for (const surface of ['paper', 'field', 'hover', 'selected', 'selectedHover']) {
  for (const role of ['ink', 'muted', 'accent']) contrast(role, surface);
  contrast('focus', surface, 3);
}
for (const surface of [
  'primary',
  'primaryHover',
  'primaryPressed',
  'measureLabel',
  'dangerHover',
]) {
  contrast(surface === 'dangerHover' ? 'danger' : 'paper', surface);
}
contrast('selection', 'paper', 3);
contrast('disabled', 'field', 3);
assert.ok(
  luminance(theme.selected) > 0.8 && luminance(theme.selectedHover) < luminance(theme.selected),
);
// Keep the agreed neutral/blue split even when a replacement passes contrast.
for (const name of ['ink', 'primary', 'paper']) {
  const [r, g, b] = theme[name].slice(1).match(/../g);
  assert(r === g && g === b, name + ' should stay neutral');
}
for (const name of ['accent', 'selected', 'selectedHover', 'focus', 'selection']) {
  const [r, g, b] = theme[name]
    .slice(1)
    .match(/../g)
    .map((pair) => parseInt(pair, 16));
  assert(b > g && g > r, name + ' should stay blue');
}
const css = readFileSync('src/lite/panel.css', 'utf8');
const roles = new Set([
  ...Object.keys(theme),
  ...Array.from(css.matchAll(/--([\w-]+)\s*:/g), (m) => m[1]),
  'solid',
  'swatch',
  'tip-top',
]);
for (const [, name] of css.matchAll(/var\(--([\w-]+)/g))
  assert(roles.has(name), 'Undefined CSS role ' + name);
console.log('Theme roles and contrast passed');
