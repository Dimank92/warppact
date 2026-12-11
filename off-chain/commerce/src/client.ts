import {Buffer} from 'node:buffer';
import {ContractError, schemas, type WalletPort, type Quote, type SignedAttempt, type Intent} from '@warppact/v1';
import {validateQuote, immutableQuote} from './quote.js';
import {validateRequirements} from './profile.js';

export type Clock = ()=>bigint;
export const systemClock:Clock = ()=>BigInt(Date.now());

export async function buildPaymentPayload(value:Quote, signed:SignedAttempt, clock:Clock=systemClock) {
  const quote=immutableQuote(validateQuote(value,clock()));
  validateRequirements(quote.requirements);
  const attempt=structuredClone(schemas.signedAttempt.parse(signed));
  const {ExactCardanoScheme}=await import('@x402/cardano/exact/client');
  validateQuote(quote,clock());
  const scheme=new ExactCardanoScheme({
    getAddress:()=>'',
    buildAndSignPaymentTransaction:()=>({transaction:Buffer.from(attempt.signedCborHex,'hex').toString('base64'),nonce:attempt.inputRef}),
  });
  const result=await scheme.createPaymentPayload(2,quote.requirements);
  return {x402Version:2 as const,accepted:structuredClone(quote.requirements),payload:result.payload};
}

export async function preparePurchase(wallet:WalletPort, accountId:string, value:Intent, terms:Quote, clock:Clock=systemClock) {
  const intent=schemas.intent.parse(value);
  if(intent.kind!=='x402') throw new ContractError('INVALID_INPUT','Commerce requires a registered resource intent');
  const quote=immutableQuote(validateQuote(terms,clock()));
  if(BigInt(quote.amount)>BigInt(intent.maxAmount)) throw new ContractError('POLICY_DENIED','Merchant price exceeds intent maximum');
  const preview=schemas.preview.parse(await wallet.preview(accountId,intent,quote));
  if(preview.accountId!==accountId||preview.amount!==quote.amount||preview.payTo!==quote.payTo||preview.asset!==quote.asset||
     preview.intent.kind!=='x402'||preview.intent.resourceId!==intent.resourceId||preview.intent.maxAmount!==intent.maxAmount||
     BigInt(preview.expiresAtMs)<=clock()||BigInt(preview.expiresAtMs)>BigInt(quote.expiresAtMs))
    throw new ContractError('POLICY_DENIED','Wallet preview differs from registered quote');
  const draft=schemas.draft.parse(await wallet.buildPay(preview,preview.stateRef));
  if(draft.inputRef!==preview.stateRef) throw new ContractError('STALE_STATE','Wallet draft input differs from preview');
  validateQuote(quote,clock());
  const attempt=schemas.signedAttempt.parse(await wallet.authorizePay(draft,preview));
  if(attempt.inputRef!==draft.inputRef||attempt.validToSlot!==draft.validToSlot) throw new ContractError('SIGN_DENIED','Signed attempt differs from wallet draft');
  const payload=await buildPaymentPayload(quote,attempt,clock);
  return {preview,attempt,payload};
}
