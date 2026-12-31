import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePalette, maxBytes } from './src/lite/palette.js';
import { recordChange, handoff } from './src/lite/handoff.js';
import { styleSheet } from './src/sheet.js';

const sample = fs.readFileSync('examples/palette.json', 'utf8');
assert.deepEqual(parsePalette(sample), JSON.parse(sample));
const from = (colors) => parsePalette(JSON.stringify({ name: 'Design', colors }));
assert.equal(from({ '高亮 / Dim': '#123abc80' }).colors['高亮 / Dim'], '#123ABC80');
for (const input of [
  null,
  'a',
  [],
  {},
  { x: 'red' },
  { x: '#000' },
  { x: 'url(https://example.com)' },
  { x: '#123456;' },
  { ' ': '#112233' },
  { 'name\ntext': '#112233' },
  { '<b>': '#112233' },
  { ['x'.repeat(65)]: '#123456' },
])
  assert.throws(() => from(input));
assert.throws(() =>
  from(Object.fromEntries(Array.from({ length: 257 }, (_, i) => [i, '#123456']))),
);
assert.throws(() => parsePalette(' '.repeat(maxBytes + 1)));
assert.throws(() => parsePalette('invalid'));
const info = {
  own: '#button',
  group: '.btn',
  tag: 'button',
  number: 1,
  count: 1,
  values: { color: '#000000' },
  mixed: [],
  mixedGroup: [],
  viewport: 1000,
  viewportHeight: 800,
};
const edit = (old, value, name) => recordChange(old, info, 'own', 'color', value, name);
const chosen = edit([], '#3857D6', 'Action / Primary');
assert.match(handoff({ name: 'example.com' }, chosen), /Action \/ Primary/);
assert.doesNotMatch(styleSheet(chosen), /Primary/);
assert.doesNotMatch(handoff({ name: 'example.com' }, edit(chosen, '#333333')), /Primary/);
assert.deepEqual(edit(chosen, '#000000'), []);
console.log('Palette validation and handoff passed');
