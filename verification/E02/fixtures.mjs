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

// Test-only Ed25519 owner key generated per run with WebCrypto; never persisted.
export async function fixtureOwnerKey() {
  const {blake2b}=await import('blakejs');
  const pair=await crypto.subtle.generateKey({name:'Ed25519'},false,['sign','verify']);
  const publicKey=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
  const hex=b=>Buffer.from(b).toString('hex');
  return {keyHash:hex(blake2b(publicKey,undefined,28)),publicKey,
    async witnessSet(bodyHex,{key=publicKey,mutate=s=>s,extra=[]}={}) {
      const {Cbor,CborArray,CborBytes,CborMap,CborUInt}=await import('@harmoniclabs/cbor');
      const signature=mutate(new Uint8Array(await crypto.subtle.sign('Ed25519',pair.privateKey,blake2b(Buffer.from(bodyHex,'hex'),undefined,32))));
      const witness=new CborArray([new CborBytes(key),new CborBytes(signature)]);
      return hex(Cbor.encode(new CborMap([{k:new CborUInt(0),v:new CborArray([witness,...extra])}])).toBuffer());
    }};
}

export async function fixtureBuildInputs(e,v,f,owner=f.ownerKeyHash) {
  const blueprint=fixtureBlueprint(),source=await e.createScriptSource({blueprint,blueprintHash:await v.sha256(blueprint),network:'devnet',genesisHash:'cc'.repeat(32)});
  const instance=await source.derive(owner,f.seedRef),environment=await fixtureEnvironment(f.fixtureClock);
  const keyUtxo=(hash,value,keyHash=owner)=>({txHash:hash.repeat(32),outputIndex:0,address:v.enterpriseAddress(keyHash),value:{lovelace:BigInt(value)}});
  const feeInputs=[keyUtxo('44','200000000')],collateralInput=keyUtxo('aa','5000000');
  const account={...structuredClone(f.account),ownerKeyHash:owner,accountId:'devnet:'+instance.scriptHash+'.5750'};
  const state={txHash:'66'.repeat(32),outputIndex:0,address:instance.address,
    value:{lovelace:105000000n,[instance.scriptHash+'5750']:1n},datum:{type:'inline',data:{type:'CBOR',content:v.dataToCbor(v.datumData(f.datum))}}};
  return {instance,environment,feeInputs,collateralInput,account,state,
    validity:{from:'100',until:'130',upperTimeMs:(f.fixtureClock+30000n).toString()},
    changeAddress:v.enterpriseAddress(owner),signerKeyHash:owner,source};
}
