import type {GatewayPort,LiveConfig} from '@warppact/v1';
import {openLive,ContractError} from '@warppact/v1';
export type {GatewayPort} from '@warppact/v1';
export function inject(gateway:GatewayPort):GatewayPort {return gateway;}
export async function startLive(config:LiveConfig):Promise<never> {
 await openLive(config);throw new ContractError('PROVIDER_UNAVAILABLE','E05 implementation is not yet available');
}
