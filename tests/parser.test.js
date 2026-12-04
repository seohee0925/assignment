import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProduct, sourceUrl, discover, categoryOf, firstVisitOf } from '../scripts/parser.js';
const schema = {
  '@type': 'Product',
  name: '주름 보톡스',
  brand: { name: '테스트의원' },
  offers: { price: '16500', availability: 'https://schema.org/InStock' },
};
function fixture({
  vat = 'VAT 포함',
  price = '16500',
  heading = 'A 주름보톡스 1부위',
  optionName = '주름보톡스 1부위',
} = {}) {
  return `<html><body><script type="application/ld+json">${JSON.stringify({ ...schema, offers: { ...schema.offers, price } })}</script><div><div><h1>주름 보톡스</h1></div><div>${vat}</div></div><section><div><h3 class="sr-only">${heading}</h3><div><div>${optionName}</div><div>7,900원</div><div>16,500원</div><button>선택</button></div></div><h3 class="sr-only">STEP 1</h3><h3 class="sr-only">시술 주의사항</h3></section><div>3개의 옵션 전체보기</div><footer><div><div>주소</div><div>서울특별시 송파구 올림픽로 102</div></div></footer><aside>추천 상품 VAT 별도</aside></body></html>`;
}
test('기본 가격과 조건부 혜택가를 구분하고 의료 설명을 옵션으로 수집하지 않는다', () => {
  const item = parseProduct(fixture(), sourceUrl('/event/mobile/35032'), '2026-12-04T00:00:00Z');
  assert.equal(item.price, 16500);
  assert.equal(item.options.length, 1);
  assert.deepEqual(item.options[0], { name: '주름보톡스 1부위', price: 16500, benefitPrice: 7900 });
  assert.equal(item.optionCount, 3);
  assert.equal(item.vat, 'included');
  assert.equal(item.region, '서울');
  assert.equal(item.district, '송파구');
  assert.deepEqual(item.units, ['1부위']);
});
test('추천 상품에 부가세 문구가 있어도 본 상품의 부가세를 추정하지 않는다', () => {
  assert.equal(
    parseProduct(fixture({ vat: '확인 필요' }), sourceUrl('/event/mobile/1')).vat,
    'unknown',
  );
  assert.equal(
    parseProduct(fixture({ vat: 'VAT 별도' }), sourceUrl('/event/mobile/1')).vat,
    'excluded',
  );
});
test('누락·오류 가격과 종료 페이지는 파싱에 실패한다', () => {
  for (const price of ['', '0', 'invalid', '-100'])
    assert.throws(() => parseProduct(fixture({ price }), sourceUrl('/event/mobile/1')));
  assert.throws(() => parseProduct('<h1>종료</h1>', sourceUrl('/event/mobile/1')));
});
test('고정된 출처·상품 경로만 허용하고 중복을 제거한다', () => {
  for (const url of [
    'http://localhost/',
    'https://evil.com/event/mobile/1',
    'https://www.yeoshin.co.kr/api',
    '/event/mobile/1?x=y',
    '/event/mobile/1#x',
    '//evil.com/event/mobile/1',
  ])
    assert.throws(() => sourceUrl(url));
  assert.deepEqual(
    discover(
      '<a href="/event/mobile/1">1</a><a href="/event/mobile/1">2</a><a href="https://evil.com/event/mobile/3">3</a>',
    ),
    ['https://www.yeoshin.co.kr/event/mobile/1'],
  );
});
test('상세 옵션에 다른 시술이 있어도 주 상품의 분류를 유지한다', () => {
  assert.equal(categoryOf('LDM 수분 관리'), '피부관리');
  assert.equal(categoryOf('겨드랑이 제모'), '제모');
  assert.equal(categoryOf('듀얼토닝 3000샷'), '레이저·토닝');
});
test('1st 감사제와 신규 장비를 첫 방문 한정으로 오인하지 않는다', () => {
  assert.equal(firstVisitOf('[1st 감사제] 보톡스'), false);
  assert.equal(firstVisitOf('신규 장비 오픈 이벤트'), false);
  assert.equal(firstVisitOf('첫방문 고객 1회'), true);
  assert.equal(firstVisitOf('초진 한정'), true);
});
