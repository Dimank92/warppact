// Shared helpers for E01 verification wrappers. Executes the real Aiken
// toolchain; never substitutes fixtures for compiler or test results.
import {spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, existsSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ON_CHAIN = join(ROOT, 'on-chain');
export const AIKEN_VERSION = '1.1.24';
const ENV = {...process.env, _ZO_DOCTOR: '0', NO_COLOR: '1'};

export function run(cmd, args, cwd, {allowFail = false} = {}) {
  const started = Date.now();
  const r = spawnSync(cmd, args, {cwd, env: ENV, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024});
  const line = `$ (cd ${cwd.replace(ROOT, '<repo>')} && ${cmd} ${args.join(' ')}) -> exit ${r.status ?? r.error?.code} in ${Date.now() - started}ms`;
  console.log(line);
  if (r.error) throw new Error(`BLOCKED: cannot execute ${cmd}: ${r.error.message}`);
  if (!allowFail && r.status !== 0) throw new Error(`${line}\n${r.stderr.slice(-4000)}`);
  return r;
}

export function aikenVersion() {
  const out = run('aiken', ['--version'], ROOT).stdout.trim();
  return out;
}

/** Run `aiken check` in `dir` and return the parsed JSON report. */
export function aikenCheck(dir, extra = []) {
  const r = run('aiken', ['check', ...extra], dir, {allowFail: true});
  let report;
  try { report = JSON.parse(r.stdout); } catch {
    throw new Error(`aiken check produced no JSON report (exit ${r.status}):\n${r.stderr.slice(-4000)}`);
  }
  report.exitCode = r.status;
  return report;
}

/** Flatten an aiken check report into {module,title,status,traces}. */
export function testsOf(report) {
  return report.modules.flatMap((m) => m.tests.map((t) => ({module: m.name, title: t.title, status: t.status, traces: t.traces ?? []})));
}

export function printCases(label, cases) {
  console.log(`${label}: ${cases.length} cases`);
  for (const c of cases) console.log(`  ${c.status.padEnd(4)} ${c.module}.${c.title}`);
}

/** Build the project blueprint into a temporary file and return it parsed. */
export function buildBlueprint() {
  const dir = mkdtempSync(join(tmpdir(), 'wp-e01-bp-'));
  try {
    const out = join(dir, 'plutus.json');
    run('aiken', ['build', '--out', out], ON_CHAIN);
    return {text: readFileSync(out, 'utf8'), json: JSON.parse(readFileSync(out, 'utf8'))};
  } finally { rmSync(dir, {recursive: true, force: true}); }
}

/** Apply CBOR-hex parameters in order to validator module.name of `blueprintText`. */
export function applyParams(blueprintText, module, validator, paramsHex) {
  const dir = mkdtempSync(join(tmpdir(), 'wp-e01-apply-'));
  try {
    let current = join(dir, 'in.json');
    writeFileSync(current, blueprintText);
    paramsHex.forEach((hex, i) => {
      const next = join(dir, `step${i}.json`);
      run('aiken', ['blueprint', 'apply', '-i', current, '-m', module, '-v', validator, '-o', next, hex], dir);
      current = next;
    });
    return JSON.parse(readFileSync(current, 'utf8'));
  } finally { rmSync(dir, {recursive: true, force: true}); }
}

/** Run the pinned upstream ContractsLibrary test suite from a scratch copy. */
export function upstreamCheck() {
  const pkg = join(ON_CHAIN, 'build', 'packages', 'input-output-hk-contracts-library-aiken');
  if (!existsSync(join(pkg, 'aiken.toml'))) throw new Error('BLOCKED: upstream package not resolved; run aiken check in on-chain first');
  const dir = mkdtempSync(join(tmpdir(), 'wp-e01-upstream-'));
  try {
    cpSync(pkg, join(dir, 'lib'), {recursive: true, filter: (p) => !p.includes(`${join(pkg, 'build')}`)});
    const toml = readFileSync(join(dir, 'lib', 'aiken.toml'), 'utf8');
    return {toml, report: aikenCheck(join(dir, 'lib'))};
  } finally { rmSync(dir, {recursive: true, force: true}); }
}

// Plutus Data CBOR for the account parameters (definite-length).
export const bytesParam = (hex) => {
  if (!/^([0-9a-f]{2}){28}$/.test(hex)) throw new Error('expected 28-byte hex');
  return `581c${hex}`;
};
export const outRefParam = (txHex, index) => {
  if (!/^([0-9a-f]{2}){32}$/.test(txHex) || !Number.isInteger(index) || index < 0 || index > 23) throw new Error('bad outref');
  return `d879825820${txHex}${index.toString(16).padStart(2, '0')}`;
};
