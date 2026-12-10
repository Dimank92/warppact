import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

for (const project of ['shared/v1','off-chain/engine']) {
  const result=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','-p',project],{encoding:'utf8'});
  assert.equal(result.status,0,result.stdout+result.stderr);
}
const v=await import('../../shared/v1/dist/index.js');
const f=await import('../../shared/v1/dist/testing.js');
const e=await import('../../off-chain/engine/dist/index.js');
const descriptor={accountId:f.accountId,ownerKeyHash:f.ownerKeyHash,seedRef:f.seedRef,
  scriptHash:'55'.repeat(28),blueprintHash:'bb'.repeat(32),creationTxId:'66'.repeat(32),genesisHash:'cc'.repeat(32)};

test('carried review: malformed provider output fields use PROVIDER_UNAVAILABLE',async()=>{
  const output={stateRef:f.stateRef,address:'addr_test1wp24242424242424242424242424242424242424242424gkrv2sl',
    values:[{unit:'lovelace',quantity:'105000000'},{unit:descriptor.scriptHash+'.5750',quantity:'1'}],
    datum:v.datumData(f.datum),depth:'2'};
  for(const change of [o=>o.stateRef='bad',o=>o.address='bad',o=>o.depth='01',
    o=>o.values[0].quantity='-1',o=>o.values[0].quantity='9223372036854775808',
    o=>o.values[0].unit='ADA',o=>o.datum={constructor:0,fields:[]}]) {
    const bad=structuredClone(output);change(bad);
    const provider={network:'preprod',genesisHash:descriptor.genesisHash,
      async health(){return {ready:true,genesisHash:this.genesisHash};},
      async snapshot(){return {point:f.account.point,canonical:true,outputs:[bad]};}};
    const wallet=e.createWalletEngine({provider,signer:null,descriptors:[descriptor],clock:()=>f.fixtureClock});
    await assert.rejects(wallet.read(f.accountId),{code:'PROVIDER_UNAVAILABLE'});
  }
});
