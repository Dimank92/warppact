//// Test-only transaction fixtures for WarpPact team Aiken tests.
////
//// Never import this module from validators/ or from the protocol modules
//// (state, identity, transition); verification/E01 checks that it does not
//// reach the compiled scripts. Values follow the public V1 fixture hashes in
//// planning/05-INTERFACES.md (owner=11.., delegate=22.., merchant=33..,
//// seed body 44.. index 0). Policy hashes are synthetic.

use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Address, Script, VerificationKey}
use cardano/assets.{Assets, PolicyId}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Redeemer, ScriptPurpose,
  Spend, Transaction, placeholder,
}
use warppact/identity.{marker_name}
use warppact/state.{AccountDatum, SpendAction}

pub const owner: VerificationKeyHash =
  #"11111111111111111111111111111111111111111111111111111111"

pub const delegate: VerificationKeyHash =
  #"22222222222222222222222222222222222222222222222222222222"

pub const merchant_key: VerificationKeyHash =
  #"33333333333333333333333333333333333333333333333333333333"

pub const other_owner: VerificationKeyHash =
  #"66666666666666666666666666666666666666666666666666666666"

/// Account instance A (owner, seed_a) and B (other_owner, seed_b).
pub const policy_a: PolicyId =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

pub const policy_b: PolicyId =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

pub const foreign_script: PolicyId =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

pub const ada = 1000000

pub fn seed_a() -> OutputReference {
  OutputReference {
    transaction_id: #"4444444444444444444444444444444444444444444444444444444444444444",
    output_index: 0,
  }
}

pub fn seed_b() -> OutputReference {
  OutputReference {
    transaction_id: #"4444444444444444444444444444444444444444444444444444444444444444",
    output_index: 1,
  }
}

pub fn account_ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"7777777777777777777777777777777777777777777777777777777777777777",
    output_index: index,
  }
}

pub fn wallet_ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"8888888888888888888888888888888888888888888888888888888888888888",
    output_index: index,
  }
}

pub fn key_address(key: VerificationKeyHash) -> Address {
  Address { payment_credential: VerificationKey(key), stake_credential: None }
}

pub fn merchant() -> Address {
  key_address(merchant_key)
}

pub fn marker(h: PolicyId, quantity: Int) -> Assets {
  assets.from_asset(h, marker_name, quantity)
}

/// Lovelace plus one marker of `h`.
pub fn account_value(h: PolicyId, lovelace: Int) -> Assets {
  assets.from_lovelace(lovelace) |> assets.merge(marker(h, 1))
}

pub fn account_output(h: PolicyId, lovelace: Int, d: AccountDatum) -> Output {
  Output {
    address: identity.account_address(h),
    value: account_value(h, lovelace),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

pub fn account_input(
  ref: OutputReference,
  h: PolicyId,
  lovelace: Int,
  d: AccountDatum,
) -> Input {
  Input { output_reference: ref, output: account_output(h, lovelace, d) }
}

pub fn key_output(key: VerificationKeyHash, lovelace: Int) -> Output {
  Output {
    address: key_address(key),
    value: assets.from_lovelace(lovelace),
    datum: NoDatum,
    reference_script: None,
  }
}

pub fn wallet_input(
  ref: OutputReference,
  key: VerificationKeyHash,
  lovelace: Int,
) -> Input {
  Input { output_reference: ref, output: key_output(key, lovelace) }
}

/// An input locked by some unrelated script.
pub fn script_input(ref: OutputReference, h: PolicyId, lovelace: Int) -> Input {
  Input {
    output_reference: ref,
    output: Output {
      address: Address { payment_credential: Script(h), stake_credential: None },
      value: assets.from_lovelace(lovelace),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

pub fn spend_redeemer(
  ref: OutputReference,
  action: SpendAction,
) -> Pair<ScriptPurpose, Redeemer> {
  let raw: Data = action
  Pair(Spend(ref), raw)
}

pub fn tx(
  inputs: List<Input>,
  outputs: List<Output>,
  mint: Assets,
  signers: List<VerificationKeyHash>,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: inputs,
    outputs: outputs,
    mint: mint,
    extra_signatories: signers,
  }
}
