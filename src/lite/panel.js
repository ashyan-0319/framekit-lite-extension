import { pageKey, loadDraft, saveDraft, codexLink, mapText } from './drafts.js';
import { layoutTools } from './layout.js';
import { saveSelection } from './selection-export.js';
import { setupTour } from './tour.js';
import { contactSheet } from './capture.js';
import {
  handoff,
  display,
  labels,
  names,
  recordChange,
  isCSS,
  groups,
  messageEdit,
} from './handoff.js';
import { setupNumberScrubbing } from '../../vendor/devstyle.js';
import { styleSheet } from '../sheet.js';
import { setupHints } from './hints.js';
import { colorPicker, colorParts } from './colors.js';
const $ = (s) => document.querySelector(s),
  I = (k) => GLYPHS[k] || '',
  esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
let port,
  tab,
  win,
  info,
  mode = 'own',
  design = true,
  before = false,
  review = false,
  source,
  styles = [],
  back = [],
  forward = [],
  gesture = '',
  timer,
  prev = '',
  serial = 0;
const area = $('#rest');
let draftKey = '',
  picture = null,
  captureId = 0,
  peeking = false,
  pressTimer,
  pressActive = false;
let site = '',
  remembered = false,
  shortcut = '';
function sitePattern(url) {
  const u = new URL(url);
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname) return '';
  return u.protocol + '//' + u.hostname + '/*';
}
function reflectSite() {
  $('#site span').textContent = remembered ? '取消记住此站' : '记住此站';
  $('#webSite span').textContent = (remembered ? '已记住 · ' : '') + (source?.name || '');
  $('#webSite').title = $('#site').title =
    (remembered ? '取消自动连接 ' : '允许侧栏自动连接 ') + site;
  $('#site').setAttribute('aria-pressed', String(remembered));
}
async function toggleSite() {
  const origin = site,
    session = serial;
  if (!origin || !source) return;
  if ($('#menu').matches(':popover-open')) $('#menu').hidePopover();
  try {
    const granted = remembered
      ? await chrome.permissions.remove({ origins: [origin] })
      : await chrome.permissions.request({ origins: [origin] });
    if (session !== serial) return;
    if (!granted) return toast('权限未更改，仍可点击扩展图标临时连接');
    remembered = !remembered;
    reflectSite();
    toast(remembered ? '已记住此站，侧栏开启时可自动连接' : '已取消记住此站');
  } catch {
    if (session === serial) toast('无法更改站点权限，请在 Chrome 扩展详情中检查');
  }
}
$('#site').onclick = toggleSite;
$('#webSite').onclick = () => $('#menu').showPopover();
chrome.commands.getAll().then((commands) => {
  shortcut = commands.find((c) => c.name === '_execute_action')?.shortcut || '';
  if (shortcut) {
    $('#shortcut').textContent = '也可以按 ' + shortcut;
    if ($('#connectTitle').textContent === '在当前页启用 Framekit') $('#shortcut').hidden = false;
    $('#keyRows').insertAdjacentHTML('afterbegin', keyRow(['连接当前页', esc(shortcut)]));
  }
});
function waiting(title, reason, allowRetry = false) {
  $('#connectTitle').textContent = title;
  $('#reason').textContent = reason;
  $('#shortcut').hidden = allowRetry || !shortcut || title !== '在当前页启用 Framekit';
  $('#connect').hidden = !allowRetry;
}
const activateText =
  '点击 Chrome 工具栏的 Framekit 图标临时连接。未固定时，请在扩展程序菜单中选择它。';
function unavailable(active, error) {
  const url = active.url || '',
    message = String(error?.message || '');
  if (url.startsWith('file:') || message.includes('file://'))
    return waiting(
      '允许访问本地 HTML',
      '在 Chrome 扩展详情中开启「允许访问文件网址」，再点击工具栏图标。',
      true,
    );
  if (
    (url && !/^https?:/.test(url)) ||
    /chrome:\/\/|extensions gallery|chrome-extension:|web store/i.test(message)
  )
    return waiting('此页面受 Chrome 保护', '请切换到普通 HTTP、HTTPS 网页或本地 HTML。');
  if (/policy|administrator|enterprise/i.test(message))
    return waiting('此站点受管理策略限制', '请确认浏览器允许 Framekit 在这个站点运行。');
  if (/Cannot access|permission|access to|not allowed|host/i.test(message) || !url)
    return waiting('在当前页启用 Framekit', activateText);
  waiting('暂时无法连接', '请等页面加载完成后重试，或点击工具栏中的 Framekit 图标。', true);
}

function save() {
  if (!source || !draftKey) return;
  try {
    saveDraft(draftKey, styles, $('#intent').value);
    $('#note').classList.remove('error');
    $('#note').textContent =
      styles.length || $('#intent').value.trim() ? '草稿已存本机' : '本机自动保存';
  } catch {
    $('#note').classList.add('error');
    $('#note').textContent = '草稿保存失败，请复制改动点';
  }
}
async function ready(d, n) {
  const key = await pageKey(d.url);
  if (n !== serial) return;
  site = sitePattern(d.url);
  remembered = false;
  $('#webSite').hidden = $('#site').hidden = !site;
  delete d.url;
  source = d;
  draftKey = key;
  if (site) {
    reflectSite();
    chrome.permissions.getAll().then((data) => {
      if (n !== serial) return;
      remembered = data.origins?.includes(site) || false;
      reflectSite();
    });
  }
  styles = [];
  back = [];
  forward = [];
  before = review = peeking = false;
  gesture = '';
  $('#idle').hidden = true;
  $('#workspace').hidden = false;
  $('#export').hidden = !d.local;
  $('#note').classList.remove('error');
  $('#note').textContent = '本机自动保存';
  try {
    const saved = loadDraft(key);
    if (saved) {
      styleSheet(saved.items.filter(isCSS));
      styles = saved.items;
      $('#intent').value = saved.note;
      $('#note').textContent = '已恢复本机草稿';
    }
  } catch {
    toast('无法读取草稿，请核对本地存储');
  }
  idle();
  setMode(true);
  sync();
  tour.offer();
}
function discard() {
  captureId++;
  $('#capture span').textContent = '编号截图';
  $('#picture').hidden = $('#tip').hidden = true;
  if (picture) URL.revokeObjectURL($('#sheet').src);
  $('#sheet')?.remove();
  picture = null;
}

