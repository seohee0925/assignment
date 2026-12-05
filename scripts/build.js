import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.resolve(root, 'dist');
if (path.dirname(output) !== path.resolve(root)) throw new Error('잘못된 출력 경로');
await fs.rm(output, { recursive: true, force: true });
await fs.mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'catalog.js', 'sources.js', 'favicon.svg']) {
  await fs.copyFile(file, `dist/${file}`);
}
await fs.mkdir('dist/data', { recursive: true });
await fs.copyFile('data/catalog.json', 'dist/data/catalog.json');
console.log('dist 폴더에 정적 파일을 복사했습니다.');
