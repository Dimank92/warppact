import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

function collectTests(dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTests(full));
    } else if (entry.name.endsWith('.test.mjs')) {
      files.push(full.replace(/\\/g, '/'));
    }
  }
  return files;
}

const required = 'verification/E07/E07-T01.test.mjs';
if (!existsSync(required)) {
  console.error(`Missing mandatory verification test: ${required}`);
  process.exit(1);
}

const files = [
  ...collectTests('verification/system'),
  ...['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07'].flatMap((id) =>
    collectTests(`verification/${id}`),
  ),
];

console.log(`Running ${files.length} verification test file(s): ${files.join(', ')}`);
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
