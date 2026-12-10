import {enterpriseAddress,parseQuantity,type Account,type Descriptor,type Network} from '@warppact/v1';
import {h,amount,code,field,list,notice,formatUtc} from './ui.js';
import {href} from './routes.js';

// Minimal CIP-30 surface used by the console. Wallet objects are untrusted input.
export interface Cip30Api {
 getNetworkId():Promise<number>;
 getChangeAddress():Promise<string>;
 getUtxos(...args:unknown[]):Promise<string[]|null|undefined>;
 getCollateral?(...args:unknown[]):Promise<string[]|null|undefined>;
 signTx(tx:string,partialSign?:boolean):Promise<string>;
}
export type WalletInfo={key:string;name:string;apiVersion:string};
export type WalletState=
 {kind:'idle'}|{kind:'connecting';wallet:WalletInfo}|
 {kind:'connected';wallet:WalletInfo;api:Cip30Api;ownerKeyHash:string}|
 {kind:'refused';wallet:WalletInfo}|{kind:'wrongNetwork';wallet:WalletInfo}|
 {kind:'unsupported';wallet:WalletInfo}|{kind:'disconnected';wallet:WalletInfo};

type Injected={name?:unknown;apiVersion?:unknown;enable?:unknown};

export function discoverWallets(cardano:unknown):WalletInfo[] {
 if(cardano===null||typeof cardano!=='object')return [];
 const found:WalletInfo[]=[];
 for(const key of Object.keys(cardano)){
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(key))continue;
  let entry:Injected;
  try{entry=(cardano as Record<string,Injected>)[key];}catch{continue;}
  if(entry===null||typeof entry!=='object'||typeof entry.enable!=='function')continue;
  const name=typeof entry.name==='string'&&entry.name.trim()?entry.name.trim().slice(0,64):key;
  found.push({key,name,apiVersion:typeof entry.apiVersion==='string'?entry.apiVersion.slice(0,16):'unknown'});
 }
 return found.sort((a,b)=>a.name.localeCompare(b.name));
}

// Payment key hash from a CIP-30 hex address. Testnet key-payment headers only.
export function ownerKeyFromAddressHex(hex:string):string|null {
 if(typeof hex!=='string'||!/^([0-9a-f]{2})+$/i.test(hex))return null;
 const bytes=hex.toLowerCase();
 const header=parseInt(bytes.slice(0,2),16),kind=header>>4,network=header&15;
 if(network!==0)return null;
 const keyPayment=[0,2,4,6].includes(kind);
 const length=kind<=3?57:kind<=5?null:29;
 if(!keyPayment||(length!==null&&bytes.length!==length*2)||bytes.length<58)return null;
 return bytes.slice(2,58);
}

const CIP30_REFUSED=-3,CIP30_ACCOUNT_CHANGE=-4;
function cip30Code(error:unknown):number|null {
 const value=(error as {code?:unknown})?.code;
 return typeof value==='number'?value:null;
}

export async function connectWallet(cardano:unknown,wallet:WalletInfo):Promise<WalletState> {
 const entry=(cardano as Record<string,{enable:()=>Promise<Cip30Api>}>|undefined)?.[wallet.key];
 if(!entry||typeof entry.enable!=='function')return {kind:'disconnected',wallet};
 let api:Cip30Api;
 try{api=await entry.enable();}catch(error){
  return cip30Code(error)===CIP30_ACCOUNT_CHANGE?{kind:'disconnected',wallet}:{kind:'refused',wallet};
 }
 try{
  if(await api.getNetworkId()!==0)return {kind:'wrongNetwork',wallet};
  const ownerKeyHash=ownerKeyFromAddressHex(await api.getChangeAddress());
  if(!ownerKeyHash)return {kind:'unsupported',wallet};
  return {kind:'connected',wallet,api,ownerKeyHash};
 }catch(error){
  return cip30Code(error)===CIP30_REFUSED?{kind:'refused',wallet}:{kind:'disconnected',wallet};
 }
}

