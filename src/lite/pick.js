import { theme } from './theme.js';
import { getUniqueSelector as unique, isStableClass } from '../../vendor/devstyle.js';
import { geometry, drawGuide, union } from './geometry.js';
import { textEngine } from './text.js';
import { bounds, spacing, drawSpacing, readout } from './ruler.js';
if (!globalThis.__framekitInstalled) {
  globalThis.__framekitInstalled = true;
  let previous;
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'framekit-lite' || port.sender?.id !== chrome.runtime.id) return;
    previous?.();
    const url = location.href;
    let original = false,
      capturing = false,
      currentInfo;
    let guide = null;
    let pick = false,
      selection = [],
      hover = null,
      last = '',
      cached = '',
      active = true;
    const abort = new AbortController();
    const overlay = document.createElement('framekit-highlight');
    overlay.style.cssText =
      'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important';
    const shadow = overlay.attachShadow({ mode: 'closed' });
    const root = document.createElement('div');
    shadow.append(root);
    document.documentElement.append(overlay);
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    function close() {
      if (!active) return;
      active = false;
      abort.abort();
      clearInterval(poll);
      texts.finish();
      texts.clear();
      overlay.remove();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      port.disconnect();
    }
    previous = close;
    const send = (type, data = {}) => {
      try {
        port.postMessage({ type, ...data });
      } catch {
        close();
      }
    };
    const texts = textEngine(shadow, send);
    const query = (s) => [...document.querySelectorAll(s)];
    let alt = false,
      deep = false,
      locked = null,
      lastReading = '',
      pointer = null;
    const targetOf = (el) => el?.closest?.('svg') || el;
    // A normal hover measures the control as a unit. Cmd/Ctrl bypasses the group.
    const control =
      'button,a[href],label,summary,[role=button],[role=tab],[role=link],[role=checkbox],[role=radio],[role=menuitem],[role=option],[role=switch]';
    function component(el) {
      if (!el || deep || selection.includes(el)) return el;
      const ref = selection.at(-1);
      const group = el.closest(control);
      if (group && !group.contains(ref) && (!ref?.closest(control) || ref.matches(control)))
        return group;
      if (ref?.parentElement && ref.parentElement !== document.body) {
        for (let n = el; n && n !== document.body; n = n.parentElement) {
          if (n.parentElement === ref.parentElement && n !== ref && n.localName === ref.localName)
            return n;
        }
      }
      return el;
    }
    function resolveTarget(el) {
      if (!el || el === overlay || el === document.documentElement) return null;
      if (selection.includes(el)) {
        let parent = el.parentElement;
        while (parent && selection.some((child) => !parent.contains(child)))
          parent = parent.parentElement;
        return parent && parent !== document.documentElement ? parent : null;
      }
      return el;
    }
    function publish(data) {
      const next = JSON.stringify(data);
      if (next === lastReading) return;
      lastReading = next;
      send('distance', data);
    }
    function resetRuler() {
      alt = false;
      deep = false;
      locked = null;
      hover = null;
      pointer = null;
    }
    function draw() {
      const rects = [];
      const shown = pick && !original && !capturing;
      if (!locked?.isConnected) locked = null;
      const anchors = selection.filter((el) => el.isConnected);
      const measuring = shown && (locked || alt);
      const target = measuring && anchors.length ? locked || resolveTarget(component(hover)) : null;
      const measure = target
        ? spacing(
            bounds(anchors.map((el) => el.getBoundingClientRect())),
            target.getBoundingClientRect(),
          )
        : null;
      if (shown) {
        for (const el of [...new Set([...anchors, target || hover])]) {
          if (!el?.isConnected) continue;
          let { left, top, width, height } = el.getBoundingClientRect();
          rects.push([left, top, width, height, selection.includes(el)]);
        }
      }
      if (measuring) {
        publish({
          enabled: true,
          locked: Boolean(locked),
          canAscend: !!locked?.parentElement && locked.parentElement !== document.documentElement,
          from: currentInfo?.own || '',
          to: locked ? unique(locked) : '',
          kind: measure?.kind || '',
          value: measure ? readout(measure) : '',
        });
      } else publish({ enabled: false });
      const key = JSON.stringify([rects, measure, guide, innerWidth, innerHeight]);
      if (cached === key) return;
      cached = key;
      root.replaceChildren();
      for (const [x, y, w, h, selected] of rects) {
        const n = document.createElement('div');
        n.style.cssText =
          'position:fixed;pointer-events:none;left:' +
          x +
          'px;top:' +
          y +
          'px;width:' +
          w +
          'px;height:' +
          h +
          'px;outline:' +
          (selected ? '2px' : '1px') +
          ' solid ' +
          (measure && !selected ? theme.measure : theme.selection);
        // Leave a light outer keyline so the outline survives dark pages.
        n.style.boxShadow = '0 0 0 ' + (selected ? 3 : 2) + 'px #fffd';
        if (selected && !measure) {
          if (guide) drawGuide(n, guide);
          const a = document.createElement('span');
          a.style.cssText =
            'position:absolute;left:50%;transform:translateX(-50%);top:calc(100% + 5px);background:' +
            theme.accent +
            ';box-shadow:0 0 0 1px #fffd;color:white;padding:2px 5px;white-space:nowrap;border-radius:4px;font:11px/15px -apple-system,sans-serif';
          a.textContent = Math.round(w) + ' × ' + Math.round(h);
          n.append(a);
        }
        root.append(n);
      }
      if (measure) drawSpacing(root, measure);
    }
    const properties =
      'width height padding-left padding-right padding-top padding-bottom gap column-gap row-gap display flex-direction flex-wrap align-items justify-content font-size font-weight line-height letter-spacing text-align color background-color border-radius opacity position left top right bottom translate scale rotate overflow grid-template-columns grid-template-rows grid-auto-flow align-content justify-items min-width min-height max-width max-height visibility mix-blend-mode border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius border-width border-style border-color box-shadow filter backdrop-filter fill stroke flex-grow flex-shrink flex-basis'.split(
        ' ',
      );
    // Use the same set for the position indicator, keyboard and panel navigation.
    function neighbors(el) {
      const parent = el.parentElement;
      const visible = (n) =>
        n !== overlay &&
        !n.matches('head,style,script,meta,link,template,[hidden]') &&
        n.getClientRects().length > 0;
      const siblings =
        parent && el !== document.body
          ? [...parent.children].filter((n) => n === el || visible(n))
          : [el];
      const index = siblings.indexOf(el);
      return {
        parent: parent === document.documentElement ? null : parent,
        index: index + 1,
        total: siblings.length,
        prev: siblings.length > 1 && siblings.at(index - 1),
        next: siblings.length > 1 && siblings[(index + 1) % siblings.length],
      };
    }
    function describe() {
      const el = selection.at(-1);
      if (!el) return;
      if (!el.isConnected) {
        selection = [];
        currentInfo = null;
        locked = null;
        last = '';
        draw();
        send('removed');
        return;
      }
      const tag = el.localName,
        c = [...el.classList].find(isStableClass);
      const own =
        selection.length === 1 ? unique(el) : ':is(' + selection.map(unique).join(', ') + ')';
      let group = el.parentElement
        ? unique(el.parentElement) + ' > ' + tag + (c ? '.' + CSS.escape(c) : '')
        : own;
      let count = query(group).length;
      if (count < 2 && c) {
        group = tag + '.' + CSS.escape(c);
        count = query(group).length;
      }
      const state = ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-expanded'].find((a) =>
        el.hasAttribute(a),
      );
      let active = state ? group + '[' + state + '="true"]' : '';
      if (!active)
        for (let k of ['active', 'selected', 'is-active', 'is-selected'])
          if (document.querySelector(group + '.' + k)) {
            active = group + '.' + k;
            break;
          }
      const ref = active && document.querySelector(active);
      const vals = (node) => {
        const s = getComputedStyle(node);
        const result = Object.fromEntries(properties.map((k) => [k, s.getPropertyValue(k)]));
        // Resolved insets alone lose which edge is actually pinned.
        if (['absolute', 'fixed'].includes(s.position) && node.computedStyleMap) {
          const map = node.computedStyleMap();
          for (const p of ['left', 'top', 'right', 'bottom']) result[p] = String(map.get(p));
        }
        return result;
      };
      const line = ref && getComputedStyle(ref, '::after');
      const text =
        selection.length > 1
          ? selection.length + ' 个图层'
          : tag + (el.id ? '#' + el.id : c ? '.' + c : '');
      const current = vals(el);
      function mixed(elements) {
        if (elements.length < 2 || elements.length > 60) return [];
        const others = elements.filter((n) => n !== el).map(vals);
        return properties.filter((p) => others.some((v) => v[p] !== current[p]));
      }
      const nav = neighbors(el);
      const obj = {
        geometry: geometry(selection, unique),
        nav: { parent: !!nav.parent, index: nav.index, total: nav.total },
        mixed: mixed(selection),
        mixedGroup: count <= 60 ? mixed(query(group)) : [],
        // Side panel only. Do not store page labels in a change or draft.
        shortName:
          selection.length === 1 &&
          !el.isContentEditable &&
          !el.closest('input,textarea,select,[contenteditable],[role=textbox]')
            ? (
                el.getAttribute('aria-label') ||
                (el.childElementCount === 0 && el instanceof HTMLElement ? el.innerText : '') ||
                ''
              )
                .trim()
                .slice(0, 48)
            : '',
        activeLabel: ref
          ? (ref.getAttribute('aria-label') || ref.innerText || ref.id || ref.localName)
              .trim()
              .slice(0, 48)
          : '',
        own,
        group,
        count,
        active,
        text,
        tag,
        number: selection.length,
        values: current,
        selected: ref ? vals(ref) : null,
        hasLine: !!line && !['none', 'normal'].includes(line.content),
        ink: line?.backgroundColor,
        thickness: line?.height,
        children: count <= 60 ? query(group).map(unique) : [],
        viewport: innerWidth,
        viewportHeight: innerHeight,
        role: el.getAttribute('role'),
      };
      currentInfo = obj;
      const str = JSON.stringify(obj);
      if (str !== last) {
        last = str;
        send('info', obj);
      }
    }
    function choose(el, shift) {
      if (!el || el === document.documentElement) return;
      locked = null;
      if (!shift) selection = [el];
      else if (selection.includes(el) && selection.length > 1)
        selection = selection.filter((n) => n !== el);
      else if (!selection.includes(el)) selection.push(el);
      last = '';
      describe();
      draw();
    }
    const on = (name, fn) =>
      window.addEventListener(name, fn, { capture: true, signal: abort.signal });
    on('pointermove', (e) => {
      if (pick && !original && !capturing) {
        if (e.target === overlay) return;
        pointer = [e.clientX, e.clientY];
        const next = targetOf(e.target);
        if (alt === e.altKey && deep === (e.metaKey || e.ctrlKey) && hover === next) return;
        alt = e.altKey;
        deep = e.metaKey || e.ctrlKey;
        hover = next;
        draw();
      }
    });
    on('pointerout', (e) => {
      if (!e.relatedTarget) {
        pointer = null;
        alt = false;
        hover = null;
        draw();
      }
    });
    for (const kind of [
      'pointerdown',
      'mousedown',
      'mouseup',
      'click',
      'pointerup',
      'dblclick',
      'dragstart',
    ])
      on(kind, (e) => {
        if (!pick || !e.isTrusted || e.button !== 0 || e.target === overlay) return;
        if (kind === 'pointerdown') texts.finish(true);
        e.stopImmediatePropagation();
        e.preventDefault();
        if (original) return;
        if (e.altKey) {
          if (kind === 'pointerdown') {
            deep = e.metaKey || e.ctrlKey;
            const el = component(targetOf(e.target));
            hover = el;
            if (!selection.length) {
              hover = null;
              choose(el, false);
            } else {
              locked = resolveTarget(el);
              draw();
            }
          }
          return;
        }
        if (kind === 'dblclick' && selection.length === 1 && selection[0] === e.target)
          texts.edit(e.target, currentInfo);
        if (kind === 'pointerdown') choose(e.target.closest?.('svg') || e.target, e.shiftKey);
      });
    on('keydown', (e) => {
      if (!pick || !e.isTrusted || e.target === overlay) return;
      if ((e.key === 'Meta' || e.key === 'Control') && !e.repeat) {
        deep = true;
        draw();
        return;
      }
      if (e.key === 'Alt' && !e.repeat) {
        deep = e.metaKey || e.ctrlKey;
        alt = true;
        draw();
        return;
      }
      if (e.key === 'Escape' && (locked || alt)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        resetRuler();
        draw();
        return;
      }
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) send('peek', { value: true });
        return;
      }
      let command =
        e.key === 'Escape'
          ? 'browse'
          : e.key === '\\'
            ? 'parent'
            : e.key === 'Enter'
              ? 'child'
              : e.key === 'Tab'
                ? e.shiftKey
                  ? 'prev'
                  : 'next'
                : e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)
                  ? e.shiftKey
                    ? 'redo'
                    : 'undo'
                  : null;
      if (command) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (['parent', 'child', 'prev', 'next'].includes(command)) navigate(command);
        else send(command);
      }
    });
    on('keyup', (e) => {
      if (e.key === 'Meta' || e.key === 'Control') {
        deep = e.metaKey || e.ctrlKey;
        draw();
      }
      if (e.key === 'Alt') {
        alt = false;
        draw();
      }
      if (pick && e.code === 'Space' && e.target !== overlay) send('peek', { value: false });
    });
    on('blur', (e) => {
      if (e.target === window) {
        alt = false;
        deep = false;
        draw();
        send('peek', { value: false });
      }
    });
    function navigate(which) {
      const el = selection.at(-1);
      if (!el) return;
      const next =
        which === 'child'
          ? [...el.children].find((n) => n.getClientRects().length)
          : neighbors(el)[which];
      if (next && !next.matches('head,style,script,meta,link')) choose(next, false);
    }
    on('scroll', () => {
      if (alt && pointer && !locked) hover = targetOf(document.elementFromPoint(...pointer));
      draw();
    });
    on('resize', () => {
      draw();
      describe();
    });
    port.onMessage.addListener((d) => {
      if (d.type === 'colorLayers' && currentInfo?.own === d.own) {
        const nodes = new Set(selection);
        let limited = nodes.size > 60;
        for (const start of selection) {
          const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT);
          let child;
          while ((child = walker.nextNode())) {
            if (nodes.size >= 60) {
              limited = true;
              break;
            }
            if (child.getClientRects().length) nodes.add(child);
          }
          if (limited) break;
        }
        send('colorLayers', {
          own: d.own,
          items: geometry([...nodes].slice(0, 60), unique),
          limited,
        });
      }
      if (d.type === 'guide') {
        guide = d.guide;
        draw();
      }
      if (d.type === 'image') {
        capturing = true;
        draw();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const items = geometry(selection, unique);
            send('selectionImage', {
              id: d.id,
              own: currentInfo?.own,
              rect: items.length
                ? { ...union(items), width: innerWidth, height: innerHeight }
                : null,
            });
          }),
        );
      }
      if (d.type === 'measure') {
        capturing = true;
        draw();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const rects = [];
            for (const [i, key] of d.keys.entries()) {
              const line = key.endsWith('::after');
              const nodes = query(key.replace(/::after$/, ''));
              let region;
              const marks = [];
              for (const el of nodes) {
                const r = el.getBoundingClientRect();
                const x = Math.max(0, r.left),
                  y = Math.max(0, r.top),
                  right = Math.min(innerWidth, r.right),
                  bottom = Math.min(innerHeight, r.bottom);
                if (
                  right <= x ||
                  bottom <= y ||
                  !el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true })
                )
                  continue;
                const target = document.elementFromPoint((right + x) / 2, (bottom + y) / 2);
                if (!el.contains(target) && !target?.contains(el)) continue;
                const box = { x, y, right, bottom };
                const union = region
                  ? {
                      x: Math.min(region.x, x),
                      y: Math.min(region.y, y),
                      right: Math.max(region.right, right),
                      bottom: Math.max(region.bottom, bottom),
                    }
                  : box;
                if (region && (union.right - union.x > 620 || union.bottom - union.y > 260))
                  continue;
                region = union;
                let mark = { x, y, w: right - x, h: bottom - y };
                if (line) {
                  const style = getComputedStyle(el, '::after');
                  const h = parseFloat(style.height),
                    w = parseFloat(style.width),
                    left = parseFloat(style.left),
                    top = parseFloat(style.top);
                  if (
                    style.position === 'absolute' &&
                    h > 0 &&
                    w > 0 &&
                    left >= 0 &&
                    top >= 0 &&
                    left + w <= r.width + 2 &&
                    top + h <= r.height + 2
                  ) {
                    mark = { x: r.left + left, y: r.top + top, w, h };
                  }
                }
                marks.push(mark);
                if (marks.length >= 24) break;
              }
              if (region)
                rects.push({
                  index: i + 1,
                  x: region.x,
                  y: region.y,
                  w: region.right - region.x,
                  h: region.bottom - region.y,
                  marks,
                });
            }
            send('rects', { id: d.id, rects, width: innerWidth, height: innerHeight });
          }),
        );
      }
      if (d.type === 'measured') {
        capturing = false;
        draw();
      }
      if (d.type === 'css') {
        original = d.before;
        if (original) texts.finish();
        texts.apply(d.texts);
        sheet.replaceSync(d.css);
        describe();
        draw();
      }
      if (d.type === 'pick') {
        texts.finish(true);
        resetRuler();
        pick = d.value;
        hover = null;
        draw();
        describe();
      }
      if (d.type === 'resetRuler') {
        resetRuler();
        draw();
      }
      if (
        d.type === 'targetParent' &&
        locked?.parentElement &&
        locked.parentElement !== document.documentElement
      ) {
        locked = resolveTarget(locked.parentElement);
        draw();
      }
      if (d.type === 'nav') navigate(d.which);
      if (d.type === 'close') close();
    });
    const poll = setInterval(() => {
      if (location.href !== url) {
        send('route');
        return;
      }
      if (!document.hidden && selection.length) {
        draw();
        describe();
      }
    }, 330);
    port.onDisconnect.addListener(close);
    send('ready', {
      url,
      local: location.protocol === 'file:',
      name:
        location.protocol === 'file:'
          ? decodeURIComponent(location.pathname.split('/').pop())
          : location.hostname,
    });
  });
}