function toast(s) {
  $('#toast').hidden = false;
  $('#toast').textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($('#toast').hidden = true), 3100);
}
function send(type, data = {}) {
  try {
    port?.postMessage({ type, ...data });
  } catch {
    detach();
  }
}
function detach(message = '点击扩展图标连接页面。') {
  if (inspectorMenu.matches(':popover-open')) inspectorMenu.hidePopover();
  tools.reset();
  imageTask = null;
  hints.hide();
  picker.close();
  discard();
  $('#transfer').close();
  $('#shortcuts').close();
  $('#tour').close();
  if ($('#menu').matches(':popover-open')) $('#menu').hidePopover();
  clearTimeout(pressTimer);
  pressActive = peeking = false;

  showDistance({});
  draftKey = '';
  const current = port;
  port = null;
  current?.disconnect();
  tab = null;
  info = null;
  prev = '';
  mode = 'own';
  source = null;
  serial++;
  $('#toast').hidden = true;
  $('#workspace').hidden = true;
  $('#idle').hidden = false;
  site = '';
  remembered = false;
  waiting('连接当前页面', message, true);
  $('#undo').disabled = $('#redo').disabled = true;
  area.replaceChildren();
  $('#diffRows').replaceChildren();
  $('#intent').value = '';
  $('#prompt').textContent = '';
  $('#brief').textContent = '';
  $('#preview').open = false;
}
const mac = navigator.platform.includes('Mac');
const opt = mac ? '⌥' : 'Alt',
  cmd = mac ? '⌘' : 'Ctrl';
