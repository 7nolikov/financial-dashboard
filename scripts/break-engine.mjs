/**
 * Puts one defect at a time into a copy of the engine and expects a test to fail (ADR-0012, Q9).
 * Run it before a release: `pnpm break-engine`. The project itself is never changed.
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const FILES = ['src/engine/project.ts', 'src/engine/results.ts', 'src/engine/dates.ts'];
const WORKERS = 4;
/** What a slip of the hand looks like. */
const SLIPS = [
  [/ \+ /g, ' - '],
  [/ - /g, ' + '],
  [/ \* /g, ' / '],
  [/ \/ /g, ' * '],
  [/ >= /g, ' > '],
  [/ <= /g, ' < '],
  [/ > /g, ' >= '],
  [/ < /g, ' <= '],
  [/ === /g, ' !== '],
  [/ !== /g, ' === '],
  [/ && /g, ' || '],
  [/ \|\| /g, ' && '],
  [/ \+= /g, ' -= '],
  [/ -= /g, ' += '],
  [/\b12\b/g, '11'],
  [/Math\.min/g, 'Math.max'],
  [/Math\.max/g, 'Math.min'],
];
/** Defects that change nothing anyone can see, each with the reason. */
const HARMLESS = JSON.parse(readFileSync('scripts/harmless-defects.json', 'utf8'));

const defects = [];
for (const file of FILES) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, n) => {
    if (/^\s*(\/\/|\*|\/\*|import|export type)/.test(line)) return;
    for (const [from, to] of SLIPS)
      for (const m of line.matchAll(from)) {
        const changed = line.slice(0, m.index) + to + line.slice(m.index + m[0].length);
        defects.push({ file, n, line: line.trim(), changed: changed.trim(), full: changed });
      }
  });
}

const run = (cwd) =>
  new Promise((done) => {
    const args = ['run', 'tests/engine', 'tests/random/engine.test.ts', '--bail=1'];
    const child = spawn(join(cwd, 'node_modules/.bin/vitest'), args, {
      cwd,
      stdio: 'ignore',
      env: { ...process.env, RANDOM_LIVES: '150' },
    });
    // A defect that never ends is a defect that was noticed.
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      done(code === 0);
    });
  });

const missed = [];
const queue = [...defects];
async function worker() {
  const cwd = mkdtempSync(join(tmpdir(), 'break-engine-'));
  try {
    for (const part of ['src', 'tests', 'package.json', 'tsconfig.json', 'vitest.config.ts'])
      cpSync(part, join(cwd, part), { recursive: true });
    symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'));
    if (!(await run(cwd))) throw new Error('The tests fail without any defect');
    for (let d = queue.shift(); d; d = queue.shift()) {
      const original = readFileSync(d.file, 'utf8');
      const lines = original.split('\n');
      lines[d.n] = d.full;
      writeFileSync(join(cwd, d.file), lines.join('\n'));
      if (await run(cwd)) missed.push(d);
      writeFileSync(join(cwd, d.file), original);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
await Promise.all(Array.from({ length: WORKERS }, worker));

const known = (d) => HARMLESS.some((h) => h.line === d.line && h.changed === d.changed);
const open = missed.filter((d) => !known(d));
console.log(
  `${defects.length} defects, ${missed.length} not noticed, ${open.length} without a reason`,
);
for (const d of open) console.log(`\n${d.file}:${d.n + 1}\n  - ${d.line}\n  + ${d.changed}`);
process.exitCode = open.length > 0 ? 1 : 0;
