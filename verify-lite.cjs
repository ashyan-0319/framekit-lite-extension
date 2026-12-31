const fs = require('fs'),
  path = require('path'),
  assert = require('node:assert/strict'),
  http = require('http');
const scratch = fs.mkdtempSync(path.join(require('os').tmpdir(), 'framekit-lite-check-'));
fs.writeFileSync(
  path.join(scratch, 'demo.html'),
  `<!doctype html><html><head>
<style>
body { margin: 80px; font-family:sans-serif }
#heading { margin:0 0 32px; }
.tabs { display:flex; gap:14px; padding:12px; width:680px; }
.tabs button { width:148px; height:32px; font-size:14px; font-weight:400; background:transparent; position:relative; border:0; }
.tabs button[aria-selected=true]::after { content:''; position:absolute; bottom:0; left:0; right:0; background:#53628a; height:2px; }
</style></head><body><h1 id="heading">Projects</h1>
<div class="tabs" role="tablist">
<button role="tab" aria-selected="true" id="tab-one">Overview</button>
<button role="tab" aria-selected="false" id="tab-two">Design</button>
<button role="tab" aria-selected="false" id="tab-three">Review</button>
<button role="tab" aria-selected="false" id="tab-four">Archive</button>
</div><script>const tabs=document.querySelectorAll("button"); for(const t of tabs) t.onclick=()=>tabs.forEach(b=>b.setAttribute("aria-selected",b===t))</script>
</body></html>`,
);
const { chromium } = require('playwright');
const log = console.log;
(async () => {
  const ext = path.resolve(process.env.FRAMEKIT_EXTENSION || 'dist/Framekit-Lite');
  const srv = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(
      '<!doctype html><style>button{height:28px}#demo{background-color:transparent}</style><button id="demo" onclick="this.innerText=123">Hello</button><button id="nested" style="margin-left:16px;padding:0 12px;border:none"><span id="labelChild">B</span></button>',
    );
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const c = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: null,
    args: [
      '--window-size=1840,1080',
      '--enable-unsafe-extension-debugging',
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--disable-background-networking',
    ],
  });
  try {
    const p = c.pages()[0],
      w = c.serviceWorkers()[0] || (await c.waitForEvent('serviceworker', { timeout: 4500 })),
      id = new URL(w.url()).host;
    const cdp = await c.browser().newBrowserCDPSession(),
      sleep = (ms) => p.waitForTimeout(ms);
    p.on('pageerror', (e) => log(e.message));
    p.on('console', (m) => log('tab', m.text().slice(0, 120)));
    c.on('page', (pg) => {
      pg.on('pageerror', (e) => log('panel error', e.message));
      pg.on('console', (m) => log('panel', m.text().slice(0, 200)));
    });
    const fixture = path.join(scratch, 'parameters.html');
    fs.writeFileSync(
      fixture,
      '<!doctype html><style>.row{width:768px;height:44px;padding:0;line-height:22px;font-size:14px;font-weight:400;color:#fff;background:transparent}body{background:#141416}</style><div class="row" id="selected">Selected layer<br>Second line</div><div class="row" id="second">Sibling</div>',
    );
    const local = 'file://' + path.join(scratch, 'demo.html');
    await p.goto('file://' + fixture);
    await sleep(450);
    const trigger = async (target = p) => {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      await cdp.send('Extensions.triggerAction', {
        id,
        targetId:
          targetInfos.find((t) => t.url === target.url())?.targetId || targetInfos.at(-1).targetId,
      });
      await sleep(850);
      log(
        (await cdp.send('Target.getTargets')).targetInfos.map((t) => [t.type, t.url.slice(0, 90)]),
      );
      log(c.pages().map((p) => p.url()));
    };
    await trigger();
    log('highlight', await p.locator('framekit-highlight').count());
    async function session() {
      const t = (await cdp.send('Target.getTargets')).targetInfos.find((t) =>
        t.url.includes('panel.html'),
      );
      const { sessionId } = await cdp.send('Target.attachToTarget', {
        targetId: t.targetId,
        flatten: false,
      });
      let no = 0,
        cb = {};
      cdp.on('Target.receivedMessageFromTarget', (e) => {
        if (e.sessionId !== sessionId) return;
        let d = JSON.parse(e.message);
        if (d.id) cb[d.id]?.(d.result || d.error);
        if (d.method === 'Runtime.exceptionThrown')
          log(d.params.exceptionDetails.exception?.description);
      });
      const call = (method, params = {}) =>
        new Promise((resolve, reject) => {
          const id = ++no;
          cb[id] = resolve;
          cdp
            .send('Target.sendMessageToTarget', {
              sessionId,
              message: JSON.stringify({ method, id, params }),
            })
            .catch(reject);
        });
      await call('Runtime.enable');
      const ev = async (expression) => {
        let r = await call('Runtime.evaluate', {
          expression,
          returnByValue: true,
          userGesture: true,
          awaitPromise: true,
        });
        if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description);
        return r.result?.value;
      };
      const btn = async (sel) => {
        await ev('document.querySelector(' + JSON.stringify(sel) + ').click()');
        await sleep(120);
      };
      const input = async (k, v) => {
        await ev(
          '(()=>{const el=document.querySelector(\'[data-property="' +
            k +
            '"]\');el.value=' +
            JSON.stringify(v) +
            ';el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))})()',
        );
        await sleep(120);
      };
      return { call, ev, btn, input };
    }
    let { call, ev, btn, input } = await session();
    log('Browser fixtures', scratch);
    // Test actual composited control colors, including labels nested in edited groups.
    function selectedContrast() {
      function luminance(rgb) {
        const [r, g, b] = rgb
          .match(/[0-9.]+/g)
          .slice(0, 3)
          .map((v) => {
            const x = v / 255;
            return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
        return r * 0.2126 + g * 0.7152 + b * 0.0722;
      }
      const problems = [];
      const selector =
        'button.sel,button.on,button[aria-current=true],button[aria-checked=true],.fxRow button[aria-expanded=true],button.primary:enabled,.tourOptions label:has(:checked),.field.edited label,.entry.edited span';
      for (const control of document.querySelectorAll(selector)) {
        for (const el of [control, ...control.querySelectorAll('span,small,strong,svg')]) {
          if (!el.getClientRects().length || el.classList.contains('well')) continue;
          let bg = el;
          while (bg.parentElement && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)')
            bg = bg.parentElement;
          const a = luminance(getComputedStyle(el).color),
            b = luminance(getComputedStyle(bg).backgroundColor);
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < (el.textContent.trim() ? 4.5 : 3))
            problems.push([el.outerHTML.slice(0, 80), ratio]);
        }
      }
      return problems;
    }
    // Test the role, even when a wrong color pair would pass the contrast check.
    function selectedRoles() {
      const root = getComputedStyle(document.documentElement);
      const color = (key) => {
        const hex = root.getPropertyValue('--' + key).trim();
        const full =
          hex.length === 4
            ? hex
                .slice(1)
                .split('')
                .map((x) => x + x)
                .join('')
            : hex.slice(1);
        return (
          'rgb(' +
          full
            .match(/../g)
            .map((pair) => parseInt(pair, 16))
            .join(', ') +
          ')'
        );
      };
      const issues = [];
      const check = (node, property, role, pseudo) => {
        const actual = getComputedStyle(node, pseudo)[property];
        if (actual !== color(role))
          issues.push([node.outerHTML.slice(0, 110), property, actual, role]);
      };
      for (const b of document.querySelectorAll(
        '.modes .sel,.segments .sel,.flowWrap .sel,button.primary:enabled',
      )) {
        if (!b.getClientRects().length) continue;
        const primary = b.classList.contains('primary');
        const toggle = b.matches('[data-flow=reverse],[data-flow=wrap],.toggle');
        const hover = b.matches(':hover');
        const ink = primary ? 'paper' : toggle ? 'accent' : 'ink';
        check(b, 'color', ink);
        for (const child of b.querySelectorAll('span,svg')) check(child, 'color', ink);
        if (b.closest('.modes')) {
          check(b.parentElement, 'backgroundColor', 'paper', '::before');
          if (getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)')
            issues.push(['Covered mode slider', b.id]);
        } else if (primary)
          check(
            b,
            'backgroundColor',
            b.matches(':active') ? 'primaryPressed' : hover ? 'primaryHover' : 'primary',
          );
        else check(b, 'backgroundColor', toggle ? (hover ? 'selectedHover' : 'selected') : 'paper');
      }
      return issues;
    }
    const settleControls = () =>
      ev(
        'Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished)).then(()=>true)',
      );
    const snap = async (name) => {
      await settleControls();
      assert.deepEqual(await ev('(' + selectedRoles.toString() + ')()'), [], name + ' roles');
      assert.deepEqual(await ev('(' + selectedContrast.toString() + ')()'), [], name + ' contrast');
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(scratch, name + '.png'), Buffer.from(shot.data, 'base64'));
      assert.equal(
        await ev(
          'document.body.scrollWidth>innerWidth||Array.from(document.querySelectorAll("#rest,#list,.top,.grid,footer")).some(el=>el.scrollWidth>el.clientWidth+2)',
        ),
        false,
      );
    };
    const tourState = () =>
      ev(
        'document.querySelector("#tour").open ? document.querySelector("#tourIndex").textContent : ""',
      );
    assert.equal(await tourState(), '1 / 4');
    for (let i = 1; i <= 4; i++) {
      assert.equal(await tourState(), i + ' / 4');
      assert.equal(
        await ev(
          'document.querySelector("#tour").scrollWidth > document.querySelector("#tour").clientWidth',
        ),
        false,
      );
      await snap('tour-' + i);
      if (i < 4) await btn('#tourNext');
    }
    assert(
      await ev(
        'document.querySelector("#tour").getBoundingClientRect().top > document.getElementById("inspectorMode").getBoundingClientRect().bottom',
      ),
    );
    await btn('#tourPrev');
    assert.equal(await tourState(), '3 / 4');
    await btn('#tourNext');
    assert.equal(await ev('document.getElementById("count").textContent'), '0');
    assert.equal(await ev('document.querySelector("[name=tourMode]:checked").value'), 'simple');
    await btn('#tourPro label:last-child');
    assert.equal(await ev('document.querySelector("#inspectorMode span").textContent'), '专业');
    assert.equal(await tourState(), '4 / 4');
    await snap('tour-pro');
    assert.equal(
      await ev('getComputedStyle(document.querySelector("#tourNext")).backgroundColor'),
      'rgb(23, 23, 23)',
    );
    await ev('document.querySelector("[name=tourMode]:checked").focus()');
    const pressTourKey = async (key, windowsVirtualKeyCode) => {
      for (const type of ['keyDown', 'keyUp'])
        await call('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode });
    };
    await pressTourKey('ArrowUp', 38);
    assert.equal(await ev('document.querySelector("#inspectorMode span").textContent'), '简洁');
    await pressTourKey('ArrowDown', 40);
    assert.equal(await tourState(), '4 / 4');
    await btn('#tourNext');
    assert.equal(await ev('document.querySelector("#inspectorMode span").textContent'), '专业');
    await btn('#inspectorMode');
    await btn('[data-inspector=simple]');
    assert.equal(await tourState(), '');
    await btn('#more');
    await btn('#showTour');
    await btn('#tourNext');
    await btn('#tourPrev');
    assert.equal(await tourState(), '1 / 4');
    await btn('#tourSkip');
    assert.equal(await tourState(), '');
    const replayTip = async () => {
      await btn('#more');
      await btn('#showTour');
      for (let i = 0; i < 3; i++) await btn('#tourNext');
      assert.equal(await tourState(), '4 / 4');
    };
    await replayTip();
    await pressTourKey('Escape', 27);
    assert.equal(await tourState(), '');
    assert.equal(await ev('document.activeElement.id'), 'inspectorMode');
    await replayTip();
    const point = await ev(
      '(()=>{const r=document.getElementById("browse").getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}})()',
    );
    for (const type of ['mousePressed', 'mouseReleased'])
      await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    assert.equal(await tourState(), '');
    assert.equal(await ev('document.querySelector("#pick").getAttribute("aria-pressed")'), 'true');
    log('Onboarding PASS');
    await btn('#more');
    await btn('#showTour');
    assert.equal(await tourState(), '1 / 4');
    await p.click('#selected', { position: { x: 120, y: 10 }, timeout: 2500 });
    await sleep(240);
    const readFields = () =>
      ev(
        'Object.fromEntries([...document.querySelectorAll("[data-property]")].map(el=>[el.dataset.property,el.value]))',
      );
    assert.equal(await tourState(), '');
    const fields = await readFields();
    log('parameter check', fields);
    const inspector = () =>
      ev('document.querySelector("[data-inspector][aria-checked=true]").dataset.inspector');
    const sections = () =>
      ev('Array.from(document.querySelectorAll("#rest [data-section]"), el => el.dataset.section)');
    const menuOpen = () => ev('document.querySelector("#inspectorMenu").matches(":popover-open")');
    const switchPanel = async (mode) => {
      await btn('#inspectorMode');
      assert.equal(await menuOpen(), true);
      await btn('[data-inspector=' + mode + ']');
      assert.equal(await menuOpen(), false);
      assert.equal(
        await ev('document.querySelector("#inspectorMode span").textContent'),
        mode === 'full' ? '专业' : '简洁',
      );
    };
    assert.equal(await inspector(), 'simple');
    assert.deepEqual(await sections(), ['布局', '外观', '文字']);
    await snap('parameters');
    await p.screenshot({
      path: path.join(scratch, 'selection-dark.png'),
      clip: { x: 0, y: 0, width: 790, height: 92 },
    });
    assert.equal(
      await ev('getComputedStyle(document.querySelector(".modes .sel")).color'),
      'rgb(32, 32, 32)',
    );

    await btn('#inspectorMode');
    await snap('inspector-menu');
    assert.equal(await ev('document.activeElement.dataset.inspector'), 'simple');
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'ArrowDown',
      code: 'ArrowDown',
      windowsVirtualKeyCode: 40,
    });
    assert.equal(await ev('document.activeElement.dataset.inspector'), 'full');
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await sleep(120);
    assert.equal(await menuOpen(), false);
    assert.equal(await inspector(), 'simple');
    for (const [key, value] of Object.entries({
      width: '768',
      height: '44',
      'padding-left': '0',
      opacity: '100',
      'border-radius': '0',
      'font-size': '14',
      'font-weight': '400',
      'line-height': '22',
      color: '#FFFFFF',
      'background-color': 'transparent',
    }))
      assert.equal(fields[key], value, key);
    assert(await ev('!!document.querySelector(".who b").textContent'));
    await btn('[data-nav=next]');
    assert.equal(await ev('document.querySelector("#selector").textContent'), '#second');
    await btn('[data-nav=prev]');
    assert.equal((await readFields()).width, '768');
    await input('font-size', '16');
    assert.equal(
      await p.locator('#selected').evaluate((el) => getComputedStyle(el).fontSize),
      '16px',
    );
    await switchPanel('full');
    assert.equal(await inspector(), 'full');
    assert.ok((await sections()).includes('自动布局'));
    assert.equal(await ev('document.querySelector("#selector").textContent'), '#selected');
    assert.equal((await readFields())['font-size'], '16');
    await btn('#undo');
    assert.equal((await readFields())['font-size'], '14');
    await switchPanel('simple');
    await btn('#redo');
    assert.equal((await readFields())['font-size'], '16');
    await btn('#undo');
    await switchPanel('full');
    assert.equal(await ev('localStorage.getItem("framekit:inspector")'), 'full');
    const hoverAction = async (selector) => {
      const pos = await ev(
        '(()=>{const r=document.querySelector(' +
          JSON.stringify(selector) +
          ').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()',
      );
      await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pos });
      await sleep(450);
      return ev(
        'document.getElementById("actionHint").hidden?"":document.getElementById("actionHint").textContent',
      );
    };
    await p.locator('#second').evaluate((el) => {
      el.style.cssText = 'padding:32px 80px;background:white;color:#505965;display:flex;gap:32px';
      el.innerHTML =
        '<svg class="_icon_1z0kg_22" width="16" height="16"><path d="M2 14l3.5-.8L14 4.7 11.3 2 2.8 10.5zM9.6 3.7l2.7 2.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><span>Action</span>';
    });
    await p.locator('#second svg').click();
    await sleep(180);
    assert.equal(await ev('document.querySelector("#layerName b").textContent'), '图标');
    assert.equal(await ev('document.getElementById("position").textContent'), '1 / 2');
    await snap('icon');
    await p.screenshot({
      path: path.join(scratch, 'selection-icon.png'),
      clip: { x: 24, y: 62, width: 224, height: 88 },
    });
    assert.match(await hoverAction('[data-nav=next]'), /下一个同级图层.*Tab/);
    await snap('icon-hint');
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    assert.equal(await ev('document.querySelector(".flowWrap").hidden'), true);
    const flowPage = path.join(scratch, 'layout.html');
    fs.writeFileSync(
      flowPage,
      `<!doctype html><meta charset="utf-8"><style>
      body{margin:48px;background:#f0f3f9;color:#17213a;font:14px -apple-system,sans-serif}
      #filters{display:flex;gap:12px 8px;width:304px;padding:16px;border-radius:14px;background:#fff}
      button{width:84px;height:32px;flex:none;border:0;background:#edf1f8;color:#283553;font:500 13px -apple-system,sans-serif;border-radius:7px}
      button:first-child{color:white;background:#3857d6}
    </style><div id="filters"><button>全部</button><button>设计</button><button>开发</button><button>产品</button></div>`,
    );
    await p.goto('file://' + flowPage);
    await sleep(580);
    ({ call, ev, btn, input } = await session());
    const filters = p.locator('#filters');
    const flowProp = (key) =>
      filters.evaluate((el, k) => getComputedStyle(el).getPropertyValue(k), key);
    const lines = () =>
      filters.evaluate((el) => new Set([...el.children].map((b) => b.offsetTop)).size);
    await filters.click({ position: { x: 6, y: 6 } });
    await sleep(180);
    assert.equal((await readFields())['flex-wrap'], 'nowrap');
    assert.equal((await readFields())['row-gap'], '12');
    assert.equal((await readFields())['column-gap'], '8');
    assert.equal(await lines(), 1);
    const flowButton = (k) => btn('[data-flow=' + k + ']');
    const flowShot = async (name) => {
      await snap(name);
      await p.screenshot({
        path: path.join(scratch, name + '-page.png'),
        clip: { x: 0, y: 0, width: 468, height: 198 },
      });
    };
    const flowPositions = () =>
      ev('Array.from(document.querySelectorAll("[data-flow]"),el=>el.getBoundingClientRect().x)');
    const startPositions = await flowPositions();
    await flowShot('nowrap');
    await flowButton('wrap');
    assert.equal(await flowProp('flex-wrap'), 'wrap');
    assert.equal(await lines(), 2);
    assert(
      await ev('document.querySelector("[data-flow=wrap]").getAttribute("aria-pressed")==="true"'),
    );
    assert.deepEqual(await flowPositions(), startPositions);
    await flowShot('wrap');
    const handoffBefore = await ev('document.querySelector("#prompt").textContent');
    await switchPanel('simple');
    assert.equal((await readFields())['flex-direction'], 'row');
    assert.equal((await readFields())['column-gap'], '8');
    assert.equal(await lines(), 2);
    await snap('simple-flex');
    assert.equal(
      await ev('document.querySelector("[data-inspector=simple]").getAttribute("aria-checked")'),
      'true',
    );
    await input('column-gap', '16');
    assert.equal(await flowProp('gap'), '12px 16px');
    await input('flex-direction', 'column');
    assert.equal((await readFields())['row-gap'], '12');
    await btn('#undo');
    await btn('#undo');
    await switchPanel('full');
    assert.equal(await ev('document.querySelector("#prompt").textContent'), handoffBefore);
    assert.equal(await lines(), 2);
    log('Inspector modes PASS');
    await btn('#undo');
    assert.equal(await lines(), 1);
    await btn('#redo');
    assert.equal(await lines(), 2);
    await input('width', '420');
    assert.equal(await lines(), 1);
    await btn('#undo');
    await input('row-gap', '20');
    assert.equal(await flowProp('gap'), '20px 8px');
    await input('column-gap', '10');
    assert.equal(await flowProp('gap'), '20px 10px');
    assert.match(
      await ev('document.querySelector("#prompt").textContent'),
      /flex-wrap.*nowrap → wrap/,
    );
    await ev(
      'window.originalURL=URL.createObjectURL;URL.createObjectURL=blob=>{blob.text().then(s=>window.savedFlow=s);return window.originalURL(blob)}',
    );
    const flowRoot = (await call('DOM.getDocument')).root;
    const sourceNode = await call('DOM.querySelector', {
      nodeId: flowRoot.nodeId,
      selector: '#source',
    });
    await call('DOM.setFileInputFiles', { nodeId: sourceNode.nodeId, files: [flowPage] });
    await sleep(320);
    assert.match(await ev('window.savedFlow'), /flex-wrap: wrap !important/);
    await ev('URL.createObjectURL=window.originalURL');
    await p.reload();
    await sleep(680);
    ({ call, ev, btn, input } = await session());
    assert.equal(await flowProp('gap'), '20px 10px');
    assert.equal(await lines(), 2);
    await filters.click({ position: { x: 6, y: 6 } });
    await sleep(180);
    await input('height', '100');
    await flowButton('column');
    assert.equal(await flowProp('flex-direction'), 'column');
    assert.equal(await ev('document.querySelector("[data-flow=wrap]").textContent.trim()'), '换列');
    assert(
      await filters.evaluate(
        (el) => el.lastElementChild.offsetLeft > el.firstElementChild.offsetLeft,
      ),
    );
    await settleControls();
    assert.equal(
      await ev('getComputedStyle(document.querySelector(".flowDir.edited")).boxShadow'),
      'none',
    );
    assert.equal(
      await ev('getComputedStyle(document.querySelector("[data-flow=column]")).color'),
      'rgb(32, 32, 32)',
    );
    await snap('direction');
    await hoverAction('[data-flow=wrap]');
    await snap('wrap-hover');
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await flowButton('reverse');
    assert.equal(await flowProp('flex-direction'), 'column-reverse');
    await call('Emulation.setDeviceMetricsOverride', {
      width: 270,
      height: 620,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(150);
    await snap('wrap-narrow');
    await hoverAction('[data-flow=reverse]');
    await snap('reverse-hover');
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await call('Emulation.clearDeviceMetricsOverride');
    await btn('.flowDir .reset');
    await btn('.flowWrap .reset');
    assert.equal(await flowProp('flex-wrap'), 'nowrap');
    assert.equal(await flowProp('flex-direction'), 'row');
    await filters.evaluate((el) => (el.style.flexWrap = 'wrap-reverse'));
    await sleep(480);
    await flowButton('wrap');
    assert.equal(await flowProp('flex-wrap'), 'nowrap');
    await flowButton('wrap');
    assert.equal(await flowProp('flex-wrap'), 'wrap-reverse');
    await filters.evaluate((el) => (el.style.display = 'grid'));
    await sleep(480);
    assert.equal(await ev('document.querySelector(".flowWrap").hidden'), true);
    log('Flex flow PASS');
    // Layout, appearance and export use a real selection and the real side panel.
    const studioFile = path.join(scratch, 'studio.html');
    fs.writeFileSync(
      studioFile,
      `<!doctype html><style>
      body{margin:48px;font:14px sans-serif;background:#f3f5f7;color:#17191a}
      main{width:600px;height:400px;background:#fff;position:relative}
      #studio{width:300px;height:120px;background:#f0f5ff;display:flex;gap:12px;align-items:center;padding:12px}
      button{width:60px;height:32px;background:#284fa9;color:#fff;border:0;border-radius:8px}
      .test{position:absolute;top:240px;left:14px}
      #b{top:260px;left:108px} #c{top:285px;left:305px}
    </style><main><div id="studio"><button>One</button><button>Two</button><button>Three</button></div>
    <button class="test" id="a">A</button><button class="test" id="b">B</button><button class="test" id="c">C</button></main>`,
    );
    await p.goto('file://' + studioFile);
    await sleep(650);
    ({ call, ev, btn, input } = await session());
    const studio = p.locator('#studio');
    await studio.click({ position: { x: 4, y: 4 } });
    await sleep(200);
    const prop = (k) => studio.evaluate((el, k) => getComputedStyle(el).getPropertyValue(k), k);
    const action = (k) => btn('[data-action="' + k + '"]');
    const setTool = async (id, val) => {
      await ev(
        `(()=>{const el=document.getElementById(${JSON.stringify(id)});el.value=${JSON.stringify(val)};el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
      );
      await sleep(140);
    };
    const openSections = async (list, focus) => {
      await ev(
        `document.querySelectorAll('details[data-section]').forEach(el=>el.open=${JSON.stringify(list)}.includes(el.dataset.section));document.querySelector('#rest').scrollTop=0`,
      );
      await sleep(120);
      if (focus) await ev(`document.querySelector('${focus}').scrollIntoView({block:"center"})`);
    };
    const location = await studio.boundingBox();
    await action('x-center');
    assert.equal((await studio.boundingBox()).x, location.x + 138);
    await setTool('coordX', '40');
    await setTool('coordY', '26');
    assert.equal((await studio.boundingBox()).x, location.x + 40);
    assert.equal((await studio.boundingBox()).y, location.y + 26);
    await action('absolute');
    assert.equal(await prop('position'), 'absolute');
    await setTool('pinX', 'right');
    assert.match(await prop('right'), /px$/);
    assert.equal(await ev('document.getElementById("pinX").value'), 'right');
    await btn('#undo');
    await btn('#undo');
    assert.equal(await prop('position'), 'static');
    await action('turn');
    assert.equal(await prop('rotate'), '90deg');
    await btn('#undo');
    await action('flipX');
    assert.match(await prop('scale'), /^-1/);
    await btn('#undo');
    await action('cell-4');
    assert.equal(await prop('justify-content'), 'center');
    assert.equal(await prop('align-items'), 'center');
    await action('between');
    assert.equal(await prop('justify-content'), 'space-between');
    await action('between');
    await action('cell-5');
    assert.equal(await prop('justify-content'), 'flex-end');
    await action('ratio');
    await input('width', '350');
    assert.equal(await prop('height'), '140px');
    await action('ratio');
    await btn('#undo');
    await setTool('size-width', 'fill');
    assert.equal(await prop('width'), '600px');
    await btn('#undo');
    await setTool('size-height', 'fit');
    assert.equal(await prop('height'), '32px');
    await btn('#undo');
    await setTool('padX', '20');
    assert.equal(await prop('padding-right'), '20px');
    assert.equal(await prop('padding-left'), '20px');
    await btn('#undo');
    assert.equal(await prop('padding-left'), '12px');
    await action('pads');
    await input('padding-left', '18');
    assert.equal(await prop('padding-right'), '12px');
    await btn('#undo');
    await action('pads');
    await btn('#clipContent');
    assert.equal(await prop('overflow'), 'hidden');
    await flowButton('wrap');
    await snap('studio');
    await hoverAction('[data-action=cell-4]');
    assert.notEqual(
      await ev(
        'getComputedStyle(document.querySelector("[data-action=cell-4] i")).backgroundColor',
      ),
      await ev('getComputedStyle(document.querySelector(".nine .sel i")).backgroundColor'),
    );
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    assert.equal(await ev('document.querySelector("#toast").hidden'), true);
    await flowButton('grid');
    assert.equal(await prop('display'), 'grid');
    await setTool('cols', 3);
    assert.equal((await prop('grid-template-columns')).split(' ').length, 3);
    await action('cell-8');
    assert.equal(await prop('justify-items'), 'end');
    await snap('grid-layout');
    await flowButton('natural');
    assert.equal(await prop('display'), 'block');
    await flowButton('column');
    assert.equal(await prop('display'), 'flex');
    assert.equal(await prop('flex-direction'), 'column');
    await action('cell-2');
    assert.equal(await prop('justify-content'), 'flex-start');
    assert.equal(await prop('align-items'), 'flex-end');
    await flowButton('row');
    await openSections(['外观', '描边', '效果', '选区颜色', '布局参考线', '导出']);
    await action('corners');
    await input('border-top-left-radius', '18');
    assert.equal(await prop('border-top-left-radius'), '18px');
    await action('visible');
    assert.equal(await prop('visibility'), 'hidden');
    await action('visible');
    await setTool('mix-blend-mode', 'multiply');
    assert.equal(await prop('mix-blend-mode'), 'multiply');
    await action('strokeAdd');
    await input('border-width', '3');
    await setTool('border-style', 'dashed');
    assert.equal(await prop('border-top-style'), 'dashed');
    assert.equal(await prop('border-top-width'), '3px');
    await openSections(['效果'], '#fx-add');
    const countEffects = () => ev('document.querySelector("#fxCount").textContent');
    assert.equal(await countEffects(), '');
    await snap('effects-empty');
    await setTool('fx-add', 'outer');
    assert.equal(await ev('document.getElementById("fx-0-fields").hidden'), false);
    await setTool('fx-0-blur', 22);
    assert.match(await prop('box-shadow'), /22px/);
    await setTool('fx-0-type', 'inner');
    assert.match(await prop('box-shadow'), /inset/);
    const firstShadow = await prop('box-shadow');
    await action('fx-settings-0');
    assert.equal(await ev('document.getElementById("fx-0-fields").hidden'), true);
    await setTool('fx-add', 'outer');
    assert.equal(await countEffects(), '2');
    await setTool('fx-1-x', -3);
    assert.ok((await prop('box-shadow')).startsWith(firstShadow + ', '));
    assert.match(await prop('box-shadow'), /-3px/);
    await action('fx-color-1');
    await setTool('hex', '3857D6');
    await btn('#applyColor');
    assert.match(await prop('box-shadow'), /rgba?\(56, 87, 214/);
    await setTool('fx-add', 'blur');
    await setTool('fx-blur', 3);
    await setTool('fx-add', 'glass');
    await setTool('fx-glass', 8);
    assert.equal(await countEffects(), '4');
    assert.equal(await prop('filter'), 'blur(3px)');
    assert.equal(await prop('backdrop-filter'), 'blur(8px)');
    await snap('effects');
    await call('Emulation.setDeviceMetricsOverride', {
      width: 270,
      height: 640,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await ev('document.querySelector("[data-section=效果]").scrollIntoView({block:"center"})');
    await sleep(140);
    await snap('effects-narrow');
    await call('Emulation.clearDeviceMetricsOverride');
    await action('fx-remove-blur');
    assert.equal(await prop('filter'), 'none');
    assert.equal(await prop('backdrop-filter'), 'blur(8px)');
    await btn('#undo');
    assert.equal(await prop('filter'), 'blur(3px)');
    await btn('#redo');
    await action('fx-remove-glass');
    await action('fx-remove-1');
    assert.equal(await countEffects(), '1');
    assert.equal(await prop('box-shadow'), firstShadow);
    await action('fx-remove-0');
    assert.equal(await prop('box-shadow'), 'none');
    await btn('#undo');
    assert.equal(await prop('box-shadow'), firstShadow);
    await openSections(['外观', '描边', '效果', '选区颜色', '布局参考线', '导出']);
    await studio.evaluate((el) => (el.style.filter = 'brightness(0.9) blur(2px) contrast(1.2)'));
    await sleep(530);
    assert.equal(await ev('document.querySelector("#fx-blur").value'), '2');
    await setTool('fx-blur', 7);
    assert.equal(await prop('filter'), 'brightness(0.9) blur(7px) contrast(1.2)');
    await action('fx-remove-blur');
    assert.equal(await prop('filter'), 'brightness(0.9) contrast(1.2)');
    await btn('#undo');
    await btn('#undo');
    await studio.evaluate((el) => (el.style.filter = ''));
    await sleep(530);
    log('Effects PASS');
    const selfColors = await ev('document.querySelectorAll("#paletteOfSelection button").length');
    await btn('#includeChildren');
    assert(
      (await ev('document.querySelectorAll("#paletteOfSelection button").length')) > selfColors,
    );
    await btn('#includeChildren');
    await action('replace-0');
    await setTool('hex', '123ABC');
    await btn('#applyColor');
    assert.equal(await prop('background-color'), 'rgb(18, 58, 188)');
    await btn('#undo');
    await snap('appearance');
    const guideBaseline = await ev('document.querySelector("#count").textContent');
    await setTool('guideType', 'columns');
    await btn('#guideOn');
    await sleep(240);
    await p.screenshot({
      path: path.join(scratch, 'guide.png'),
      clip: { x: 28, y: 30, width: 510, height: 270 },
    });
    assert.equal(await ev('document.querySelector("#count").textContent'), guideBaseline);
    await openSections(['选区颜色', '布局参考线', '导出']);
    await snap('output');
    await ev(
      `window.origImage=URL.createObjectURL;URL.createObjectURL=blob=>{createImageBitmap(blob).then(img=>{window.exportedImage=[blob.type,img.width,img.height]});return window.origImage(blob)}`,
    );
    await setTool('imageScale', '2');
    await action('saveImage');
    for (let attempt = 0; attempt < 50 && !(await ev('window.exportedImage')); attempt++)
      await sleep(100);
    if (!(await ev('window.exportedImage')))
      log('Export status', await ev('document.getElementById("toast").textContent'));
    const bounds = await studio.boundingBox();
    assert.deepEqual(await ev('window.exportedImage'), [
      'image/png',
      Math.round(bounds.width * 2),
      Math.round(bounds.height * 2),
    ]);
    await ev('URL.createObjectURL=window.origImage');
    await btn('#guideOn');
    await openSections(['位置', '自动布局', '外观', '文字']);
    await p.click('#a');
    await p.click('#b', { modifiers: ['Shift'] });
    await p.click('#c', { modifiers: ['Shift'] });
    await sleep(230);
    const linePositions = () =>
      p.locator('.test').evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().top));
    const originalLine = await linePositions();
    await action('y-start');
    assert.equal(new Set(await linePositions()).size, 1);
    await btn('#undo');
    assert.deepEqual(await linePositions(), originalLine);
    await action('x-distribute');
    const positions = await p
      .locator('.test')
      .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().left));
    assert.equal(positions[1] - positions[0], positions[2] - positions[1]);
    log('Studio PASS');

    await p.goto('file://' + path.join(scratch, 'demo.html'));
    await sleep(670);
    ({ call, ev, btn, input } = await session());
    assert.equal(await tourState(), '');
    await snap('empty');
    await btn('#browse');
    assert.equal(await ev('document.querySelector("#rest h1").textContent'), '正在操作网页');
    await btn('#pick');
    assert.equal(await ev("!!document.querySelector('#ruler')"), false);
    await p.click('#tab-two', { timeout: 2500 });
    await sleep(230);
    log(await ev('document.body.innerText'));
    // Capture the text passed to the clipboard without changing the user's clipboard.
    await ev(
      'Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async s=>window.copied=s}})',
    );
    await snap('inspector');
    assert(await ev('document.getElementById("selector").hidden'));
    await btn('#layerName');
    assert.equal(await ev('document.getElementById("selector").hidden'), false);
    await snap('selector');
    await btn('#layerName');
    assert.match(await hoverAction('#undo'), /撤销.*Z/);
    assert(
      await ev(
        '!document.getElementById("annotate") && document.querySelector("#rest > :last-child #annotation") !== null',
      ),
    );
    assert.match(await hoverAction('[data-nav=next]'), /下一个同级图层.*Tab/);
    await snap('hint');
    assert(
      await ev('document.getElementById("actionHint").getBoundingClientRect().right<=innerWidth-7'),
    );
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    assert(await ev('document.getElementById("actionHint").hidden'));
    await ev('document.getElementById("layerName").focus()');
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    await call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
    await sleep(100);
    assert(
      await ev(
        '!document.getElementById("actionHint").hidden && document.getElementById("actionHint").textContent.includes("选中父级")',
      ),
    );
    await ev('document.activeElement.blur()');

    await p.keyboard.press('Escape');
    await sleep(210);
    assert.equal(
      await ev('document.querySelector("#browse").getAttribute("aria-pressed")'),
      'true',
    );
    await snap('browse');
    await ev(
      'document.getElementById("browse").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true}))',
    );
    await sleep(210);
    assert.equal(await ev('document.querySelector("#pick").getAttribute("aria-pressed")'), 'true');
    const readPanel = (sel) =>
      ev('document.querySelector(' + JSON.stringify(sel) + ').textContent');
    const typeColor = async (sel, value) => {
      await ev(
        '(()=>{const el=document.querySelector(' +
          JSON.stringify(sel) +
          ');el.value=' +
          JSON.stringify(value) +
          ';el.dispatchEvent(new Event("input",{bubbles:true}))})()',
      );
      await sleep(120);
    };
    const color = () =>
      p.locator('#tab-two').evaluate((el) => getComputedStyle(el).backgroundColor);
    const initial = await color();
    assert.match(await readPanel('#position'), /2 \/ 4/);
    await btn('[data-nav=next]');
    assert.equal(await readPanel('#selector'), '#tab-three');
    await btn('[data-nav=prev]');
    assert.equal(await readPanel('#selector'), '#tab-two');
    await btn('[data-nav=parent]');
    assert.notEqual(await readPanel('#selector'), '#tab-two');
    await p.click('#tab-two');
    await sleep(180);
    await btn('[data-color=background-color]');
    assert(await ev('document.getElementById("picker").open && document.activeElement.id==="hex"'));
    assert.equal(await ev('document.querySelector("#paletteView").hidden'), true);
    await typeColor('#hex', '7D47D6');
    await typeColor('#percent', '64');
    assert.equal(await color(), 'rgba(125, 71, 214, 0.64)');
    await ev('document.getElementById("toast").hidden=true');
    await snap('custom');
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    });
    await sleep(150);
    assert.equal(await ev('document.getElementById("picker").open'), false);
    assert.equal(await color(), initial);
    assert.equal(await readPanel('#count'), '0');
    await btn('[data-color=background-color]');
    await typeColor('#hex', 'ZZ');
    assert(await ev('document.getElementById("applyColor").disabled'));
    await typeColor('#hex', '11223380');
    await btn('#applyColor');
    assert.match(await color(), /^rgba\(17, 34, 51, 0.5/);
    await btn('#undo');
    await btn('[data-color=color]');
    await typeColor('#hex', 'A13F53');
    await btn('#applyColor');
    assert.match(await readPanel('#prompt'), /#A13F53/);
    await btn('#undo');
    await btn('[data-color=ink]');
    await typeColor('#hex', '117766');
    await btn('#applyColor');
    assert.match(await readPanel('#prompt'), /选中指示线/);
    await btn('#undo');
    assert.equal(await readPanel('#count'), '0');

    await btn('[data-color=background-color]');
    await btn('#tabPalette');
    const pickerOpen = () => ev('document.querySelector("#picker").open');
    const actionsVisible = () =>
      ev('!!document.querySelector("#applyColor").getClientRects().length');
    assert.equal(await actionsVisible(), false);
    await snap('palette-empty');
    await btn('#samplePalette');
    assert.equal(await ev('document.querySelectorAll("#swatches button").length'), 8);
    await typeColor('#paletteSearch', 'dim');
    await ev(
      'document.querySelector("#paletteSearch").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",isComposing:true,bubbles:true}))',
    );
    assert.equal(await pickerOpen(), true);
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
    });
    await sleep(180);
    assert.equal(await pickerOpen(), false);
    assert.equal(await readPanel('#count'), '1');
    assert.match(await readPanel('#prompt'), /Overlay \/ Dim/);
    assert.match(await color(), /^rgba\(24, 32, 54, 0.5/);
    await btn('#undo');
    assert.equal(await color(), initial);
    assert.equal(await readPanel('#count'), '0');
    await btn('[data-color=background-color]');
    assert.equal(await ev('document.activeElement.id'), 'paletteSearch');
    const loadColors = async (data) => {
      const name = path.join(scratch, 'colors.json');
      fs.writeFileSync(name, JSON.stringify(data));
      const { root } = await call('DOM.getDocument');
      const node = await call('DOM.querySelector', {
        nodeId: root.nodeId,
        selector: '#paletteFile',
      });
      await call('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [name] });
      await sleep(200);
    };
    await loadColors({ name: 'Bad', colors: { Bad: 'not a color' } });
    assert.match(await readPanel('#paletteError'), /Hex/);
    assert.equal(await readPanel('#paletteName'), 'Studio');
    await loadColors({
      name: 'Design',
      colors: { 'Link / Default': '#0F7166', Subtle: '#DEE7EC' },
    });
    assert.equal(await readPanel('#paletteName'), 'Design');
    const exportedPalette = await ev(`(async () => {
      const original = HTMLAnchorElement.prototype.click;
      let blobURL;
      try {
        HTMLAnchorElement.prototype.click = function () { blobURL = this.href; };
        document.querySelector('#savePalette').click();
        return await (await fetch(blobURL)).json();
      } finally {
        HTMLAnchorElement.prototype.click = original;
      }
    })()`);
    assert.deepEqual(exportedPalette, {
      name: 'Design',
      colors: { 'Link / Default': '#0F7166', Subtle: '#DEE7EC' },
    });
    await btn('#swatches button');
    assert.equal(await color(), 'rgb(15, 113, 102)');
    assert.equal(await pickerOpen(), false);
    assert.equal(await readPanel('#count'), '1');
    assert.match(await readPanel('#prompt'), /Link \/ Default/);
    assert.equal(await readPanel('.change small'), 'Link / Default');
    assert.doesNotMatch(await readPanel('#prompt'), /Subtle/);
    await btn('#undo');
    assert.equal(await color(), initial);
    await btn('#redo');
    await btn('[data-color=background-color]');
    assert.equal(await readPanel('#swatches [aria-current=true] span'), 'Link / Default');
    await btn('#tabFree');
    assert.equal(await actionsVisible(), true);
    await typeColor('#hex', '3857D6');
    await btn('#applyColor');
    assert.doesNotMatch(await readPanel('#prompt'), /Link \/ Default/);
    await btn('#undo');
    await btn('#undo');
    assert.equal(await readPanel('#count'), '0');
    await btn('[data-color=background-color]');
    await loadColors(JSON.parse(fs.readFileSync('examples/palette.json', 'utf8')));
    await btn('#tabFree');
    await typeColor('#hex', 'AABBCC');
    await btn('#tabPalette');
    assert.equal(await actionsVisible(), false);
    await btn('#swatches button');
    assert.equal(await pickerOpen(), false);
    assert.equal(await color(), 'rgb(56, 87, 214)');
    await btn('#undo');
    assert.equal(await color(), initial);
    await btn('[data-color=background-color]');
    await snap('palette');
    await call('Emulation.setDeviceMetricsOverride', {
      width: 270,
      height: 480,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(150);
    await snap('palette-small');
    assert(
      await ev(
        'document.querySelector("#picker").scrollWidth<=document.querySelector("#picker").clientWidth',
      ),
    );
    await call('Emulation.clearDeviceMetricsOverride');
    await ev('window.confirm = () => true');
    await btn('#removePalette');
    await ev('delete window.confirm');
    assert(await ev('!document.getElementById("paletteEmpty").hidden'));
    await btn('#dismiss');
    assert.equal(await color(), initial);
    log('One-click palette PASS');

    for (const width of [270, 320, 450]) {
      await call('Emulation.setDeviceMetricsOverride', {
        width,
        height: 650,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(180);
      await snap('width-' + width);
      if (width === 270) {
        await ev('document.getElementById("annotation").focus()');
        await sleep(150);
        assert(
          await ev(
            'document.getElementById("annotation").getBoundingClientRect().bottom<=document.getElementById("rest").getBoundingClientRect().bottom+1',
          ),
        );
        await snap('note-narrow');
        await ev('document.activeElement.blur();document.getElementById("rest").scrollTop=0');
        await sleep(160);
      }
      if (width === 270) {
        await ev(
          'document.querySelector("#layerName b").textContent="很长的一段图层名称用于测试长文本的截断显示"',
        );
        assert.match(await hoverAction('#layerName'), /很长.*CSS/);
        await snap('hint-narrow');
        assert(
          await ev(
            'document.getElementById("actionHint").getBoundingClientRect().right<=innerWidth-7',
          ),
        );
        await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
      }
      if (width === 270) {
        await btn('[data-color=color]');
        await snap('custom-narrow');
        await btn('#cancelColor');
      }
    }
    await call('Emulation.clearDeviceMetricsOverride');
    await sleep(160);
    const noteState = () =>
      ev(
        `(()=>{const n=document.getElementById('annotation');return {value:n.value, placeholder:n.placeholder, height:n.offsetHeight,visible:n.getBoundingClientRect().bottom<=document.getElementById('rest').getBoundingClientRect().bottom+1}})()`,
      );
    const enterNote = async (value) => {
      await ev(
        '(()=>{const n=document.getElementById("annotation"); n.focus();n.value=' +
          JSON.stringify(value) +
          ';n.dispatchEvent(new Event("input",{bubbles:true}));})()',
      );
      await sleep(140);
    };
    assert.equal((await noteState()).height, 34);
    await enterNote('按钮和标题之间再留 4 px');
    assert.equal((await noteState()).height, 70);
    assert((await noteState()).visible);
    await snap('annotation');
    await ev('document.activeElement.blur()');
    await btn('[data-mode=group]');
    assert.equal((await noteState()).value, '');
    assert.match((await noteState()).placeholder, /同类元素/);
    await enterNote('统一左右内边距');
    await btn('[data-mode=active]');
    assert.equal((await noteState()).value, '');
    assert.match((await noteState()).placeholder, /选中态/);
    await btn('[data-mode=own]');
    assert.equal((await noteState()).value, '按钮和标题之间再留 4 px');
    assert.match(await readPanel('#prompt'), /统一左右内边距/);
    await btn('#undo');
    await btn('#undo');
    assert.equal((await noteState()).value, '');
    assert.equal((await noteState()).height, 34);
    assert.equal(await readPanel('#count'), '0');
    await ev('document.getElementById("rest").scrollTop=0');
    await btn('#more');
    await btn('#keys');
    assert(await ev('document.querySelector("#shortcuts").open'));
    await btn('#closeKeys');
    const firstTop = await ev('document.querySelector(".identity").getBoundingClientRect().y');
    const distance = () => ev('document.querySelector("#distance").textContent');
    const measuring = () => ev('!document.querySelector("#reading").hidden');
    const tabGap = await p.evaluate(
      () =>
        document.querySelector('#tab-three').getBoundingClientRect().left -
        document.querySelector('#tab-two').getBoundingClientRect().right,
    );
    await p.keyboard.down('Alt');
    await p.hover('#tab-three');
    await sleep(130);
    assert.equal(await measuring(), false);
    assert.equal(
      await ev('document.querySelector(".identity").getBoundingClientRect().y'),
      firstTop,
    );
    assert.equal(await distance(), '水平 ' + Math.round(tabGap * 100) / 100 + ' px');
    await p.keyboard.up('Alt');
    await sleep(120);
    assert.equal(await measuring(), false);
    await p.click('#tab-two', { modifiers: ['Alt'] });
    await sleep(160);
    assert.match(await distance(), /上 .*右 .*下 .*左/);
    await btn('#unpin');
    await p.click('#tab-three', { modifiers: ['Alt'] });
    await sleep(180);
    log('pinned', await distance());
    assert.equal(await ev('document.querySelector("#lockState").textContent'), '已固定');
    await p.hover('#heading');
    await sleep(200);
    assert.equal(await distance(), '水平 ' + Math.round(tabGap * 100) / 100 + ' px');
    const shotPanel = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(
      path.join(scratch, 'measure-panel.png'),
      Buffer.from(shotPanel.data, 'base64'),
    );
    const region = await p.locator('.tabs').boundingBox();
    const crop = {
      x: region.x - 18,
      y: region.y - 68,
      width: region.width + 36,
      height: region.height + 108,
    };
    await p.screenshot({ path: path.join(scratch, 'gap.png'), clip: crop });
    await btn('#copySize');
    assert.match(await ev('window.copied'), /#tab-two.*#tab-three.*水平/);
    await btn('#targetParent');
    assert.match(await distance(), /上 .*右 .*下 .*左/);
    await p.screenshot({ path: path.join(scratch, 'box.png'), clip: crop });
    await btn('#unpin');
    await p.click('#heading', { modifiers: ['Alt'] });
    await sleep(130);
    assert.match(await distance(), /垂直/);
    await p.click('#tab-two');
    await sleep(120);
    assert.equal(await measuring(), false);
    await p.click('#tab-three', { modifiers: ['Alt'] });
    await sleep(160);
    assert.match(await distance(), /水平/);
    await p.keyboard.press('Escape');
    await sleep(160);
    assert.equal(await measuring(), false);
    assert.equal(await ev('document.querySelector("#count").textContent'), '0');
    assert.equal(await ev('document.querySelector("#selector").textContent'), '#tab-two');
    await btn('[data-mode=group]');
    await input('height', '50');
    await input('height', '32');
    assert.equal(await ev('document.querySelector("#copy").disabled'), true);
    await input('height', '42');
    await snap('changed');
    await btn('.field.edited .reset');
    assert.equal(await ev('document.querySelector("#count").textContent'), '0');
    await input('height', '42');
    await ev(
      'document.querySelector("[data-property=height]").dispatchEvent(new PointerEvent("pointerdown",{metaKey:true,bubbles:true}))',
    );
    await sleep(150);
    assert.equal(await ev('document.querySelector("#count").textContent'), '0');
    await input('height', '42');
    const sizes = () =>
      p.locator('.tabs button').evaluateAll((bs) => bs.map((x) => x.offsetHeight));
    log(await sizes());
    assert.deepEqual(await sizes(), [42, 42, 42, 42]);
    await btn('#undo');
    assert.deepEqual(await sizes(), [32, 32, 32, 32]);
    await btn('#redo');
    assert.deepEqual(await sizes(), [42, 42, 42, 42]);
    await btn('#original');
    assert.deepEqual(await sizes(), [32, 32, 32, 32]);
    await btn('#original');
    await input('height', '40');
    await btn('[data-mode=active]');
    await input('font-weight', '600');
    await input('thickness', '4');
    await btn('#browse');
    await p.click('#tab-three', { timeout: 2000 });
    log(
      'video',
      await p
        .locator('#tab-three')
        .evaluate((b) => [getComputedStyle(b).fontWeight, getComputedStyle(b, '::after').height]),
    );
    await btn('#review');
    await ev(
      'const intent=document.querySelector("#intent"); intent.value="仅限标签栏"; intent.dispatchEvent(new Event("input"))',
    );
    await snap('changes');
    await btn('#copy');
    const brief = await ev('window.copied');
    log(brief);
    assert.match(brief, /32px → 40px/);
    assert.match(brief, /同类标签（4 个）/);
    assert.match(brief, /400 → 600/);
    assert.match(brief, /2px → 4px/);
    assert.match(brief, /仅限标签栏/);
    assert.doesNotMatch(brief, /42px|!important|\/Users\/|file:\/\/|50px/);
    assert.equal(await ev('document.querySelector("#prompt").textContent'), brief);
    await btn('#undo');
    await btn('#copy');
    assert.doesNotMatch(await ev('window.copied'), /指示线/);
    await btn('#redo');
    await btn('#copy');
    assert.equal(await ev('window.copied'), brief);
    await ev('document.querySelector("#preview").open=true');
    log('capture', scratch);
    const captureSheet = async () => {
      await btn('#capture');
      await sleep(650);
      log(
        await ev(
          '[document.querySelector("#coverage").textContent,document.querySelector("#toast").innerText]',
        ),
      );
      assert((await ev('document.querySelector("#sheet").naturalWidth')) > 600);
      const bytes = await ev(
        'fetch(document.querySelector("#sheet").src).then(r=>r.blob()).then(b=>new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(b)}))',
      );
      fs.writeFileSync(path.join(scratch, 'sheet.png'), Buffer.from(bytes.split(',')[1], 'base64'));
    };
    await ev('document.querySelector("#preview").open=false');
    await captureSheet();
    await ev(
      'navigator.clipboard.write=async items=>window.png=(await items[0].getType("image/png")).size',
    );
    await btn('#copyImage');
    assert((await ev('window.png')) > 1000);
    await btn('#codex');
    await snap('transfer');
    assert.equal(await ev('document.querySelector("#brief").textContent'), brief);
    await ev(
      'document.addEventListener("click",e=>{if(e.target.protocol==="codex:"){e.preventDefault();window.link=e.target.href}},true); const clickA=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.protocol==="codex:")window.link=this.href;else clickA.call(this)}',
    );
    await btn('#launch');
    const link = new URL(await ev('window.link'));
    assert.equal(link.protocol, 'codex:');
    assert.equal(link.searchParams.get('prompt'), brief);
    await sleep(3200);

    const shot = await Promise.race([
      call('Page.captureScreenshot', { format: 'png' }),
      sleep(1300),
    ]);
    if (shot?.data)
      fs.writeFileSync(path.join(scratch, 'lite.png'), Buffer.from(shot.data, 'base64'));
    await btn('#review');
    await btn('[data-color=ink]');
    await typeColor('#hex', '117766');
    await btn('#applyColor');
    log('exporting');
    let root = (await call('DOM.getDocument')).root;
    let node = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#source' });
    await ev(
      'window.downloaded=null; const makeURL=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{blob.text().then(s=>window.downloaded=s);return makeURL(blob)}',
    );
    await call('DOM.setFileInputFiles', {
      nodeId: node.nodeId,
      files: [path.join(scratch, 'demo.html')],
    });
    await sleep(600);
    log(
      await ev(
        '[document.querySelector("#toast").innerText,downloaded?.length,downloaded?.includes("height: 40px"),downloaded?.includes("font-weight: 600")]',
      ),
    );
    assert(await ev('downloaded?.includes("height: 40px")'));
    assert(await ev('downloaded?.includes("#117766")'));
    assert.equal(await ev('downloaded.includes("仅限标签栏")'), false);
    await p.goto('http://127.0.0.1:' + srv.address().port + '/?test=private-key');
    await sleep(200);
    await trigger();
    ({ call, ev, btn, input } = await session());
    log(await ev('document.body.innerText'));
    await p.click('#demo', { timeout: 2000 });
    await sleep(160);
    await p.hover('#labelChild');
    await p.keyboard.down('Alt');
    await sleep(150);
    assert.equal(await distance(), '水平 16 px');
    for (const mod of ['Meta', 'Control']) {
      await p.keyboard.down(mod);
      await sleep(120);
      assert.equal(await distance(), '水平 28 px');
      await p.keyboard.up(mod);
      await sleep(120);
      assert.equal(await distance(), '水平 16 px');
    }
    await p.keyboard.up('Alt');
    await sleep(150);
    assert.equal(await distance(), '');
    assert.equal(await measuring(), false);
    await btn('[data-color=background-color]');
    for (const str of ['1', '12', '123', '1234', '12345', '123456']) await typeColor('#hex', str);
    const webColor = () =>
      p.locator('#demo').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(await webColor(), 'rgb(18, 52, 86)');
    await btn('#cancelColor');
    assert.equal(await webColor(), 'rgba(0, 0, 0, 0)');
    await btn('[data-color=background-color]');
    await typeColor('#hex', '123456');
    await btn('#applyColor');
    assert.equal(await webColor(), 'rgb(18, 52, 86)');
    await input('height', '57');
    log(await p.locator('#demo').evaluate((e) => [e.offsetHeight, e.innerText]));
    assert.equal(await p.locator('#demo').evaluate((e) => e.offsetHeight), 57);
    assert.equal(await p.locator('#demo').innerText(), 'Hello');
    await p.dblclick('#demo');
    await p.keyboard.type('Cancel');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#demo').innerText(), 'Hello');
    await p.dblclick('#demo');
    await p.keyboard.insertText('立即体验');
    await p.keyboard.press('Enter');
    await sleep(180);
    assert.equal(await p.locator('#demo').innerText(), '立即体验');
    await btn('#undo');
    assert.equal(await p.locator('#demo').innerText(), 'Hello');
    await btn('#redo');
    await p.keyboard.down('Space');
    await sleep(150);
    assert.equal(await p.locator('#demo').innerText(), 'Hello');
    assert.equal(await p.locator('#demo').evaluate((e) => e.offsetHeight), 28);
    await p.keyboard.up('Space');
    await sleep(150);
    assert.equal(await p.locator('#demo').innerText(), '立即体验');
    await ev(
      'const annotation=document.querySelector("#annotation");annotation.value="保留跳转逻辑";annotation.dispatchEvent(new Event("input",{bubbles:true}))',
    );
    await btn('#copy');
    const webBrief = await ev('window.copied');
    log(webBrief);
    assert.match(webBrief, /保留跳转逻辑/);
    assert.match(webBrief, /#123456/);
    assert.match(webBrief, /立即体验/);
    assert.match(webBrief, /28px → 57px/);
    assert.doesNotMatch(webBrief, /private-key|仅限标签栏|demo.html/);
    await ev(
      'Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async()=>{throw Error()}}})',
    );
    await btn('#copy');
    assert.equal(await ev('getSelection().toString()'), webBrief);
    await p.reload();
    await sleep(750);
    assert.equal(await p.locator('#demo').innerText(), '立即体验');
    assert.equal(await p.locator('#demo').evaluate((e) => e.offsetHeight), 57);
    assert.equal(await ev('document.querySelector("#prompt").textContent'), webBrief);
    assert.equal(await webColor(), 'rgb(18, 52, 86)');
    const other = await c.newPage();
    await other.goto(local);
    await other.bringToFront();
    await sleep(450);
    assert.equal(await p.locator('#demo').innerText(), 'Hello');
    await p.bringToFront();
    await sleep(600);
    assert.equal(await p.locator('#demo').innerText(), '立即体验');
    await other.close();
    await btn('#browse');
    await p.click('#demo');
    assert.equal(await p.locator('#demo').innerText(), '123');
    await btn('#quit');
    log('after closing', await p.locator('#demo').evaluate((e) => e.offsetHeight));
    assert.equal(await p.locator('#demo').evaluate((e) => e.offsetHeight), 28);
    assert.equal(await p.locator('#demo').innerText(), '123');
    fs.writeFileSync(
      path.join(scratch, 'plain.html'),
      '<html><body><button id="label">Hello</button></body></html>',
    );
    await p.goto('file://' + path.join(scratch, 'plain.html'));
    await trigger();
    ({ call, ev, btn, input } = await session());
    assert.equal(await tourState(), '');
    // Reload the panel document with a pre-upgrade tour flag. Chrome may
    // reuse the previous document when closing and reopening a side panel.
    await ev("localStorage.setItem('framekit:tour:seen','1')");
    await call('Page.reload', { ignoreCache: true });
    await sleep(700);
    ({ call, ev, btn, input } = await session());
    assert.equal(await tourState(), '4 / 4');
    assert.equal(
      await ev(
        'document.querySelector("#tourPrev").hidden && document.querySelector("#tourIndex").hidden',
      ),
      true,
    );
    assert.equal(await ev('localStorage.getItem("framekit:tour:seen")'), '2');
    await call('Emulation.setDeviceMetricsOverride', {
      width: 270,
      height: 480,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(160);
    assert.equal(await ev('document.querySelector("[name=tourMode]:checked").value'), 'full');
    await snap('tour-upgrade');
    await call('Emulation.clearDeviceMetricsOverride');
    await btn('#inspectorMode');
    assert.equal(await tourState(), '');
    assert.equal(await menuOpen(), true);
    await btn('[data-inspector=full]');
    assert.equal(await inspector(), 'full', 'Reopening the side panel restores the preference');
    await switchPanel('simple');
    await p.dblclick('#label');
    await p.keyboard.insertText('Welcome <ABC> & 123');
    await p.keyboard.press('Enter');
    await sleep(200);
    await ev(
      'const ann=document.querySelector("#annotation");ann.value="请确认";ann.dispatchEvent(new Event("input",{bubbles:true}))',
    );
    await ev(
      'const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=blob=>{blob.text().then(s=>window.content=s);return orig(blob)}',
    );
    const root2 = (await call('DOM.getDocument')).root;
    const node2 = await call('DOM.querySelector', { nodeId: root2.nodeId, selector: '#source' });
    await call('DOM.setFileInputFiles', {
      nodeId: node2.nodeId,
      files: [path.join(scratch, 'plain.html')],
    });
    await sleep(400);
    assert.equal(
      await ev('window.content'),
      '<html><body><button id="label">Welcome &lt;ABC&gt; &amp; 123</button></body></html>',
    );
    await btn('#review');
    await ev('window.confirm=()=>true');
    await btn('#clear');
    await p.reload();
    await sleep(500);
    assert.equal(await p.locator('#label').innerText(), 'Hello');
    assert.equal(await ev('document.querySelector("#count").textContent'), '0');
    if (process.env.FRAMEKIT_HTTPS) {
      const web = await c.newPage();
      const res = await web.goto('https://example.com/', {
        waitUntil: 'domcontentloaded',
        timeout: 22000,
      });
      await web.bringToFront();
      await sleep(550);
      log('HTTPS connection prompt', await ev('document.body.innerText'));
      assert.equal(await web.locator('framekit-highlight').count(), 0);
      assert.equal(await ev('document.querySelector("#workspace").hidden'), true);
      await snap('web-permission');
      await trigger(web);
      ({ call, ev, btn, input } = await session());
      log('HTTPS active', await ev('document.body.innerText'));
      assert.equal(await web.locator('framekit-highlight').count(), 1);
      assert(res.ok(), res.statusText());
      const title = web.locator('body p').first();
      await title.click({ timeout: 4000 });
      await sleep(180);
      const base = await title.evaluate((el) => getComputedStyle(el).fontSize);
      await input('font-size', '41');
      assert.equal(await title.evaluate((el) => getComputedStyle(el).fontSize), '41px');
      assert.equal(await ev('document.querySelector("#export").hidden'), true);
      await snap('website');
      await btn('#more');
      assert.equal(await ev('document.querySelector("#site").hidden'), false);
      await ev('chrome.permissions.request=async options=>{window.requested=options;return false}');
      await btn('#site');
      assert.deepEqual(await ev('window.requested.origins'), ['https://example.com/*']);
      assert.equal(
        await ev('document.querySelector("#site").getAttribute("aria-pressed")'),
        'false',
      );
      await p.bringToFront();
      await sleep(550);
      assert.equal(await title.evaluate((el) => getComputedStyle(el).fontSize), base);
      await web.bringToFront();
      await sleep(650);
      assert.equal(await title.evaluate((el) => getComputedStyle(el).fontSize), '41px');
      await btn('#review');
      await ev('window.confirm=()=>true');
      await btn('#clear');
      assert.equal(await title.evaluate((el) => getComputedStyle(el).fontSize), base);
      await web.close();
      log('HTTPS PASS');
    }
    log('OK');
  } finally {
    await c.close();
    srv.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