const hints = setupHints($('#actionHint'));
$('#undo').dataset.keys = mac ? '⌘ Z' : 'Ctrl Z';
$('#redo').dataset.keys = mac ? '⇧ ⌘ Z' : 'Ctrl Shift Z';
const shortcuts = [
  ['测量间距', opt, '悬停'],
  ['深入组件', cmd, opt, '悬停'],
  ['固定读数', opt, '点击'],
  ['多选', 'Shift', '点击'],
  ['对比原稿', '按住空格'],
  ['操作网页 / 取消固定', 'Esc'],
  ['选择父级', '\\'],
  ['选择子级', 'Enter'],
  ['上一个同级', 'Shift', 'Tab'],
  ['下一个同级', 'Tab'],
  ['调整数值', '左右拖动标签'],
  ['调整 10 倍', 'Shift', '拖动'],
  ['精调 0.1', opt, '拖动'],
  ['撤销', cmd, 'Z'],
  ['重做', cmd, 'Shift', 'Z'],
];
function keyRow([name, ...keys]) {
  return (
    '<div class="keyRow"><span>' +
    name +
    '</span>' +
    keys.map((k) => '<kbd>' + k + '</kbd>').join('') +
    '</div>'
  );
}
$('#keyRows').innerHTML = shortcuts.map(keyRow).join('');
function help() {
  if ($('#menu').matches(':popover-open')) $('#menu').hidePopover();
  $('#shortcuts').showModal();
}
const tour = setupTour($('#tour'), mac, {
  isPro: () => fullPanel,
  setInspector,
});
$('#showTour').onclick = () => {
  $('#menu').hidePopover();
  hints.hide();
  tour.open();
};
$('#keys').onclick = help;
$('#closeKeys').onclick = () => $('#shortcuts').close();
function idle() {
  area.replaceChildren($('#welcome').content.cloneNode(true));
  area.querySelector('.hints').innerHTML = [
    shortcuts[0],
    shortcuts[2],
    shortcuts[3],
    shortcuts[4],
    shortcuts[5],
  ]
    .map(keyRow)
    .join('');
  area.querySelector('.help').onclick = help;
  reflectEmptyMode(design);
}
async function connect(expected) {
  const [active] = await chrome.tabs.query({
    active: true,
    ...(win == null ? { currentWindow: true } : { windowId: win }),
  });
  if (!active || (typeof expected === 'number' && expected !== active.id)) return;
  win = active.windowId;
  if (tab === active.id && port) {
    if (!source) return;
    setMode(true);
    return;
  }
  detach('正在连接…');
  $('#connect').hidden = true;
  const n = serial;
  tab = active.id;
  try {
    await chrome.scripting.executeScript({ target: { tabId: active.id }, files: ['pick.js'] });
    if (serial !== n) return;
    const link = chrome.tabs.connect(tab, { name: 'framekit-lite', frameId: 0 });
    setTimeout(() => {
      if (port === link && !source) detach('页面没有响应，请在加载完成后重新连接。');
    }, 5000);
    port = link;
    link.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (port !== link) return;
      const wasReady = !!source;
      detach('页面已重新加载，请重试。');
      if (wasReady) connect(active.id);
    });
    link.onMessage.addListener((d) => {
      if (link !== port) return;
      switch (d.type) {
        case 'ready':
          ready(d, n);
          break;
        case 'text':
          update(messageEdit(styles, d.info, 'own', '@text', d.value, d.original, d.path));
          break;
        case 'warning':
          toast(d.message);
          break;
        case 'peek':
          peek(d.value);
          break;
        case 'distance':
          showDistance(d);
          break;
        case 'colorLayers':
          tools.layers(d);
          break;
        case 'selectionImage':
          receiveImage(d);
          break;
        case 'rects':
          capture(d);
          break;
        case 'route': {
          const target = tab;
          detach();
          connect(target);
          break;
        }
        case 'info':
          if (info?.own !== d.own) {
            picker.close();
            $('#tour').close();
            mode = 'own';
            area.scrollTop = 0;
            gesture = '';
            review = false;
          }
          info = d;
          paint();
          view();
          break;
        case 'removed':
          picker.close();
          info = null;
          prev = '';
          idle();
          break;
        case 'browse':
          setMode(false);
          break;
        case 'undo':
          undo();
          break;
        case 'redo':
          undo(true);
          break;
      }
    });
  } catch (e) {
    if (serial !== n) return;
    detach();
    unavailable(active, e);
  }
}
chrome.tabs.onActivated.addListener((a) => {
  if (a.windowId !== win || a.tabId === tab) return;
  detach();
  connect(a.tabId);
});
chrome.tabs.onUpdated.addListener((id, change, t) => {
  if (t.active && t.windowId === win && change.status === 'complete' && !port) connect(id);
});
chrome.runtime.onMessage.addListener((d) => {
  if (d.event === 'open' && (win == null || win === d.windowId)) connect(d.tabId);
});
let measureText = '';
function showDistance(d) {
  $('#reading').hidden = !d.locked;
  $('#distance').textContent = d.value || '';
  measureText = '';
  if (!d.locked) {
    $('#pair').textContent = '';
    return;
  }
  $('#kind').textContent = d.kind;
  $('#lockState').textContent = '已固定';
  $('#pair').textContent = d.from + '  ↔  ' + d.to;
  $('#pair').title = $('#pair').textContent;
  $('#targetParent').disabled = !d.canAscend;
  measureText = d.from + ' ↔ ' + d.to + ' · ' + d.kind + ' · ' + d.value;
}
$('#copySize').onclick = async () => {
  try {
    await navigator.clipboard.writeText(measureText);
    toast('已复制测量结果');
  } catch {
    toast('请选中测量结果手动复制');
  }
};
$('#targetParent').onclick = () => send('targetParent');
$('#unpin').onclick = () => send('resetRuler');
function setMode(on) {
  design = on;
  for (const [key, selected] of [
    ['pick', on],
    ['browse', !on],
  ]) {
    $('#' + key).classList.toggle('sel', selected);
    $('#' + key).setAttribute('aria-pressed', String(selected));
  }
  reflectEmptyMode(on);
  send('pick', { value: design });
}
function reflectEmptyMode(on) {
  const empty = area.querySelector('.empty');
  if (empty) {
    empty.querySelector('h1').textContent = on ? '点选页面上的元素' : '正在操作网页';
    empty.querySelector('p').textContent = on
      ? '选中后调整样式，双击可编辑纯文字。'
      : '点击会触发网页操作。切回「点选元素」即可调整样式。';
    empty.querySelector('.hints').hidden = !on;
    empty.querySelector('svg').outerHTML = I(on ? 'SquareDashedMousePointer' : 'Hand');
  }
}
function view() {
  area.hidden = review;
  $('#list').hidden = !review;
  $('#review').classList.toggle('on', review);
  $('#review').setAttribute('aria-expanded', String(review));
  $('#workspace').classList.toggle('reviewing', review);
}
function sync() {
  const hasVisual = styles.some((s) => s.property !== '@note');
  send('css', {
    before,
    css: before ? '' : styleSheet(styles.filter(isCSS)),
    texts: before ? [] : styles.filter((s) => s.property === '@text'),
  });
  if (info && $('#includeChildren')?.checked) send('colorLayers', { own: info.own });
  $('#comparison').hidden = !before;
  $('#original').disabled = !hasVisual;
  $('#original').setAttribute('aria-pressed', String(before));
  $('#clear').disabled = !styles.length && !$('#intent').value;
  $('#capture').disabled = $('#codex').disabled = !styles.length || before;
  $('#export').disabled = !hasVisual || before;
  $('#undo').disabled = before || !back.length;
  $('#redo').disabled = before || !forward.length;
  $('#count').textContent = styles.length;
  $('#review').title = review ? '返回属性' : '查看改动与批注';
  $('#note').title = '关闭侧栏即还原网页，重连同一地址可恢复本机草稿';

  $('#copy').disabled = !styles.length;
  $('#original').classList.toggle('on', before);
  $('#original').dataset.keys = before ? '' : '按住空格';
  $('#original').setAttribute('aria-label', before ? '回到修改稿' : '对比原稿');
  area.inert = $('#list').inert = before;
  $('#prompt').textContent = handoff(source, styles, $('#intent').value);
  $('#intent').disabled = !styles.length && !$('#intent').value;
  $('#preview').hidden = !styles.length;
  $('#handoff').hidden = !styles.length && !$('#intent').value;
  $('#diffRows').innerHTML =
    groups(styles)
      .map((row, idx) => {
        const { key, meta } = row[0];
        return (
          '<section class="group"><div class="groupTitle"><span class="num">' +
          (idx + 1) +
          '</span><b>' +
          esc(meta.label) +
          '</b><code title="' +
          esc(key) +
          '">' +
          esc(key) +
          '</code></div>' +
          row
            .map((item) => {
              const p = item.property,
                note = p === '@note',
                text = p === '@text';
              const label = note ? '批注' : text ? '文案' : labels[p] || p;
              const old = text ? item.meta.old : display(item.meta.old),
                value = text ? item.value : display(item.value);
              return (
                '<div class="change"><span>' +
                esc(label) +
                '</span><div>' +
                (note
                  ? esc(item.value)
                  : '<del>' +
                    esc(old) +
                    '</del>' +
                    I('ArrowRight') +
                    '<strong>' +
                    esc(value) +
                    '</strong>') +
                (item.token ? '<small>' + esc(item.token) + '</small>' : '') +
                '</div><button title="还原' +
                esc(label) +
                '" data-remove="' +
                styles.indexOf(item) +
                '">' +
                I('RotateCcw') +
                '</button></div>'
              );
            })
            .join('') +
          '</section>'
        );
      })
      .join('') || '<p class="emptyText">调整属性或添加批注后，改动会显示在这里。</p>';
  highlightChanges();
  refreshAnnotation();
  view();
}
function update(next, k = '') {
  if (before || !port) return;
  try {
    styleSheet(next.filter(isCSS));
  } catch {
    return toast('该选择器不支持安全导出');
  }
  if (JSON.stringify(styles) === JSON.stringify(next)) return;
  if (!k || gesture !== k) {
    back.push(styles);
    if (back.length > 80) back.shift();
  }
  gesture = k;
  forward = [];
  styles = next;
  discard();
  save();
  sync();
}
function undo(redo = false) {
  picker.close();
  const [a, b] = redo ? [forward, back] : [back, forward];
  if (!a.length || before) return;
  b.push(styles);
  styles = a.pop();
  discard();
  save();
  gesture = '';
  sync();
  paint();
}
const paddingIcons = {
  'padding-left': 'PanelLeft',
  'padding-right': 'PanelRight',
  'padding-top': 'PanelTop',
  'padding-bottom': 'PanelBottom',
};
const label = (p, t) => {
  const title = labels[p] || t;
  return (
    '<div class="field devstyle-field"><label title="' +
    title +
    '">' +
    (paddingIcons[p] ? I(paddingIcons[p]) : t) +
    '</label><input type="number" step="1" aria-label="' +
    title +
    '" title="' +
    title +
    '" data-property="' +
    p +
    '"></div>'
  );
};
const opts = (p, t, choices) =>
  '<div class="field"><label>' +
  t +
  '</label><select aria-label="' +
  t +
  '" data-property="' +
  p +
  '">' +
  choices
    .map(
      (v) =>
        '<option value="' +
        v +
        '">' +
        ({ row: '横向', column: '纵向', 'row-reverse': '横向反转', 'column-reverse': '纵向反转' }[
          v
        ] || v) +
        '</option>',
    )
    .join('') +
  '</select>' +
  I('ChevronDown') +
  '</div>';
