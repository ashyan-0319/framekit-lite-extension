import { build } from 'esbuild';
import fs from 'node:fs';
import { icons } from 'lucide';
import { theme } from './src/lite/theme.js';
const read = (p) => fs.readFileSync(p, 'utf8');
const set = new Set();
const extra =
  'ArrowUpToLine ChevronRight MessageSquarePlus Layers Type PanelLeft PanelRight PanelTop PanelBottom RotateCcw ArrowRight ArrowDown ArrowRightLeft Scaling WrapText AlignStartVertical AlignCenterVertical AlignEndVertical AlignStartHorizontal AlignCenterHorizontal AlignEndHorizontal AlignHorizontalDistributeCenter AlignVerticalDistributeCenter RotateCw FlipHorizontal2 FlipVertical2 Grid2X2 LayoutDashboard Link2 Unlink Scan Eye EyeOff Blend Plus Minus Rows2 Columns2 AlignHorizontalSpaceBetween SlidersHorizontal SquareDashed Crosshair Crop Frame PanelLeft PanelRight ArrowUpRight SquareStack Ruler Settings2 UnfoldHorizontal UnfoldVertical'.split(
    ' ',
  );
for (const k of extra) set.add(k);
for (const m of read('src/lite/panel.html').matchAll(/~(\w+)~/g)) set.add(m[1]);
const glyph = {};
for (const key of set) {
  if (!icons[key]) throw Error('icon ' + key);
  glyph[key] =
    '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[key]
      .map(
        ([t, attrs]) =>
          '<' +
          t +
          ' ' +
          Object.entries(attrs)
            .map(([k, v]) => k + '="' + v + '"')
            .join(' ') +
          '/>',
      )
      .join('') +
    '</svg>';
}
async function pack(f) {
  return (
    await build({
      entryPoints: ['src/' + f + '.js'],
      bundle: true,
      minify: true,
      format: 'iife',
      target: 'chrome116',
      write: false,
    })
  ).outputFiles[0].text;
}
const credits = [
  'LICENSE',
  'vendor/LICENSE.devstyle',
  'node_modules/lucide/LICENSE',
  'node_modules/parse5/LICENSE',
  'node_modules/entities/LICENSE',
]
  .map((k) => k + '\n' + read(k))
  .join('\n\n');
const dir = 'dist/Framekit-Lite/';
fs.mkdirSync(dir, { recursive: true });
const lite = read('src/lite/panel.html');
for (const f of ['manifest.json', 'worker.js']) fs.copyFileSync('src/lite/' + f, dir + f);
fs.writeFileSync(
  dir + 'panel.html',
  lite.replace(/~(\w+)~/g, (_, k) => glyph[k]),
);
fs.writeFileSync(dir + 'NOTICES.txt', credits);
const variables = Object.entries(theme)
  .map(([role, value]) => '--' + role + ':' + value)
  .join(';');
await build({
  stdin: { contents: ':root{' + variables + '}' + read('src/lite/panel.css'), loader: 'css' },
  minify: true,
  outfile: dir + 'panel.css',
});
await build({
  entryPoints: ['src/lite/panel.js'],
  bundle: true,
  format: 'esm',
  external: ['./parser.js'],
  minify: true,
  target: 'chrome116',
  define: { GLYPHS: JSON.stringify(glyph) },
  outfile: dir + 'panel.js',
});
await build({
  entryPoints: ['src/source.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'chrome116',
  outfile: dir + 'parser.js',
});
fs.writeFileSync(dir + 'pick.js', await pack('lite/pick'));
fs.cpSync('src/lite/icons', dir + 'icons', { recursive: true });
