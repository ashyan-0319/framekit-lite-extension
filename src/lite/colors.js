import { setupPalette } from './palette.js';
// Read exact RGB channels even for nearly transparent colors. Canvas is
// only needed for the wide-gamut formats that pages may use.
const clamp = (n) => Math.max(0, Math.min(1, n));
const toHex = (rgb) =>
  '#' +
  rgb
    .map((x) => Math.round(x).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
export function colorParts(value) {
  let rgb,
    alpha = 1;
  if (/^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(value)) {
    let s = value.slice(1);
    if (s.length < 5) s = [...s].map((c) => c + c).join('');
    const bytes = s.match(/../g).map((x) => parseInt(x, 16));
    rgb = bytes.slice(0, 3);
    if (bytes.length === 4) alpha = bytes[3] / 255;
  } else if (/^rgba?\([\d,.\s]+\)$/.test(value)) {
    const parts = value
      .slice(value.indexOf('(') + 1, -1)
      .split(',')
      .map(Number);
    rgb = parts.slice(0, 3);
    alpha = parts[3] ?? 1;
  } else {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = value || 'transparent';
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    rgb = [r, g, b];
    alpha = a / 255;
  }
  return { rgb, alpha, hex: toHex(rgb) };
}
function hsv([r, g, b]) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const hue = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(hue * 60 + 360) % 360, max ? d / max : 0, max / 255];
}
function channels(h, s, v) {
  return [5, 3, 1].map((n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * v * (1 - s * clamp(Math.min(k, 4 - k))));
  });
}
const $ = (id) => document.getElementById(id);
const percent = (a) => +(100 * a).toFixed(2);
export function colorPicker() {
  const dialog = $('picker'),
    plane = $('plane'),
    hex = $('hex'),
    alpha = $('alpha'),
    amount = $('percent'),
    hue = $('hue'),
    apply = $('applyColor');
  let edit,
    h,
    s,
    v,
    a,
    hexAlpha,
    draft,
    previewing = false;
  const palette = setupPalette({
    choose: commit,
    reset() {
      resetPreview();
      read(edit.value);
      if (!a) a = 1;
      draw();
    },
    custom() {
      hex.focus();
      hex.select();
    },
  });
  function resetPreview() {
    if (previewing) edit.preview(null);
    previewing = false;
  }
  function close() {
    if (!dialog.open) return;
    resetPreview();
    palette.close();
    dialog.close();
    edit = null;
  }
  function commit(value, token) {
    const current = edit;
    close();
    current.apply(value, token);
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  dialog.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    if (e.key === 'Enter' && [hex, amount].includes(e.target)) apply.click();
  };
  dialog.onpointerdown = (e) => {
    const r = dialog.getBoundingClientRect();
    if (
      e.target === dialog &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      close();
  };
  $('dismiss').onclick = $('cancelColor').onclick = close;
  function read(value) {
    const c = colorParts(value);
    [h, s, v] = hsv(c.rgb);
    a = c.alpha;
    return toHex([...c.rgb, a * 255]);
  }
  function preview() {
    previewing = true;
    edit.preview(draft);
  }
  function draw(from) {
    const rgb = channels(h, s, v),
      code = toHex(rgb);
    const color = a === 1 ? code : 'rgba(' + rgb.join(', ') + ', ' + +a.toFixed(5) + ')';
    plane.style.backgroundColor = toHex(channels(h, 1, 1));
    plane.firstElementChild.style.left = s * 100 + '%';
    plane.firstElementChild.style.top = (1 - v) * 100 + '%';
    plane.title = '饱和度 ' + Math.round(s * 100) + '% · 明度 ' + Math.round(v * 100) + '%';
    $('sampleColor').style.setProperty('--swatch', color);
    alpha.style.setProperty('--solid', code);
    hue.value = h;
    alpha.value = a * 100;
    if (from !== hex) {
      hex.value = code.slice(1);
      hexAlpha = a;
    }
    if (from !== amount) amount.value = percent(a);
    apply.disabled = !from;
    hex.removeAttribute('aria-invalid');
    amount.removeAttribute('aria-invalid');
    $('sampleColor').title = color;
    if (from) {
      draft = color;
      preview();
    } else draft = null;
  }
  function invalid(el) {
    el.setAttribute('aria-invalid', 'true');
    apply.disabled = true;
  }
  hex.oninput = () => {
    const code = hex.value.trim().replace(/^#/, '');
    if (!/^(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(code)) return invalid(hex);
    const c = colorParts('#' + code);
    [h, s, v] = hsv(c.rgb);
    // The fourth digit is a temporary alpha while typing a six-digit color.
    a = code.length === 4 || code.length === 8 ? c.alpha : hexAlpha;
    draw(hex);
  };
  amount.oninput = () => {
    if (!Number.isFinite(amount.valueAsNumber) || !amount.validity.valid) return invalid(amount);
    a = amount.valueAsNumber / 100;
    draw(amount);
  };
  alpha.oninput = () => {
    a = +alpha.value / 100;
    draw(alpha);
  };
  hue.oninput = () => {
    h = +hue.value;
    draw(hue);
  };
  function point(e) {
    const r = plane.getBoundingClientRect();
    s = clamp((e.clientX - r.x) / r.width);
    v = 1 - clamp((e.clientY - r.y) / r.height);
    draw(plane);
  }
  plane.onpointerdown = (e) => {
    if (!e.button) {
      plane.setPointerCapture(e.pointerId);
      point(e);
    }
  };
  plane.onpointermove = (e) => {
    if (plane.hasPointerCapture(e.pointerId)) point(e);
  };
  plane.onkeydown = (e) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.01;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      v = clamp(v + (e.key === 'ArrowUp' ? step : -step));
    else s = clamp(s + (e.key === 'ArrowRight' ? step : -step));
    draw(plane);
  };
  $('sample').hidden = !window.EyeDropper;
  $('sample').onclick = async () => {
    const current = edit;
    try {
      const result = await new EyeDropper().open();
      if (edit === current) {
        read(result.sRGBHex);
        draw($('sample'));
      }
    } catch {
      /* dismissed */
    }
  };
  apply.onclick = () => commit(draft);
  return {
    close,
    get open() {
      return dialog.open;
    },
    show(target) {
      edit = target;
      const currentHex = read(target.value);
      // A new fill should be visible when starting from a transparent element.
      if (!a) a = 1;
      draw();

      dialog.showModal();
      palette.open(currentHex);
    },
  };
}
