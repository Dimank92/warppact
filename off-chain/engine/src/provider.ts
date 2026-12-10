import {ContractError, type Descriptor, type Point, type ProviderPort} from '@warppact/v1';

export type AccountOutput = {
  stateRef:string; address:string; values:{unit:string;quantity:string}[]; datum:unknown; depth:string;
};
export type AccountSnapshot = {point:Point;canonical:boolean;outputs:AccountOutput[]};
export interface AccountProvider extends ProviderPort {
  snapshot(descriptor:Descriptor):Promise<AccountSnapshot>;
}
export async function readSnapshot(provider:AccountProvider, descriptor:Descriptor):Promise<AccountSnapshot> {
  if (!descriptor.accountId.startsWith(provider.network+':') || descriptor.genesisHash !== provider.genesisHash) {
    throw new ContractError('NETWORK_MISMATCH','Provider does not match descriptor');
  }
  let health;
  try {health=await provider.health();} catch {throw new ContractError('PROVIDER_UNAVAILABLE','Provider is unavailable');}
  if (!health || health.ready!==true) throw new ContractError('PROVIDER_UNAVAILABLE','Provider is unavailable');
  if (health.genesisHash !== descriptor.genesisHash) throw new ContractError('NETWORK_MISMATCH','Provider genesis mismatch');
  let snapshot;
  try {snapshot=await provider.snapshot(structuredClone(descriptor));}
  catch {throw new ContractError('PROVIDER_UNAVAILABLE','Provider is unavailable');}
  if (!snapshot || typeof snapshot.canonical!=='boolean' || !snapshot.point ||
      !Array.isArray(snapshot.outputs) || snapshot.outputs.length>4096 || snapshot.outputs.some(output=>
        !output || !Array.isArray(output.values) || output.values.length>64 ||
        output.values.some(value=>!value || typeof value.unit!=='string' || typeof value.quantity!=='string'))) {
    throw new ContractError('PROVIDER_UNAVAILABLE','Provider returned an invalid account snapshot');
  }
  return snapshot;
}
