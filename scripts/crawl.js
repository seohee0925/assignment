import fs from 'node:fs/promises';
import robotsParser from 'robots-parser';
import { discover, parseProduct, sourceUrl } from './parser.js';
import { parseBabitalk, parseSton, parseDa } from './providers.js';
import { mergeSnapshots } from './snapshot.js';
import { sources } from '../sources.js';

const AGENT = 'SisulCheckBot/1.0 (+https://github.com/seohee0925/modoodoc-assignment)';
const argument = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.split('=')[1];
const limit = Math.max(1, Math.min(40, Number(argument('limit')) || 24));
const selectedSource = argument('source');
const selected = sources.filter((source) => !selectedSource || source.id === selectedSource);
if (!selected.length) throw new Error('--source는 yeoshin, babitalk, ston, da 중 하나입니다.');
const plans = {
  yeoshin: {
    home: '/', seeds: [35032, 28460, 159, 35116, 2646, 13170, 17618, 37015, 38558, 1078, 32333, 29690, 34458, 35827, 33514, 21231].map((id) => `/event/mobile/${id}`),
    parse: (html, url) => [parseProduct(html, url)], discover,
  },
  babitalk: {
    seeds: [35638, 42679, 43778, 70175, 45768, 76383, 59550].map((id) => `/events/${id}`),
    parse: parseBabitalk,
  },
  ston: {
    seeds: ['botox', 'shrink-universe', 'pico-toning', 'skin-booster', 'onda', 'thermage', 'ultherapy-prime', 'potenza'].map((slug) => `/promotion/${slug}`),
    parse: parseSton,
  },
  da: { seeds: ['/ko/event/botox'], parse: parseDa },
};
let previous = null;
try { previous = JSON.parse(await fs.readFile('data/catalog.json', 'utf8')); } catch { /* 첫 수집 */ }
const report = { startedAt: new Date().toISOString(), completedAt: null, requested: 0, succeeded: 0, sources: [], failures: [] };
const updates = {};

async function crawlSource(source) {
  const plan = plans[source.id];
  const result = { id: source.id, name: source.name, requested: 0, succeeded: 0, itemCount: 0, status: 'failed', robots: null, failures: [] };
  let lastRequest = 0;
  let delay = 5000;
  async function get(url) {
    if (new URL(url).origin !== source.origin) throw new Error('출처 외부 요청 차단');
    const wait = Math.max(0, lastRequest + delay - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequest = Date.now();
    const response = await fetch(url, {
      headers: { 'User-Agent': AGENT, Accept: 'text/html' },
      signal: AbortSignal.timeout(20000), redirect: 'error',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (Number(response.headers.get('content-length')) > 5_000_000) throw new Error('페이지 크기 제한 초과');
    const text = await response.text();
    if (Buffer.byteLength(text) > 5_000_000) throw new Error('페이지 크기 제한 초과');
    return text;
  }
  try {
    const robotsUrl = source.origin + '/robots.txt';
    const robots = robotsParser(robotsUrl, await get(robotsUrl));
    delay = Math.max(5000, (robots.getCrawlDelay(AGENT) || 0) * 1000);
    result.robots = { checkedAt: new Date().toISOString(), url: robotsUrl, delayMs: delay };
    const allowedGet = (url) => {
      if (robots.isAllowed(url, AGENT) !== true) throw new Error('robots.txt 수집 제한');
      return get(url);
    };
    let urls = plan.seeds.map((pathname) => source.origin + pathname);
    if (plan.home) urls.push(...plan.discover(await allowedGet(source.origin + plan.home)));
    urls = [...new Set(urls)].slice(0, limit);
    const items = [];
    for (const url of urls) {
      result.requested++;
      try {
        if (source.id === 'yeoshin') sourceUrl(url);
        const parsed = plan.parse(await allowedGet(url), url);
        if (!parsed.length || parsed.some((item) => !item.available)) throw new Error('판매 중으로 확인되지 않음');
        items.push(...parsed);
        result.succeeded++;
        console.log(`[${source.name} ${result.requested}/${urls.length}] ${parsed.map((item) => item.title).join(' / ')}`);
      } catch (error) {
        result.failures.push({ url, reason: error.message });
        console.error(`건너뜀: ${url} (${error.message})`);
      }
    }
    if (result.succeeded < Math.min(2, urls.length) || result.succeeded < urls.length * 0.6)
      throw new Error('성공률 미달: 이 출처의 기존 스냅샷 보존');
    updates[source.id] = items;
    result.itemCount = items.length;
    result.status = 'updated';
  } catch (error) {
    result.failures.push({ url: source.origin, reason: error.message });
    if (previous?.items?.some((item) => (item.sourceId || 'yeoshin') === source.id)) result.status = 'retained';
    console.error(`${source.name}: ${error.message}`);
  }
  return result;
}

// 출처 간에는 병렬 실행하고, 같은 출처에는 최소 5초 간격을 지킵니다.
report.sources = await Promise.all(selected.map(crawlSource));
report.completedAt = new Date().toISOString();
report.requested = report.sources.reduce((sum, source) => sum + source.requested, 0);
report.succeeded = report.sources.reduce((sum, source) => sum + source.succeeded, 0);
report.failures = report.sources.flatMap((source) => source.failures.map((failure) => ({ source: source.name, ...failure })));
await fs.mkdir('data', { recursive: true });
await fs.writeFile('data/crawl-report.json', JSON.stringify(report, null, 2) + '\n');
if (!Object.keys(updates).length) {
  console.error('갱신된 출처가 없어 기존 카탈로그를 유지합니다.');
  process.exitCode = 1;
} else {
  const catalog = mergeSnapshots(previous, updates, report.completedAt);
  await fs.writeFile('data/catalog.json.tmp', JSON.stringify(catalog, null, 2) + '\n');
  await fs.rename('data/catalog.json.tmp', 'data/catalog.json');
  console.log(`${catalog.sourceCount}개 출처 / ${catalog.items.length}개 실제 상품 저장 완료`);
}
