# WarpPact integration ledger • WP-PLAN-R2

This is the live execution ledger; imported planning status reflects its pre-execution snapshot. The technical lead approved freeze/V1 scope in the user execution session (reply “i approve”). Foundation writer Codex is assigned H1 foundation/f0 with scoped commit/push and PR authorization. The human technical lead retains merge/release authority. No feature executor is launched.

Approved planning source was read-only /Users/integral0830/projects/warp-pact: 33-document bundle SHA-256 2c0c5d20782cd69f7209be88267e94fd3095275dcf6d8d26181be41de0af447b; core e345f3f66a8fce37927f8f6c62d557c75b4ed81ccdf40b31aff99d9a71707b3e. Source and imported file fingerprints are retained in planning/decisions/F0-provenance.json. Generated scaffold instructions were archived byte-for-byte. Root master Markdown trailing spaces were normalized; execution context and freeze provenance were added, and plan 05 Create parameter field was materialized.

Origin https://github.com/Zerovant-Labs/warppact.git, public from 2026-12-10T12:11:06Z. Only root scaffold preceded foundation. At entry main and develop both equalled 17559462a85b7fcbdba5f9c8489b6e06626edd64. G0 technical evidence is verified; human eligibility/registrations/organizer guidance and kickoff receipt are lead-held external evidence, not independently adjudicated here.

F0 is PASSED: PR #1 merged as F0_SHA 7ede4872c89e1e12b5603587e29e62d782718950, verified on that exact commit and accepted by the technical lead. CI0 and G1–G9 are NOT_STARTED, waiting for their producers in plan 07. The seven feature origins were created at exactly F0_SHA and are recorded, PASSED, in the BRANCH-ORIGINS entry below. The technical lead has authorized each executor to commit, push and open pull requests from its assigned branch only. No executor has been launched.

## Recorded gate entries

```json
{
  "id": "G0",
  "revision": "WP-PLAN-R2",
  "owner": "lead",
  "host": "H1",
  "branch": "main",
  "baseSha": null,
  "headSha": "17559462a85b7fcbdba5f9c8489b6e06626edd64",
  "prNumber": null,
  "state": "PASSED",
  "mergedSha": null,
  "artifactVersion": "cardano-init 0.6.1 / d2f47310b528a7e3818a5527cd1198009b8ad359",
  "sha256": null,
  "evidencePath": "planning/evidence/F0-checkpoint-1.md",
  "tests": "Lead-attested G0 build/strict pass; origin and toolchain independently checked; aligned strict rerun passed. Human eligibility/kickoff receipts remain with lead.",
  "consumers": [
    "LEAD-FOUNDATION"
  ],
  "deadlineUTC": "2026-12-10T13:00:00Z",
  "nextAction": "Preserve scaffold ancestry and private entrant/form evidence."
}
```

