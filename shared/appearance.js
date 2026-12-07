export const defaultAccent = '#2383e2';
export const accentPresets = ['#2383e2', '#7c5cc4', '#278366', '#b57528', '#b55678', '#64748b'];
const rgb = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
const luminance = (hex) =>
  rgb(hex)
    .map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    })
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
export function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
export function accentTheme(value, theme) {
  const selected = /^#[\da-f]{6}$/i.test(value || '') ? value : defaultAccent;
  const background = theme === 'dark' ? '#202020' : '#ffffff';
  let foreground = selected;
  if (contrast(foreground, background) < 4.5) {
    const target = theme === 'dark' ? 255 : 0;
    const channels = rgb(selected);
    for (let step = 1; step <= 100; step++) {
      foreground =
        '#' +
        channels
          .map((channel) =>
            Math.round(channel + ((target - channel) * step) / 100)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('');
      if (contrast(foreground, background) >= 4.5) break;
    }
  }
  return {
    '--accent': foreground,
    '--accent-ink': contrast(foreground, '#ffffff') >= 4.5 ? '#ffffff' : '#191919',
    '--accent-tint': foreground + '18',
  };
}
