import type {WalletPort,CommercePort,GatewayPort,LiveConfig} from '@warppact/v1';
import {openLive,ContractError} from '@warppact/v1';
export type {WalletPort,CommercePort,GatewayPort} from '@warppact/v1';
export function inject(wallet:WalletPort,commerce:CommercePort,gateway:GatewayPort):{wallet:WalletPort;commerce:CommercePort;gateway:GatewayPort} {return {wallet,commerce,gateway};}
export async function startLive(config:LiveConfig):Promise<never> {
 await openLive(config);throw new ContractError('PROVIDER_UNAVAILABLE','E04 implementation is not yet available');
}
