import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

export function fixtureBlueprint() {
  if (!existsSync('blueprint/plutus.json')) {
    const build=spawnSync('just',['build-on-chain'],{encoding:'utf8'});
    if (build.status!==0) throw new Error('Local blueprint fixture build failed: '+build.stderr);
  }
  return readFileSync('blueprint/plutus.json','utf8');
}

export async function fixtureEnvironment(clock) {
  const m=await import('@meshsdk/core'),c=await import('@meshsdk/core-cst');
  return {networkName:'devnet',network:m.customNetwork({name:'devnet',networkId:0,magic:42,
    systemStart:Number(clock-100000n),slotLengthMs:1000,epochLength:600}),
    params:{...m.DEFAULT_PROTOCOL_PARAMETERS},
    costModels:[m.DEFAULT_V1_COST_MODEL_LIST,m.DEFAULT_V2_COST_MODEL_LIST,m.DEFAULT_V3_COST_MODEL_LIST],
    evaluator:{acceptsKnownUtxos:true,async evaluateTx(tx){
      return (c.transactionPrototypeFromHex(tx).witness_set.redeemers??[]).map(r=>({tag:r.tag.type,index:Number(r.index),budget:{mem:100000,steps:100000000}}));
    }}};
}

export async function fixtureBuildInputs(e,v,f) {
  const blueprint=fixtureBlueprint(),source=await e.createScriptSource({blueprint,blueprintHash:await v.sha256(blueprint),network:'devnet',genesisHash:'cc'.repeat(32)});
  const instance=await source.derive(f.ownerKeyHash,f.seedRef),environment=await fixtureEnvironment(f.fixtureClock);
  const keyUtxo=(hash,value,keyHash=f.ownerKeyHash)=>({txHash:hash.repeat(32),outputIndex:0,address:v.enterpriseAddress(keyHash),value:{lovelace:BigInt(value)}});
  const feeInputs=[keyUtxo('44','200000000')],collateralInput=keyUtxo('aa','5000000');
  const account={...structuredClone(f.account),accountId:'devnet:'+instance.scriptHash+'.5750'};
  const state={txHash:'66'.repeat(32),outputIndex:0,address:instance.address,
    value:{lovelace:105000000n,[instance.scriptHash+'5750']:1n},datum:{type:'inline',data:{type:'CBOR',content:v.dataToCbor(v.datumData(f.datum))}}};
  return {instance,environment,feeInputs,collateralInput,account,state,
    validity:{from:'100',until:'130',upperTimeMs:(f.fixtureClock+30000n).toString()},
    changeAddress:v.enterpriseAddress(f.ownerKeyHash),signerKeyHash:f.ownerKeyHash};
}