export function walletNotice(state:WalletState,network:Network):HTMLElement|null {
 const label=network==='preprod'?'Preprod':'the local devnet';
 switch(state.kind){
  case 'refused':return notice('warn','Connection refused',`${state.wallet.name} did not grant access. Nothing was shared or signed.`);
  case 'wrongNetwork':return notice('error','Wrong network',`${state.wallet.name} is not on a test network. Switch it to ${label} and connect again.`);
  case 'unsupported':return notice('error','Unsupported wallet address','The wallet change address is not a testnet key address, so it cannot act as an account owner.');
  case 'disconnected':return notice('warn','Wallet disconnected',`${state.wallet.name} is no longer available. Reconnect to sign owner actions.`);
  default:return null;
 }
}

export function accountCard(descriptor:Descriptor,wallet:WalletState):HTMLLIElement {
 const mine=wallet.kind==='connected'&&wallet.ownerKeyHash===descriptor.ownerKeyHash;
 const badge=wallet.kind!=='connected'?null:mine
  ?h('span',{class:'badge ok'},'Owned by connected wallet')
  :h('span',{class:'badge warn'},'Different owner key');
 const link=h('a',{href:href({name:'account',id:descriptor.accountId}),'data-link':true},'Open account');
 return h('li',{class:'card'},
  h('h3',null,'Account'),
  list(field('Account ID',code(descriptor.accountId)),field('Owner key hash',code(descriptor.ownerKeyHash)),field('Creation transaction',code(descriptor.creationTxId))),
  badge,h('p',null,link));
}

export type Authority={state:'active'|'expired'|'inactive';available:string};
export function authority(account:Account,nowMs:bigint):Authority {
 const policy=account.policy;
 if(!policy.enabled)return {state:'inactive',available:'0'};
 if(nowMs>=parseQuantity(policy.expiryMs))return {state:'expired',available:'0'};
 return {state:'active',available:account.spendable};
}

export function confidenceNotice(account:Account):HTMLElement|null {
 if(account.confidence==='stale')return notice('warn','Possibly out of date',`This view was read at slot ${account.point.slot} and could not be refreshed. Reload before acting on it.`);
 if(account.confidence==='pending')return notice('warn','Pending confirmation','A change to this account is not confirmed yet. The values below are the last confirmed state; the change is not effective until confirmed on chain.');
 return null;
}

export function accountView(account:Account,nowMs:bigint,network:Network):HTMLElement {
 const auth=authority(account,nowMs);
 const authorityLabel=auth.state==='active'?'Available to the delegate':auth.state==='expired'?'Available to the delegate (mandate expired)':'Available to the delegate (no active mandate)';
 const section=h('section',{'aria-labelledby':'wp-balance'});
 section.append(
  h('h2',{id:'wp-balance'},'Balance'),
  confidenceNotice(account)??'',
  list(
   field('Principal',amount(account.principal),'wp-principal'),
   field('Reserve (minimum output floor)',amount(account.reserve)),
   field(authorityLabel,amount(auth.available),'wp-available'),
   field('Pending reservations',account.reserved===null?'Not shown in the owner view':amount(account.reserved)),
   field('Confirmation',h('span',{class:`badge ${account.confidence==='confirmed'?'ok':'warn'}`},account.confidence)),
  ),
  h('h2',null,'Ledger position'),
  list(
   field('Account ID',code(account.accountId)),
   field('Owner key hash',code(account.ownerKeyHash)),
   field('Owner payout address',code(enterpriseAddress(account.ownerKeyHash))),
   field('Current state output',code(account.stateRef)),
   field('Sequence',account.seq),
   field('Chain point',h('span',null,`slot ${account.point.slot}, block `,code(account.point.blockHash))),
  ),
  h('h2',null,'Receive and fund'),
  h('p',null,`Add funds with an owner-signed Fund action on ${network==='preprod'?'Preprod':'the local devnet'}. Fund keeps the lifetime budget and amount already spent.`),
  notice('warn','Do not send ADA directly to the script address','Raw transfers to the account script address are not tracked as principal and are outside the owner recovery guarantee.'),
 );
 if(account.policy.enabled)section.append(h('p',{class:'muted'},`Mandate expiry: ${formatUtc(account.policy.expiryMs)}`));
 return section;
}
