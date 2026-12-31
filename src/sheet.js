export function styleSheet(styles) {
  return styles
    .slice()
    .sort((a, b) => Boolean(a.media) - Boolean(b.media))
    .map(({ key, property, value, media }) => {
      if (
        !/^[a-z-]+$/.test(property) ||
        /[{}<;]|\/\*/.test(key + value) ||
        (media && !/^\((max|min)-width: \d+px\)$/.test(media))
      )
        throw Error('不支持的样式内容');
      const line = key + ' { ' + property + ': ' + value + ' !important; }';
      return media ? '@media ' + media + ' { ' + line + ' }' : line;
    })
    .join('\n');
}
