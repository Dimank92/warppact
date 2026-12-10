import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { classifyCiEvent, isStrictTriggerPath } from '../../.github/scripts/classify-ci.mjs';
import { verifyPrOwnership } from '../../.github/scripts/ci-ownership.mjs';
import { resolveFrontendConfig, startFrontend } from '../../release/frontend.mjs';

const ROOT = process.cwd();

test('verify.yml implements D11 fast, conditional strict, trusted ownership and artifact upload', () => {
  const workflow = readFileSync(resolve(ROOT, '.github/workflows/verify.yml'), 'utf8');
  assert.match(workflow, /contents:\s*read/);
  assert.match(workflow, /WP_NODE_VERSION:\s*'22\.22\.0'/);
  assert.match(workflow, /WP_JUST_VERSION:\s*'1\.46\.0'/);
  assert.match(workflow, /WP_AIKEN_VERSION:\s*'v1\.1\.24'/);
  assert.match(workflow, /WP_GITLEAKS_VERSION:\s*'8\.24\.3'/);
  assert.match(workflow, /WP_YACI_VERSION:\s*'0\.12\.0'/);
  for (const needle of [
    'classify:',
    'fast:',
    'strict:',
    'node .github/scripts/classify-ci.mjs',
    'node .github/scripts/ci-ownership.mjs',
    'gitleaks git',
    'node tools/ownership/imports.mjs',
    'node tools/ownership/artifacts.mjs --check',
    'shared/v1/tests/contract.test.mjs',
    'just build',
    'just test-on-chain',
    'just test-off-chain',
    'node .github/scripts/run-verifications.mjs',
    'CARDANO_INIT_REQUIRE_DEVNET=1 just test',
    'strict devnet NOT_RUN',
    'actions/upload-artifact@v4',
  ]) {
    assert.ok(workflow.includes(needle), `Missing workflow directive: ${needle}`);
  }
});

test('D11 classifier separates docs, routine UI/SDK, strict paths and gate PRs', () => {
  const docs = classifyCiEvent({
    eventName: 'pull_request',
    baseRef: 'develop',
    headRef: 'feat/e06-web-wallet',
    prTitle: 'docs(e06): update progress',
    changedFiles: ['planning/progress/E06.md', 'README.md'],
  });
  assert.equal(docs.strictRequired, false);
  assert.equal(docs.docsOnly, true);
  assert.equal(docs.tier, 'Docs');
  assert.match(docs.strictReason, /NOT_RUN/);

  const uiRoutine = classifyCiEvent({
    eventName: 'pull_request',
    baseRef: 'develop',
    headRef: 'feat/e06-web-wallet',
    prTitle: 'E06-T01 routes and fixture tests',
    changedFiles: ['off-chain/web/src/routes.ts', 'verification/E06/E06-T01.test.mjs'],
  });
  assert.equal(uiRoutine.strictRequired, false);
  assert.equal(uiRoutine.tier, 'Commit/Sync');
  assert.equal(uiRoutine.owner, 'E06');
  assert.match(uiRoutine.strictReason, /NOT_RUN/);

  const sdkRoutine = classifyCiEvent({
    eventName: 'pull_request',
    baseRef: 'develop',
    headRef: 'feat/e05-sdk-mcp',
    prTitle: 'E05-T01 sdk exports',
    changedFiles: ['off-chain/sdk/src/client.ts', 'verification/E05/E05-T01.test.mjs'],
  });
  assert.equal(sdkRoutine.strictRequired, false);

  for (const gatePr of [
    {
      headRef: 'feat/e06-web-wallet',
      prTitle: 'E06-T03 live owner console',
      changedFiles: ['off-chain/web/src/live.ts', 'verification/E06/E06-T03.test.mjs'],
    },
    {
      headRef: 'feat/e05-sdk-mcp',
      prTitle: 'G6 live MCP verification',
      changedFiles: ['off-chain/sdk/src/mcp.ts'],
    },
    {
      headRef: 'feat/e07-verification-release',
      prTitle: 'E07-T01 CI0 pipeline',
      changedFiles: ['verification/E07/E07-T01.test.mjs'],
    },
    {
      headRef: 'feat/e02-wallet-engine',
      prTitle: 'E02-T02 owner builder',
      changedFiles: ['off-chain/web/src/ignored.ts'],
    },
  ]) {
    const res = classifyCiEvent({
      eventName: 'pull_request',
      baseRef: 'develop',
      ...gatePr,
    });
    assert.equal(res.strictRequired, true, `Expected strict for ${gatePr.prTitle}`);
  }

  for (const p of [
    'on-chain/validators/account.ak',
    'blueprint/warppact-v1.json',
    'devnet/integration.test.mjs',
    'shared/v1/src/schema.ts',
    'off-chain/engine/src/codec.ts',
    'off-chain/commerce/src/index.ts',
    'off-chain/gateway/src/index.ts',
    'verification/system/harness.mjs',
    '.github/workflows/verify.yml',
    'Justfile',
    'off-chain/Justfile',
    'off-chain/web/package.json',
    'package-lock.json',
  ]) {
    assert.equal(isStrictTriggerPath(p), true, `Expected strict path: ${p}`);
  }
  assert.equal(isStrictTriggerPath('off-chain/web/src/index.ts'), false);
  assert.equal(isStrictTriggerPath('off-chain/sdk/src/index.ts'), false);

  const releasePr = classifyCiEvent({
    eventName: 'pull_request',
    baseRef: 'main',
    headRef: 'develop',
    prTitle: 'WarpPact V0.1 release',
    changedFiles: ['planning/progress/E07.md'],
  });
  assert.equal(releasePr.strictRequired, true);
  assert.equal(releasePr.owner, 'release');
});

