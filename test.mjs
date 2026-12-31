import assert from 'node:assert/strict';
import { readSource, styleSheet } from './src/source.js';
const fixture =
  '<!DOCTYPE html><html><head><title>test</title></head><body><button id="a">A</button><script>document.querySelector("button").onclick=()=>1</script></body></html>';
const state = {
  styles: [{ key: 'body > button', property: 'height', value: '32px', media: '' }],
  text: { 0: 'New < A & B' },
};
const doc = readSource(fixture),
  out = doc.save(state);
assert.equal(doc.save({ styles: [], text: {} }), fixture);
assert.match(out, /New &lt; A &amp; B/);
assert.match(out, /button \{ height: 32px !important; \}/);
assert.equal(out.includes('data-fk-text'), false);
const reopened = readSource(out);
assert.deepEqual(reopened.styles, state.styles);
assert.equal(reopened.save({ styles: reopened.styles, text: {} }), out);
assert.throws(() => styleSheet([{ key: '</style>', property: 'color', value: 'red' }]));
assert.throws(() => readSource('<meta name="framekit-application">'));
const original =
  'const resources=[];\nlet content=' +
  JSON.stringify(fixture).replaceAll('</script', '<\\/script') +
  ';\nresources.forEach(() => {});document.write(content)';
const sample = readSource(original);
assert(sample.packed);
assert.equal(sample.save({ styles: [], text: {} }), original);
const styled = sample.save({ ...state, text: {} });
assert.deepEqual(readSource(styled).styles, state.styles);
assert.equal(readSource(styled).save({ styles: [], text: {} }), original);
console.log('Plain HTML and packed offline HTML passed');
