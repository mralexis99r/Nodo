// Only literal colors are accepted. CSS variables, URLs and declarations are not document data.
export function validTextColor(value) {
  if (typeof value !== 'string' || value.length > 80) return false;
  const color = value.trim().toLowerCase();
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(color)) return true;
  if (
    /^(?:transparent|currentcolor|black|silver|gray|white|maroon|red|purple|fuchsia|green|lime|olive|yellow|navy|blue|teal|aqua|orange|rebeccapurple)$/.test(
      color,
    )
  )
    return true;
  const match = color.match(/^(rgb|rgba|hsl|hsla)\(([^()]*)\)$/);
  if (!match) return false;
  const body = match[2].trim();
  let parts;
  if (body.includes(',')) {
    if (body.includes('/')) return false;
    parts = body.split(',').map((part) => part.trim());
  } else {
    const [channels, alpha, ...extra] = body.split('/');
    if (extra.length) return false;
    parts = channels.trim().split(/\s+/);
    if (alpha !== undefined) parts.push(alpha.trim());
  }
  if (![3, 4].includes(parts.length)) return false;
  const number = /^[-+]?(?:\d+\.?\d*|\.\d+)$/;
  const inRange = (part, maximum, percentOnly = false) => {
    const percent = part.endsWith('%');
    const raw = percent ? part.slice(0, -1) : part;
    return (
      (!percentOnly || percent) &&
      number.test(raw) &&
      Number(raw) >= 0 &&
      Number(raw) <= (percent ? 100 : maximum)
    );
  };
  if (parts[3] !== undefined && !inRange(parts[3], 1)) return false;
  if (match[1].startsWith('rgb')) return parts.slice(0, 3).every((part) => inRange(part, 255));
  return (
    number.test(parts[0].replace(/(?:deg|rad|grad|turn)$/, '')) &&
    inRange(parts[1], 100, true) &&
    inRange(parts[2], 100, true)
  );
}
