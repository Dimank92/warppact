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

test('account_lifecycle: all seven plans preserve fixed lifetime accounting',()=>{
  const context={ownerKeyHash:f.ownerKeyHash,signerKeyHash:f.ownerKeyHash,upperTimeMs:f.fixtureClock+30000n};
  const created=e.accountTransition(null,{kind:'Create',ownerKeyHash:f.ownerKeyHash,seedRef:f.seedRef,principal:'100000000',reserve:'5000000'},context);
  assert.deepEqual(created.datum,f.initialDatum);assert.equal(created.lovelace,'105000000');assert.equal(created.mint,1);
  const funded=e.accountTransition(f.afterPay,{kind:'Fund',deltaPrincipal:'10000000',deltaReserve:'1000000'},context);
  assert.equal(funded.lovelace,'113000000');assert.equal(funded.datum.spent,'3000000');assert.equal(funded.datum.reserve,'6000000');
  const set=e.accountTransition(f.afterPay,{...f.actions.Set,limit:'20000000'},context);
  assert.equal(set.datum.ceiling,'20000000');assert.equal(set.datum.spent,'3000000');
  const pay=e.accountTransition(f.account,{kind:'Pay',amount:'3000000'},{...context,signerKeyHash:f.delegateKeyHash});
  assert.equal(pay.lovelace,'102000000');assert.equal(pay.datum.spent,'3000000');assert.equal(pay.payout.lovelace,'3000000');
  assert.equal(pay.payout.address,f.intent.payTo);assert.equal(pay.datum.reserve,'5000000');
  const revoke=e.accountTransition(f.afterPay,{kind:'Revoke'},context);
  assert.equal(revoke.datum.enabled,false);assert.equal(revoke.datum.spent,'3000000');assert.equal(revoke.datum.ceiling,'25000000');
  const withdraw=e.accountTransition(f.afterPay,{kind:'Withdraw',amount:'1000000'},context);
  assert.equal(withdraw.lovelace,'101000000');assert.equal(withdraw.payout.lovelace,'1000000');
  const close=e.accountTransition(f.afterPay,{kind:'Close'},context);
  assert.equal(close.datum,null);assert.equal(close.mint,-1);assert.equal(close.payout.lovelace,'102000000');
  assert.equal(close.payout.address,v.enterpriseAddress(f.ownerKeyHash));
});

test('plans reject self-grants, enlarged/reset budgets, invalid authority and overflow',()=>{
  const c={ownerKeyHash:f.ownerKeyHash,signerKeyHash:f.ownerKeyHash,upperTimeMs:f.fixtureClock+30000n};
  for(const action of [{...f.actions.Set,limit:'26000000'}, {...f.actions.Set,limit:'2000000',cap:'1000000'},
    {...f.actions.Set,delegate:f.ownerKeyHash}, {...f.actions.Set,merchant:v.enterpriseAddress(f.ownerKeyHash)},
    {...f.actions.Set,expiryMs:c.upperTimeMs.toString()}, {kind:'Withdraw',amount:'97000001'}]) {
    assert.throws(()=>e.accountTransition(f.afterPay,action,c),{code:'POLICY_DENIED'});
  }
  assert.throws(()=>e.accountTransition(f.account,{kind:'Revoke'},{...c,signerKeyHash:f.delegateKeyHash}),{code:'SIGN_DENIED'});
  assert.throws(()=>e.accountTransition(f.account,{kind:'Pay',amount:'3000000'},c),{code:'SIGN_DENIED'});
  assert.throws(()=>e.accountTransition({...f.account,seq:'9223372036854775807'},{kind:'Revoke'},c),{code:'INVALID_INPUT'});
});

test('slot validity uses the injected era and an upper time strictly below expiry',()=>{
  const era={zeroTimeMs:(f.fixtureClock-100000n).toString(),zeroSlot:'0',slotLengthMs:'1000',ttlSlots:'30'};
  const interval=e.validityWindow(era,f.account.point,f.fixtureClock,f.fixtureClock+15000n);
  assert.deepEqual(interval,{from:'100',until:'114',upperTimeMs:(f.fixtureClock+14000n).toString()});
  assert.throws(()=>e.validityWindow(era,f.account.point,f.fixtureClock,f.fixtureClock+1000n),{code:'STALE_STATE'});
  assert.throws(()=>e.validityWindow({...era,slotLengthMs:'0'},f.account.point,f.fixtureClock,null),{code:'INVALID_INPUT'});
});
