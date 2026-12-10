import type {WalletPort,OwnerPort,ProviderPort,LiveConfig} from '@warppact/v1';
import {openLive,ContractError} from '@warppact/v1';
export type {WalletPort,OwnerPort,ProviderPort} from '@warppact/v1';
export function inject(wallet:WalletPort):WalletPort {return wallet;}
export async function startLive(config:LiveConfig):Promise<never> {
 await openLive(config);throw new ContractError('PROVIDER_UNAVAILABLE','E02 implementation is not yet available');
}
