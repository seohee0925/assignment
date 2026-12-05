import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBabitalk, parseSton, parseDa, readWon } from '../scripts/providers.js';
import { mergeSnapshots } from '../scripts/snapshot.js';
import { comparisonPrice, filterItems, sourceLink, storedIds, storedSelections } from '../catalog.js';

const time = '2026-12-05T03:00:00.000Z';
const babi = (schemaPrice = 44000, visiblePrice = '44,000') => `
  <script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: '주름 보톡스', offers: { price: schemaPrice, availability: 'https://schema.org/InStock', seller: { name: '테스트의원' } } })}</script>
  <div><div><div><h1>주름 보톡스</h1></div></div><h2>${visiblePrice}원</h2></div>
  <aside><h2>1,000원</h2><p>VAT 포함</p></aside>`;

test('바비톡은 화면과 구조화 데이터 가격이 같을 때만 수집하고 부가세를 추정하지 않는다', () => {
  const [item] = parseBabitalk(babi(), 'https://babitalk.com/events/35638', time);
  assert.equal(item.price, 44000);
  assert.equal(item.vat, 'unknown');
  assert.equal(item.id, 'babitalk-35638');
  assert.deepEqual(item.options, []);
  assert.throws(() => parseBabitalk(babi(209000, '198,000'), 'https://babitalk.com/events/76383', time), /불일치/);
});

test('스톤클리닉은 제품명과 부위가 연결된 옵션을 수집하고 기간이 끝나면 제외한다', () => {
  const html = `<script type="application/ld+json">{"@graph":[{"@type":"MedicalClinic","name":"테스트클리닉","address":{"addressRegion":"서울","addressLocality":"중구","streetAddress":"테스트길 1"}}]}</script>
    <header><h1>보톡스</h1><p>2026.12.01 ~ 2027.02.28 이벤트 가격은 부가세 별도입니다.</p></header>
    <div><p>하이톡스(국산)</p><ul><li><p>주름 1부위</p><span>₩29,000</span></li><li><p>사각턱 40u</p><span>₩39,000</span></li></ul></div>
    <ul><li><label><input type="checkbox"><span aria-hidden="true"></span><span>토닝 1회<span>1회 한정</span></span><span>₩99,000</span></label></li></ul>
    <aside><ul><li><p>다른 상품</p><span>₩1,000</span></li></ul></aside>`;
  const [item] = parseSton(html, 'https://stonclinic.com/promotion/botox', time);
  assert.equal(item.options[0].name, '하이톡스(국산) 주름 1부위');
  assert.equal(item.options.length, 3);
  assert.equal(item.options[2].name, '토닝 1회 · 1회 한정');
  assert.equal(item.price, 29000);
  assert.equal(item.vat, 'excluded');
  assert.equal(comparisonPrice(item, null), 31900);
  assert.throws(() => parseSton(html, item.sourceUrl, '2027-03-01T00:00:00Z'), /기간/);
});

test('공식 가격표의 만원 표기와 정가·이벤트가를 구분한다', () => {
  const html = `<title>보톡스 | 이벤트 / 가격 | 테스트디에이의원</title><main><p>모든 가격은 부가세 별도입니다.</p>
    <div data-price-product id="prices-product-sep26-202"><h4>스킨보톡스</h4>
      <div data-price-option="one"><div data-offer-price><p>정가 11.2만원</p><p>이벤트가 9.9만원</p></div><button data-treatment-add aria-label="담기: 스킨보톡스 국산 3cc 1회"></button></div>
    </div></main><footer><li>서울특별시 중구 테스트길 1</li></footer>`;
  const [item] = parseDa(html, 'https://daclinicmd.com/ko/event/botox', time);
  assert.equal(item.price, 99000);
  assert.equal(item.options[0].price, 99000);
  assert.ok(item.sourceUrl.endsWith('#prices-product-sep26-202'));
  assert.equal(readWon('3.7만원'), 37000);
  for (const value of ['무료', '가격 문의', '-1원', '0원']) assert.throws(() => readWon(value));
});

