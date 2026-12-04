import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { sourceUrl } from '../scripts/parser.js';
test('배포 스냅샷은 실제 출처와 올바른 가격·옵션을 갖는다', async () => {
  const catalog = JSON.parse(await fs.readFile('data/catalog.json', 'utf8'));
  assert.ok(catalog.items.length >= 16);
  assert.ok(Number.isFinite(Date.parse(catalog.generatedAt)));
  assert.equal(new Set(catalog.items.map((x) => x.id)).size, catalog.items.length);
  assert.ok(new Set(catalog.items.map((x) => x.category)).size >= 4);
  for (const item of catalog.items) {
    assert.equal(sourceUrl(item.sourceUrl), item.sourceUrl);
    assert.ok(item.price > 0);
    assert.ok(item.clinic);
    assert.ok(item.title);
    assert.ok(item.available);
    assert.ok(['included', 'excluded', 'unknown'].includes(item.vat));
    assert.ok(
      item.options.length <= item.optionCount,
      `${item.id}: 공개 옵션 수가 전체 옵션 수를 초과`,
    );
    for (const o of item.options) {
      assert.ok(o.price > 0);
      assert.ok(!/^STEP\s/.test(o.name));
    }
    assert.ok(Date.parse(item.crawledAt) <= Date.parse(catalog.generatedAt));
  }
});
