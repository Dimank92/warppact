import type {GatewayPort,OwnerPort,LiveConfig} from '@warppact/v1';
import {openLive,ContractError} from '@warppact/v1';
export type {GatewayPort,OwnerPort} from '@warppact/v1';
export function inject(client:GatewayPort,owner:OwnerPort):{client:GatewayPort;owner:OwnerPort} {return {client,owner};}
export async function startLive(config:LiveConfig):Promise<never> {
 await openLive(config);throw new ContractError('PROVIDER_UNAVAILABLE','E06 implementation is not yet available');
}
