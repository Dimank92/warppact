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
const fixtures=await import('./fixtures.mjs');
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

test('Pay rejects cap, lifetime, principal, revocation and exact expiry boundaries; regrant preserves history',()=>{
  const c={ownerKeyHash:f.ownerKeyHash,signerKeyHash:f.delegateKeyHash,upperTimeMs:f.fixtureClock+30000n};
  for(const [account,amount,upper] of [[f.account,'5000001',c.upperTimeMs],
    [{...f.afterPay,spendable:'1000000',policy:{...f.afterPay.policy,ceiling:'4000000',cap:'4000000'}},'1000001',c.upperTimeMs],
    [{...f.account,principal:'1',spendable:'1'},'2',c.upperTimeMs],
    [{...f.account,spendable:'0',policy:{...f.account.policy,enabled:false,delegateKeyHash:null,payTo:null,cap:'0',expiryMs:'0'}},'1',c.upperTimeMs],
    [f.account,'1',BigInt(f.account.policy.expiryMs)]]) {
    const signer=account.policy.delegateKeyHash??f.delegateKeyHash;
    assert.throws(()=>e.accountTransition(account,{kind:'Pay',amount},{...c,signerKeyHash:signer,upperTimeMs:upper}),
      {code:account.policy.delegateKeyHash===null?'SIGN_DENIED':'POLICY_DENIED'});
  }
  const revoked=e.accountTransition(f.afterPay,{kind:'Revoke'},{...c,signerKeyHash:f.ownerKeyHash});
  const account={...f.afterPay,seq:revoked.datum.seq,policy:{...f.afterPay.policy,enabled:false,delegateKeyHash:null,payTo:null,cap:'0',expiryMs:'0'},spendable:'0'};
  const regrant=e.accountTransition(account,{...f.actions.Set,limit:'20000000'},{...c,signerKeyHash:f.ownerKeyHash});
  assert.equal(regrant.datum.spent,'3000000');assert.equal(regrant.datum.ceiling,'20000000');
});

test('concurrent pairing consumes the operator code once',async()=>{
  const origin='http://127.0.0.1:8522',code='ab'.repeat(32);
  const handler=e.createOwnerHandler({origin,operatorCode:code,ownerKeyHash:f.ownerKeyHash,owner:f.createOwnerFixture('fixture'),descriptors:[],clock:()=>f.fixtureClock});
  const pair=()=>handler(new Request(origin+'/owner/v1/session',{method:'POST',headers:{host:'127.0.0.1:8522',origin,'content-type':'application/json'},body:JSON.stringify({code})}));
  assert.deepEqual((await Promise.all([pair(),pair()])).map(r=>r.status).sort(),[200,401]);
});