const flowControls = () => `
  <div class="flow">
    <div class="segments flowDir" role="group" aria-label="排列方向">
      <input type="hidden" data-property="flex-direction">
      <button data-flow="natural" aria-label="普通文档流" data-hint>${I('LayoutDashboard')}</button>
      <button data-flow="column" aria-label="纵向排列" data-hint>${I('ArrowDown')}<span>纵向</span></button>
      <button data-flow="row" aria-label="横向排列" data-hint>${I('ArrowRight')}<span>横向</span></button>
      <button data-flow="grid" aria-label="网格布局" data-hint>${I('Grid2X2')}</button>
      <button class="toggle" data-flow="reverse" aria-label="反转排列顺序" data-hint>${I('ArrowRightLeft')}</button>
    </div>
    <div class="flowWrap">
      <input type="hidden" data-property="flex-wrap">
      <button class="toggle" data-flow="wrap" data-hint>${I('WrapText')}<span></span></button>
    </div>
  </div>`;
function reflectFlow() {
  const flow = area.querySelector('.flow');
  if (!flow) return;
  const direction = flow.querySelector('[data-property="flex-direction"]').value;
  const wrap = flow.querySelector('[data-property="flex-wrap"]').value;
  const v = mode === 'active' && info.selected ? info.selected : info.values;
  const flex = v.display.includes('flex'),
    grid = v.display.includes('grid');
  flow.querySelector('.flowWrap').hidden = !flex;
  const vertical = direction.startsWith('column');
  const reverse = direction.endsWith('-reverse');
  const name = vertical ? '换列' : '换行';
  for (const button of flow.querySelectorAll('[data-flow]')) {
    const action = button.dataset.flow;
    let pressed;
    if (action === 'natural') pressed = !flex && !grid;
    else if (action === 'grid') pressed = grid;
    else if (action === 'wrap') {
      pressed = wrap ? wrap !== 'nowrap' : 'mixed';
      const label = wrap === 'wrap-reverse' ? '反向' + name : wrap ? name : '混合';
      button.querySelector('span').textContent = label;
      button.setAttribute('aria-label', '自动' + name);
      button.dataset.hint =
        (pressed === true ? '关闭' : '开启') +
        '自动' +
        name +
        (vertical ? ' · 高度不足时移到下一列' : ' · 宽度不足时移到下一行');
    } else if (action === 'reverse') {
      pressed = direction ? reverse : 'mixed';
      button.hidden = !flex;
      button.disabled = !direction;
    } else {
      pressed = flex && direction.startsWith(action);
    }
    button.classList.toggle('sel', pressed === true);
    button.setAttribute('aria-pressed', pressed);
  }
  flow.classList.toggle('vertical', vertical);
  flow.classList.toggle('reverse', flex && reverse);
}
function changeFlow(button) {
  if (!info || before) return;
  const action = button.dataset.flow;
  const v = mode === 'active' && info.selected ? info.selected : info.values;
  const inline = v.display.startsWith('inline');
  const flex = v.display.includes('flex');
  const grid = v.display.includes('grid');
  if (action === 'natural') {
    if (!flex && !grid) return;
    const prior = styles.find((s) => s.property === 'display' && s.key === info[mode])?.meta.old;
    return tools.batch({
      display: prior && !/flex|grid/.test(prior) ? prior : inline ? 'inline-block' : 'block',
    });
  }
  if (action === 'grid') {
    if (grid) return;
    return tools.batch({
      display: inline ? 'inline-grid' : 'grid',
      ...(v['grid-template-columns'] === 'none'
        ? { 'grid-template-columns': 'repeat(2, minmax(0, 1fr))' }
        : {}),
    });
  }
  if (!flex && ['row', 'column'].includes(action))
    return tools.batch({ display: inline ? 'inline-flex' : 'flex', 'flex-direction': action });
  const property = action === 'wrap' ? 'flex-wrap' : 'flex-direction';
  const value = area.querySelector('[data-property="' + property + '"]').value;
  let next;
  if (action === 'wrap') {
    // Switching an existing wrap-reverse off and back on should restore its line order.
    const original = styles.find((s) => s.key === info[mode] && s.property === property)?.meta.old;
    next =
      value && value !== 'nowrap'
        ? 'nowrap'
        : original === 'wrap-reverse'
          ? 'wrap-reverse'
          : 'wrap';
  } else if (action === 'reverse') {
    next = value.endsWith('-reverse') ? value.split('-')[0] : value + '-reverse';
  } else {
    next = action + (value.endsWith('-reverse') ? '-reverse' : '');
  }
  if (next !== value) update(recordChange(styles, info, mode, property, next));
}
const colors = (p, t) =>
  `<div class="entry">
    <button class="well" aria-label="选择${t}颜色" title="选择颜色" data-color="${p}"></button>
    <span>${t}</span><input aria-label="${t}色值" spellcheck="false" type="text" data-property="${p}">
  </div>`;
