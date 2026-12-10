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

// ------------------------------------------------ fixture isolation (T01 finding 2)

const TEST_MARKER = '// ------------------------------------------------ direct validator tests ---';

/**
 * Static guard: protocol modules never use the test-only fixtures; in
 * validators/account.ak only test blocks after TEST_MARKER may use them.
 * Returns {handlers, tests} line counts for reporting.
 */
export function fixtureGuard() {
  for (const m of ['state', 'identity', 'transition']) {
    const src = readFileSync(join(ON_CHAIN, 'lib', 'warppact', `${m}.ak`), 'utf8');
    if (/warppact\/testkit/.test(src)) throw new Error(`${m}.ak imports warppact/testkit`);
  }
  const account = readFileSync(join(ON_CHAIN, 'validators', 'account.ak'), 'utf8');
  const at = account.indexOf(TEST_MARKER);
  if (at < 0) throw new Error('account.ak lacks the direct-test marker');
  const handlers = account.slice(0, at);
  const body = handlers.replace(/^use warppact\/testkit as k$/m, '');
  if (/\bk\./.test(body) || /testkit/.test(body.replace(/^\/\/.*$/gm, ''))) {
    throw new Error('validator handlers reference test-only fixtures');
  }
  if (/^\s*test\s/m.test(handlers)) throw new Error('test block above the direct-test marker');
  return {account, at};
}

/**
 * Build a copy of the on-chain project with every test-only artifact removed
 * (testkit.ak, *.test.ak, the testkit import and all direct tests in
 * account.ak) and return its blueprint; the account script must be identical.
 */
export function strippedBlueprint() {
  const {account, at} = fixtureGuard();
  const dir = mkdtempSync(join(tmpdir(), 'wp-e01-strip-'));
  try {
    const copy = join(dir, 'on-chain');
    cpSync(ON_CHAIN, copy, {recursive: true, filter: (p) => !p.startsWith(join(ON_CHAIN, 'build', 'aiken-compile')) && !p.endsWith('plutus.json')});
    rmSync(join(copy, 'lib', 'warppact', 'testkit.ak'));
    for (const t of ['identity.test.ak', 'transition.test.ak']) rmSync(join(copy, 'lib', 'warppact', t), {force: true});
    const stripped = account.slice(0, at).replace(/^\/\/ Test-only fixtures:.*\n/m, '').replace(/^use warppact\/testkit as k\n/m, '');
    writeFileSync(join(copy, 'validators', 'account.ak'), stripped);
    const out = join(dir, 'plutus.json');
    run('aiken', ['build', '--out', out], copy);
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally { rmSync(dir, {recursive: true, force: true}); }
}

// ------------------------------------- PlutusData and compiled-entry evaluation

export const D = {
  i: (n) => ({i: BigInt(n)}),
  b: (hex) => ({b: hex}),
  c: (n, f = []) => ({c: n, f}),
  l: (xs) => ({l: xs}),
  m: (kvs) => ({m: kvs}),
};
export const NONE = D.c(1);
export const some = (x) => D.c(0, [x]);
export const TRUE = D.c(1);

export function toUplc(d) {
  if ('i' in d) return `I ${d.i}`;
  if ('b' in d) return `B #${d.b}`;
  if ('c' in d) return `Constr ${d.c} [${d.f.map(toUplc).join(', ')}]`;
  if ('l' in d) return `List [${d.l.map(toUplc).join(', ')}]`;
  if ('m' in d) return `Map [${d.m.map(([k, v]) => `(${toUplc(k)}, ${toUplc(v)})`).join(', ')}]`;
  throw new Error('bad data');
}

/** Definite-length Plutus Data CBOR (constructors 0..6 as tags 121..127). */
export function toCbor(d) {
  const head = (major, n) => {
    n = BigInt(n);
    if (n < 24n) return [(major << 5) | Number(n)];
    if (n < 256n) return [(major << 5) | 24, Number(n)];
    if (n < 65536n) return [(major << 5) | 25, Number(n >> 8n), Number(n & 255n)];
    if (n < 4294967296n) return [(major << 5) | 26, ...[24n, 16n, 8n, 0n].map((s) => Number((n >> s) & 255n))];
    if (n < 18446744073709551616n) return [(major << 5) | 27, ...[56n, 48n, 40n, 32n, 24n, 16n, 8n, 0n].map((s) => Number((n >> s) & 255n))];
    throw new Error('integer out of CBOR head range');
  };
  const enc = (x) => {
    if ('i' in x) return x.i >= 0n ? head(0, x.i) : head(1, -x.i - 1n);
    if ('b' in x) {
      const bytes = Buffer.from(x.b, 'hex');
      if (bytes.length > 64) throw new Error('chunked bytes not needed for V1 vectors');
      return [...head(2, bytes.length), ...bytes];
    }
    if ('c' in x) {
      if (x.c < 0 || x.c > 6) throw new Error('constructor outside 0..6');
      return [...head(6, 121 + x.c), ...head(4, x.f.length), ...x.f.flatMap(enc)];
    }
    if ('l' in x) return [...head(4, x.l.length), ...x.l.flatMap(enc)];
    if ('m' in x) return [...head(5, x.m.length), ...x.m.flatMap(([k, v]) => [...enc(k), ...enc(v)])];
    throw new Error('bad data');
  };
  return Buffer.from(enc(d)).toString('hex');
}

const keyCred = (h) => D.c(0, [D.b(h)]);
const scriptCred = (h) => D.c(1, [D.b(h)]);
export const enterprise = (cred) => D.c(0, [cred, NONE]);
export const keyAddress = (h) => enterprise(keyCred(h));
export const scriptAddress = (h) => enterprise(scriptCred(h));
/** Value map; `tokens` is a list of [policy, nameHex, qty]. */
export function value(lovelace, tokens = []) {
  const pol = new Map();
  for (const [p, n, q] of tokens) { if (!pol.has(p)) pol.set(p, []); pol.get(p).push([D.b(n), D.i(q)]); }
  return D.m([[D.b(''), D.m([[D.b(''), D.i(lovelace)]])], ...[...pol.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, kv]) => [D.b(p), D.m(kv)])]);
}
export function mintValue(tokens) {
  return D.m(tokens.map(([p, n, q]) => [D.b(p), D.m([[D.b(n), D.i(q)]])]));
}
export const outRef = (tx, ix) => D.c(0, [D.b(tx), D.i(ix)]);
export const NO_DATUM = D.c(0);
export const inline = (d) => D.c(2, [d]);
export const output = (address, val, datum = NO_DATUM) => D.c(0, [address, val, datum, NONE]);
export const input = (ref, out) => D.c(0, [ref, out]);
const bound = (t, incl) => D.c(0, [t, incl ? TRUE : D.c(0)]);
export const finiteRange = (lo, hi) => D.c(0, [bound(D.c(1, [D.i(lo)]), true), bound(D.c(1, [D.i(hi)]), true)]);
export const OPEN_RANGE = D.c(0, [bound(D.c(0), true), bound(D.c(2), true)]);

