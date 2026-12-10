//// WarpPact account spend transitions.
////
//// Canonical specification: planning/04-FINANCIAL-PROTOCOL.md, "Actions".
//// E01-T01 implements the identity-retiring Close path (paired with the
//// Destroy mint). The continuing actions Fund, Set, Pay, Revoke and Withdraw
//// are delivered by E01-T02; until then they are refused.

use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Script}
use cardano/assets
use cardano/transaction.{NoDatum, OutputReference, Transaction, find_input}
use warppact/identity
use warppact/state.{AccountDatum, Close, SpendAction}

/// Spend handler body for account instance parameterized by `owner`. The
/// account hash H is derived from the payment credential of the own input.
pub fn validate_spend(
  owner: VerificationKeyHash,
  datum: Option<AccountDatum>,
  action: SpendAction,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(own_input) = find_input(tx.inputs, own_ref)
  expect Script(h) = own_input.output.address.payment_credential
  let current = identity.account_state(own_input.output, h)
  expect Some(witnessed) = datum
  expect witnessed == current
  when action is {
    Close -> validate_close(owner, h, own_input.output.value, own_ref, tx)
    _ -> {
      trace @"action not available before E01-T02"
      False
    }
  }
}

/// Close: owner signature, same-instance Destroy (exactly -1 marker, nothing
/// else minted), no successor at the account payment credential, no other
/// script input, and a designated owner payout at the owner enterprise key
/// address, without datum or reference script, of at least the full account
/// lovelace V. Allowed in any policy state; fees and collateral are external.
pub fn validate_close(
  owner: VerificationKeyHash,
  h: ByteArray,
  account_value: assets.Assets,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  let full = assets.lovelace_of(account_value)
  let payout =
    list.any(
      tx.outputs,
      fn(output) {
        and {
          output.address == identity.owner_address(owner),
          output.datum == NoDatum,
          output.reference_script == None,
          assets.lovelace_of(output.value) >= full,
        }
      },
    )
  and {
    list.has(tx.extra_signatories, owner)?,
    identity.mints_exactly(tx.mint, h, -1)?,
    identity.only_own_script_input(tx.inputs, own_ref)?,
    list.all(
      tx.outputs,
      fn(output) { !identity.pays_to_script(output.address, h) },
    )?,
    payout?,
  }
}