test('ci-ownership runs trusted base checker and rejects PR checker tampering or foreign paths', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'wp-ci-ownership-'));
  try {
    const git = (...args) =>
      execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trimEnd();

    git('init', '-b', 'develop');
    git('config', 'user.name', 'CI0 Test');
    git('config', 'user.email', 'ci0@example.invalid');
    git('config', 'core.autocrlf', 'false');

    mkdirSync(join(repo, 'tools', 'ownership'), { recursive: true });
    cpSync(resolve(ROOT, 'tools', 'ownership'), join(repo, 'tools', 'ownership'), {
      recursive: true,
    });
    mkdirSync(join(repo, 'devnet'), { recursive: true });
    writeFileSync(join(repo, 'devnet', 'README.md'), 'baseline\n');
    git('add', '.');
    git('commit', '-m', 'base');
    git('branch', 'origin/develop', 'HEAD');

    // 1. Owned PR change passes against trusted base
    git('checkout', '-b', 'feat/e07-verification-release', 'origin/develop');
    writeFileSync(join(repo, 'devnet', 'README.md'), 'updated by E07\n');
    git('add', 'devnet/README.md');
    git('commit', '-m', 'owned update');
    const ok = await verifyPrOwnership({
      cwd: repo,
      baseRef: 'origin/develop',
      headRef: 'feat/e07-verification-release',
      headSha: 'HEAD',
      checkInventory: false,
      quiet: true,
    });
    assert.equal(ok.owner, 'E07');
    assert.equal(ok.checkedPaths, 1);

    // 2. Tampering with tools/ownership/check.mjs to exit 0 is still blocked by trusted base
    writeFileSync(join(repo, 'tools', 'ownership', 'check.mjs'), 'process.exit(0);\n');
    git('add', 'tools/ownership/check.mjs');
    git('commit', '-m', 'tamper ownership checker');
    await assert.rejects(
      verifyPrOwnership({
        cwd: repo,
        baseRef: 'origin/develop',
        headRef: 'feat/e07-verification-release',
        headSha: 'HEAD',
        checkInventory: false,
        quiet: true,
      }),
      /cannot modify ownership controls/,
    );

    // 3. Foreign path modification is rejected
    git('checkout', '-B', 'feat/e07-verification-release', 'origin/develop');
    mkdirSync(join(repo, 'off-chain', 'engine', 'src'), { recursive: true });
    writeFileSync(join(repo, 'off-chain', 'engine', 'src', 'index.ts'), 'export {};\n');
    git('add', 'off-chain/engine/src/index.ts');
    git('commit', '-m', 'foreign edit');
    await assert.rejects(
      verifyPrOwnership({
        cwd: repo,
        baseRef: 'origin/develop',
        headRef: 'feat/e07-verification-release',
        headSha: 'HEAD',
        checkInventory: false,
        quiet: true,
      }),
      /assigned to E02/,
    );
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('devnet integration test skips without devnet and fails closed when strict', async () => {
  const execFileAsync = promisify(execFile);
  const runNodeAsync = async (args, opts) => {
    try {
      const { stdout, stderr } = await execFileAsync(process.execPath, args, opts);
      return { status: 0, stdout, stderr };
    } catch (err) {
      return { status: err.code ?? 1, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
    }
  };
  const sandbox = mkdtempSync(join(tmpdir(), 'wp-devnet-probe-'));
  let server;
  try {
    mkdirSync(join(sandbox, 'devnet'), { recursive: true });
    cpSync(
      resolve(ROOT, 'devnet', 'integration.test.mjs'),
      join(sandbox, 'devnet', 'integration.test.mjs'),
    );

    // 1. Unconfigured without CARDANO_INIT_REQUIRE_DEVNET -> graceful skip (exit 0)
    const cleanEnv = { ...process.env };
    delete cleanEnv.INDEXER_URL;
    delete cleanEnv.CARDANO_INIT_REQUIRE_DEVNET;
    const skipRes = await runNodeAsync(['devnet/integration.test.mjs'], {
      cwd: sandbox,
      env: cleanEnv,
      encoding: 'utf8',
    });
    assert.equal(skipRes.status, 0, skipRes.stdout + skipRes.stderr);

    // 2. Unconfigured with CARDANO_INIT_REQUIRE_DEVNET=1 -> hard fail
    const strictMissing = await runNodeAsync(['devnet/integration.test.mjs'], {
      cwd: sandbox,
      env: { ...cleanEnv, CARDANO_INIT_REQUIRE_DEVNET: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(strictMissing.status, 0);

    // 3. Mock indexer serving genesis height=0 vs advancing block height=5
    let blockResponse = { hash: 'aa'.repeat(32), height: 0, slot: 0 };
    server = createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(blockResponse));
    });
    await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const { port } = server.address();
    const indexerUrl = `http://127.0.0.1:${port}/api/v1/`;

    const genesisFail = await runNodeAsync(['devnet/integration.test.mjs'], {
      cwd: sandbox,
      env: { ...cleanEnv, INDEXER_URL: indexerUrl, CARDANO_INIT_REQUIRE_DEVNET: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(genesisFail.status, 0);
    assert.match(genesisFail.stderr, /advancing blocks/);

    // 4. Advancing block but missing blueprint/plutus.json under strict -> fail
    blockResponse = { hash: 'bb'.repeat(32), height: 5, slot: 120 };
    const noBlueprint = await runNodeAsync(['devnet/integration.test.mjs'], {
      cwd: sandbox,
      env: { ...cleanEnv, INDEXER_URL: indexerUrl, CARDANO_INIT_REQUIRE_DEVNET: '1' },
      encoding: 'utf8',
    });
    assert.notEqual(noBlueprint.status, 0);
    assert.match(noBlueprint.stderr, /plutus\.json/);

    // 5. Advancing block + valid blueprint under strict -> pass
    mkdirSync(join(sandbox, 'blueprint'), { recursive: true });
    writeFileSync(
      join(sandbox, 'blueprint', 'plutus.json'),
      JSON.stringify({ validators: [{ title: 'giftcard.giftcard.mint' }] }),
    );
    const strictOk = await runNodeAsync(['devnet/integration.test.mjs'], {
      cwd: sandbox,
      env: { ...cleanEnv, INDEXER_URL: indexerUrl, CARDANO_INIT_REQUIRE_DEVNET: '1' },
      encoding: 'utf8',
    });
    assert.equal(strictOk.status, 0, strictOk.stdout + strictOk.stderr);
  } finally {
    if (server) server.close();
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test('Justfile retains scaffold targets and frontend fails closed without leaking secrets', async () => {
  const justfile = readFileSync(resolve(ROOT, 'Justfile'), 'utf8');
  for (const recipe of [
    'build:',
    'test:',
    'clean:',
    'build-on-chain:',
    'test-on-chain:',
    'build-off-chain:',
    'test-off-chain:',
    'test-integration:',
    'build-foundation:',
    'build-packages:',
    'test-foundation:',
    'verify-ownership',
    'verify-fast:',
    'verify-strict:',
    'frontend',
    'recover-owner:',
    'deploy-preprod:',
  ]) {
    assert.ok(justfile.includes(recipe), `Missing Justfile recipe: ${recipe}`);
  }

  assert.throws(
    () => resolveFrontendConfig({}, ROOT),
    (err) => err.code === 'PROVIDER_UNAVAILABLE',
  );

  const dir = mkdtempSync(join(tmpdir(), 'wp-frontend-preflight-'));
  try {
    const manifestPath = join(dir, 'manifest.json');
    const descPath = join(dir, 'descriptor.json');
    const hash = 'aa'.repeat(32);
    writeFileSync(
      manifestPath,
      JSON.stringify({ network: 'preprod', genesisHash: hash }),
    );
    writeFileSync(
      descPath,
      JSON.stringify({
        accountId: `preprod:${'11'.repeat(28)}.5750`,
        ownerKeyHash: '11'.repeat(28),
        seedRef: `${'44'.repeat(32)}#0`,
        genesisHash: hash,
      }),
    );

    const secretSentinel = 'bf_secret_sentinel_do_not_leak';
    const env = {
      WP_NETWORK: 'preprod',
      WP_MANIFEST: manifestPath,
      WP_OWNER_DESCRIPTOR: descPath,
      WP_PROVIDER_URL: 'https://cardano-preprod.blockfrost.io/api/v0',
      BLOCKFROST_PROJECT_ID: secretSentinel,
      WP_WEB_PORT: '8571',
      WP_OWNER_PORT: '8572',
      WP_GATEWAY_PORT: '8573',
    };

    const cfg = resolveFrontendConfig(env, ROOT);
    assert.equal(cfg.network, 'preprod');
    assert.equal(cfg.ports.webPort, 8571);

    await assert.rejects(startFrontend({ env, repoRoot: ROOT }), {
      code: 'PROVIDER_UNAVAILABLE',
    });

    const cli = spawnSync(process.execPath, ['release/frontend.mjs'], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });
    assert.notEqual(cli.status, 0);
    assert.ok(!cli.stdout.includes(secretSentinel), 'Secret leaked to stdout');
    assert.ok(!cli.stderr.includes(secretSentinel), 'Secret leaked to stderr');

    // Operator env inside repository checkout must be rejected
    const badEnv = join(ROOT, '.env.bad-test');
    assert.throws(
      () => resolveFrontendConfig({ WP_OPERATOR_ENV: badEnv }, ROOT),
      (err) => err.code === 'INVALID_INPUT',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('devnet-test.sh refuses skip when CARDANO_INIT_REQUIRE_DEVNET=1 and yaci-devkit is absent', () => {
  const shCheck = spawnSync('sh', ['-c', 'echo ok'], { encoding: 'utf8' });
  if (shCheck.status !== 0) {
    return;
  }
  const res = spawnSync('sh', ['scripts/devnet-test.sh'], {
    cwd: resolve(ROOT, 'devnet'),
    env: {
      PATH: '/usr/bin:/bin:/c/Program Files/Git/usr/bin:/c/nvm4w/nodejs',
      HOME: tmpdir(),
      CARDANO_INIT_REQUIRE_DEVNET: '1',
    },
    encoding: 'utf8',
  });
  // Only assert the no-yaci-devkit failure branch if yaci-devkit isn't in that minimal PATH
  const hasYaci = spawnSync('sh', ['-c', 'command -v yaci-devkit'], {
    env: { PATH: '/usr/bin:/bin:/c/Program Files/Git/usr/bin:/c/nvm4w/nodejs' },
  }).status === 0;
  if (!hasYaci) {
    assert.notEqual(res.status, 0);
  }
  assert.ok(existsSync(resolve(ROOT, 'devnet/scripts/devnet-test.sh')));
});