const inspectorKey = 'framekit:inspector';
const inspectorMenu = $('#inspectorMenu');
const inspectorMode = $('#inspectorMode');
const inspectorButtons = [...document.querySelectorAll('[data-inspector]')];
let fullPanel = false;
try {
  fullPanel = localStorage.getItem(inspectorKey) === 'full';
} catch {
  // Keep the switch usable for this session if storage is unavailable.
}
function reflectInspector() {
  for (const button of inspectorButtons) {
    const selected = button.dataset.inspector === (fullPanel ? 'full' : 'simple');
    button.setAttribute('aria-checked', String(selected));
    if (selected) {
      const name = button.querySelector('span').textContent;
      inspectorMode.querySelector('span').textContent = name;
      inspectorMode.setAttribute('aria-label', name + '面板，切换属性面板');
    }
  }
}
reflectInspector();
inspectorMode.onkeydown = (e) => {
  if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  inspectorMenu.showPopover();
  inspectorButtons[e.key === 'ArrowDown' ? 0 : 1].focus();
};
inspectorMenu.ontoggle = () => {
  if (inspectorMenu.matches(':popover-open') && !inspectorMenu.contains(document.activeElement))
    inspectorMenu.querySelector('[aria-checked="true"]').focus();
};
inspectorMenu.onkeydown = (e) => {
  if (e.key === 'Tab') {
    inspectorMenu.hidePopover();
    inspectorMode.focus();
    return;
  }
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const index = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - inspectorButtons.indexOf(e.target);
  inspectorButtons[index]?.focus();
};
function setInspector(mode) {
  const full = mode === 'full';
  if (fullPanel === full) return;
  fullPanel = full;
  try {
    localStorage.setItem(inspectorKey, mode);
  } catch {
    toast('面板选择仅在本次打开期间生效');
  }
  reflectInspector();
  gesture = '';
  if (!fullPanel) tools.reset(true);
  review = false;
  view();
  paint();
  area.scrollTop = 0;
}
for (const button of inspectorButtons) {
  button.onclick = () => {
    inspectorMenu.hidePopover();
    inspectorMode.focus();
    setInspector(button.dataset.inspector);
  };
}
const folded = new Set(['描边', '效果', '选区颜色', '布局参考线', '导出']);
const tools = layoutTools({
  I,
  label,
  colors,
  part,
  area,
  toast,
  update,
  send,
  saveImage: requestImage,
  get: () => ({
    info,
    mode,
    styles,
    v: mode === 'active' && info.selected ? info.selected : info.values,
  }),
  choose(value, changes) {
    picker.show({
      value,
      preview: (v) =>
        send('css', {
          before: false,
          css: styleSheet((v ? changes(v) : styles).filter(isCSS)),
          texts: styles.filter((s) => s.property === '@text'),
        }),
      apply: (v, token) => update(changes(v, token)),
    });
  },
});
let imageTask,
  imageID = 0;
