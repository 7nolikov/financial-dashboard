// Fails when the JavaScript needed to start the app exceeds the budget (ADR-0001, D5).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 130;
const html = readFileSync('dist/index.html', 'utf8');
const files = [...html.matchAll(/(?:src|href)="\/financial-dashboard\/(assets\/[^"]+\.js)"/g)];
if (files.length === 0) throw new Error('No scripts found in dist/index.html');

const bytes = files.reduce((sum, [, f]) => sum + gzipSync(readFileSync(`dist/${f}`)).length, 0);
const kb = bytes / 1024;
console.log(`Initial JavaScript: ${kb.toFixed(1)} KB gzip (limit ${LIMIT_KB} KB)`);
if (kb > LIMIT_KB) process.exit(1);
