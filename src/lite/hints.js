// A single panel-level tooltip avoids clipping in the scrolling inspector.
export function setupHints(box) {
  let active, timer;
  const hide = () => {
    clearTimeout(timer);
    active = null;
    box.hidden = true;
  };
  const show = (target, keyboard) => {
    if (!target || active === target) return;
    const delay = keyboard ? 0 : box.hidden ? 340 : 65;
    hide();
    active = target;
    timer = setTimeout(() => {
      if (!target.isConnected || !target.getClientRects().length) return hide();
      let label = target.dataset.hint || target.getAttribute('aria-label');
      if (target.id === 'layerName') {
        const text = target.querySelector('b');
        const name = text.scrollWidth > text.clientWidth ? text.textContent + ' · ' : '';
        label =
          name +
          (target.getAttribute('aria-expanded') === 'true' ? '收起' : '查看') +
          ' CSS 选择器';
      }
      box.textContent = label;
      if (target.dataset.keys) {
        const keys = document.createElement('span');
        keys.textContent = target.dataset.keys;
        box.append(keys);
      }
      box.hidden = false;
      const r = target.getBoundingClientRect();
      const x = r.left + (r.width - box.offsetWidth) / 2;
      const below = r.bottom + 6;
      const above = r.top - box.offsetHeight - 6;
      const preferAbove = target.closest('.who') || below + box.offsetHeight > innerHeight - 6;
      box.style.left =
        Math.round(Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8))) + 'px';
      box.style.top = Math.round(preferAbove && above >= 6 ? above : below) + 'px';
    }, delay);
  };
  const control = (node) => node?.closest?.('[data-hint]');
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      const target = control(e.target);
      if (!target) hide();
      else show(target, false);
    },
    true,
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (active && !control(e.relatedTarget)) hide();
    },
    true,
  );
  document.addEventListener('focusin', (e) => {
    if (e.target.matches(':focus-visible')) show(control(e.target), true);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('click', hide, true);
  document.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide);
  return { hide, visible: () => !box.hidden };
}
