import { load } from 'cheerio';
import { categoryOf, firstVisitOf } from './parser.js';
import { sourceOf } from '../sources.js';

const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
export function readWon(value) {
  const match = clean(value).replace(/,/g, '').match(/^(?:₩\s*)?(\d+(?:\.\d+)?)\s*(만)?\s*원?$/);
  const amount = match ? Math.round(Number(match[1]) * (match[2] ? 10000 : 1)) : NaN;
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('유효한 공개 가격 없음');
  return amount;
}

function schemas($) {
  return $('script[type="application/ld+json"]').map((_, element) => {
    try {
      const value = JSON.parse($(element).text());
      return value['@graph'] || value;
    } catch { return []; }
  }).get().flat();
}

function itemOf(source, url, id, title, clinic, price, options, address, vat, crawledAt, extra = {}) {
  if (!sourceOf(url) || !title || !clinic || !Number.isFinite(price) || price <= 0)
    throw new Error('상품 필수 정보 누락');
  const text = `${title} ${options.map((option) => option.name).join(' ')}`;
  return {
    id, sourceId: source.id, source: source.name, sourceUrl: url,
    title: clean(title), clinic: clean(clinic), price, category: categoryOf(title),
    address: clean(address),
    region: /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|전라|경상|제주)/.exec(address)?.[1] || '지역 미확인',
    district: /(?:특별시|광역시|경기도)\s+([^\s]+)|^서울\s+([^\s]+)/.exec(address)?.slice(1).find(Boolean) || '',
    vat, units: [], options, optionCount: options.length,
    checks: [
      ...(vat === 'unknown' ? ['부가세 확인'] : []),
      ...(!options.length ? ['옵션·용량·횟수 원문 확인'] : []),
      ...(firstVisitOf(text) ? ['첫 방문 조건 확인'] : []),
      '이벤트 적용 대상·추가 비용 확인',
    ],
    firstVisit: firstVisitOf(text), available: true, crawledAt, ...extra,
  };
}

export function parseBabitalk(html, url, crawledAt = new Date().toISOString()) {
  const source = sourceOf(url);
  if (source?.id !== 'babitalk') throw new Error('바비톡 상품 URL 아님');
  const $ = load(html);
  const product = schemas($).find((schema) => schema['@type'] === 'Product');
  const primary = $('h1').first().parent().parent().parent();
  const prices = primary.find('h2').map((_, element) => clean($(element).text()))
    .get().filter((text) => /^[\d,]+\s*원$/.test(text)).map(readWon);
  const schemaPrice = Number(product?.offers?.price);
  if (!product?.name || !product.offers?.seller?.name || !prices.length ||
      product.offers.availability !== 'https://schema.org/InStock')
    throw new Error('판매 중인 상품의 공개 가격을 확인할 수 없음');
  if (prices[0] !== schemaPrice) throw new Error('화면 가격과 구조화 데이터 가격 불일치');
  const primaryText = clean(primary.text());
  const vat = /VAT\s*포함|부가세\s*포함/.test(primaryText) ? 'included'
    : /VAT\s*별도|부가세\s*별도/.test(primaryText) ? 'excluded' : 'unknown';
  return [itemOf(source, url, `babitalk-${new URL(url).pathname.split('/').at(-1)}`,
    product.name, product.offers.seller.name, schemaPrice, [], '', vat, crawledAt,
    { priceLabel: /체험가/.test(primaryText) ? '공개 체험가' : '공개 할인가' })];
}