```json
{
  "id": "LEAD-FOUNDATION",
  "gate": "F0",
  "revision": "WP-PLAN-R2",
  "owner": "Codex foundation writer assigned by technical lead; accepted by technical lead",
  "host": "H1",
  "branch": "foundation/f0",
  "baseSha": "17559462a85b7fcbdba5f9c8489b6e06626edd64",
  "headSha": "f60325bb7e3e5316c652ca7f1cfffb621d041b8d",
  "prNumber": 1,
  "state": "PASSED",
  "mergedSha": "7ede4872c89e1e12b5603587e29e62d782718950",
  "mergedAtUTC": "2026-12-10T13:36:22Z",
  "artifactVersion": "V1 1.0.0",
  "sha256": "fff1844d1c17c7554490e4b8b0568e28d686d804db8426561b91e57d763ba1d9",
  "artifactSha256": {
    "package-lock.json": "ead669a77b153ec525c14b599aeb0c36aea4a8e538bb22d7d07ea20611cef7bf",
    "on-chain/aiken.lock": "8913d28251013ccbd2c62bfcfafd47ed53647135e23151b368971f72891ab05b",
    "shared/v1/manifest-v1.json": "fff1844d1c17c7554490e4b8b0568e28d686d804db8426561b91e57d763ba1d9",
    "shared/v1/fixtures/abi-v1.json": "ca7c590adb5d2967622dbd60ac6c7222bf3838daff2a5f6a204035e17b5a60e0",
    "shared/v1/fixtures/cases-v1.json": "37c5a774265841d3c3b2176c7c451c8d647960bf1baa13864c9754a8d6d063e9"
  },
  "evidencePath": "planning/integration-ledger.md",
  "tests": "Independent verification, fresh GitHub clone detached at mergedSha, empty npm cache, Node 22.22.0/npm 10.9.4, 2026-12-10T16:50:34Z–16:57:58Z: npm ci, contract tests 11/11, just build, CARDANO_INIT_REQUIRE_DEVNET=1 just test (7 Aiken checks, 15 foundation tests, devnet smoke, off-chain 10/10 live with 0 skipped), git diff --exit-code and clean status all exit 0. Operator-local log SHA-256 f8480c1dbab6d8cb1e3fcdb302efbbe09eddb8fcc3acb0fa5039b26bb7ff99ee. Also verified: single root G0; merge parents are G0 and headSha with identical trees; five artifact digests equal PR #1; 30 manifest entries; 33 imported-file hashes; scaffold instructions byte-identical; 442 lock records; 122-path ownership diff; gitleaks history clean. Human eligibility, registration and kickoff receipts remain lead-held and were not adjudicated.",
  "review": "PR #1 has no recorded GitHub review or status check. Technical lead accepted F0 in the 2026-12-10 verification session.",
  "dependencyAudit": "OPEN: npm audit 2 critical, 7 high, 9 moderate (18 packages), reproduced 2026-12-10. No version changed and nothing forced. Lead accepted the F0-state disposition in planning/decisions/F0-dependencies.md. No product source imports x402, MCP, undici or hono. That disposition does not name esbuild (used for bundling only, no dev server) or @hono/node-server (MCP SDK HTTP dependency). Conditions: E03 must bound remote payment terms before x402/zod parses them, or obtain a lead-reviewed upgrade; E03, E05, E07 and release must recheck before live use.",
  "ci0": "NOT_STARTED (producer E07-T01); local strict gate applies.",
  "consumers": [
    "E01",
    "E02",
    "E03",
    "E04",
    "E05",
    "E06",
    "E07"
  ],
  "deadlineUTC": "2026-12-10T17:00:00Z",
  "nextAction": "Recorded in develop by PR #2 (78f736eb4a5aaf941968de0343807b9bb0839abf); seven refs created, receipts merged by PR #3 and writer permissions authorized. See BRANCH-ORIGINS."
}
```