function requestImage(format, factor) {
  if (
    !info ||
    !port ||
    imageTask ||
    ($('#capture').disabled && $('#capture span').textContent === '截图中…')
  )
    return;
  const id = ++imageID;
  imageTask = { id, format, factor, link: port, own: info.own };
  send('image', { id });
  setTimeout(() => {
    if (imageTask?.id === id) {
      imageTask = null;
      send('measured');
      toast('导出超时，请重试');
    }
  }, 5000);
}
async function receiveImage(data) {
  const task = imageTask;
  if (!task || task.id !== data.id) return;
  try {
    const current = async () =>
      (await chrome.tabs.query({ active: true, windowId: win }))[0]?.id === tab &&
      port === task.link &&
      imageTask === task &&
      info?.own === task.own &&
      data.own === task.own;
    const filename = await saveSelection(data.rect, task.format, task.factor, current, win);
    if (filename) toast('已导出 ' + filename);
  } catch (e) {
    if (task.link === port)
      toast(e.message.includes('activeTab') ? '请点击扩展图标授权当前页' : e.message);
  } finally {
    if (imageTask === task) {
      imageTask = null;
      send('measured');
    }
  }
}
function part(name, fields, badge = '') {
  return (
    '<details class="block properties" data-section="' +
    name +
    '" ' +
    (folded.has(name) ? '' : 'open') +
    '><summary>' +
    name +
    badge +
    I('ChevronDown') +
    '</summary><div class="grid">' +
    fields +
    '</div></details>'
  );
}
area.addEventListener(
  'toggle',
  (e) => {
    const k = e.target.dataset.section;
    if (k && e.target.isConnected) e.target.open ? folded.delete(k) : folded.add(k);
  },
  true,
);
function highlightChanges() {
  if (!info) return;
  for (const input of area.querySelectorAll('[data-property]')) {
    const p = input.dataset.property;
    const line = p === 'thickness' || p === 'ink';
    const item = styles.find(
      (s) =>
        s.key === (line ? info.active + '::after' : info[mode]) &&
        s.property === (line ? (p === 'ink' ? 'background-color' : 'height') : p),
    );
    const field = input.parentElement;
    field.classList.toggle('edited', !!item);
    let reset = field.querySelector('.reset');
    if (item) {
      if (!reset) {
        reset = document.createElement('button');
        reset.className = 'reset';
        reset.innerHTML = I('RotateCcw');
        field.append(reset);
      }
      reset.title =
        '还原' + (labels[item.property] || item.property) + '为 ' + display(item.meta.old);
      reset.setAttribute('aria-label', reset.title);
      reset.onclick = () => update(styles.filter((s) => s !== item));
    } else reset?.remove();
  }
}
function refreshAnnotation() {
  const field = $('#annotation');
  if (!info || !field) return;
  const saved = styles.find((s) => s.key === info[mode] && s.property === '@note')?.value || '';
  if (document.activeElement !== field) field.value = saved;
}
function paint() {
  if (!info) return;
  if ((mode === 'active' && !info.active) || (mode === 'group' && info.count < 2)) mode = 'own';
  const a = info,
    v = mode === 'active' && a.selected ? a.selected : a.values;
  const advanced = fullPanel && !!v.position && !!v['flex-wrap'];
  const flex = v.display?.includes('flex');
  const grid = v.display?.includes('grid');
  // Edit the main axis without overwriting the other gap or introducing
  // a shorthand that could override edits made in the full inspector.
  const axisGap = v['flex-direction']?.startsWith('column') ? 'row-gap' : 'column-gap';
  const key = [
    fullPanel,
    advanced,
    !advanced && flex && axisGap,
    a.own,
    mode,
    a.hasLine,
    v.display,
    a.count,
    a.active,
    a.group,
  ].join('/');
  if (key !== prev) {
    picker.close();
    prev = key;
    const scopes = [
      ['own', '当前'],
      ...(a.count > 1 ? [['group', '同类 ' + a.count]] : []),
      ...(a.active ? [['active', '选中态']] : []),
    ];
    let pane = `<section class="block identity">
        <div class="who">
          <button id="layerName" aria-controls="selector" aria-expanded="false" data-hint>
            ${I(['h1', 'h2', 'h3', 'p', 'span'].includes(a.tag) ? 'Type' : 'Layers')}<b></b>${I('ChevronDown')}
          </button>
          <div class="layerNav" role="group" aria-label="切换图层">
            <button data-nav="parent" aria-label="选中父级" data-hint data-keys="&#92;">${I('ArrowUpToLine')}</button>
            <button data-nav="prev" aria-label="上一个同级图层" data-hint data-keys="Shift Tab">${I('ChevronLeft')}</button>
            <span id="position" data-hint></span>
            <button data-nav="next" aria-label="下一个同级图层" data-hint data-keys="Tab">${I('ChevronRight')}</button>
          </div>
        </div>
        <code hidden id="selector" tabindex="0" aria-label="CSS 选择器">${esc(a[mode])}</code>`;
    const directionFocused = document.activeElement?.matches(
      'select[data-property="flex-direction"]',
    );
    const focusedNav = document.activeElement?.matches('[data-nav]:focus-visible')
      ? document.activeElement.dataset.nav
      : '';
    hints.hide();
    if (scopes.length > 1)
      pane +=
        '<div class="segments">' +
        scopes
          .map(
            ([k, t]) =>
              '<button data-mode="' +
              k +
              '" title="' +
              {
                own: '只修改当前选择',
                group: '修改所有匹配该选择器的同类元素',
                active: '仅修改处于选中状态的元素',
              }[k] +
              '" aria-pressed="' +
              (mode === k) +
              '" class="' +
              (mode === k ? 'sel' : '') +
              '">' +
              t +
              '</button>',
          )
          .join('') +
        '</div>';
    pane += '</section>';
    if (advanced) {
      pane += tools.position() + tools.layout(flowControls()) + tools.appearance();
    } else {
      let spacing = '';
      if (flex) {
        spacing =
          opts('flex-direction', '方向', ['row', 'column', 'row-reverse', 'column-reverse']) +
          label(axisGap, '间距');
      } else if (grid) {
        spacing = label('column-gap', '列间距') + label('row-gap', '行间距');
      }
      pane += part(
        '布局',
        label('width', 'W') +
          label('height', 'H') +
          spacing +
          '<div class="caption">内边距</div>' +
          label('padding-left', '左') +
          label('padding-right', '右') +
          label('padding-top', '上') +
          label('padding-bottom', '下'),
      );
      pane += part(
        '外观',
        label('opacity', '不透明度') +
          label('border-radius', '圆角') +
          colors('background-color', '填充'),
      );
    }
    pane += part(
      '文字',
      label('font-size', '字号') +
        opts('font-weight', '字重', [100, 200, 300, 400, 500, 600, 700, 800, 900]) +
        label('line-height', '行高') +
        label('letter-spacing', '字距') +
        colors('color', '文字'),
    );
    if (a.hasLine)
      pane += part('选中指示线', label('thickness', '高度') + '' + colors('ink', '颜色'));
    if (advanced) pane += tools.extras();
    const noteLabel =
      '为' +
      (mode === 'group' ? '同类元素' : mode === 'active' ? '选中态' : '当前选择') +
      '添加批注';
    pane += `<div class="block noteBlock"><label class="noteField">
      ${I('MessageSquarePlus')}
      <textarea id="annotation" rows="1" maxlength="800" aria-label="${noteLabel}" placeholder="${noteLabel}…"></textarea>
    </label></div>`;
    area.innerHTML = pane;
    if (directionFocused)
      area.querySelector('select[data-property="flex-direction"]')?.focus({ preventScroll: true });
    if (focusedNav)
      area.querySelector('[data-nav="' + focusedNav + '"]')?.focus({ preventScroll: true });
    setupNumberScrubbing(area);
    for (const f of area.querySelectorAll('.devstyle-field')) {
      const label = f.querySelector('label'),
        input = f.querySelector('input');
      label.title = input.title + ' · ' + label.title;
      if (input.dataset.property === 'opacity') {
        input.min = 0;
        input.max = 100;
        input.insertAdjacentHTML('afterend', '<span class="suffix">%</span>');
      }
    }
    refreshAnnotation();
  }
  area.querySelector('.who b').textContent =
    mode === 'active'
      ? '选中态 · ' + (a.activeLabel || '未激活')
      : mode === 'group'
        ? '同类 · ' + a.count + ' 个图层'
        : a.number > 1
          ? a.text
          : a.shortName ||
            (Object.hasOwn(names, a.role)
              ? names[a.role]
              : Object.hasOwn(names, a.tag)
                ? names[a.tag]
                : a.tag === 'svg'
                  ? '图标'
                  : '图层');
  highlightChanges();
  const mixed = mode === 'active' ? [] : ((mode === 'group' ? a.mixedGroup : a.mixed) ?? []);
  for (const el of area.querySelectorAll('[data-property]')) {
    if (el === document.activeElement) continue;
    el.removeAttribute('aria-invalid');
    const p = el.dataset.property,
      val = v[p] || a[p] || '';
    if (mixed.includes(p)) {
      el.value = '';
      el.placeholder = '混合';
      if (el.type === 'text')
        el.parentElement.querySelector('.well').style.setProperty('--swatch', 'transparent');
      if (el.tagName === 'SELECT') {
        if (!el.querySelector('option[value=""]')) {
          const option = new Option('混合', '');
          option.disabled = true;
          el.prepend(option);
        }
        el.value = '';
      }
      continue;
    }
    if (el.type === 'number') {
      if (['border-width', 'border-radius'].includes(p) && val.includes(' ')) {
        el.value = '';
        el.placeholder = '混合';
        continue;
      }
      const n = parseFloat(val);
      el.value = isFinite(n) ? +(n * (p === 'opacity' ? 100 : 1)).toFixed(2) : '';
      el.placeholder = isFinite(n) ? '' : val === 'normal' ? '默认' : val;
    } else if (el.type === 'text') {
      const { hex, alpha } = colorParts(val);
      const color = el.parentElement.querySelector('.well');
      color.style.setProperty('--swatch', val);
      color.title = display(val) + ' · 选择颜色';
      el.value = alpha === 1 ? hex : alpha ? val : 'transparent';
    } else el.value = val;
  }
  reflectFlow();
  tools.refresh();
  // An open tab can still be running the 1.4 reader. It supports navigation
  // commands but sends no sibling positions. Keep that optional UI independent.
  const nav = a.nav;
  const hasPosition = Number.isInteger(nav?.index) && Number.isInteger(nav?.total);
  $('[data-nav=parent]').disabled = nav?.parent === false;
  const single = hasPosition && nav.total < 2;
  const position = $('#position');
  position.hidden = !hasPosition || single;
  position.textContent = position.hidden ? '' : nav.index + ' / ' + nav.total;
  position.dataset.hint = position.hidden
    ? ''
    : '同级图层 · 第 ' + nav.index + ' 个，共 ' + nav.total + ' 个';
  for (const btn of area.querySelectorAll('[data-nav=prev],[data-nav=next]')) btn.hidden = single;
  $('.layerNav').hidden = single && nav.parent === false;
}
function change(el) {
  if (!info) return;
  let property = el.dataset.property || el.dataset.color,
    value = el.value,
    scope = mode;
  if (!property || !value) return;
  el.removeAttribute('aria-invalid');
  if (['thickness', 'ink'].includes(property)) {
    scope = 'line';
    property = property === 'ink' ? 'background-color' : 'height';
  }
  if (property === 'opacity') {
    value = String(Math.min(100, Math.max(0, +value)));
    if (+el.value !== +value) el.value = value;
  }
  if (el.type === 'number' && property === 'border-radius' && tools.unifyRadius(value)) return;
  if (
    el.type === 'number' &&
    ['width', 'height'].includes(property) &&
    tools.resize(property, +value)
  )
    return;
  if (el.type === 'number')
    value =
      property === 'opacity' ? String(Math.min(100, Math.max(0, +value)) / 100) : value + 'px';
  if (el.type === 'text' && /^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value.trim()))
    value = '#' + value.trim();
  if (/[<>{};]|url\s*\(/i.test(value) || !CSS.supports(property, value)) {
    el.setAttribute('aria-invalid', 'true');
    return toast('数值或颜色格式无效，请重新输入');
  }
  update(
    recordChange(styles, info, scope, property, value),
    (scope === 'line' ? info.active + '::after' : info[scope]) + property,
  );
}
area.oninput = (e) => {
  if (e.target.hasAttribute('data-tool')) {
    if (e.target.type === 'number') tools.change(e.target);
    return;
  }
  if (e.target.id === 'annotation') {
    update(messageEdit(styles, info, mode, '@note', e.target.value), info[mode] + '@note');
    if (document.activeElement === e.target) e.target.scrollIntoView({ block: 'nearest' });
    return;
  }
  if (e.target.type !== 'text') change(e.target);
};
area.onchange = (e) => {
  if (e.target.hasAttribute('data-tool')) {
    if (e.target.type !== 'number') tools.change(e.target);
    gesture = '';
    return;
  }
  if (e.target.type === 'text') change(e.target);
  gesture = '';
};
area.addEventListener('focusin', (e) => {
  if (e.target.id === 'annotation') {
    gesture = '';
    e.target.scrollIntoView({ block: 'nearest' });
  }
  if (['number', 'text'].includes(e.target.type)) {
    e.target.select();
    gesture = '';
  }
});
area.addEventListener('focusout', (e) => {
  if (e.target.id === 'annotation') queueMicrotask(refreshAnnotation);
  e.target.removeAttribute('aria-invalid');
  setTimeout(paint, 100);
});
area.addEventListener(
  'pointerdown',
  (e) => {
    if (e.target.closest('.reset') || (!e.metaKey && !e.ctrlKey)) return;
    const field = e.target.closest('.edited');
    if (!field || !info) return;
    const p = field.querySelector('[data-property]').dataset.property;
    const key = ['ink', 'thickness'].includes(p) ? info.active + '::after' : info[mode];
    const prop = p === 'ink' ? 'background-color' : p === 'thickness' ? 'height' : p;
    e.preventDefault();
    e.stopImmediatePropagation();
    document.activeElement?.blur();
    update(styles.filter((s) => s.key !== key || s.property !== prop));
  },
  true,
);
const picker = colorPicker();
function editColor(property) {
  const line = property === 'ink',
    scope = line ? 'line' : mode;
  const prop = line ? 'background-color' : property;
  const value = line ? info.ink : (mode === 'active' ? info.selected : info.values)?.[prop];
  const baseline = info;
  const changes = (v, token) => recordChange(styles, baseline, scope, prop, v, token);
  picker.show({
    value,
    preview: (v) =>
      send('css', {
        before: false,
        css: styleSheet((v ? changes(v) : styles).filter(isCSS)),
        texts: styles.filter((s) => s.property === '@text'),
      }),
    apply: (v, token) => update(changes(v, token)),
  });
}
area.onclick = (e) => {
  if (e.target.closest('#layerName')) {
    const code = $('#selector');
    code.hidden = !code.hidden;
    $('#layerName').setAttribute('aria-expanded', String(!code.hidden));
    return;
  }
  const d = e.target.closest('button')?.dataset;
  if (d?.action) return tools.click(d.action);
  if (d?.flow) {
    if (!e.metaKey && !e.ctrlKey) changeFlow(e.target.closest('button'));
    return;
  }
  if (d?.color) return editColor(d.color);
  if (d?.mode) {
    gesture = '';
    mode = d.mode;
    paint();
  }
  if (d?.nav) send('nav', { which: d.nav });
};
$('#list').onclick = (e) => {
  let k = e.target.closest('button')?.dataset.remove;
  if (k != null) update(styles.filter((s, i) => i !== +k));
};
document.onkeydown = (e) => {
  if (e.key === 'Escape' && hints.visible()) {
    hints.hide();
    return;
  }
  if (
    picker.open ||
    $('#transfer').open ||
    $('#shortcuts').open ||
    $('#tour').open ||
    $('#menu').matches(':popover-open') ||
    inspectorMenu.matches(':popover-open')
  )
    return;
  if (e.target.matches('textarea')) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.key === '?' && !e.target.matches('input,select')) {
    help();
    return;
  }
  if (e.code === 'Space' && source && !e.target.matches('button,input,select,summary')) {
    e.preventDefault();
    if (!e.repeat) peek(true);
    return;
  }
  if (e.key === 'Enter' && e.target.matches('input')) e.target.blur();
  if (e.key === 'Escape') {
    if (e.target.closest('.identity') && !$('#selector').hidden) {
      $('#selector').hidden = true;
      $('#layerName').setAttribute('aria-expanded', 'false');
      $('#layerName').focus();
    } else if (e.target.matches('input,select')) e.target.blur();
    else if (review) {
      review = false;
      view();
    } else if (!$('#reading').hidden) send('resetRuler');
    else setMode(false);
  }
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && !e.target.matches('input')) {
    e.preventDefault();
    undo(e.shiftKey);
  }
};
$('#quit').onclick = () => {
  detach();
  window.close();
};
$('#connect').onclick = connect;
$('#undo').onclick = () => undo();
$('#redo').onclick = () => undo(true);
$('#pick').onclick = () => {
  review = false;
  view();
  setMode(true);
};
$('#back').onclick = () => {
  review = false;
  view();
  $('#review').focus();
};
$('#browse').onclick = () => setMode(false);
$('.modes').onkeydown = (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  const target = $(e.key === 'ArrowLeft' ? '#pick' : '#browse');
  target.focus();
  target.click();
};
function peek(value) {
  if (value) {
    if (picker.open || before || !source || !styles.some((s) => s.property !== '@note')) return;
    peeking = true;
  } else if (!peeking) return;
  before = peeking = value;
  sync();
}
document.onkeyup = (e) => {
  if (e.code === 'Space') peek(false);
};
window.addEventListener('blur', () => {
  clearTimeout(pressTimer);
  peek(false);
});
$('#original').onpointerdown = (e) => {
  if (e.button || before) return;
  pressActive = false;
  e.currentTarget.setPointerCapture(e.pointerId);
  pressTimer = setTimeout(() => {
    pressActive = true;
    peek(true);
  }, 230);
};
$('#original').onpointerup = $('#original').onpointercancel = () => {
  clearTimeout(pressTimer);
  if (pressActive) peek(false);
};
$('#original').onclick = (e) => {
  if (pressActive && e.detail) {
    pressActive = false;
    return;
  }
  peeking = false;
  before = !before;
  sync();
};
$('#return').onclick = () => {
  before = peeking = false;
  sync();
};
$('#clear').onclick = () => {
  if (!confirm('清空本页草稿和批注并还原页面？')) return;
  styles = [];
  back = [];
  forward = [];
  gesture = '';
  $('#intent').value = '';
  discard();
  save();
  sync();
};
$('#review').onclick = () => {
  review = !review;
  view();
};
$('#intent').oninput = () => {
  save();
  $('#prompt').textContent = handoff(source, styles, $('#intent').value);
};
$('#copy').onclick = async () => {
  const text = handoff(source, styles, $('#intent').value);
  if (!text) return;
  const count = styles.length;
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制 ' + count + ' 项改动，可粘贴给 AI');
  } catch {
    review = true;
    view();
    $('#preview').open = true;
    const pre = $('#prompt');
    pre.textContent = text;
    pre.scrollIntoView({ block: 'nearest' });
    getSelection().selectAllChildren(pre);
    toast('剪贴板不可用，按 ⌘C 或 Ctrl+C 复制');
  }
};
$('#export').onclick = () => {
  if (source?.local) {
    toast('请选择当前页面的原始 HTML 文件，导出到下载目录');
    $('#source').click();
  }
};
$('#source').onchange = async (e) => {
  const file = e.target.files[0],
    session = serial;
  e.target.value = '';
  if (!file || !source?.local) return;
  if (file.name !== source.name) return toast('请选择同名原文件 ' + source.name);
  try {
    const { readSource } = await import('./parser.js');
    const model = readSource(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()),
    );
    if (session !== serial) return;
    const css = styles.filter(isCSS);
    const all = model.styles
      .filter((r) => !css.some((t) => t.key === r.key && t.property === r.property && !r.media))
      .concat(css.map(({ key, property, value }) => ({ key, property, value })));
    const out = model.save({ styles: all, text: mapText(model, styles) }),
      url = URL.createObjectURL(new Blob([out], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name.replace(/\.html?$/i, '') + '-edited.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('已导出副本，请检查下载记录');
  } catch (e) {
    toast(e.message);
  }
};
$('#capture').onclick = () => {
  if (imageTask) return;
  const id = ++captureId;
  $('#capture').disabled = true;
  $('#capture span').textContent = '截图中…';
  send('measure', { id, keys: groups(styles).map((row) => row[0].key) });
  setTimeout(() => {
    if (id === captureId) $('#capture span').textContent = '编号截图';
    if (id === captureId && $('#capture').disabled && !before) {
      send('measured');
      $('#capture').disabled = !styles.length;
      captureId++;
      toast('截图超时，请重试');
    }
  }, 4500);
};
async function capture(d) {
  const link = port;
  try {
    if (d.id !== captureId || before) return;
    if (!d.rects.length) return toast('改动区域不在当前屏幕，请滚动到对应位置再截图');
    const current = async () =>
      (await chrome.tabs.query({ active: true, windowId: win }))[0]?.id === tab &&
      d.id === captureId &&
      !before;
    if (!(await current())) return;
    const data = await chrome.tabs.captureVisibleTab(win, { format: 'png' });
    if (!(await current())) return;
    const blob = await contactSheet(data, d);
    if (!(await current())) return;
    discard();
    picture = blob;
    const image = new Image();
    image.id = 'sheet';
    image.alt = '可见改动的编号截图';
    image.src = URL.createObjectURL(blob);
    $('#picture').prepend(image);
    $('#picture').hidden = $('#tip').hidden = false;
    const n = Math.min(d.rects.length, 20),
      total = groups(styles).length;
    $('#coverage').textContent =
      '已截取 ' +
      n +
      ' / ' +
      total +
      ' 组 · 仅含屏内局部' +
      (n < total ? '，其余请滚动后另截' : '');
    $('#coverage').classList.toggle('error', n < total);
    $('#picture').scrollIntoView({ block: 'nearest' });
  } catch (e) {
    if (link === port)
      toast(
        e.message.includes('尺寸')
          ? e.message
          : '截图需要当前页授权，请先点击工具栏的 Framekit 图标',
      );
  } finally {
    if (link === port) {
      send('measured');
      $('#capture span').textContent = '编号截图';
      $('#capture').disabled = !styles.length || before;
    }
  }
}
$('#copyImage').onclick = async () => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
    toast('已复制编号截图');
  } catch {
    toast('无法复制图片，请下载 PNG');
  }
};
$('#downloadImage').onclick = () => {
  const a = document.createElement('a');
  a.href = $('#sheet').src;
  a.download = 'Framekit-changes.png';
  a.click();
};
$('#discard').onclick = discard;
$('#codex').onclick = () => {
  $('#brief').textContent = handoff(source, styles, $('#intent').value);
  $('#transfer').showModal();
};
$('#cancelTransfer').onclick = () => $('#transfer').close();
$('#launch').onclick = () => {
  const link = codexLink($('#brief').textContent);
  $('#transfer').close();
  if (link.length > 30000) return toast('清单较长，请用「复制改动点」粘贴到 Codex');
  const a = document.createElement('a');
  a.href = link;
  a.rel = 'noreferrer';
  a.click();
  toast('若未打开桌面端，请用「复制改动点」');
};
connect();
