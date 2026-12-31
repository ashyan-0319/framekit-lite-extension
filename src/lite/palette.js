import sample from '../../examples/palette.json' with { type: 'json' };

const storageKey = 'framekit:palette:1';
export const maxBytes = 64 * 1024;
const validName = (s) =>
  typeof s === 'string' && s === s.trim() && /^[\p{L}\p{M}\p{N} _./-]{1,64}$/u.test(s);
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Only accept literal colors. Never pass a file's CSS, aliases or HTML to the page.
export function parsePalette(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > maxBytes)
    throw Error('色板文件不能超过 64 KB');
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    throw Error('无法解析 JSON，请检查文件格式');
  }
  if (!plain(input) || !validName(input.name) || !plain(input.colors))
    throw Error('请提供色板名称 name 和颜色表 colors，可参考示例文件');
  const entries = Object.entries(input.colors);
  if (!entries.length || entries.length > 256) throw Error('每个色板支持 1 到 256 个颜色');
  const colors = entries.map(([name, value], i) => {
    if (!validName(name)) throw Error('第 ' + (i + 1) + ' 个颜色名称无效');
    if (typeof value !== 'string' || !/^#(?:[a-f0-9]{6}|[a-f0-9]{8})$/i.test(value))
      throw Error(name + ' 需要 6 位或 8 位 Hex 色值，例如 #3857D6');
    return [name, value.toUpperCase()];
  });
  return { name: input.name, colors: Object.fromEntries(colors) };
}

export function setupPalette({ choose, reset, custom }) {
  const $ = (id) => document.getElementById(id);
  const search = $('paletteSearch'),
    list = $('swatches'),
    file = $('paletteFile');
  let palette,
    currentHex,
    session = 0;
  function switchView(show) {
    $('freeColor').hidden = show;
    $('colorActions').hidden = show;
    $('paletteView').hidden = !show;
    for (const [id, selected] of [
      ['tabFree', !show],
      ['tabPalette', show],
    ]) {
      $(id).classList.toggle('sel', selected);
      $(id).setAttribute('aria-pressed', selected);
    }
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    let found = false;
    for (const row of list.children) {
      row.hidden = !row.title.toLowerCase().includes(query);
      if (!row.hidden) found = true;
    }
    $('noColors').hidden = found || !palette;
    list.scrollTop = 0;
  }
  function render() {
    list.replaceChildren();
    search.value = '';
    $('paletteView').scrollTop = 0;
    $('paletteEmpty').hidden = !!palette;
    $('paletteBody').hidden = !palette;
    $('paletteError').textContent = '';
    if (!palette) return;
    $('paletteName').textContent = $('paletteName').title = palette.name;
    for (const [name, hex] of Object.entries(palette.colors)) {
      const row = document.createElement('button');
      row.dataset.name = name;
      row.title = name + ' · ' + hex;
      const chip = document.createElement('i');
      chip.className = 'well';
      chip.style.setProperty('--swatch', hex);
      const label = document.createElement('span');
      label.textContent = name;
      const value = document.createElement('small');
      value.textContent = hex;
      row.append(chip, label, value);
      if ((hex.length === 7 ? hex + 'FF' : hex) === currentHex)
        row.setAttribute('aria-current', 'true');
      row.onclick = () => choose(hex, name);
      list.append(row);
    }
    filter();
  }
  function replace(next) {
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {
      $('paletteError').textContent = '保存失败，请检查本机存储空间';
      return;
    }
    palette = next;
    reset();
    render();
    (palette ? search : $('importPalette')).focus();
  }
  $('tabFree').onclick = () => {
    switchView(false);
    custom();
  };
  $('tabPalette').onclick = () => switchView(true);
  search.oninput = filter;
  search.onkeydown = (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    list.querySelector('button:not([hidden])')?.click();
  };
  $('importPalette').onclick = $('replacePalette').onclick = () => file.click();
  $('removePalette').onclick = () => {
    if (confirm('移除本机色板？已应用的颜色和草稿将保留。')) replace(null);
  };
  $('samplePalette').onclick = () => replace(sample);
  $('savePalette').onclick = () => {
    const link = document.createElement('a');
    link.download = 'framekit-palette.json';
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(palette, null, 2)], { type: 'application/json' }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  };
  file.onchange = async () => {
    const incoming = file.files[0],
      current = session;
    file.value = '';
    if (!incoming) return;
    try {
      if (incoming.size > maxBytes) throw Error('色板文件不能超过 64 KB');
      const next = parsePalette(await incoming.text());
      if (session === current) replace(next);
    } catch (e) {
      if (session === current) {
        $('paletteError').textContent = e.message;
        $('paletteError').scrollIntoView({ block: 'nearest' });
      }
    }
  };
  return {
    open(hex) {
      session++;
      currentHex = hex;
      palette = null;
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) palette = parsePalette(saved);
      } catch {
        // Keep the custom picker available if local storage is disabled.
      }
      render();
      switchView(!!palette);
      if (palette) search.focus();
      else custom();
    },
    close() {
      session++;
    },
  };
}