test('offline_gateway_recovery: owner handler authenticates independently and builds canonical Close',async()=>{
  const origin='http://127.0.0.1:8522',code='ab'.repeat(32);
  const handler=e.createOwnerHandler({origin,operatorCode:code,ownerKeyHash:f.ownerKeyHash,owner:f.createOwnerFixture('fixture'),descriptors:[descriptor],clock:()=>f.fixtureClock});
  const request=(path,method='GET',body,cookie)=>new Request(origin+path,{method,headers:{host:'127.0.0.1:8522',origin,
    ...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await handler(request('/owner/v1/accounts'))).status,401);
  assert.equal((await handler(request('/owner/v1/session','POST',{code:'wrong'}))).status,401);
  const session=await handler(request('/owner/v1/session','POST',{code}));
  assert.equal(session.status,200);
  assert.match(session.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  const cookie=session.headers.get('set-cookie').split(';')[0];
  const accounts=await handler(request('/owner/v1/accounts','GET',null,cookie));
  assert.deepEqual(await accounts.json(),[descriptor]);
  const input={descriptor,ownerAction:{kind:'Close'},walletUtxos:['80'],changeAddress:v.enterpriseAddress(f.ownerKeyHash),collateralUtxos:['80']};
  const result=await handler(request('/owner/v1/build','POST',input,cookie));
  assert.equal(result.status,200);assert.equal((await result.json()).summary.action,'Close');
  const foreign=request('/owner/v1/build','POST',input,cookie);foreign.headers.set('origin','https://foreign.invalid');
  assert.equal((await handler(foreign)).status,403);
  const unknown={...descriptor,ownerKeyHash:'99'.repeat(28)};
  assert.equal((await handler(request('/owner/v1/build','POST',{...input,descriptor:unknown},cookie))).status,403);
});

test('owner boundary rejects expired sessions and redacts unavailable providers',async()=>{
  const origin='http://127.0.0.1:8522',code='ab'.repeat(32);let now=f.fixtureClock;
  const owner={...f.createOwnerFixture('fixture'),async read(){throw new Error('secret-provider-sentinel');}};
  const handler=e.createOwnerHandler({origin,operatorCode:code,ownerKeyHash:f.ownerKeyHash,owner,descriptors:[descriptor],clock:()=>now});
  const pair=()=>new Request(origin+'/owner/v1/session',{method:'POST',headers:{host:'127.0.0.1:8522',origin,'content-type':'application/json'},body:JSON.stringify({code})});
  const session=await handler(pair());const cookie=session.headers.get('set-cookie').split(';')[0];
  const read=()=>new Request(origin+'/owner/v1/accounts/'+encodeURIComponent(f.accountId),{headers:{host:'127.0.0.1:8522',cookie}});
  const unavailable=await handler(read());assert.equal(unavailable.status,503);
  const text=await unavailable.text();assert.match(text,/PROVIDER_UNAVAILABLE/);assert.doesNotMatch(text,/sentinel/);
  now+=600000n;assert.equal((await handler(read())).status,401);
  const foreign=pair();foreign.headers.set('host','foreign.invalid');assert.equal((await handler(foreign)).status,403);
});

test('owner pairing is one-time and cannot register an unapproved descriptor or creation owner',async()=>{
  const origin='http://127.0.0.1:8522',code='ab'.repeat(32);let discovered=0;
  const handler=e.createOwnerHandler({origin,operatorCode:code,ownerKeyHash:f.ownerKeyHash,owner:f.createOwnerFixture('fixture'),
    descriptors:[descriptor],clock:()=>f.fixtureClock,async discover(){discovered++;return f.account;}});
  const post=(path,input,cookie)=>new Request(origin+path,{method:'POST',headers:{host:'127.0.0.1:8522',origin,
    'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(input)});
  const session=await handler(post('/owner/v1/session',{code}));assert.equal(session.status,200);
  const cookie=session.headers.get('set-cookie').split(';')[0];
  assert.equal((await handler(post('/owner/v1/session',{code}))).status,401);
  assert.equal((await handler(post('/owner/v1/descriptors',{...descriptor,seedRef:'ee'.repeat(32)+'#0'},cookie))).status,403);
  assert.equal(discovered,0);
  const create={descriptor:null,ownerAction:{kind:'Create',ownerKeyHash:f.delegateKeyHash,seedRef:f.seedRef,principal:'1',reserve:'5000000'},
    walletUtxos:['80'],changeAddress:v.enterpriseAddress(f.delegateKeyHash),collateralUtxos:['80']};
  assert.equal((await handler(post('/owner/v1/build',create,cookie))).status,403);
});

test('descriptor derivation matches canonical Aiken application and rejects changed identity',async()=>{
  const blueprint=fixtures.fixtureBlueprint(),hash=await v.sha256(blueprint);
  const source=await e.createScriptSource({blueprint,blueprintHash:hash,network:'preprod',genesisHash:descriptor.genesisHash});
  const instance=await source.derive(f.ownerKeyHash,f.seedRef);
  assert.match(instance.scriptHash,/^[0-9a-f]{56}$/);
  assert.equal(Buffer.from(v.addressBytes(instance.address).slice(1)).toString('hex'),instance.scriptHash);
  const other=await source.derive(f.ownerKeyHash,'44'.repeat(32)+'#1');
  assert.notEqual(other.scriptHash,instance.scriptHash);
  const imported={accountId:'preprod:'+instance.scriptHash+'.5750',ownerKeyHash:f.ownerKeyHash,seedRef:f.seedRef,
    scriptHash:instance.scriptHash,blueprintHash:hash,creationTxId:'66'.repeat(32),genesisHash:descriptor.genesisHash};
  assert.equal((await source.verify(imported)).scriptHash,instance.scriptHash);
  await assert.rejects(source.verify({...imported,seedRef:'44'.repeat(32)+'#1'}),{code:'INVALID_INPUT'});
  await assert.rejects(e.createScriptSource({blueprint,blueprintHash:'00'.repeat(32),network:'preprod',genesisHash:descriptor.genesisHash}),{code:'INVALID_INPUT'});
});

test('real unsigned CBOR: Create, administrative transitions and Close use external costs',async()=>{
  const base=await fixtures.fixtureBuildInputs(e,v,f),m=await import('@meshsdk/core');
  const created=await e.buildUnsigned({...base,account:null,state:null,action:{kind:'Create',ownerKeyHash:f.ownerKeyHash,seedRef:f.seedRef,principal:'100000000',reserve:'5000000'}});
  assert.equal(created.summary.action,'Create');assert.equal(created.summary.parameters.seedRef,f.seedRef);
  assert.equal(created.draft.inputRef,f.seedRef);assert.match(created.draft.bodyCborHex,/^[0-9a-f]+$/);
  for(const action of [f.actions.Fund,f.actions.Set,f.actions.Revoke,f.actions.Withdraw,f.actions.Close]) {
    const built=await e.buildUnsigned({...base,action});
    assert.equal(built.summary.action,action.kind);assert.equal(built.draft.inputRef,f.stateRef);
    assert.ok(BigInt(built.draft.fee)<=2000000n);assert.ok(BigInt(built.draft.collateralAtRisk)<=5000000n);
    const decoded=await new m.TxBuilder({network:base.environment.network}).fromCbor(built.draft.unsignedTxCborHex,{knownUtxos:[base.state,...base.feeInputs,base.collateralInput]});
    const principalOutput=decoded.outputs.find(output=>output.address===base.instance.address);
    if(action.kind==='Close') {assert.equal(principalOutput,undefined);assert.equal(decoded.outputs[0].value.lovelace,105000000n);}
    else {assert.equal(principalOutput.value.lovelace,action.kind==='Fund'?115000000n:action.kind==='Withdraw'?104000000n:105000000n);}
    assert.ok(!decoded.inputs.some(input=>input.txHash===base.collateralInput.txHash));
  }
});

test('cost_separation: Pay preserves reserve and rejects under-minimum outputs and excess costs',async()=>{
  const base=await fixtures.fixtureBuildInputs(e,v,f);
  const payer=v.enterpriseAddress(f.delegateKeyHash);
  const pay={...base,signerKeyHash:f.delegateKeyHash,changeAddress:payer,
    feeInputs:[{txHash:'bb'.repeat(32),outputIndex:0,address:payer,value:{lovelace:5000000n}}],
    collateralInput:{...base.collateralInput,address:payer},action:{kind:'Pay',amount:'3000000'}};
  const built=await e.buildUnsigned(pay);assert.equal(built.summary.outputs[0].lovelace,'102000000');
  assert.equal(built.summary.outputs[1].lovelace,'3000000');assert.equal(built.summary.outputs[1].address,f.intent.payTo);
  await assert.rejects(e.buildUnsigned({...pay,action:{kind:'Pay',amount:'1'}}),{code:'MIN_OUTPUT'});
  await assert.rejects(e.buildUnsigned({...pay,environment:{...base.environment,params:{...base.environment.params,minFeeB:2000001}}}),{code:'COST_LIMIT'});
  await assert.rejects(e.buildUnsigned({...pay,feeInputs:[{...pay.feeInputs[0],value:{lovelace:5000001n}}]}),{code:'COST_LIMIT'});
  await assert.rejects(e.buildUnsigned({...pay,environment:{...base.environment,evaluator:null}}),{code:'PROVIDER_UNAVAILABLE'});
  await assert.rejects(e.buildUnsigned({...pay,state:{...base.state,value:{...base.state.value,lovelace:104999999n}}}),{code:'INVALID_INPUT'});
  await assert.rejects(e.buildUnsigned({...pay,collateralInput:pay.feeInputs[0]}),{code:'INVALID_INPUT'});
  await assert.rejects(e.buildUnsigned({...pay,feeInputs:[{...pay.feeInputs[0],address:v.enterpriseAddress(f.ownerKeyHash)}]}),{code:'INVALID_INPUT'});
  await assert.rejects(e.buildUnsigned({...pay,validity:{...pay.validity,until:pay.validity.from}}),{code:'INVALID_INPUT'});
  await assert.rejects(e.buildUnsigned({...base,action:{kind:'Create',ownerKeyHash:f.ownerKeyHash,seedRef:'ee'.repeat(32)+'#0',principal:'100000000',reserve:'5000000'},account:null,state:null}),{code:'INVALID_INPUT'});
});

test('fresh owner runtime discovers descriptors without gateway state and refuses stale wallet inputs',async()=>{
  const base=await fixtures.fixtureBuildInputs(e,v,f),m=await import('@meshsdk/core'),c=await import('@meshsdk/core-cst');
  const source=await e.createScriptSource({blueprint:fixtures.fixtureBlueprint(),blueprintHash:base.instance.blueprintHash,network:'devnet',genesisHash:'cc'.repeat(32)});
  const imported={accountId:base.account.accountId,ownerKeyHash:f.ownerKeyHash,seedRef:f.seedRef,scriptHash:base.instance.scriptHash,
    blueprintHash:base.instance.blueprintHash,creationTxId:'66'.repeat(32),genesisHash:'cc'.repeat(32)};
  let unspent=true,created=true,now=f.fixtureClock;
  const provider={network:'devnet',genesisHash:imported.genesisHash,
    async health(){return {ready:true,genesisHash:this.genesisHash};},
    async verifyCreation(){return created;},
    async context(){return {environment:base.environment,era:{zeroTimeMs:(f.fixtureClock-100000n).toString(),zeroSlot:'0',slotLengthMs:'1000',ttlSlots:'30'},point:f.account.point};},
    async resolve(refs){return unspent?[base.state,...base.feeInputs,base.collateralInput].filter(u=>refs.includes(u.txHash+'#'+u.outputIndex)):[];},
    async snapshot(){return {point:f.account.point,canonical:true,outputs:[{stateRef:f.stateRef,address:base.instance.address,
      values:[{unit:'lovelace',quantity:'105000000'},{unit:base.instance.scriptHash+'.5750',quantity:'1'}],datum:v.datumData(f.datum),depth:'2'}]};}};
  const runtime=e.createEngineRuntime({ownerKeyHash:f.ownerKeyHash,provider,scripts:source,clock:()=>now,descriptors:[imported],signer:null,delegateFunds:null});
  assert.equal((await runtime.discover(imported)).confidence,'confirmed');
  const asCbor=u=>c.toTxUnspentOutput(m.toMeshUtxo(u)).toCbor();
  const request={descriptor:imported,ownerAction:{kind:'Close'},walletUtxos:base.feeInputs.map(asCbor),changeAddress:base.changeAddress,collateralUtxos:[asCbor(base.collateralInput)]};
  const built=await runtime.owner.build(request);assert.equal(built.summary.action,'Close');
  const changed=structuredClone(built.draft);changed.fee='1';await assert.rejects(runtime.owner.assemble(changed,'a0'),{code:'INVALID_INPUT'});
  await assert.rejects(runtime.descriptorForDraft(built.draft),{code:'SCOPE_DENIED'});
  unspent=false;await assert.rejects(runtime.owner.build(request),{code:'STALE_STATE'});unspent=true;
  created=false;await assert.rejects(runtime.discover(imported),{code:'NOT_CONFIRMED'});
});

test('observe gives E04 evidence: view slot when unseen, confirmation depth for inclusion, conflict and expiry',async()=>{
  const {createBlockfrostProvider}=await import('../../off-chain/engine/dist/blockfrost.js');
  const chain=fixtures.fakeChain(),provider=createBlockfrostProvider({...chain.profile,fetch:chain.fetch});
  const address=v.enterpriseAddress('55'.repeat(28)),ada=q=>[{unit:'lovelace',quantity:q}];
  const T='7a'.repeat(32),S='aa'.repeat(32),stateRef=S+'#0';
  chain.block(10);chain.addTx({hash:S,outputs:[{address,amount:ada('105000000')}]});chain.block(20);
  const seen=async(ref=stateRef,validTo=null,tx=T)=>{const o=await provider.observe(tx,ref,validTo);return [o.kind,o.depth,o.point.slot];};
  assert.deepEqual(await seen(stateRef,'40'),['unseen','0','20']);
  chain.mempool.add(T);assert.deepEqual(await seen(stateRef,'40'),['inMempool','0','20']);chain.mempool.delete(T);
  assert.deepEqual(await seen(stateRef,'15'),['expiredUnspent','1','20']);
  chain.block(25);assert.deepEqual(await seen(stateRef,'15'),['expiredUnspent','2','25']);
  assert.deepEqual(await seen(stateRef,'26'),['unseen','0','25']);
  assert.deepEqual(await seen(stateRef,null),['unseen','0','25'],'expiry is never inferred without the attempt validity');
  chain.block(30);chain.addTx({hash:'cf'.repeat(32),inputs:[{ref:stateRef}],outputs:[{address,amount:ada('1000000')}]});
  assert.deepEqual(await seen(stateRef,'15'),['conflicting','1','30']);
  chain.block(31);assert.deepEqual(await seen(stateRef,'15'),['conflicting','2','31']);
  const S2='ab'.repeat(32);chain.addTx({hash:S2,outputs:[{address,amount:ada('5000000')}]});chain.block(40);
  chain.addTx({hash:T,inputs:[{ref:S2+'#0'}],outputs:[{address:v.enterpriseAddress('33'.repeat(28)),amount:ada('3000000')}]});
  const once=await provider.observe(T,S2+'#0','99');assert.deepEqual([once.kind,once.depth,once.success],['included','1',true]);
  chain.block(41);const twice=await provider.observe(T,S2+'#0','99');
  assert.deepEqual([twice.kind,twice.depth,twice.outputs[0].lovelace],['included','2','3000000']);
  assert.deepEqual(await seen('bd'.repeat(32)+'#0','15','7c'.repeat(32)),['unknown','0','41']);
  const S3='ac'.repeat(32);chain.addTx({hash:S3,outputs:[{address,amount:ada('5000000')}]});chain.txs.get(S3).outputs[0].consumed_by_tx='7b'.repeat(32);
  assert.deepEqual(await seen(S3+'#0','15','7b'.repeat(32)),['unknown','0','41'],'own spend not yet visible is not evidence');
});

test('runtime observe passes only authorized validity, checks the input and rejects inconsistent evidence',async()=>{
  const calls=[];let reply={kind:'unseen',point:f.account.point,depth:'0',success:null,outputs:[]};
  const provider={network:'devnet',genesisHash:'cc'.repeat(32),async health(){return {ready:true,genesisHash:'cc'.repeat(32)};},
    async observe(txId,stateRef,validTo){calls.push(validTo);return structuredClone(reply);}};
  const runtime=e.createEngineRuntime({ownerKeyHash:f.ownerKeyHash,provider,scripts:{},clock:()=>f.fixtureClock,descriptors:[],signer:null,delegateFunds:null});
  assert.equal((await runtime.wallet.observe('7a'.repeat(32),f.stateRef)).kind,'unseen');assert.deepEqual(calls,[null]);
  reply={...reply,depth:'1'};await assert.rejects(runtime.wallet.observe('7a'.repeat(32),f.stateRef),{code:'PROVIDER_UNAVAILABLE'});
  reply={kind:'conflicting',point:f.account.point,depth:'0',success:null,outputs:[]};
  await assert.rejects(runtime.wallet.observe('7a'.repeat(32),f.stateRef),{code:'PROVIDER_UNAVAILABLE'});
  await assert.rejects(runtime.wallet.observe('bad',f.stateRef),{code:'INVALID_INPUT'});
});
