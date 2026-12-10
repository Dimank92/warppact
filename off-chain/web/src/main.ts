import {ContractError,type GatewayPort,type OwnerActivityPort,type OwnerPort} from '@warppact/v1';
import {mount} from './app.js';

// Browser production entry. Live owner and gateway adapters are wired at G7
// (E06-T03). Until then every read fails closed: no balance, policy or
// receipt is ever shown without a verified provider.
const unavailable=async():Promise<never>=>{throw new ContractError('PROVIDER_UNAVAILABLE','Live services are not configured');};
const owner:OwnerPort={build:unavailable,read:unavailable,assemble:unavailable};
const activity:OwnerActivityPort={accounts:unavailable,activity:unavailable};
const receipts:GatewayPort={getAccount:unavailable,getPermissions:unavailable,preview:unavailable,requestPayment:unavailable,getOperation:unavailable,getReceipt:unavailable};

const root=document.getElementById('app');
if(root)mount(root,{mode:'live',network:'preprod',owner,activity,receipts,cardano:()=>(globalThis as {cardano?:unknown}).cardano,now:()=>BigInt(Date.now())});