/** V1 account datum (constructor 0, fields in 04 order). */
export function datum({seq = 0n, reserve, ceiling = null, spent = 0n, enabled = 0n, delegate = null, cap = 0n, merchant = null, expiryMs = 0n}) {
  return D.c(0, [D.i(1), D.i(seq), D.i(reserve), ceiling === null ? NONE : some(D.i(ceiling)), D.i(spent), D.i(enabled),
    delegate === null ? NONE : some(D.b(delegate)), D.i(cap), merchant === null ? NONE : some(merchant), D.i(expiryMs)]);
}

/** Plutus V3 TxInfo (16 fields, stdlib Transaction order). */
export function txInfo({inputs, outputs, mint = [], signatories, redeemers = [], range = OPEN_RANGE, id = '99'.repeat(32), fee = 200000}) {
  return D.c(0, [D.l(inputs), D.l([]), D.l(outputs), D.i(fee), mintValue(mint), D.l([]), D.m([]), range,
    D.l(signatories.map(D.b)), D.m(redeemers), D.m([]), D.b(id), D.m([]), D.l([]), NONE, NONE]);
}
export const mintingCtx = (tx, redeemer, policy) => D.c(0, [tx, redeemer, D.c(0, [D.b(policy)])]);
export const spendingCtx = (tx, redeemer, ref, dat) => D.c(0, [tx, redeemer, D.c(1, [ref, dat])]);

/** Evaluate the applied compiled script against one ScriptContext. */
export function evalScript(compiledHex, ctx) {
  const dir = mkdtempSync(join(tmpdir(), 'wp-e01-eval-'));
  try {
    const f = join(dir, 'script.hex');
    writeFileSync(f, compiledHex);
    const r = run('aiken', ['uplc', 'eval', '--cbor', f, `(con data (${toUplc(ctx)}))`], dir, {allowFail: true});
    const out = r.stdout.trim();
    let ok = false;
    try { ok = r.status === 0 && /\(con unit \(\)\)/.test(JSON.parse(out).result); } catch { ok = false; }
    // A refusal must be a genuine script evaluation failure ("Error" banner
    // from the CEK machine), never a parse/decode/harness error.
    const evaluated = r.status !== 0 && /^\s*Error\s*\n-{3,}/.test(r.stderr);
    if (!ok && !evaluated) throw new Error(`HARNESS: uplc eval did not evaluate the script (exit ${r.status}): ${(out + r.stderr).slice(0, 400)}`);
    return {ok, status: r.status, out: (out + r.stderr).slice(0, 600)};
  } finally { rmSync(dir, {recursive: true, force: true}); }
}