export function parseSton(html, url, crawledAt = new Date().toISOString()) {
  const source = sourceOf(url);
  if (source?.id !== 'ston') throw new Error('스톤클리닉 상품 URL 아님');
  const $ = load(html);
  const clinic = schemas($).find((schema) => schema['@type'] === 'MedicalClinic');
  const title = clean($('h1').first().text());
  const header = clean($('h1').first().closest('header').text());
  const dates = [...header.matchAll(/(\d{4})\.(\d{2})\.(\d{2})/g)].map((match) => match.slice(1).join('-'));
  if (dates.length !== 2) throw new Error('이벤트 기간을 확인할 수 없음');
  const collectedDate = new Date(Date.parse(crawledAt) + 9 * 3600000).toISOString().slice(0, 10);
  if (collectedDate < dates[0] || collectedDate > dates[1]) throw new Error('이벤트 진행 기간이 아님');
  const options = [];
  // 예약 버튼의 공개 선택값에는 제품명이, 화면에는 해당 옵션 금액이 들어 있습니다.
  $('a[data-season-item][data-qb-picks]').each((_, element) => {
    const row = $(element);
    let picks;
    try { picks = JSON.parse(row.attr('data-qb-picks')); } catch { return; }
    const price = row.children('span').filter((_, span) => /^₩[\d,]+$/.test(clean($(span).text()))).first().text();
    if (!price || !picks?.[0]?.saved) return;
    const condition = /1인\s*1회|1회\s*한정/.exec(row.text())?.[0];
    options.push({ name: clean(picks[0].saved + (condition ? ` · ${condition}` : '')), price: readWon(price), benefitPrice: null });
  });
  $('ul > li').each((_, element) => {
    const row = $(element);
    const name = clean(row.children('p').first().text());
    if (!name) return;
    const priceNodes = row.find('span').filter((_, span) => !$(span).children().length && /^₩[\d,]+$/.test(clean($(span).text())));
    if (priceNodes.length !== 1) return;
    const group = clean(row.parent().prev('p').text());
    if (!group) return;
    options.push({ name: clean(`${group} ${name}`), price: readWon(priceNodes.first().text()), benefitPrice: null });
  });
  $('ul > li > label').each((_, element) => {
    const row = $(element);
    if (!row.children('input[type="checkbox"]').length) return;
    const spans = row.children('span');
    const price = spans.filter((_, span) => /^₩[\d,]+$/.test(clean($(span).text())));
    const nameNode = spans.filter((_, span) => $(span).attr('aria-hidden') !== 'true' && !/^₩[\d,]+$/.test(clean($(span).text()))).first().clone();
    nameNode.find('span').prepend(' · ');
    const name = clean(nameNode.text());
    if (name && price.length === 1) options.push({ name, price: readWon(price.text()), benefitPrice: null });
  });
  const unique = [...new Map(options.map((option) => [option.name + ':' + option.price, option])).values()];
  if (!clinic?.name || unique.length < 2) throw new Error('공개 옵션 구조 변경');
  const address = `${clinic.address?.addressRegion || ''} ${clinic.address?.addressLocality || ''} ${clinic.address?.streetAddress || ''}`.trim();
  const vat = /부가세\s*별도/.test(header) ? 'excluded' : /부가세\s*포함/.test(header) ? 'included' : 'unknown';
  return [itemOf(source, url, `ston-${new URL(url).pathname.split('/').at(-1)}`,
    title, clinic.name, Math.min(...unique.map((option) => option.price)), unique, address, vat, crawledAt,
    { priceLabel: '공개 이벤트가', validUntil: dates[1] })];
}

export function parseDa(html, url, crawledAt = new Date().toISOString()) {
  const source = sourceOf(url);
  if (source?.id !== 'da') throw new Error('디에이의원 상품 URL 아님');
  const $ = load(html);
  const clinic = clean($('title').text().split('|').at(-1));
  const address = clean($('footer li').filter((_, element) => /^서울특별시\s/.test(clean($(element).text()))).first().text());
  const body = clean($('main').text());
  const vat = /모든 가격은 부가세 별도/.test(body) ? 'excluded' : 'unknown';
  const items = [];
  $('[data-price-product]').each((_, element) => {
    const row = $(element);
    const title = clean(row.find('h4').first().text());
    const options = row.find('[data-price-option]').map((_, option) => {
      const block = $(option);
      const name = clean(block.find('[data-treatment-add]').attr('aria-label')).replace(/^담기:\s*/, '');
      const amount = block.find('[data-offer-price] p').last().text().replace(/^이벤트가\s*/, '');
      if (!name || !amount) throw new Error('공개 옵션의 이름·가격 누락');
      return { name, price: readWon(amount), benefitPrice: null };
    }).get();
    const rowId = row.attr('id');
    if (!title || !options.length || !/^prices-product-[a-z0-9-]+$/.test(rowId || '')) return;
    items.push(itemOf(source, `${url}#${rowId}`, `da-${rowId.replace('prices-product-', '')}`,
      title, clinic, Math.min(...options.map((option) => option.price)), options, address, vat, crawledAt,
      { priceLabel: '공개 이벤트가' }));
  });
  if (!items.length || !address || !/디에이/.test(clinic)) throw new Error('병원 가격표 구조 변경');
  return items;
}
