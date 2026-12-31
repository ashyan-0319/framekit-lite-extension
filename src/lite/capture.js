import { theme } from './theme.js';
// Keep the full frame in memory only long enough to clip numbered regions.
export async function contactSheet(data, { rects, width, height }) {
  const image = new Image();
  image.src = data;
  await image.decode();
  const sx = image.naturalWidth / width,
    sy = image.naturalHeight / height;
  if (Math.abs(sx - sy) > 0.06) throw Error('窗口尺寸有变化，请重新截图');
  const tiles = rects.slice(0, 20).map((r) => {
    const w = Math.min(width, Math.max(292, r.w + 48)),
      h = Math.min(height, r.h + 44);
    const x = Math.max(0, Math.min(width - w, r.x + (r.w - w) / 2)),
      y = Math.max(0, Math.min(height - h, r.y - 22));
    const scale = Math.min(2, 912 / w, 450 / h);
    return { r, x, y, w, h, scale, height: Math.max(76, Math.ceil(h * scale) + 24) };
  });
  const canvas = document.createElement('canvas');
  canvas.width = 104 + Math.ceil(Math.max(...tiles.map((t) => t.w * t.scale)));
  canvas.height = tiles.reduce((s, t) => s + t.height, 0);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = theme.field;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let top = 0;
  for (const { r, x, y, w, h, scale, height: row } of tiles) {
    const dy = top + (row - h * scale) / 2,
      dx = 86;
    ctx.drawImage(image, x * sx, y * sy, w * sx, h * sy, dx, dy, w * scale, h * scale);
    ctx.fillStyle = theme.accent;
    for (const mark of r.marks) {
      const extra = mark.h < 10 ? 4 : 1;
      ctx.beginPath();
      ctx.rect(
        dx + (mark.x - x) * scale - extra,
        dy + (mark.y - y) * scale - extra,
        mark.w * scale + 2 * extra,
        mark.h * scale + 2 * extra,
      );
      ctx.strokeStyle = theme.paper;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = theme.focus;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(42, top + row / 2, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 24px -apple-system,sans-serif';
    ctx.fillStyle = theme.paper;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(r.index), 42, top + row / 2);
    top += row;
    ctx.fillStyle = theme.pressed;
    ctx.fillRect(0, top - 1, 1024, 1);
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('生成截图失败'))), 'image/png'),
  );
}