test('한 출처의 수집이 실패해도 다른 출처의 갱신과 마지막 정상 데이터는 유지한다', () => {
  const item = (sourceId, id) => ({ sourceId, id, options: [], crawledAt: time });
  const old = item('yeoshin', '1');
  const stale = item('babitalk', 'babitalk-1');
  const updated = item('yeoshin', '2');
  const added = item('ston', 'ston-botox');
  const catalog = mergeSnapshots({ items: [old, stale] }, { yeoshin: [updated], ston: [added] }, time);
  assert.deepEqual(catalog.items.map((row) => row.id), ['2', 'babitalk-1', 'ston-botox']);
  assert.equal(catalog.sourceCount, 3);
  assert.equal(catalog.sources[1].collectedAt, stale.crawledAt);
});

test('다른 출처의 같은 숫자 ID를 구분하고 새로고침 뒤에도 선택을 복원한다', () => {
  assert.deepEqual(storedIds(['35638', 'babitalk-35638', 'ston-botox', 'da-sep26-202', '__proto__']), ['35638', 'babitalk-35638', 'ston-botox', 'da-sep26-202']);
  assert.deepEqual(storedSelections({ 'babitalk-35638': 1, 'ston-botox': 0, 'da-sep26-202': null, wrong: 1 }), { 'babitalk-35638': 1, 'ston-botox': 0, 'da-sep26-202': null });
});

test('등록된 출처의 상품 원문과 가격표 위치만 외부 링크로 허용한다', () => {
  for (const url of ['https://babitalk.com/events/35638', 'https://stonclinic.com/promotion/botox', 'https://daclinicmd.com/ko/event/botox#prices-product-sep26-202'])
    assert.equal(sourceLink(url), url);
  for (const url of ['https://babitalk.com/login', 'https://babitalk.com/events/1?next=https://evil.com', 'https://stonclinic.com.evil.com/promotion/botox', 'https://daclinicmd.com/ko/event/botox#anything', 'https://user@babitalk.com/events/1'])
    assert.equal(sourceLink(url), '#');
});

test('부가세 별도인 선택 옵션은 포함 금액으로 환산하고 미확인 금액은 그대로 둔다', () => {
  const item = { price: 10000, options: [{ name: '3부위', price: 30000 }] };
  assert.equal(comparisonPrice({ ...item, vat: 'excluded' }, 0), 33000);
  assert.equal(comparisonPrice({ ...item, vat: 'included' }, 0), 30000);
  assert.equal(comparisonPrice({ ...item, vat: 'unknown' }, 0), 30000);
});

test('출처·예산·부가세 확인 필터와 정렬은 선택한 옵션의 비교 금액을 기준으로 동작한다', () => {
  const rows = [
    { id: 'ston-botox', sourceId: 'ston', title: '보톡스', clinic: '가', source: '스톤클리닉', vat: 'excluded', price: 29000, options: [{name:'3부위',price:39000}] },
    { id: '1', sourceId: 'yeoshin', title: '보톡스', clinic: '나', source: '여신티켓', vat: 'included', price: 30000, options: [] },
    { id: 'babitalk-1', sourceId: 'babitalk', title: '보톡스', clinic: '다', source: '바비톡', vat: 'unknown', price: 28000, options: [] },
  ];
  assert.deepEqual(filterItems(rows, {budget:'30000'}).map((row)=>row.id), ['1','babitalk-1']);
  assert.deepEqual(filterItems(rows, {confirmed:true,budget:'30000'}).map((row)=>row.id), ['1']);
  assert.deepEqual(filterItems(rows, {source:'ston'}).map((row)=>row.id), ['ston-botox']);
  assert.deepEqual(filterItems(rows, {budget:'40000'}, {'ston-botox':0}).map((row)=>row.id), ['1','babitalk-1']);
  assert.deepEqual(filterItems(rows, {}, {}, 'low').map((row)=>row.id), ['babitalk-1','1','ston-botox']);
  assert.deepEqual(filterItems(rows, {query:'바비톡 보톡스'}).map((row)=>row.id), ['babitalk-1']);
});
