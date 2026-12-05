import { sourceOf, validItemId } from './sources.js';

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
            option.name.match(/\d+(?:\.\d+)?\s*(?:cc|CC|유닛|[Uu](?![a-z])|[kK]?J|샷|회|부위|분|줄)/g) || [],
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
    ? [...new Set(value.filter(validItemId))]
    : [];
}

export function storedSelections(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([id, index]) =>
        validItemId(id) && (index === null || (Number.isInteger(index) && index >= 0)),
    ),
  );
}

export function pageState(count, page, size = 8) {
  const pages = Math.max(1, Math.ceil(count / size));
  const current = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), pages);
  return { current, pages, start: (current - 1) * size, end: Math.min(current * size, count) };
}

export function sourceLink(value) {
  return sourceOf(value) ? new URL(value).href : '#';
}

export function comparisonPrice(item, index) {
  const price = offerOf(item, index).price;
  return item.vat === 'excluded' ? Math.round(price * 1.1) : price;
}

export function filterItems(items, filters, selections = {}, sort = 'default') {
  const words = (filters.query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const result = items.filter((item) => {
    const text = `${item.title} ${item.clinic} ${item.address} ${item.category} ${item.source} ${item.options.map((option) => option.name).join(' ')}`.toLowerCase();
    return words.every((word) => text.includes(word)) &&
      (!filters.category || filters.category === '전체' || item.category === filters.category) &&
      (!filters.region || filters.region === '전체' || item.region === filters.region) &&
      (!filters.source || filters.source === '전체' || item.sourceId === filters.source) &&
      (!filters.confirmed || item.vat !== 'unknown') &&
      (!filters.budget || comparisonPrice(item, selections[item.id]) <= Number(filters.budget));
  });
  if (sort === 'low' || sort === 'high') result.sort((a, b) =>
    (comparisonPrice(a, selections[a.id]) - comparisonPrice(b, selections[b.id])) * (sort === 'low' ? 1 : -1));
  else if (sort === 'name') result.sort((a, b) => a.clinic.localeCompare(b.clinic, 'ko'));
  return result;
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
