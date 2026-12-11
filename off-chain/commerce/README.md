# WarpPact commerce

Owner E03, WP-PLAN-R2. T01 provides bounded profile parsing, immutable quote construction and a pinned SDK adapter for canonical wallet attempts. See [profile and API behavior](PROFILE.md) and [actual compatibility observations](EVIDENCE.md).

Build with `npm run build --workspace @warppact/commerce`, then run `node --test verification/E03/E03-T01.test.mjs`. Tests use explicit canonical wallet fixtures and perform no public operation. The production entry fails closed. Durable merchant delivery is E03-T02; actual script-funded compatibility and settlement remain separately authorized E03-P/T03 gates. Root manifests, exports in manifests, dependency pins and locks remain lead-owned.
