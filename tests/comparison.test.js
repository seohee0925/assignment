import test from 'node:test';
import assert from 'node:assert/strict';
import {
  offerOf,
  comparedInOrder,
  storedIds,
  storedSelections,
  pageState,
  sourceLink,
  escapeHtml,
} from '../catalog.js';

const a = {
  id: '1',
  price: 16500,
  options: [
    { name: '주름보톡스 1부위', price: 16500, benefitPrice: 7900 },
    { name: '주름보톡스 3부위', price: 33000, benefitPrice: 22700 },
  ],
};
const b = { id: '2', price: 9900, options: [] };

test('비교 표는 카탈로그의 순서가 아닌 사용자가 선택한 순서를 유지한다', () => {
  assert.deepEqual(
    comparedInOrder([a, b], ['2', '1']).map((x) => x.id),
    ['2', '1'],
  );
  assert.deepEqual(
    comparedInOrder([a, b], ['2', '2', 'gone']).map((x) => x.id),
    ['2'],
  );
});

test('원문과 검색어를 HTML에 넣을 때 태그·속성 문자를 이스케이프한다', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(escapeHtml("' & >"), '&#39; &amp; &gt;');
});
test('선택한 옵션의 이름·기본 가격·혜택가를 함께 바꾼다', () => {
  assert.deepEqual(offerOf(a, 1), {
    price: 33000,
    name: '주름보톡스 3부위',
    benefitPrice: 22700,
    selected: true,
    units: ['3부위'],
  });
  assert.equal(offerOf(a, 0).price, 16500);
});
test('옵션 미선택 시 서로 다른 옵션의 용량을 대표 가격과 묶지 않는다', () => {
  const result = offerOf(a, null);
  assert.equal(result.price, 16500);
  assert.equal(result.selected, false);
  assert.deepEqual(result.units, []);
});
test('저장된 옵션이 잘못되었거나 사라지면 대표 가격으로 돌아간다', () => {
  for (const index of [99, -1, 0.5, '1', undefined])
    assert.equal(offerOf(a, index).selected, false);
});
test('비정상 저장 데이터와 페이지 범위를 방어한다', () => {
  assert.deepEqual(storedIds(['1', '1', null, 3, {}, 'javascript:alert(1)', '2']), ['1', '2']);
  assert.deepEqual(storedIds({}), []);
  assert.deepEqual(pageState(7, 3, 8), { current: 1, pages: 1, start: 0, end: 7 });
  assert.equal(pageState(0, 3, 8).current, 1);
});
test('외부 링크에는 등록된 출처의 상품 URL만 사용한다', () => {
  assert.equal(
    sourceLink('https://www.yeoshin.co.kr/event/mobile/1'),
    'https://www.yeoshin.co.kr/event/mobile/1',
  );
  for (const url of [
    'javascript:alert(1)',
    'https://evil.com/event/mobile/1',
    'https://www.yeoshin.co.kr/event/mobile/1?token=x',
    'https://user:pass@www.yeoshin.co.kr/event/mobile/1',
  ])
    assert.equal(sourceLink(url), '#');
});

test('새로고침 시 복원할 옵션은 ID와 유효한 인덱스만 허용한다', () => {
  const restored = storedSelections(JSON.parse('{"1":1,"2":null,"3":-1,"4":"1","5":0.2,"bad":2}'));
  assert.deepEqual(restored, { 1: 1, 2: null });
  assert.equal(offerOf(a, restored['1']).price, 33000);
  for (const invalid of [null, [], 'text', 1]) assert.deepEqual(storedSelections(invalid), {});
});