```json
{
  "id": "BRANCH-ORIGINS",
  "revision": "WP-PLAN-R2",
  "owner": "lead",
  "host": "H1",
  "origin": "https://github.com/Zerovant-Labs/warppact.git",
  "foundationPr": 1,
  "F0_SHA": "7ede4872c89e1e12b5603587e29e62d782718950",
  "createdUTC": "2026-12-10T17:16:30Z",
  "state": "PASSED",
  "branches": [
    {
      "executor": "E01",
      "host": "H1",
      "branch": "feat/e01-smart-accounts",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E02",
      "host": "H1",
      "branch": "feat/e02-wallet-engine",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E03",
      "host": "H2",
      "branch": "feat/e03-x402-commerce",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E04",
      "host": "H2",
      "branch": "feat/e04-agent-gateway",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E05",
      "host": "H2",
      "branch": "feat/e05-sdk-mcp",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E06",
      "host": "H3",
      "branch": "feat/e06-web-wallet",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    },
    {
      "executor": "E07",
      "host": "H3",
      "branch": "feat/e07-verification-release",
      "initialTip": "7ede4872c89e1e12b5603587e29e62d782718950",
      "pushAuthorization": "AUTHORIZED_BY_LEAD"
    }
  ],
  "tests": "All seven refs were absent, created in one atomic push, and each first remote tip re-read and equal to F0_SHA. Artifact hashes are in the LEAD-FOUNDATION entry.",
  "exception": "PR #2 (head 590db7984347a555b6e8ee08d289c466b2710747) could not be merged through GitHub: the CLI, REST and web merge all failed with server errors. The technical lead authorized a one-time direct push. Merge commit 78f736eb4a5aaf941968de0343807b9bb0839abf was built with --no-ff, parents F0_SHA and that head, tree identical to the strict-gate-verified head, pushed without force at about 2026-12-10T17:16Z.",
  "ci0": "NOT_STARTED (producer E07-T01)",
  "executorsLaunched": false,
  "nextAction": "Lead launches executors per SETUP section 3 on each host; set executorsLaunched only once writers are actually launched.",
  "prNumber": 3,
  "headSha": "3fd5dc5ca57e1bf8f12e71419cb67abc71801c57",
  "mergedSha": "adeaefbe7fead0d78e68523df0819029e7308557",
  "mergedAtUTC": "2026-12-10T17:25:20Z",
  "mergeEvidence": "PR #3 merged by integral-830 on lead authorization; merge parents 78f736eb4a5aaf941968de0343807b9bb0839abf and headSha; merged tree 78379ebfef937d0054d811eb58d47b854952618d identical to the strict-gate-verified head. All seven remote tips re-read equal to F0_SHA at 2026-12-10T17:30:53Z.",
  "authorization": {
    "authorizedBy": "technical lead",
    "recordedAtUTC": "2026-12-10T17:30:53Z",
    "allowed": "Each executor may commit, push and open pull requests from its assigned branch only, subject to path ownership, task dependencies and acceptance requirements.",
    "forbidden": [
      "push directly to main or develop",
      "push to another executor's branch",
      "merge pull requests",
      "force-push, rewrite history or delete branches",
      "modify shared interfaces or dependency locks without the prescribed lead approval"
    ],
    "retainedByLead": "exclusive merge and release authority"
  },
  "authorizationPr": {
    "prNumber": 4,
    "headSha": "349d4aa43dd564ac78b3b69fa393994e55b565c8",
    "mergedSha": "59b2d084bc5cdcafcefc5ad111c4dd10205093c6",
    "mergedAtUTC": "2026-12-10T17:39:27Z",
    "mergedBy": "integral-830 on technical lead authorization",
    "evidence": "Merged with the SETUP section 4 lead queue (WP_CI0=pending, local verified head equal to PR head, base = adeaefbe7fead0d78e68523df0819029e7308557). Merge parents adeaefbe7fead0d78e68523df0819029e7308557 and headSha; merged tree 44fce7f6724c1839df687356b0e484c50ae45cb3 equals the head tree. Strict gate passed on headSha (log SHA-256 3b2285c59f0184de5f39b7c1ffc8ce894f1cc28497dc7009aa459947a137f1c9) and again on mergedSha from a fresh clone, finished 2026-12-10T17:46:55Z (log SHA-256 b9d8d49e80df73016d8ba6e8961558d05665c7c0833bd7cdd09da3f2e02ad2da)."
  },
  "testPolicy": "From D11 (planning/14-DECISION-REGISTER.md), test frequency follows the tiers in planning/10-TEST-AND-ACCEPTANCE.md."
}
```

