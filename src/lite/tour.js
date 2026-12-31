// Keep the guide separate from per-page drafts and from extension version updates.
export function setupTour(dialog, mac, { isPro, setInspector }) {
  const seenKey = 'framekit:tour:seen';
  const steps = [...dialog.querySelectorAll('section')];
  const previous = dialog.querySelector('#tourPrev');
  const next = dialog.querySelector('#tourNext');
  const skip = dialog.querySelector('#tourSkip');
  const title = dialog.querySelector('#tourLabel');
  const close = dialog.querySelector('#tourClose');
  const modes = dialog.querySelectorAll('[name="tourMode"]');
  for (const mode of modes) mode.onchange = () => setInspector(mode.value);
  const modeButton = document.getElementById('inspectorMode');
  const progress = dialog.querySelector('#tourIndex');
  let first = 0;
  let index = 0;
  let offered = false;
  dialog.querySelector('#tourModifier').textContent = mac ? 'Option' : 'Alt';
  dialog.querySelector('kbd').textContent = mac ? '⌥ Option' : 'Alt';

  function positionTip() {
    const bottom = modeButton.getBoundingClientRect().bottom;
    dialog.style.setProperty('--tip-top', bottom + 15 + 'px');
  }
  const showingTip = () => dialog.open && dialog.classList.contains('spotlight');
  window.addEventListener('resize', () => {
    if (showingTip()) positionTip();
  });
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (showingTip() && !dialog.contains(event.target)) dialog.close();
    },
    true,
  );
  document.addEventListener('focusin', (event) => {
    if (showingTip() && !dialog.contains(event.target) && event.target !== modeButton)
      dialog.close();
  });
  modeButton.addEventListener('click', () => {
    if (showingTip()) dialog.close();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (showingTip() && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dialog.close();
        modeButton.focus();
      }
    },
    true,
  );
  function go(i) {
    const last = i === steps.length - 1;
    index = i;
    steps.forEach((step, n) => (step.hidden = n !== i));
    progress.hidden = first > 0;
    progress.textContent = i + 1 + ' / ' + steps.length;
    title.textContent = last ? '选择面板模式' : '快速上手';
    next.textContent = last ? '完成' : '下一步';
    skip.hidden = last;
    close.hidden = !last;
    if (last) {
      for (const mode of modes) mode.checked = mode.value === (isPro() ? 'full' : 'simple');
    }
    if (i === first && document.activeElement === previous) next.focus();
    previous.hidden = i === first;
    if (dialog.open && last === dialog.classList.contains('spotlight')) return;
    dialog.close();
    dialog.classList.toggle('spotlight', last);
    if (last) {
      positionTip();
      dialog.show();
      title.focus({ preventScroll: true });
    } else dialog.showModal();
  }
  function open(proOnly = false) {
    first = proOnly ? steps.length - 1 : 0;
    go(first);
  }
  previous.onclick = () => go(index - 1);
  next.onclick = () => {
    if (index < steps.length - 1) return go(index + 1);
    dialog.close();
  };
  skip.onclick = close.onclick = () => dialog.close();
  dialog.onkeydown = (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input')) return;
    if (e.key === 'ArrowLeft' && index > first) go(index - 1);
    if (e.key === 'ArrowRight' && index < steps.length - 1) go(index + 1);
  };
  return {
    open,
    offer() {
      if (offered) return;
      offered = true;
      try {
        const seen = localStorage.getItem(seenKey);
        if (seen === '2') return;
        localStorage.setItem(seenKey, '2');
        if (seen) return open(true);
      } catch {
        // If storage is unavailable, keep the guide accessible from the menu.
        return;
      }
      open();
    },
  };
}
