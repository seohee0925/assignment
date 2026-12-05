import { load } from 'cheerio';

export const ORIGIN = 'https://www.yeoshin.co.kr';
export const firstVisitOf = (text) => /첫\s*방(?:문)?|초진|신규\s*고객/.test(text);
export function sourceUrl(value) {
  const url = new URL(value, ORIGIN);
  if (
    url.origin !== ORIGIN ||
    !/^\/event\/mobile\/\d+$/.test(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error('허용되지 않은 상품 URL');
  return url.href;
}
const clean = (value) => value.replace(/\s+/g, ' ').trim();
const won = (value) => Number(String(value).replace(/[^\d]/g, ''));
export function categoryOf(text) {
  if (/보톡스|보툴|코어톡스|제오민/.test(text)) return '보톡스';
  if (/제모/.test(text)) return '제모';
  if (/토닝|레블라이트/.test(text)) return '레이저·토닝';
  if (/리프팅|인모드|슈링크|울쎄라|온다|써마지|티타늄|소프웨이브|세르프/.test(text)) return '리프팅';
  return '피부관리';
}
export function discover(html) {
  const $ = load(html);
  return [
    ...new Set(
      $('a[href*="/event/mobile/"]')
        .map((_, e) => {
          try {
            return sourceUrl($(e).attr('href'));
          } catch {
            return null;
          }
        })
        .get(),
    ),
  ];
}
export function parseProduct(html, url, crawledAt = new Date().toISOString()) {
  sourceUrl(url);
  const $ = load(html);
  const schemas = $('script[type="application/ld+json"]')
    .map((_, e) => {
      try {
        return JSON.parse($(e).text());
      } catch {
        return null;
      }
    })
    .get()
    .flat();
  const product = schemas.find((item) => item['@type'] === 'Product');
  if (!product?.name || !product.brand?.name)
    throw new Error('상품 구조가 변경되었거나 종료된 페이지');
  const price = Number(product.offers?.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error('유효한 가격 없음');
  // Structured data is the undiscounted displayed price. Coupon prices are kept separate.
  const options = [];
  $('h3.sr-only').each((_, e) => {
    const rawTitle = clean($(e).text());
    if (!/^[A-Z]\s+/.test(rawTitle)) return;
    const title = rawTitle.replace(/^[A-Z]\s+/, '').replace(/^\[/, '');
    const block = $(e).parent();
    if (
      !$(e)
        .next('div')
        .find('button')
        .filter((_, b) => $(b).text() === '선택').length
    )
      return;
    const prices = block
      .find('div')
      .filter((_, p) => $(p).children().length === 0 && /^[\d,]+원$/.test($(p).text()))
      .map((_, p) => won($(p).text()))
      .get();
    if (!title || !prices.length) return;
    options.push({
      name: title,
      price: prices.at(-1),
      benefitPrice: prices.length > 1 ? prices[0] : null,
    });
  });
  const address = $('div')
    .filter((_, e) => $(e).children().length === 0 && $(e).text() === '주소')
    .last()
    .next()
    .text();
  $('script,style,header,footer').remove();
  const body = clean($('body').text());
  const region =
    /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|전라|경상|제주)/.exec(address)?.[1] ||
    '지역 미확인';
  const district =
    /(?:서울특별시|부산광역시|대구광역시|인천광역시|대전광역시|경기도)\s+([^\s]+)/.exec(
      address,
    )?.[1] || '';
  const relevantText = `${product.name} ${options.map((o) => o.name).join(' ')}`;
  const units = [
    ...new Set(
      relevantText.match(/\d+(?:\.\d+)?\s*(?:cc|CC|유닛|U(?![a-z])|샷|회|부위|분|줄)/g) || [],
    ),
  ];
  // Only the primary price block is inspected. Recommended events elsewhere must not leak VAT status.
  const primaryText = clean($('h1').parent().parent().text());
  const vat = /VAT\s*별도|부가세\s*별도/.test(primaryText)
    ? 'excluded'
    : /VAT\s*포함|포함\s*:\s*VAT/.test(primaryText)
      ? 'included'
      : 'unknown';
  const optionCount = Number(/(\d+)개의 옵션 전체보기/.exec(body)?.[1] || options.length);
  const checks = [
    ...(!units.length ? ['용량·횟수 확인'] : []),
    ...(vat === 'unknown' ? ['부가세 확인'] : []),
    ...(firstVisitOf(relevantText) ? ['첫 방문 조건 확인'] : []),
    ...(options.some((o) => o.benefitPrice !== null) ? ['쿠폰·포인트 적용 조건 확인'] : []),
  ];
  return {
    id: new URL(url).pathname.split('/').at(-1),
    sourceId: 'yeoshin',
    title: clean(product.name),
    clinic: clean(product.brand.name),
    price,
    category: categoryOf(product.name),
    source: '여신티켓',
    sourceUrl: url,
    address: clean(address),
    region,
    district,
    vat,
    units,
    options,
    optionCount,
    checks,
    crawledAt,
    firstVisit: firstVisitOf(relevantText),
    available: product.offers?.availability === 'https://schema.org/InStock',
  };
}