```json
{
  "id": "REGISTRY-E01",
  "revision": "WP-PLAN-R2",
  "owner": "lead",
  "host": "H1",
  "branch": "foundation/f0",
  "baseSha": "017b96a06ca91a8982219ed8bda9c3f2ddfe1c1a",
  "headSha": "760d2c4ff36edf4d78e4c1894c98aa45c59494e2",
  "prNumber": 8,
  "state": "PASSED",
  "mergedSha": "b3fd69b21d8dec579aa3d6a1fef7219c26c4ddda",
  "change": "15 literal E01 entries added to tools/ownership/registry.json (nine E01-T01 paths, six pre-registered for E01-T02/T03). Nothing removed or reassigned; scaffoldPaths and checker unchanged.",
  "tests": "D11 Commit tier on H1, Node 22.22.0/npm 10.9.4, at headSha tree: just test-foundation PASSED (15/15 tests, inventory 149 paths, 15 source files import-checked, 30 artifact hashes, manifest fff1844d1c17c7554490e4b8b0568e28d686d804db8426561b91e57d763ba1d9); staged and base/head ownership, diff check and staged gitleaks PASSED; E01 head 4f84e07 file list (158 paths) fully registered, list comparison only. just build and strict devnet NOT_RUN: no gate and no strict trigger path.",
  "consumers": [
    "E01 (PR #6)"
  ],
  "openItems": "E02 (PR #7) separately needs registry entries for its E02-T01 paths; not included.",
  "nextAction": "E01 syncs develop, runs just build and the strict gate in an exclusive devnet window, then updates PR #6.",
  "mergedAtUTC": "2026-12-10T18:30:44Z",
  "mergeEvidence": "Merged by integral-830 on technical lead authorization. PR head 83a478c42ee31d81455c2f33dbaa5ce58e112c84, base 017b96a06ca91a8982219ed8bda9c3f2ddfe1c1a; merged tree 6bef1b443b5b03b2fe16b5f960f99837841d0fb0 equals the head tree. just test-foundation PASSED on the exact head before merge (log SHA-256 a47f26c55c943ba110ff6e82d183feadcff2be0c65f60a3a4efaa6f92b524e3e, operator-local)."
}
```

```json
{
  "id": "REGISTRY-E02",
  "revision": "WP-PLAN-R2",
  "owner": "lead",
  "host": "H1",
  "branch": "foundation/f0",
  "baseSha": "b3fd69b21d8dec579aa3d6a1fef7219c26c4ddda",
  "headSha": "1f26881cfe8e69f0c19cf1e873ee2d2f44f7b16f",
  "prNumber": 9,
  "state": "READY_FOR_REVIEW",
  "mergedSha": null,
  "change": "Five literal E02 entries added to tools/ownership/registry.json for the E02-T01 paths. Nothing removed or reassigned; scaffoldPaths and checker unchanged.",
  "tests": "D11 Commit tier on H1 at headSha: just test-foundation PASSED (15/15, inventory 149 paths, 30 artifact hashes); staged and base/head ownership, diff check and staged gitleaks PASSED; E02 head cab1447 file list fully registered, list comparison only. just build and strict devnet NOT_RUN: no gate and no strict trigger path.",
  "consumers": [
    "E02 (PR #7)"
  ],
  "nextAction": "Lead review and merge authorization. After merge E02 syncs develop, runs Sync checks and the strict gate in an exclusive devnet window and updates PR #7."
}
```

## Handoff conditions

The final candidate is identified by its pushed foundation branch head and PR. Final test logs/digests for that exact commit must be attached to the PR after clean-checkout verification. No commit embeds its own SHA. Artifact manifest shared/v1/manifest-v1.json covers V1 sources, fixtures and both dependency locks. Independently verify manifest contents and file-byte hashes before accepting. The blueprint/warppact-v1.json applied-script/descriptor handoff belongs to E01 at G1 and does not exist at F0.

After approved merge, lead uses SETUP §4 to verify the actual merge OID and tree, then publishes a reviewed ledger increment with PR/head/base/F0_SHA, lock/manifest digests, tests, timestamp and named consumers. Only then SETUP §3 creates the seven refs, verifies every first tip equals F0_SHA, records the receipts and separately authorizes writers. No automatic merge or feature launch is performed by foundation tooling.

Dependency audit inventory remains nonzero. Read planning/decisions/F0-dependencies.md for dated, independently reviewed reachability and the E03/E05/release recheck requirements. Preprod deployment, signing and payments require separate operator approval; F0 performs only throwaway local-chain transactions.
