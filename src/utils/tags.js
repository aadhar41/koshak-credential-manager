export function normalizeTag(tag) {
  return String(tag ?? '')
    .trim()
    .replace(/^#+/, '');
}

export function formatTagLabel(tag) {
  const clean = normalizeTag(tag);
  return clean ? `#${clean}` : '';
}
