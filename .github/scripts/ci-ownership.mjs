import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
}

export async function verifyPrOwnership({
  cwd = process.cwd(),
  baseRef = 'origin/develop',
  headRef,
  headSha = 'HEAD',
  checkInventory = true,
  quiet = false,
}) {
  if (!headRef) {
    throw new Error('headRef is required to derive branch ownership');
  }

  const sandbox = mkdtempSync(join(tmpdir(), 'wp-trusted-ownership-'));
  try {
    const trustedDir = join(sandbox, 'tools', 'ownership');
    mkdirSync(trustedDir, { recursive: true });

    for (const file of ['policy.mjs', 'check.mjs', 'registry.json']) {
      const content = execFileSync('git', ['show', `${baseRef}:tools/ownership/${file}`], {
        cwd,
        encoding: 'utf8',
      });
      writeFileSync(join(trustedDir, file), content, 'utf8');
    }

    const policyUrl = pathToFileURL(join(trustedDir, 'policy.mjs')).href;
    const { BRANCHES, ownerFor, normalized } = await import(policyUrl);
    const registry = JSON.parse(readFileSync(join(trustedDir, 'registry.json'), 'utf8'));

    if (headRef === 'develop' && (baseRef === 'origin/main' || baseRef === 'main')) {
      if (checkInventory) {
        execFileSync(process.execPath, [join(trustedDir, 'check.mjs'), '--inventory'], {
          cwd,
          stdio: 'inherit',
        });
      }
      return { owner: 'release', checkedPaths: 0 };
    }

    const owner = Object.keys(BRANCHES).find((key) => BRANCHES[key] === headRef);
    if (!owner) {
      throw new Error(`Branch ${headRef} has no registered owner in trusted base policy`);
    }

    const raw = execFileSync(
      'git',
      ['diff', '--name-status', '--no-renames', '-z', `${baseRef}...${headSha}`],
      { cwd, encoding: 'utf8' },
    );
    const tokens = raw.split('\0').filter(Boolean);
    const violations = [];
    let checkedPaths = 0;

    for (let i = 0; i < tokens.length; i += 2) {
      const status = tokens[i];
      const filePath = tokens[i + 1];
      if (!/^[AMDT]$/.test(status) || !filePath) {
        throw new Error(`Unsupported diff entry: ${status} ${filePath}`);
      }
      normalized(filePath);
      if (owner !== 'lead' && filePath.startsWith('tools/ownership/')) {
        violations.push(`${filePath}: executor ${owner} cannot modify ownership controls`);
        continue;
      }
      const assigned = ownerFor(filePath, registry.scaffoldPaths);
      if (!assigned || assigned !== owner) {
        violations.push(`${filePath}: assigned to ${assigned ?? 'UNASSIGNED'}, branch owner is ${owner}`);
      }
      checkedPaths++;
    }

    if (violations.length > 0) {
      throw new Error(violations.join('\n'));
    }

    const currentBranch = git(cwd, 'branch', '--show-current');
    if (currentBranch !== headRef) {
      throw new Error(`Current branch ${currentBranch || '(detached)'} does not match ${headRef}`);
    }

    if (owner !== 'lead') {
      execFileSync(
        process.execPath,
        [join(trustedDir, 'check.mjs'), '--base', baseRef, '--head', headSha, '--owner', owner],
        { cwd, stdio: quiet ? 'pipe' : 'inherit' },
      );
    }

    if (checkInventory) {
      execFileSync(process.execPath, ['tools/ownership/check.mjs', '--inventory'], {
        cwd,
        stdio: 'inherit',
      });
    }

    return { owner, checkedPaths };
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}

async function main() {
  const eventName = process.env.GITHUB_EVENT_NAME ?? 'pull_request';
  if (eventName !== 'pull_request') {
    execFileSync(process.execPath, ['tools/ownership/check.mjs', '--inventory'], {
      stdio: 'inherit',
    });
    return;
  }

  const baseBranch = process.env.GITHUB_BASE_REF || 'develop';
  const headRef = process.env.GITHUB_HEAD_REF || '';
  const skipInventory = process.env.WP_SKIP_INVENTORY === '1';

  const result = await verifyPrOwnership({
    cwd: process.cwd(),
    baseRef: `origin/${baseBranch}`,
    headRef,
    headSha: 'HEAD',
    checkInventory: !skipInventory,
  });
  console.log(
    `Trusted ownership check passed for ${result.owner} (${result.checkedPaths} changed path(s))`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
