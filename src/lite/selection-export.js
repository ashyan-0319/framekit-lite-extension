// Capture only the current visible selection, with the extension overlay temporarily hidden.
export async function saveSelection(rect, format, factor, current, windowId) {
  if (!rect || rect.w < 1 || rect.h < 1) throw Error('请先选中可见元素');
  const { x, y, w, h, width, height } = rect;
  if (x < -0.5 || y < -0.5 || x + w > width + 0.5 || y + h > height + 0.5)
    throw Error('请让整个选区进入可见区域后再导出');
  if (!(await current())) return;
  const url = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  if (!(await current())) return;
  const image = new Image();
  image.src = url;
  await image.decode();
  const sx = image.naturalWidth / width,
    sy = image.naturalHeight / height;
  if (Math.abs(sx - sy) > 0.06) throw Error('窗口尺寸发生变化，请重试');
  const canvas = document.createElement('canvas');
  if (w * h * factor * factor > 24000000 || Math.max(w, h) * factor > 8192)
    throw Error('选区过大，请减小倍率或选区');
  canvas.width = Math.max(1, Math.round(w * factor));
  canvas.height = Math.max(1, Math.round(h * factor));
  canvas
    .getContext('2d')
    .drawImage(image, x * sx, y * sy, w * sx, h * sy, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/' + format, 0.95));
  if (!blob) throw Error('无法生成图片，请减小选区');
  if (!(await current())) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'Framekit-selection@' + factor + 'x.' + (format === 'jpeg' ? 'jpg' : format);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  return link.download;
}
