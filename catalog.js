export function offerOf(item, index) {
  const option = Number.isInteger(index) && index >= 0 ? item.options[index] : undefined;
  return {
    price: option?.price ?? item.price,
    name: option?.name ?? '상품 대표 가격',
    benefitPrice: option?.benefitPrice ?? null,
    selected: !!option,
    units: option
      ? [
          ...new Set(
            option.name.match(/\d+(?:\.\d+)?\s*(?:cc|CC|유닛|U(?![a-z])|샷|회|부위|분|줄)/g) || [],
          ),
        ]
      : [],
  };
}

export function comparedInOrder(items, ids) {
  const index = new Map(items.map((item) => [item.id, item]));
  return [...new Set(ids)].map((id) => index.get(id)).filter(Boolean);
}

export function storedIds(value) {
  return Array.isArray(value)
    ? [...new Set(value.filter((id) => typeof id === 'string' && /^\d+$/.test(id)))]
    : [];
}

export function storedSelections(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, index]) =>
        /^\d+$/.test(id) && (index === null || (Number.isInteger(index) && index >= 0)),
    ),
  );
}

export function pageState(count, page, size = 8) {
  const pages = Math.max(1, Math.ceil(count / size));
  const current = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), pages);
  return { current, pages, start: (current - 1) * size, end: Math.min(current * size, count) };
}

export function sourceLink(value) {
  try {
    const url = new URL(value);
    return url.origin === 'https://www.yeoshin.co.kr' &&
      /^\/event\/mobile\/\d+$/.test(url.pathname) &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
      ? url.href
      : '#';
  } catch {
    return '#';
  }
}

export function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character],
  );
}
