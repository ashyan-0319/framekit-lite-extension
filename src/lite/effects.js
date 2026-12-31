import { recordChange } from './handoff.js';

const $ = (id) => document.getElementById(id);
const blurs = {
  blur: ['filter', '图层模糊', 'Layers'],
  glass: ['backdrop-filter', '背景模糊', 'Blend'],
};
const blurPattern = /(?:^|\s)blur\(([\d.]+)px\)/;
const defaultShadow = { x: 0, y: 4, blur: 12, spread: 0, ink: 'rgba(0, 0, 0, 0.16)' };

// Only split top-level commas. Computed colors may contain commas and nested functions.
function shadowList(value) {
  if (!value || value === 'none') return [];
  let depth = 0,
    start = 0;
  const parts = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++;
    if (value[i] === ')') depth--;
    if (!depth && value[i] === ',') {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  return [...parts, value.slice(start).trim()];
}
function readShadow(value = '') {
  const m = value.match(/^(.+) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px( inset)?$/);
  return m && CSS.supports('color', m[1])
    ? { ink: m[1], x: +m[2], y: +m[3], blur: +m[4], spread: +m[5], inset: !!m[6] }
    : null;
}
function writeShadow(layers, index, shadow) {
  const next = layers.slice();
  if (shadow) {
    const { ink, x, y, blur, spread, inset } = shadow;
    next[index] = ink + ' ' + [x, y, blur, spread].join('px ') + 'px' + (inset ? ' inset' : '');
  } else next.splice(index, 1);
  return next.join(', ') || 'none';
}

export function effectTools({ I, part, button, number, set, state, get, batch, choose }) {
  function section() {
    const add =
      '<label class="fxAdd">' +
      I('Plus') +
      '添加效果' +
      '<select id="fx-add" aria-label="添加效果" data-tool>' +
      '<option value="" selected disabled hidden>添加效果</option>' +
      '<option value="outer">投影</option><option value="inner">内阴影</option>' +
      '<option value="blur">图层模糊</option><option value="glass">背景模糊</option></select></label>';
    const rows = Object.entries(blurs)
      .map(
        ([id, [, title, icon]]) =>
          '<div class="fxRow" id="fxRow-' +
          id +
          '" hidden><label for="fx-' +
          id +
          '">' +
          I(icon) +
          title +
          '</label><div class="field"><input id="fx-' +
          id +
          '" type="number" aria-label="' +
          title +
          '" min="0" step="any" data-tool><span>px</span></div>' +
          button('fx-remove-' + id, 'Minus', '移除' + title) +
          '</div>',
      )
      .join('');
    return part('效果', '<div id="fxShadows"></div>' + rows + add, '<span id="fxCount"></span>');
  }
  function shadowRow(i, shadow) {
    const remove = button('fx-remove-' + i, 'Minus', '移除第 ' + (i + 1) + ' 层阴影');
    if (!shadow) return '<div class="fxRow"><span>自定义阴影</span>' + remove + '</div>';
    const id = 'fx-' + i + '-';
    return (
      '<div class="fxRow">' +
      '<button class="fxInk" data-action="fx-color-' +
      i +
      '" aria-label="阴影颜色" data-hint><i class="well"></i></button>' +
      '<div class="field fxType"><select id="' +
      id +
      'type" aria-label="阴影类型" data-tool>' +
      '<option value="outer">投影</option><option value="inner">内阴影</option></select>' +
      I('ChevronDown') +
      '</div>' +
      '<button data-action="fx-settings-' +
      i +
      '" aria-label="阴影参数" aria-expanded="false" aria-controls="' +
      id +
      'fields" data-hint>' +
      I('SlidersHorizontal') +
      '</button>' +
      remove +
      '</div>' +
      '<div class="pair fxFields" hidden id="' +
      id +
      'fields">' +
      number(id + 'x', '阴影水平偏移', 'X') +
      number(id + 'y', '阴影垂直偏移', 'Y') +
      number(id + 'blur', '阴影模糊', '模糊', 'min="0"') +
      number(id + 'spread', '阴影扩展', '扩展') +
      '</div>'
    );
  }
  function expand(i, open) {
    const fields = $('fx-' + i + '-fields');
    if (!fields) return;
    fields.hidden = !open;
    if (open) fields.scrollIntoView({ block: 'nearest' });
    fields.previousElementSibling
      .querySelector('[aria-expanded]')
      .setAttribute('aria-expanded', open);
  }
  function refresh(v) {
    const shadows = shadowList(v['box-shadow']).map(readShadow);
    const box = $('fxShadows');
    const signature = shadows.map((s) => (s ? '1' : '0')).join('');
    if (box.dataset.signature !== signature) {
      box.innerHTML = shadows.map((shadow, i) => shadowRow(i, shadow)).join('');
      box.dataset.signature = signature;
      if (box.dataset.expand) expand(+box.dataset.expand, true);
      delete box.dataset.expand;
    }
    shadows.forEach((s, i) => {
      if (!s) return;
      const id = 'fx-' + i + '-';
      set(id + 'type', s.inset ? 'inner' : 'outer');
      for (const key of ['x', 'y', 'blur', 'spread']) set(id + key, s[key]);
      const swatch = $(id + 'fields').previousElementSibling.querySelector('.fxInk');
      swatch.dataset.hint = '阴影颜色 · ' + s.ink;
      swatch.querySelector('.well').style.setProperty('--swatch', s.ink);
    });
    let count = shadows.length;
    for (const [id, [prop]] of Object.entries(blurs)) {
      const match = v[prop]?.match(blurPattern);
      const row = $('fxRow-' + id);
      const added = row.hidden && match && document.activeElement === $('fx-add');
      row.hidden = !match;
      if (added) row.scrollIntoView({ block: 'nearest' });
      $('fx-add').querySelector('[value=' + id + ']').disabled = !!match;
      if (match) {
        count++;
        set('fx-' + id, +match[1]);
      }
    }
    $('fxCount').textContent = count || '';
  }
  function changeBlur(id, value, key) {
    const prop = blurs[id][0];
    const existing = state().v[prop] || 'none';
    const blur = value === null ? '' : 'blur(' + value + 'px)';
    // Preserve the order of other filters, including drop-shadow and brightness.
    const next = blurPattern.test(existing)
      ? existing.replace(blurPattern, (m) => (m.startsWith(' ') && blur ? ' ' : '') + blur).trim()
      : existing === 'none'
        ? blur
        : existing + ' ' + blur;
    batch({ [prop]: next || 'none' }, key);
  }
  function change(el) {
    const [, index, field] = el.id.split('-');
    const value = el.value;
    if (index === 'add') el.value = '';
    if (index === 'add' && Object.hasOwn(blurs, value)) return changeBlur(value, 4);
    if (Object.hasOwn(blurs, index)) return changeBlur(index, +value, el.id);
    const layers = shadowList(state().v['box-shadow']);
    if (index === 'add') {
      if (!['inner', 'outer'].includes(value)) return;
      $('fxShadows').dataset.expand = String(layers.length);
      return batch({
        'box-shadow': writeShadow(layers, layers.length, {
          ...defaultShadow,
          inset: value === 'inner',
        }),
      });
    }
    const shadow = readShadow(layers[index]);
    if (!shadow) return;
    if (field === 'type') shadow.inset = value === 'inner';
    else shadow[field] = +value;
    batch({ 'box-shadow': writeShadow(layers, +index, shadow) }, el.id);
  }
  function click(id) {
    const [, action, index] = id.split('-');
    if (action === 'settings') return expand(index, $('fx-' + index + '-fields').hidden);
    if (Object.hasOwn(blurs, index)) return changeBlur(index, null);
    const { v, info, mode } = state();
    const layers = shadowList(v['box-shadow']);
    if (action === 'remove') return batch({ 'box-shadow': writeShadow(layers, +index, null) });
    const shadow = readShadow(layers[index]);
    const { styles } = get();
    if (shadow && action === 'color')
      choose(shadow.ink, (ink) =>
        recordChange(
          styles,
          info,
          mode,
          'box-shadow',
          writeShadow(layers, +index, { ...shadow, ink }),
        ),
      );
  }
  return { section, refresh, change, click };
}
