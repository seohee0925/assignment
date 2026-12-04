import fs from 'node:fs/promises';
import path from 'node:path';
import robotsParser from 'robots-parser';
import { ORIGIN, discover, parseProduct, sourceUrl } from './parser.js';

const AGENT = 'SisulCheckBot/1.0 (+https://github.com/seohee0925/modoodoc-assignment)';
const output = path.resolve('data/catalog.json');
const limitArg = process.argv.find((x) => x.startsWith('--limit='));
const limit = Math.max(1, Math.min(40, Number(limitArg?.split('=')[1]) || 24));
const report = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  requested: 0,
  succeeded: 0,
  failures: [],
  robots: null,
};
let lastRequest = 0;
let delay = 5000;
async function get(url) {
  const wait = Math.max(0, lastRequest + delay - Date.now());
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();
  const response = await fetch(url, {
    headers: { 'User-Agent': AGENT, Accept: 'text/html' },
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (Number(response.headers.get('content-length')) > 5_000_000)
    throw new Error('페이지 크기 제한 초과');
  return response.text();
}
try {
  const robotsText = await get(`${ORIGIN}/robots.txt`);
  const robots = robotsParser(`${ORIGIN}/robots.txt`, robotsText);
  delay = Math.max(5000, (robots.getCrawlDelay(AGENT) || 0) * 1000);
  report.robots = {
    checkedAt: new Date().toISOString(),
    url: `${ORIGIN}/robots.txt`,
    delayMs: delay,
  };
  if (robots.isAllowed(`${ORIGIN}/`, AGENT) !== true)
    throw new Error('홈페이지 수집이 robots.txt에서 허용되지 않음');
  const home = await get(`${ORIGIN}/`);
  const seeds = [
    35032, 28460, 159, 35116, 2646, 13170, 17618, 37015, 38558, 1078, 32333, 29690, 34458, 35827,
    33514, 21231,
  ];
  const urls = [
    ...new Set([...seeds.map((id) => sourceUrl(`/event/mobile/${id}`)), ...discover(home)]),
  ].slice(0, limit);
  const items = [];
  for (const url of urls) {
    report.requested++;
    try {
      if (robots.isAllowed(url, AGENT) !== true) throw new Error('robots.txt 수집 제한');
      const item = parseProduct(await get(url), url);
      if (!item.available) throw new Error('판매 중으로 확인되지 않음');
      items.push(item);
      report.succeeded++;
      console.log(
        `[${report.requested}/${urls.length}] ${item.clinic} | ${item.category} | ${item.price.toLocaleString()}원`,
      );
    } catch (error) {
      report.failures.push({ url, reason: error.message });
      console.error(`건너뜀: ${url} (${error.message})`);
    }
  }
  report.completedAt = new Date().toISOString();
  await fs.mkdir('data', { recursive: true });
  await fs.writeFile('data/crawl-report.json', JSON.stringify(report, null, 2) + '\n');
  // A broken selector must never wipe the last successful catalog.
  if (items.length < Math.min(3, limit) || items.length < urls.length * 0.6)
    throw new Error('성공률 미달: 기존 스냅샷을 보존합니다.');
  const catalog = {
    version: 1,
    generatedAt: report.completedAt,
    sourceCount: 1,
    sourceName: '여신티켓',
    sourceHome: ORIGIN,
    items,
  };
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(`${output}.tmp`, JSON.stringify(catalog, null, 2) + '\n');
  await fs.rename(`${output}.tmp`, output);
  console.log(`${items.length}개 실제 상품 저장 완료: ${output}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
