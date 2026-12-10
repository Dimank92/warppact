# WarpPact integration ledger • WP-PLAN-R2

This is the live execution ledger; imported planning status reflects its pre-execution snapshot. The technical lead approved freeze/V1 scope in the user execution session (reply “i approve”). Foundation writer Codex is assigned H1 foundation/f0 with scoped commit/push and PR authorization. The human technical lead retains merge/release authority. No feature executor is launched.

Approved planning source was read-only /Users/integral0830/projects/warp-pact: 33-document bundle SHA-256 2c0c5d20782cd69f7209be88267e94fd3095275dcf6d8d26181be41de0af447b; core e345f3f66a8fce37927f8f6c62d557c75b4ed81ccdf40b31aff99d9a71707b3e. Source and imported file fingerprints are retained in planning/decisions/F0-provenance.json. Generated scaffold instructions were archived byte-for-byte. Root master Markdown trailing spaces were normalized; execution context and freeze provenance were added, and plan 05 Create parameter field was materialized.

Origin https://github.com/Zerovant-Labs/warppact.git, public from 2026-12-10T12:11:06Z. Only root scaffold preceded foundation. At entry main and develop both equalled 17559462a85b7fcbdba5f9c8489b6e06626edd64. G0 technical evidence is verified; human eligibility/registrations/organizer guidance and kickoff receipt are lead-held external evidence, not independently adjudicated here.

F0_SHA is absent until the lead accepts and merges the final foundation PR. A branch push is not a passed F0 gate. CI0 and G1–G9 are NOT_STARTED, waiting for their producers in plan 07. All seven feature origins remain uncreated/unreleased; initial remote tips must be recorded as exactly equal to F0_SHA before launch.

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
  "revision": "WP-PLAN-R2",
  "owner": "Codex foundation writer assigned by technical lead",
  "host": "H1",
  "branch": "foundation/f0",
  "baseSha": "17559462a85b7fcbdba5f9c8489b6e06626edd64",
  "headSha": "8bc1b32ce9d9913d3adfd87e6526022cd76fb638",
  "prNumber": null,
  "state": "IN_PROGRESS",
  "mergedSha": null,
  "artifactVersion": "V1 1.0.0",
  "sha256": "fff1844d1c17c7554490e4b8b0568e28d686d804db8426561b91e57d763ba1d9",
  "evidencePath": "planning/evidence/F0-checkpoint-3.md",
  "tests": "All three checkpoints passed/pushed, and clean-checkout strict acceptance passed at this recorded prior head. A reviewed rollback fixture correction passes 15 local tests; its revised exact-head acceptance remains required. Exact proposed head and final results belong in foundation PR.",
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
  "nextAction": "Publish checkpoint 3, test clean proposed head, open PR to develop. Lead reviews/merges and records actual F0_SHA and artifact hashes in a subsequent reviewed increment."
}
```

## Handoff conditions

The final candidate is identified by its pushed foundation branch head and PR. Final test logs/digests for that exact commit must be attached to the PR after clean-checkout verification. No commit embeds its own SHA. Artifact manifest shared/v1/manifest-v1.json covers V1 sources, fixtures and both dependency locks. Independently verify manifest contents and file-byte hashes before accepting. The blueprint/warppact-v1.json applied-script/descriptor handoff belongs to E01 at G1 and does not exist at F0.

After approved merge, lead uses SETUP §4 to verify the actual merge OID and tree, then publishes a reviewed ledger increment with PR/head/base/F0_SHA, lock/manifest digests, tests, timestamp and named consumers. Only then SETUP §3 creates the seven refs, verifies every first tip equals F0_SHA, records the receipts and separately authorizes writers. No automatic merge or feature launch is performed by foundation tooling.

Dependency audit inventory remains nonzero. Read planning/decisions/F0-dependencies.md for dated, independently reviewed reachability and the E03/E05/release recheck requirements. Preprod deployment, signing and payments require separate operator approval; F0 performs only throwaway local-chain transactions.
