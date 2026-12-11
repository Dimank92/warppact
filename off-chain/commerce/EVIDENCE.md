# E03 compatibility observations

Checked 2026-12-10 UTC, read-only E03-T01. No payment payload was sent; no signing, `/verify`, `/settle`, deployment or public transaction was performed.

## Hosted advertisement

Command (exit 0 after sandbox network approval):

```sh
curl -sS --max-time 20 --max-filesize 65536 -D /private/tmp/wp-e03-supported-headers.txt -o /private/tmp/wp-e03-supported.json https://x402.preprod.cardanofoundation.org/supported
```

HTTP 200, server Date `Thu, 10 Dec 2026 18:40:05 GMT`. Exact response bytes (no trailing newline), SHA-256 `e3502c9a0c2daab17926acf433e4ef8cb09ca98e791bdf9b0613b634e0e3bb86`:

```json
{"kinds":[{"x402Version":2,"scheme":"exact","network":"cardano:preprod","extra":{"assetTransferMethods":["default","masumi","script"],"areFeesSponsored":false,"l1Confirmations":{"maximum":20,"minimum":0}}}],"extensions":[],"signers":{"cardano:*":[]}}
```

|Capability|Disposition|Evidence limit|
|---|---|---|
|v2 exact Preprod default profile|Advertised supported|GET `/supported`; no payment verified|
|ADA under that profile|Documented by pinned scheme/source|Not specifically enumerated in hosted response; no live ADA verdict|
|Client adapter for signed transaction plus input nonce|Locally supported with pinned SDK|Canonical wallet fixtures only|
|Script-recipient transfer method|Advertised supported|Not evidence of a script-funded payer|
|Hosted script-funded payer|Unknown|Requires separately authorized E03-P|
|Hosted complete ledger-validation hook|Unknown|Not advertised by `/supported`|
|Script-funded payment and resource delivery|Not tested|Requires E03-T03; G4 remains open|
|Built-in facilitator without additional validator handling script spends|Unsupported by inspected source|Explicit fail-closed branch; hosted configuration unknown|

## Primary-source checks

- [Pinned Cardano SDK client](https://github.com/x402-foundation/x402/blob/6323ec74c85607e706e0722dd294365a7fb57768/typescript/packages/mechanisms/cardano/src/exact/client/scheme.ts), commit `6323ec74c85607e706e0722dd294365a7fb57768`. Read through raw source and compared installed 2.26.0 declarations/implementation. `buildAndSignPaymentTransaction` returns `transaction` base64 and `nonce`; the client does not broadcast. License in installed package: Apache-2.0. Context7 returned current main material rather than an exact-version guarantee; the pinned source and installed files control this implementation.
- [Pinned facilitator verification](https://github.com/cardano-foundation/cardano-x402-facilitator/blob/2e1c2fa981fe0fd92d64cc4b185188e600c1d183/docs/verification.md) and [implementation](https://github.com/cardano-foundation/cardano-x402-facilitator/blob/2e1c2fa981fe0fd92d64cc4b185188e600c1d183/src/main/java/org/cardanofoundation/x402/facilitator/service/verification/ExactCardanoScheme.java), commit `2e1c2fa981fe0fd92d64cc4b185188e600c1d183`. Both fetched read-only. Java file SHA-256 `7da07c87663019bccff1d0dee3e67b239eb81c9242a697f4a1ac01b84d777de1`. Script nonce ownership needs an explicit script witness. `checkPhase1` treats script-owned inputs/non-plain bodies as advanced and refuses when `phase1Validator` is absent. A full ledger-validation hook is required, not only execution-unit estimation. HTTP 200 from `/verify` would still require semantic `isValid=true`.
- [Open dependency disposition](../../planning/decisions/F0-dependencies.md): nested Zod input handling remains mitigated by bounding and closed profile checks before SDK parsing. No dependency changed. Recheck reachability before E03-P and release.

Hosted implementation/deployment revision is unknown. Source inspection and network advertisement do not establish hosted runtime configuration. Only an authorized real signed script-payer probe can resolve that; only a separately authorized settled purchase with canonical confirmation and matching resource bytes can qualify G4. No fallback signer or weakened ledger policy is permitted.
