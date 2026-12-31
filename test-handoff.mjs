import assert from 'node:assert/strict';
import { handoff, recordChange } from './src/lite/handoff.js';
const source = { local: true, name: 'example.html' };
const info = {
  group: '.tabs > button',
  own: '#img',
  active: '.tabs > button[aria-selected=true]',
  tag: 'button',
  role: 'tab',
  viewport: 1440,
  viewportHeight: 900,
  count: 4,
  number: 1,
  children: ['#img', '#vid', '#all', '#bgm'],
  values: { height: '32px', color: 'rgb(18, 52, 86)' },
  selected: { 'font-weight': '400' },
  thickness: '2px',
  mixed: [],
  mixedGroup: ['color'],
};
const edit = (a, m, p, v, i = info) => recordChange(a, i, m, p, v);
assert.deepEqual(edit([], 'own', 'color', '#123456'), []);
let a = edit([], 'own', 'height', '33px');
a = edit(a, 'group', 'height', '37px', {
  ...info,
  values: { height: '33px' },
  mixedGroup: ['height'],
});
a = edit(a, 'group', 'height', '40px', { ...info, values: { height: '37px' } });
assert.equal(a.length, 1);
assert.match(handoff(source, a), /32px → 40px/);
assert.deepEqual(edit(a, 'group', 'height', '32px'), []);
a = edit(a, 'active', 'font-weight', '600');
a = edit(a, 'line', 'height', '4px');
a = edit(a, 'group', 'color', '#ccc');
const text = handoff(source, a, '只修改标签栏');
assert.match(text, /选中指示线/);
assert.match(text, /2px → 4px/);
assert.match(text, /400 → 600/);
assert.match(text, /多个不同值 → #CCCCCC/);
assert.match(text, /只修改标签栏/);
assert.doesNotMatch(text, /33px|37px|!important/);
assert.equal(handoff(source, []), '');
console.log('Handoff tests passed');

import { groups, messageEdit, isCSS } from './src/lite/handoff.js';
import { pageKey, mapText, codexLink } from './src/lite/drafts.js';
import { readSource } from './src/source.js';
const at = '/html:1/body:1/button:2';
let draft = messageEdit([], info, 'own', '@text', 'New <ABC> & 123', 'Hello', at);
draft = messageEdit(draft, info, 'own', '@note', '只改第二个按钮');
draft = messageEdit(draft, info, 'own', '@note', '保留点击逻辑');
assert.equal(draft.length, 2);
assert.equal(groups(draft).length, 1);
assert.deepEqual(draft.filter(isCSS), []);
const doc = readSource('<button>Hello</button><button>Hello</button>');
assert.equal(
  doc.save({ text: mapText(doc, draft), styles: [] }),
  '<button>Hello</button><button>New &lt;ABC&gt; &amp; 123</button>',
);
assert.throws(() => mapText(readSource('<button>Hello</button><button>Hi</button>'), draft));
const brief = handoff(source, draft, '中文 / &?#');
assert.equal(new URL(codexLink(brief)).searchParams.get('prompt'), brief);
assert.match(brief, /保留点击逻辑/);
assert.doesNotMatch(brief, /只改第二个按钮/);
assert.equal(messageEdit(draft, info, 'own', '@text', 'Hello', 'New <ABC> & 123', at).length, 1);
const secret = await pageKey('file:///a/private.html?secret');
assert.notEqual(secret, await pageKey('file:///b/private.html?secret'));
assert.doesNotMatch(secret, /private|secret/);
console.log('Draft, text export and Codex link checks passed');
