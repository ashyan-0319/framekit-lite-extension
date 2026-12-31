import { effectTools } from './effects.js';
import { union, offsets, moveBy, round } from './geometry.js';
import { recordChange } from './handoff.js';

const $ = (id) => document.getElementById(id);

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const boxNumber = (s) => Number.parseFloat(s) || 0;
const safeAngle = (value) =>
  value === 'none'
    ? 0
    : /^(?:z )?-?[\d.]+deg$/.test(value)
      ? parseFloat(value.replace('z ', ''))
      : null;
function factors(value) {
  if (value === 'none') return [1, 1];
  const a = value.split(/\s+/).map(Number);
  return a.length <= 2 && a.every(Number.isFinite) ? [a[0], a[1] ?? a[0]] : null;
}
function axisValue(a, reverse) {
  return ['flex-start', 'center', 'flex-end'][reverse ? 2 - a : a];
}
function cellValues(v, i) {
  const x = i % 3,
    y = Math.floor(i / 3);
  if (v.display.includes('grid'))
    return {
      'justify-items': ['start', 'center', 'end'][x],
      'align-items': ['start', 'center', 'end'][y],
    };
  const vertical = v['flex-direction'].startsWith('column');
  return {
    'justify-content': axisValue(vertical ? y : x, v['flex-direction'].endsWith('reverse')),
    'align-items': axisValue(vertical ? x : y, v['flex-wrap'] === 'wrap-reverse'),
  };
}
function matches(v, p, desired) {
  const current = v[p] === 'normal' && p === 'justify-content' ? 'start' : v[p];
  return current?.replace('flex-', '') === desired.replace('flex-', '');
}
function columns(value) {
  const match = value?.match(/^repeat\((\d+),/);
  return match
    ? +match[1]
    : value === 'none'
      ? 0
      : value?.split(/ +/).filter((s) => s.endsWith('px')).length;
}
export function layoutTools({
  I,
  label,
  colors,
  part,
  area,
  get,
  update,
  toast,
  send,
  choose,
  saveImage,
}) {
  let ratio = 0,
    selection = '',
    guide = null,
    swatches = [],
    paired = true,
    layers = null;
  const button = (id, icon, hint, text = '') =>
    `<button type="button" data-action="${id}" aria-label="${hint}" data-hint>${I(icon)}${text ? '<span>' + text + '</span>' : ''}</button>`;
  const options = (values) =>
    Object.entries(values)
      .map(([value, name]) => `<option value="${value}">${name}</option>`)
      .join('');
  const select = (id, name, values) =>
    `<div class="field"><label>${name}</label><select id="${id}" aria-label="${name}" data-tool>${options(values)}</select>${I('ChevronDown')}</div>`;
  const number = (id, title, caption = title, extra = '') =>
    `<div class="field"><label for="${id}" title="${title}">${caption}</label><input id="${id}" aria-label="${title}" type="number" step="any" data-tool ${extra}></div>`;
  const row = (s) => `<div class="lineTools">${s}</div>`;
  const strip = (s) => `<div class="strip">${s}</div>`;
  const cap = (title, actions = '') => `<div class="subhead">${title}${actions}</div>`;
  const toggle = (id, title) =>
    `<label class="tick"><input id="${id}" type="checkbox" data-tool>${title}</label>`;
  const dim = (p, name) =>
    label(p, name).replace(
      '</div>',
      `<span class="sizeMode">${I('ChevronDown')}<select id="size-${p}" aria-label="${name} 尺寸模式" data-tool>${options({ fixed: '固定尺寸', fit: '适应内容', fill: '填满父级', auto: '自动尺寸' })}</select></span></div>`,
    );
  const tool = (name) => area.querySelector('[data-action="' + name + '"]');
  const mark = (name, on) => {
    const b = tool(name);
    if (b) {
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', on);
    }
  };
  const set = (id, v) => {
    const el = $(id);
    if (el && el !== document.activeElement) el.value = v ?? '';
  };
  const read = (id) => $(id).value;
  const num = (id) => +read(id);
  const table = (cx, cy) =>
    Array.from(
      { length: 9 },
      (_, i) =>
        `<button data-action="cell-${i}" aria-label="${cy[Math.floor(i / 3)]}${cx[i % 3]}对齐" data-hint><i></i></button>`,
    ).join('');
  function position() {
    const icons = [
      'AlignStartVertical',
      'AlignCenterVertical',
      'AlignEndVertical',
      'AlignStartHorizontal',
      'AlignCenterHorizontal',
      'AlignEndHorizontal',
    ];
    const hints = ['左对齐', '水平居中', '右对齐', '顶部对齐', '垂直居中', '底部对齐'];
    const keys = ['x-start', 'x-center', 'x-end', 'y-start', 'y-center', 'y-end'];
    const group = icons.map((icon, i) => button(keys[i], icon, hints[i]));
    return part(
      '位置',
      row(
        strip(group.slice(0, 3).join('')) +
          strip(group.slice(3).join('')) +
          strip(
            button('x-distribute', 'AlignHorizontalDistributeCenter', '水平等间距分布') +
              button('y-distribute', 'AlignVerticalDistributeCenter', '垂直等间距分布'),
          ),
      ) +
        number('coordX', '相对父级的 X 坐标', 'X') +
        number('coordY', '相对父级的 Y 坐标', 'Y') +
        select('positionMode', '定位', {
          static: '常规',
          relative: '相对',
          absolute: '绝对',
          fixed: '固定',
          sticky: '粘性',
        }) +
        number('angle', '旋转角度', '角度 °') +
        `<div id="pins" class="pair" hidden>${select('pinX', '水平', { auto: '自动', left: '靠左', right: '靠右', both: '左右拉伸' })}${select('pinY', '垂直', { auto: '自动', top: '靠上', bottom: '靠下', both: '上下拉伸' })}</div>` +
        row(
          button('absolute', 'SquareDashed', '切换绝对定位', '脱离布局') +
            strip(
              button('turn', 'RotateCw', '顺时针旋转 90°') +
                button('flipX', 'FlipHorizontal2', '水平翻转') +
                button('flipY', 'FlipVertical2', '垂直翻转'),
            ),
        ),
    );
  }
  function layout(flow) {
    const grid = get().v.display.includes('grid');
    const auto = grid || get().v.display.includes('flex');
    const pads = ['left', 'right', 'top', 'bottom'];
    return part(
      '自动布局',
      flow +
        `<div id="tracks" class="pair" ${grid ? '' : 'hidden'}>${number('cols', '网格列数', '列数', 'min="1" max="48"')}${number('rows', '网格行数', '行数', 'min="1" max="48"')}</div>` +
        cap(
          '尺寸',
          strip(
            button('ratio', 'Unlink', '锁定宽高比') + button('limits', 'Scaling', '最小和最大尺寸'),
          ),
        ) +
        dim('width', 'W') +
        dim('height', 'H') +
        `<div class="pair" hidden id="sizeLimits">${label('min-width', '最小 W') + label('max-width', '最大 W') + label('min-height', '最小 H') + label('max-height', '最大 H')}</div>` +
        (auto
          ? `<div class="alignment"><div>${cap('对齐')}<div class="nine">${table(['左', '中', '右'], ['上', '中', '下'])}</div></div><div class="gaps">${cap('间距', strip(button('between', 'AlignHorizontalSpaceBetween', '自动分布间距') + button('distribution', 'SlidersHorizontal', '调整分布方式')))}${label('column-gap', '列间距') + label('row-gap', '行间距')}</div></div>
 <div class="pair" id="distribution" hidden>${select('justify-content', '主轴', { normal: '默认', 'flex-start': '起点', center: '居中', 'flex-end': '终点', 'space-between': '两端对齐', 'space-around': '环绕均分', 'space-evenly': '完全均分', stretch: '拉伸' })}${select('align-items', '交叉轴', { normal: '默认', 'flex-start': '起点', center: '居中', 'flex-end': '终点', stretch: '拉伸', baseline: '基线' })}${select('align-content', '多行', { normal: '默认', 'flex-start': '起点', center: '居中', 'flex-end': '终点', stretch: '拉伸', 'space-between': '两端对齐', 'space-around': '环绕均分', 'space-evenly': '完全均分' })}${grid ? select('grid-auto-flow', '填充', { row: '按行', column: '按列', 'row dense': '行密排', 'column dense': '列密排' }) : ''}</div>`
          : '') +
        cap('内边距', button('pads', 'Scan', '切换成对或独立内边距')) +
        `<div id="padPair" class="pair">${number('padX', '左右内边距', I('UnfoldHorizontal'), 'min="0"') + number('padY', '上下内边距', I('UnfoldVertical'), 'min="0"')}</div>
 <div id="padEdges" class="pair">${pads.map((p, i) => label('padding-' + p, ['左', '右', '上', '下'][i])).join('')}</div>` +
        row(toggle('clipContent', '裁剪内容') + button('clipReset', 'RotateCcw', '还原裁剪设置')),
    );
  }
  function appearance() {
    return part(
      '外观',
      row(
        select('mix-blend-mode', '混合', {
          normal: '正常',
          multiply: '正片叠底',
          screen: '滤色',
          overlay: '叠加',
          darken: '变暗',
          lighten: '变亮',
          difference: '差值',
          'soft-light': '柔光',
          'hard-light': '强光',
          'color-dodge': '颜色减淡',
          'color-burn': '颜色加深',
          exclusion: '排除',
          hue: '色相',
          saturation: '饱和度',
          color: '颜色',
          luminosity: '明度',
        }) +
          button('visible', 'Eye', '显示或隐藏元素') +
          button('corners', 'Scan', '分别调整四角'),
      ) +
        label('opacity', '不透明度') +
        label('border-radius', '圆角') +
        `<div class="pair" hidden id="cornerFields">${corners.map((p, i) => label('border-' + p + '-radius', ['左上', '右上', '左下', '右下'][i])).join('')}</div>` +
        cap(
          '填充',
          strip(
            button('addFill', 'Plus', '添加实色填充') +
              button('clearFill', 'Minus', '清除实色填充'),
          ),
        ) +
        colors('background-color', '填充'),
    );
  }
  const effects = effectTools({ I, part, button, number, set, state, get, batch, choose });
  function extras() {
    return (
      part(
        '描边',
        row(
          button('strokeAdd', 'Plus', '添加描边', '添加描边') +
            button('strokeOff', 'Minus', '移除描边'),
        ) +
          label('border-width', '粗细') +
          select('border-style', '样式', {
            none: '无',
            solid: '实线',
            dashed: '虚线',
            dotted: '点线',
            double: '双线',
          }) +
          colors('border-color', '描边'),
      ) +
      effects.section() +
      part(
        '选区颜色',
        '<div id="paletteOfSelection"></div>' +
          row(
            toggle('includeChildren', '包含子图层') +
              '<span id="limitNote" hidden>仅前 60 层</span>',
          ),
      ) +
      part(
        '布局参考线',
        select('guideType', '类型', { grid: '方格', columns: '列', rows: '行' }) +
          number('guideSize', '网格尺寸或数量', '大小', 'min="1"') +
          number('guideGap', '参考线间距', '间距', 'min="0"') +
          number('guideMargin', '参考线边距', '边距', 'min="0"') +
          row(toggle('guideOn', '显示参考线')),
      ) +
      part(
        '导出',
        select('imageFormat', '格式', { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' }) +
          select('imageScale', '倍率', { 1: '1×', 2: '2×', 3: '3×', 0.5: '0.5×' }) +
          row(
            button('saveImage', 'Download', '截取屏幕上的选区，包含可见背景和遮挡', '导出选区图片'),
          ) +
          '<p class="imageWarning">按屏幕可见范围截图，包含背景和遮挡。</p>',
      )
    );
  }
  function state() {
    const { info, mode, v, styles } = get();
    const items = mode === 'own' ? info.geometry || [] : [];
    const saved = (p) => styles.find((s) => s.key === info[mode] && s.property === p);
    return { info, mode, v, items, saved };
  }
  function batch(values, key = '') {
    const { info, mode, styles } = get();
    let next = styles;
    for (const [p, val] of Object.entries(values)) {
      if (!CSS.supports(p, val) || /[<>{};]|url\s*\(/i.test(val)) return toast('此属性不支持该值');
      next = recordChange(next, info, mode, p, val);
    }
    update(next, key);
  }
  function clear(...keys) {
    const { info, mode, styles } = get();
    update(styles.filter((s) => s.key !== info[mode] || !keys.includes(s.property)));
  }
  function individual(list, changes, token) {
    const { info, styles } = get();
    let next = styles;
    for (const item of list) {
      const own = {
        ...info,
        ...item,
        group: item.own,
        count: 1,
        number: 1,
        mixed: [],
        mixedGroup: [],
        role: '',
        selected: null,
      };
      for (const [prop, value] of Object.entries(changes(item)))
        next = recordChange(next, own, 'own', prop, value, token);
    }
    return next;
  }
  function align(axis, action, value) {
    const { items } = state();
    if (!items.length) return;
    const movements = new Map(offsets(items, axis, action, value));
    const translations = new Map(items.map((n) => [n, moveBy(n, axis, movements.get(n))]));
    if ([...translations.values()].some((v) => !v || !CSS.supports('translate', v)))
      return toast('当前变换较复杂，无法安全移动');
    update(
      individual(
        items.filter((n) => movements.get(n)),
        (n) => ({
          ...(n.inline ? { display: 'inline-block' } : {}),
          translate: translations.get(n),
        }),
      ),
      action === 'move' ? 'move' + axis : '',
    );
  }
  function paintSelection(items) {
    const groups = new Map();
    for (const item of items) {
      const props = ['background-color'];
      if (item.text) props.push('color');
      if (item.values['border-style'] !== 'none') props.push('border-color');
      if (item.svg) props.push('fill', 'stroke');
      for (const p of props) {
        const value = item.values[p];
        if (
          !value ||
          !CSS.supports('color', value) ||
          /^(?:transparent|rgba\([^)]*, 0\))$/.test(value)
        )
          continue;
        if (!groups.has(value)) groups.set(value, new Map());
        const bucket = groups.get(value);
        if (!bucket.has(item)) bucket.set(item, []);
        bucket.get(item).push(p);
      }
    }
    const box = $('paletteOfSelection');
    const key = JSON.stringify([...groups.keys()]);
    swatches = [...groups.entries()];
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    box.replaceChildren();
    if (!groups.size) box.textContent = '请选择有实色的图层';
    swatches.forEach(([value], i) => {
      const b = document.createElement('button');
      b.className = 'well';
      b.dataset.action = 'replace-' + i;
      b.style.setProperty('--swatch', value);
      b.setAttribute('aria-label', '替换选区颜色 ' + value);
      b.dataset.hint = '';
      box.append(b);
    });
  }
  function refresh() {
    const { info, mode, v, items, saved } = state();
    if (!$('coordX')) return;
    const key = info.own + mode;
    if (selection !== key) {
      ratio = 0;
      selection = key;
      layers = null;
      paired = v['padding-left'] === v['padding-right'] && v['padding-top'] === v['padding-bottom'];
    }
    const box = items.length ? union(items) : null;
    const ref = items[0]?.frame;
    set('coordX', box ? round(box.x - ref.x) : '');
    set('coordY', box ? round(box.y - ref.y) : '');
    $('coordX').disabled = $('coordY').disabled = !box;
    for (const axis of ['x', 'y'])
      for (const action of ['start', 'center', 'end', 'distribute'])
        tool(axis + '-' + action).disabled = !box || (action === 'distribute' && items.length < 3);
    set('positionMode', v.position);
    $('pins').hidden = !(
      ['absolute', 'fixed'].includes(v.position) &&
      items.length === 1 &&
      items[0].insets
    );
    if (!$('pins').hidden) {
      const pin = (a, b) =>
        v[a] === 'auto' ? (v[b] === 'auto' ? 'auto' : b) : v[b] === 'auto' ? a : 'both';
      set('pinX', pin('left', 'right'));
      set('pinY', pin('top', 'bottom'));
    }
    mark('absolute', v.position === 'absolute');
    const angle = safeAngle(v.rotate);
    set('angle', angle);
    $('angle').disabled = tool('turn').disabled = angle === null;
    const scale = factors(v.scale);
    for (const [i, key] of ['flipX', 'flipY'].entries()) {
      tool(key).disabled = !scale;
      mark(key, scale?.[i] < 0);
    }
    mark('ratio', !!ratio);
    tool('ratio').innerHTML = I(ratio ? 'Link2' : 'Unlink');
    for (const p of ['width', 'height']) {
      const val = saved(p)?.value;
      const key = { 'fit-content': 'fit', '100%': 'fill', auto: 'auto' }[val] || 'fixed';
      set('size-' + p, key);
      $('size-' + p).parentElement.classList.toggle('modeSet', key !== 'fixed');
      $('size-' + p).title = {
        fit: '适应内容',
        fill: '填满父级',
        auto: '自动尺寸',
        fixed: '切换尺寸模式',
      }[key];
    }
    set('cols', columns(v['grid-template-columns']));
    set('rows', columns(v['grid-template-rows']));
    if (tool('cell-0')) {
      for (let i = 0; i < 9; i++)
        mark(
          'cell-' + i,
          Object.entries(cellValues(v, i)).every(([p, k]) => matches(v, p, k)),
        );
      mark('between', v['justify-content'] === 'space-between');
    }
    for (const p of [
      'justify-content',
      'align-items',
      'align-content',
      'grid-auto-flow',
      'mix-blend-mode',
      'border-style',
    ]) {
      if (!$(p)) continue;
      const value = v[p];
      set(
        p,
        [...$(p).options].some((o) => o.value === value)
          ? value
          : ['start', 'end'].includes(value)
            ? 'flex-' + value
            : '',
      );
    }
    $('padPair').hidden = !paired;
    $('padEdges').hidden = paired;
    mark('pads', !paired);
    for (const [axis, a, b] of [
      ['X', 'left', 'right'],
      ['Y', 'top', 'bottom'],
    ]) {
      const el = $('pad' + axis),
        mixed = v['padding-' + a] !== v['padding-' + b];
      set(el.id, mixed ? '' : boxNumber(v['padding-' + a]));
      el.placeholder = mixed ? '混合' : '';
    }
    $('clipContent').checked = ['hidden', 'clip'].includes(v.overflow);
    tool('clipReset').hidden = !saved('overflow');
    const visible = v.visibility !== 'hidden';
    mark('visible', !visible);
    tool('visible').innerHTML = I(visible ? 'Eye' : 'EyeOff');
    if (v['border-color'] && !CSS.supports('color', v['border-color'])) {
      const field = area.querySelector('[data-property=border-color]');
      if (field !== document.activeElement) {
        field.value = '';
        field.placeholder = '混合';
      }
    }
    effects.refresh(v);
    if (!$('includeChildren').checked) layers = null;
    $('includeChildren').disabled = !items.length;
    paintSelection(layers || items);
    $('guideOn').checked = !!guide;
    if (!$('guideSize').value && document.activeElement !== $('guideSize')) {
      set('guideType', guide?.kind || 'grid');
      set('guideSize', guide?.count || 8);
      set('guideGap', guide?.gap ?? 12);
      set('guideMargin', guide?.margin ?? 16);
    }
    guideFields();
    tool('saveImage').disabled = !box;
  }
  function guideFields() {
    const grid = read('guideType') === 'grid';
    $('guideSize').previousElementSibling.textContent = grid ? '大小' : '数量';
    for (const k of ['guideGap', 'guideMargin']) $(k).parentElement.hidden = grid;
  }
  function draw() {
    guideFields();
    guide = $('guideOn').checked
      ? {
          kind: read('guideType'),
          count: clamp(Math.round(num('guideSize')), 1, read('guideType') === 'grid' ? 512 : 64),
          gap: clamp(num('guideGap'), 0, 500),
          margin: clamp(num('guideMargin'), 0, 500),
        }
      : null;
    send('guide', { guide });
  }
  function click(id) {
    if (id.startsWith('fx-')) return effects.click(id);
    const { v, items, saved } = state();
    const [axis, action] = id.split('-');
    if (axis === 'x' || axis === 'y') return align(axis, action);
    if (axis === 'cell') return batch(cellValues(v, +action));
    if (axis === 'replace') {
      const [value, bucket] = swatches[+action];
      return choose(value, (color, name) =>
        individual(
          [...bucket.keys()],
          (item) => Object.fromEntries(bucket.get(item).map((p) => [p, color])),
          name,
        ),
      );
    }
    if (['limits', 'distribution', 'pads', 'corners'].includes(id)) {
      if (id === 'pads') {
        paired = !paired;
        refresh();
        return;
      }
      const box = $(
        { limits: 'sizeLimits', distribution: 'distribution', corners: 'cornerFields' }[id],
      );
      box.hidden = !box.hidden;
      mark(id, !box.hidden);
      return;
    }
    switch (id) {
      case 'absolute':
        return v.position === 'absolute'
          ? saved('position')
            ? clear('position')
            : batch({ position: 'static' })
          : batch({ position: 'absolute' });
      case 'turn': {
        const angle = round((safeAngle(v.rotate) + 90) % 360);
        return batch({ rotate: angle ? angle + 'deg' : 'none' });
      }
      case 'flipX':
      case 'flipY': {
        const scale = factors(v.scale);
        scale[id === 'flipX' ? 0 : 1] *= -1;
        return batch({ scale: scale.every((n) => n === 1) ? 'none' : scale.join(' ') });
      }
      case 'ratio':
        if (ratio) {
          ratio = 0;
          refresh();
          return;
        }
        ratio = boxNumber(v.width) / boxNumber(v.height);
        if (!Number.isFinite(ratio) || !ratio) {
          ratio = 0;
          toast('需要可读取的宽高才能锁定比例');
        }
        refresh();
        return;
      case 'between':
        return v['justify-content'] === 'space-between'
          ? saved('justify-content')
            ? clear('justify-content')
            : batch({ 'justify-content': 'flex-start' })
          : batch({ 'justify-content': 'space-between' });
      case 'clipReset':
        return clear('overflow');
      case 'visible':
        return batch({ visibility: v.visibility === 'hidden' ? 'visible' : 'hidden' });
      case 'addFill':
        return batch({ 'background-color': '#E7E8EA' });
      case 'clearFill':
        return batch({ 'background-color': 'transparent' });
      case 'strokeAdd':
        return batch({ 'border-style': 'solid', 'border-width': '1px', 'border-color': '#202124' });
      case 'strokeOff':
        return batch({ 'border-style': 'none' });
      case 'saveImage':
        return saveImage(read('imageFormat'), num('imageScale'));
    }
  }
  function change(el) {
    const id = el.id,
      value = el.value;
    const { v, saved } = state();
    if (el.type === 'number' && (!value || !el.validity.valid)) return;
    if (id === 'includeChildren') {
      layers = null;
      $('limitNote').hidden = true;
      if (el.checked) send('colorLayers', { own: get().info.own });
      else refresh();
      return;
    }
    if (id === 'pinX' || id === 'pinY') {
      const { items } = state();
      const bounds = items[0]?.insets;
      if (!bounds) return;
      const [a, b, size] = id === 'pinX' ? ['left', 'right', 'width'] : ['top', 'bottom', 'height'];
      const edge = (k) => (value === k || value === 'both' ? round(bounds[k]) + 'px' : 'auto');
      const values = { [a]: edge(a), [b]: edge(b) };
      if (value === 'both') values[size] = 'auto';
      else if (saved(size)?.value === 'auto') values[size] = v[size];
      return batch(values);
    }
    if (id.startsWith('guide')) {
      if (id === 'guideType') set('guideSize', value === 'grid' ? 8 : 4);
      return draw();
    }
    if (id.startsWith('size-')) {
      ratio = 0;
      mark('ratio', false);
      const p = id.slice(5);
      const next = { auto: 'auto', fill: '100%', fit: 'fit-content', fixed: v[p] }[value];
      return batch({ ...(v.display === 'inline' ? { display: 'inline-block' } : {}), [p]: next });
    }
    if (id === 'coordX' || id === 'coordY') return align(id.at(-1).toLowerCase(), 'move', +value);
    if (id === 'angle') return batch({ rotate: +value ? +value + 'deg' : 'none' }, id);
    if (id === 'positionMode') return batch({ position: value });
    if (id === 'cols' || id === 'rows')
      return batch(
        {
          [id === 'cols' ? 'grid-template-columns' : 'grid-template-rows']:
            'repeat(' + Math.trunc(+value) + ', minmax(0, 1fr))',
        },
        id,
      );
    if (id === 'padX' || id === 'padY')
      return batch(
        id === 'padX'
          ? { 'padding-left': value + 'px', 'padding-right': value + 'px' }
          : { 'padding-top': value + 'px', 'padding-bottom': value + 'px' },
        id,
      );
    if (id === 'clipContent') return batch({ overflow: el.checked ? 'hidden' : 'visible' });
    if (id.startsWith('fx-')) return effects.change(el);
    if (id in v && el.tagName === 'SELECT') return batch({ [id]: value });
  }
  return {
    position,
    layout,
    appearance,
    extras,
    refresh,
    click,
    change,
    batch,
    reset(clearGuide = false) {
      if (clearGuide && guide) send('guide', { guide: null });
      selection = '';
      guide = null;
      ratio = 0;
      layers = null;
    },
    layers(data) {
      if (!$('includeChildren')?.checked || data.own !== get().info?.own) return;
      layers = data.items;
      $('limitNote').hidden = !data.limited;
      paintSelection(layers);
    },
    unifyRadius(value) {
      const { saved } = state();
      const keys = corners.map((k) => 'border-' + k + '-radius');
      if (!keys.some((k) => saved(k))) return false;
      batch(Object.fromEntries(keys.map((k) => [k, value + 'px'])), 'all-radii');
      return true;
    },
    resize(p, value) {
      if (!ratio) {
        const { v } = state();
        if (v.display === 'inline') {
          batch({ display: 'inline-block', [p]: value + 'px' }, p);
          return true;
        }
        return false;
      }
      batch(
        p === 'width'
          ? { width: value + 'px', height: round(value / ratio) + 'px' }
          : { height: value + 'px', width: round(value * ratio) + 'px' },
        p,
      );
      return true;
    },
  };
}
