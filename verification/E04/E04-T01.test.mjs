// E04-T01 gateway boundary and durable store.
// Environment: local fixtures only. No chain, provider, merchant or key is exercised.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chmodSync,cpSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

execFileSync('npm',['run','--silent','build','--workspace','@warppact/v1'],{stdio:'inherit'});
execFileSync('npm',['run','--silent','build','--workspace','@warppact/gateway'],{stdio:'inherit'});
const {openStore}=await import('../../off-chain/gateway/dist/store.js');

const scratch=t=>{const dir=mkdtempSync(join(tmpdir(),'wp-e04-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;};
const insert=(store,fields)=>{
  const row={op_id:'op1',account_id:'a',principal_id:'p',intent_key:'k1',intent_digest:'d',intent:'{}',mode:'direct',
    phase:'requested',delivery:'none',open:1,created_at:'t',updated_at:'t',...fields};
  const keys=Object.keys(row);
  store.run(`INSERT INTO operations(${keys}) VALUES (${keys.map(()=>'?')})`,...Object.values(row));
};

test('store: private files, durable pragmas and idempotent migration',t=>{
  const path=join(scratch(t),'gateway.sqlite');
  let store=openStore(path);
  assert.equal(statSync(path).mode&0o777,0o600);
  assert.equal(store.get('PRAGMA journal_mode').journal_mode,'wal');
  assert.equal(store.get('PRAGMA synchronous').synchronous,2);
  assert.equal(store.get('PRAGMA foreign_keys').foreign_keys,1);
  insert(store,{});store.close();
  store=openStore(path);
  assert.equal(store.all('SELECT * FROM schema_migrations').length,1);
  assert.equal(store.get('SELECT op_id FROM operations').op_id,'op1');
  store.close();
});

test('store: refuses a modified or newer schema and a shared data directory',t=>{
  const dir=scratch(t),path=join(dir,'gateway.sqlite'),migrations=join(dir,'migrations');
  cpSync('off-chain/gateway/migrations',migrations,{recursive:true});
  openStore(path,{migrations}).close();
  const file=join(migrations,'001-initial.sql'),original=readFileSync(file,'utf8');
  writeFileSync(file,original+'\n-- edited\n');
  assert.throws(()=>openStore(path,{migrations}),/modified/);
  writeFileSync(file,original);
  const second=join(migrations,'002-next.sql');
  writeFileSync(second,'CREATE TABLE next_table (x INTEGER) STRICT;');
  openStore(path,{migrations}).close();
  rmSync(second);
  assert.throws(()=>openStore(path,{migrations}),/newer/);
  chmodSync(dir,0o750);
  assert.throws(()=>openStore(join(dir,'other.sqlite')),/0700/);
});

test('store: a failed migration leaves no partial schema',t=>{
  const dir=scratch(t),path=join(dir,'gateway.sqlite'),migrations=join(dir,'migrations');
  cpSync('off-chain/gateway/migrations',migrations,{recursive:true});
  writeFileSync(join(migrations,'002-broken.sql'),'CREATE TABLE half (x INTEGER); NOT SQL;');
  assert.throws(()=>openStore(path,{migrations}));
  rmSync(join(migrations,'002-broken.sql'));
  const store=openStore(path,{migrations});
  assert.equal(store.get("SELECT count(*) AS n FROM sqlite_master WHERE name='half'").n,0);
  store.close();
});

test('store: one serving instance, reclaimed after the holder dies',t=>{
  const path=join(scratch(t),'gateway.sqlite');
  const first=openStore(path,{exclusive:true});
  assert.throws(()=>openStore(path,{exclusive:true}),/Another gateway instance/);
  first.close();
  const dead=Number(execFileSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'}));
  writeFileSync(path+'.lock',String(dead),{mode:0o600});
  openStore(path,{exclusive:true}).close();
});

test('store: unique intent, transaction and purchase identities and one open attempt',t=>{
  const store=openStore(join(scratch(t),'gateway.sqlite'));
  insert(store,{tx_id:'tx1',purchase_id:'buy1'});
  assert.throws(()=>insert(store,{op_id:'op2',intent_key:'k2'}),/UNIQUE/);
  assert.throws(()=>insert(store,{op_id:'op3',open:0}),/UNIQUE/);
  assert.throws(()=>insert(store,{op_id:'op4',intent_key:'k4',open:0,tx_id:'tx1'}),/UNIQUE/);
  assert.throws(()=>insert(store,{op_id:'op5',intent_key:'k5',open:0,purchase_id:'buy1'}),/UNIQUE/);
  assert.throws(()=>insert(store,{op_id:'op6',intent_key:'k6',open:0,phase:'submitted'}),/CHECK/);
  insert(store,{op_id:'op7',intent_key:'k7',open:0});
  insert(store,{op_id:'op8',intent_key:'k1',open:0,principal_id:'other'});
  assert.throws(()=>store.tx(()=>{insert(store,{op_id:'op9',intent_key:'k9',open:0});throw new Error('abort');}),/abort/);
  assert.equal(store.get("SELECT count(*) AS n FROM operations WHERE op_id='op9'").n,0);
  assert.throws(()=>store.tx(async()=>{}),/synchronous/);
  store.close();
});

test('store: delivery history cannot be rewritten',t=>{
  const store=openStore(join(scratch(t),'gateway.sqlite'));
  insert(store,{});
  store.run('INSERT INTO deliveries VALUES (?,?,?,?,?)','op1','h','application/json','e30=','t');
  store.run('INSERT INTO delivery_events(op_id,event,recorded_at) VALUES (?,?,?)','op1','delivered','t');
  for(const sql of ["UPDATE deliveries SET body_base64=''",'DELETE FROM deliveries',"UPDATE delivery_events SET event='x'",'DELETE FROM delivery_events'])
    assert.throws(()=>store.run(sql),/immutable/);
  store.close();
});

const {createAuth,authorize,loadSecret}=await import('../../off-chain/gateway/dist/auth.js');
const {accountId,fixtureClock}=await import('@warppact/v1/testing');
const otherAccount='preprod:'+'ab'.repeat(28)+'.5750';
const code=expected=>error=>error?.code===expected;

test('auth: hashed tokens, rotation on a stable principal, revocation and scopes',t=>{
  const dir=scratch(t),store=openStore(join(dir,'gateway.sqlite'));
  const auth=createAuth(store,loadSecret(join(dir,'auth.key'),{create:true}),()=>fixtureClock);
  auth.registerPrincipal('agent-1',accountId,['pay','read']);
  assert.throws(()=>auth.registerPrincipal('agent-1',otherAccount,['read']),/different grant/);
  assert.throws(()=>auth.registerPrincipal('agent-2',accountId,['admin']),/Scopes/);
  const first=auth.issueToken('agent-1'),second=auth.issueToken('agent-1');
  const principal=auth.authenticate(`Bearer ${first.token}`);
  assert.deepEqual(principal,{principalId:'agent-1',accountId,scopes:['read','pay']});
  assert.deepEqual(auth.authenticate(`Bearer ${second.token}`),principal);
  assert.equal(JSON.stringify(store.all('SELECT * FROM tokens')).includes(first.token.split('.')[2]),false);

  authorize(principal,accountId,'pay');
  assert.throws(()=>authorize(principal,accountId,'preview'),code('SCOPE_DENIED'));
  assert.throws(()=>authorize(principal,otherAccount,'read'),code('SCOPE_DENIED'));

  assert.equal(auth.revokeToken(first.tokenId),true);
  assert.equal(auth.revokeToken(first.tokenId),false);
  const forged=second.token.slice(0,-1)+(second.token.endsWith('A')?'B':'A');
  for(const header of [`Bearer ${first.token}`,`Bearer ${forged}`,second.token,'Bearer x',undefined,['a']])
    assert.throws(()=>auth.authenticate(header),code('UNAUTHENTICATED'));
  auth.authenticate(`Bearer ${second.token}`);
  store.close();
});

test('auth: secret files must be private and well formed',t=>{
  const path=join(scratch(t),'auth.key');
  const created=loadSecret(path,{create:true});
  assert.equal(statSync(path).mode&0o777,0o600);
  assert.deepEqual(loadSecret(path,{create:true}),created);
  chmodSync(path,0o640);
  assert.throws(()=>loadSecret(path),/too open/);
  loadSecret(path,{allowGroupRead:true});
  chmodSync(path,0o604);
  assert.throws(()=>loadSecret(path,{allowGroupRead:true}),/too open/);
  chmodSync(path,0o600);writeFileSync(path,'short');
  assert.throws(()=>loadSecret(path),/invalid format/);
});

const {createGateway}=await import('../../off-chain/gateway/dist/operations.js');
const {spawn,spawnSync}=await import('node:child_process');
const fx=await import('./fixtures.mjs');
const {direct,purchase,key,included,includedOutputs,stateRef}=fx;
const agent={principalId:'agent-1',accountId,scopes:['read','preview','pay']};

function setup(t,options={}) {
  const dir=scratch(t),path=join(dir,'gateway.sqlite'),world=fx.createWorld(join(dir,'world.json'));
  const context={dir,path,world,store:null,gateway:null};
  context.boot=(extra={})=>{
    context.store?.close();
    context.store=openStore(path,{exclusive:true});
    context.gateway=createGateway({store:context.store,wallet:fx.createWallet(world),commerce:fx.createMerchant(world),
      network:'preprod',clock:()=>fixtureClock,...options,...extra});
    context.port=context.gateway.scoped(agent);
    return context;
  };
  context.row=opId=>context.store.get('SELECT * FROM operations WHERE op_id=?',opId);
  context.pay=(n=1,intent=direct,who=agent)=>context.gateway.request(who,accountId,intent,key(n));
  context.step=async(opId,observation)=>{
    if(observation)world.view['*']=observation;
    await context.gateway.reconcile();
    return context.port.getOperation(accountId,opId);
  };
  t.after(()=>context.store.close());
  return context.boot();
}
const crash=(c,boundary,mode='direct')=>{
  c.store.close();
  const run=spawnSync(process.execPath,['verification/E04/crash-harness.mjs',c.path,join(c.dir,'world.json'),boundary,mode],{encoding:'utf8'});
  assert.equal(run.signal,'SIGKILL',run.stderr);
  c.store=null;
};

test('operation: direct payment advances to confirmed with a receipt and releases its reservation',async t=>{
  const c=setup(t);
  const {operation,created}=await c.pay();
  assert.equal(created,true);
  assert.equal(operation.phase,'submitted');
  assert.equal(operation.delivery,'none');
  let view=await c.port.getAccount(accountId);
  assert.deepEqual([view.reserved,view.spendable],['3000000','22000000']);
  await assert.rejects(c.port.getReceipt(accountId,operation.opId),code('NOT_CONFIRMED'));
  assert.equal((await c.step(operation.opId,{kind:'inMempool'})).phase,'pending');
  assert.equal((await c.step(operation.opId,included('1'))).phase,'pending');
  assert.equal((await c.step(operation.opId,included('2'))).phase,'confirmed');
  const proof=await c.port.getReceipt(accountId,operation.opId);
  assert.deepEqual([proof.txId,proof.stateRef,proof.outputIndex,proof.amount,proof.depth,proof.delivery],
    [operation.txId,stateRef,'1','3000000','2','none']);
  view=await c.port.getAccount(accountId);
  assert.deepEqual([view.reserved,view.spendable],['0','25000000']);
  assert.equal((await c.pay(2)).created,true);
});

test('operation: duplicate intents sign and send once; a changed intent conflicts',async t=>{
  const c=setup(t);
  const both=await Promise.all([c.pay(),c.pay()]);
  assert.deepEqual(both.map(r=>r.created),[true,false]);
  assert.equal(both[0].operation.opId,both[1].operation.opId);
  const rotated=await c.pay();
  assert.equal(rotated.created,false);
  assert.equal(rotated.operation.opId,both[0].operation.opId);
  await assert.rejects(c.pay(1,{...direct,amount:'2000000'}),error=>error.code==='IDEMPOTENCY_CONFLICT'&&error.opId===rotated.operation.opId);
  assert.equal(c.world.read().signed,1);
  assert.equal(c.world.read().sent.length,1);
});

test('concurrent_limit: simultaneous intents yield one attempt on the account',async t=>{
  const c=setup(t);
  const results=await Promise.allSettled([c.pay(1),c.pay(2),c.pay(3)]);
  assert.equal(results[0].status,'fulfilled');
  for(const refused of results.slice(1))assert.equal(refused.reason.code,'BUSY');
  assert.equal(c.world.read().sent.length,1);
  assert.equal(c.store.all('SELECT * FROM operations').length,1);
});

test('operation: refusals and failures before signing are terminal and send nothing',async t=>{
  const c=setup(t);
  await assert.rejects(c.pay(1,{...direct,amount:'5000001'}),error=>error.code==='POLICY_DENIED'&&error.opId!==null&&!error.retryable);
  assert.equal((await c.pay(1,{...direct,amount:'5000001'})).operation.phase,'rejected');
  for(const [n,fault,expected,phase] of [[2,'preview','PROVIDER_UNAVAILABLE','failed'],[3,'sign','PROVIDER_UNAVAILABLE','failed']]){
    c.world.faults={[fault]:()=>{throw new Error('driver secret: project_id=SENTINEL');}};
    await assert.rejects(c.pay(n),error=>error.code===expected&&!error.message.includes('SENTINEL'));
    c.world.faults={};
    assert.equal((await c.pay(n)).operation.phase,phase);
  }
  assert.equal(JSON.stringify(c.store.all('SELECT * FROM operations')).includes('SENTINEL'),false);
  assert.equal(c.world.read().sent.length,0);
  assert.equal((await c.pay(4)).operation.phase,'submitted');
});

test('gateway_restart: a crash before the attempt is committed sends nothing and frees the account',async t=>{
  for(const boundary of ['sign','signed']){
    const c=setup(t);
    crash(c,boundary);
    c.boot();
    const {operation,created}=await c.pay(1);
    assert.deepEqual([created,operation.phase,operation.txId],[false,'failed',null]);
    assert.equal(c.world.read().sent.length,0);
    assert.equal((await c.pay(2)).operation.phase,'submitted');
  }
});

test('gateway_restart: a committed unsent attempt replays the same bytes and is never re-signed',async t=>{
  const c=setup(t);
  crash(c,'submit');
  c.boot();
  await assert.rejects(c.pay(2),code('BUSY'));
  const {operation,created}=await c.pay(1);
  assert.deepEqual([created,operation.phase],[false,'authorized']);
  const committed=c.row(operation.opId);
  assert.equal((await c.step(operation.opId)).phase,'submitted');
  const world=c.world.read();
  assert.equal(world.signed,1);
  assert.deepEqual(world.sent.map(a=>[a.txId,a.signedCborHex]),[[committed.tx_id,committed.signed_cbor]]);
});

test('ambiguous_restart: a lost acknowledgement keeps one operation and one transaction',async t=>{
  const c=setup(t);
  crash(c,'submitted');
  c.world.view['*']={kind:'inMempool'};
  c.boot();
  const {operation}=await c.pay(1);
  assert.equal((await c.step(operation.opId)).phase,'pending');
  assert.equal((await c.step(operation.opId,included())).phase,'confirmed');
  const world=c.world.read();
  assert.deepEqual([world.signed,world.sent.length],[1,1]);
});

test('ambiguous_restart: a transport error holds the account until the chain answers',async t=>{
  const c=setup(t);
  c.world.faults.submitted=()=>{throw new Error('socket hang up');};
  const {operation}=await c.pay();
  assert.equal(operation.phase,'reconciliation_required');
  assert.equal(operation.error.code,'RECONCILE_REQUIRED');
  await assert.rejects(c.pay(2),code('BUSY'));
  c.world.faults={};
  assert.equal((await c.step(operation.opId,{kind:'unknown'})).phase,'reconciliation_required');
  assert.equal((await c.step(operation.opId,{kind:'unseen',slot:'121'})).phase,'reconciliation_required');
  assert.equal(c.world.read().sent.length,1);
  assert.equal((await c.step(operation.opId,included())).error,null);
});

test('lag: an unobserved submission stays held; losing a seen one reopens reconciliation',async t=>{
  const c=setup(t);
  const {operation}=await c.pay();
  for(let i=0;i<3;i++)assert.equal((await c.step(operation.opId,{kind:'unseen'})).phase,'submitted');
  await assert.rejects(c.pay(2),code('BUSY'));
  await c.step(operation.opId,{kind:'inMempool'});
  assert.equal((await c.step(operation.opId,{kind:'unseen',slot:'121'})).phase,'reconciliation_required');
  assert.equal(c.world.read().signed,1);
  c.world.faults.observe=()=>{throw new Error('indexer down');};
  assert.equal((await c.step(operation.opId)).phase,'reconciliation_required');
});

test('operation: only conclusive chain evidence releases a hold',async t=>{
  for(const [evidence,error] of [[{kind:'expiredUnspent',depth:'2',slot:'130'},'STALE_STATE'],[{kind:'conflicting',depth:'2'},'STALE_STATE'],
      [included('2',{success:false,outputs:[]}),'POLICY_DENIED']]){
    const c=setup(t);
    const {operation}=await c.pay();
    await c.step(operation.opId,{...evidence,depth:'1'});
    await assert.rejects(c.pay(2),code('BUSY'));
    const done=await c.step(operation.opId,evidence);
    assert.deepEqual([done.phase,done.error.code,done.delivery],['failed',error,'none']);
    await assert.rejects(c.port.getReceipt(accountId,operation.opId),code('NOT_CONFIRMED'));
    assert.equal((await c.port.getAccount(accountId)).reserved,'0');
    c.world.view['*']={kind:'unseen'};
    assert.equal((await c.pay(2)).created,true);
  }
});

test('operation: a merchant output that differs from the intent is never confirmed',async t=>{
  for(const outputs of [includedOutputs('2999999'),[],[...includedOutputs(),...includedOutputs()]]){
    const c=setup(t);
    const {operation}=await c.pay();
    assert.equal((await c.step(operation.opId,included('2',{outputs}))).phase,'reconciliation_required');
    await assert.rejects(c.pay(2),code('BUSY'));
  }
});

test('rollback_receipt: a reorg disputes the receipt, fences the account and keeps history',async t=>{
  const c=setup(t);
  const {operation}=await c.pay();
  await c.step(operation.opId,included());
  const rolled=await c.step(operation.opId,{kind:'rolledBack'});
  assert.deepEqual([rolled.phase,rolled.delivery],['reconciliation_required','disputed']);
  assert.equal((await c.port.getReceipt(accountId,operation.opId)).delivery,'disputed');
  assert.equal((await c.port.getAccount(accountId)).reserved,'3000000');
  await assert.rejects(c.pay(2),code('BUSY'));
  c.boot();
  await assert.rejects(c.pay(2),code('BUSY'));
  assert.equal((await c.step(operation.opId,included('3'))).phase,'confirmed');
  assert.equal((await c.port.getReceipt(accountId,operation.opId)).delivery,'none');
  assert.deepEqual(c.store.all('SELECT event FROM delivery_events ORDER BY id').map(r=>r.event),['disputed','none']);
  assert.deepEqual(c.store.all('SELECT kind FROM observations ORDER BY id').map(r=>r.kind),['included','rolledBack','included']);
});

test('operation: restart reads the chain before an account takes new work; finality drops signed bytes',async t=>{
  const c=setup(t,{finalityDepth:3n});
  const {operation}=await c.pay();
  await c.step(operation.opId,included());
  assert.notEqual(c.row(operation.opId).signed_cbor,null);
  c.boot();
  await assert.rejects(c.pay(2),code('BUSY'));
  await c.step(operation.opId,included('3'));
  const row=c.row(operation.opId);
  assert.deepEqual([row.settled,row.signed_cbor,row.tx_id],[1,null,operation.txId]);
  assert.equal((await c.pay(2)).created,true);
});

test('operation: a hung port times out into reconciliation instead of holding the lock',async t=>{
  const c=setup(t,{portTimeoutMs:50});
  c.world.faults.submitted=()=>new Promise(()=>{});
  const {operation}=await c.pay();
  assert.equal(operation.phase,'reconciliation_required');
});

test('operation: scoped reads hide other principals and other accounts',async t=>{
  const c=setup(t);
  const {operation}=await c.pay();
  const other=c.gateway.scoped({...agent,principalId:'agent-2'});
  await assert.rejects(other.getOperation(accountId,operation.opId),code('NOT_FOUND'));
  await assert.rejects(other.getReceipt(accountId,operation.opId),code('NOT_FOUND'));
  const reader=c.gateway.scoped({...agent,scopes:['read']});
  await assert.rejects(reader.requestPayment(accountId,direct,key(9)),code('SCOPE_DENIED'));
  await assert.rejects(reader.preview(accountId,direct),code('SCOPE_DENIED'));
  await assert.rejects(c.port.getAccount(otherAccount),code('SCOPE_DENIED'));
  assert.deepEqual((await c.port.getPermissions(accountId)).allowedKinds,['direct','x402']);
  assert.equal((await c.port.preview(accountId,purchase)).amount,'3000000');
});

test('reconciled_receipt: x402 quote and attempt are durable before the merchant sees them',async t=>{
  const c=setup(t);
  c.world.faults.pay=()=>{
    const row=c.store.get('SELECT * FROM operations');
    assert.deepEqual([row.phase,row.purchase_id,row.signed_cbor===null],['authorized',key(1),false]);
  };
  const {operation}=await c.pay(1,purchase);
  assert.deepEqual([operation.phase,operation.delivery],['submitted','delivered']);
  assert.equal((await c.step(operation.opId,included())).phase,'confirmed');
  const proof=await c.port.getReceipt(accountId,operation.opId);
  assert.deepEqual([proof.delivery,proof.resourceId,proof.resource.mediaType],['delivered','report-v1','application/json']);
  assert.deepEqual([c.world.read().paid.length,c.world.read().sent.length],[1,0]);
});

test('reconciled_receipt: a lost merchant response is recovered by lookup, payment and delivery apart',async t=>{
  const c=setup(t);
  c.world.faults.paid=()=>{throw new Error('response lost');};
  const {operation}=await c.pay(1,purchase);
  assert.deepEqual([operation.phase,operation.delivery],['reconciliation_required','waiting']);
  c.world.faults={lookup:()=>{throw new Error('merchant down');}};
  const confirmed=await c.step(operation.opId,included());
  assert.deepEqual([confirmed.phase,confirmed.delivery],['confirmed','waiting']);
  assert.equal((await c.port.getReceipt(accountId,operation.opId)).resource,null);
  assert.equal((await c.pay(2,purchase)).created,true);
  c.world.faults={};
  await c.gateway.reconcile();
  assert.equal((await c.port.getOperation(accountId,operation.opId)).delivery,'delivered');
  assert.equal(c.world.read().paid.filter(a=>a.txId===operation.txId).length,1);
});

test('ambiguous_restart: killed around the merchant send, the same bytes are used and paid once',async t=>{
  for(const [boundary,paid] of [['pay',1],['paid',1]]){
    const c=setup(t);
    crash(c,boundary,'x402');
    c.boot();
    const {operation}=await c.pay(1,purchase);
    const committed=c.row(operation.opId);
    await c.step(operation.opId);
    const world=c.world.read();
    assert.equal(world.signed,1);
    assert.equal(world.paid.length,paid);
    assert.equal(world.paid[0].signedCborHex,committed.signed_cbor);
    assert.equal((await c.step(operation.opId,included())).delivery,'delivered');
  }
});

test('operation: untrusted merchant answers cannot deliver, release or replace anything',async t=>{
  for(const override of [{resourceHash:'0'.repeat(64)},{txId:'ab'.repeat(32)},{purchaseId:key(99)},{extra:'field'}]){
    const c=setup(t);
    c.world.faults.override=override;
    const {operation}=await c.pay(1,purchase);
    assert.deepEqual([operation.phase,operation.delivery],['reconciliation_required','waiting']);
    assert.equal(c.store.all('SELECT * FROM deliveries').length,0);
  }
  const c=setup(t);
  c.world.faults.state='denied';
  const {operation}=await c.pay(1,purchase);
  assert.equal((await c.step(operation.opId)).phase,'reconciliation_required');
  assert.equal(c.world.read().paid.length,1);
  await assert.rejects(c.pay(2,purchase),code('BUSY'));
  assert.equal((await c.step(operation.opId,{kind:'expiredUnspent',depth:'2',slot:'130'})).phase,'failed');
});

test('rollback_receipt: delivered then reorged is disputed with the delivered bytes preserved',async t=>{
  const c=setup(t);
  const {operation}=await c.pay(1,purchase);
  await c.step(operation.opId,included());
  const rolled=await c.step(operation.opId,{kind:'rolledBack'});
  assert.equal(rolled.delivery,'disputed');
  const proof=await c.port.getReceipt(accountId,operation.opId);
  assert.deepEqual([proof.delivery,proof.resource!==null],['disputed',true]);
  c.world.faults.state='denied';
  await c.step(operation.opId,{kind:'unseen'});
  c.world.faults={};
  const settled=await c.step(operation.opId,included());
  assert.deepEqual([settled.phase,settled.delivery],['confirmed','disputed']);
  assert.equal(c.store.all('SELECT * FROM deliveries').length,1);
  assert.equal(c.world.read().paid.length,1);
});

test('rollback_receipt: replay after a reorg reuses the identical bytes in both modes',async t=>{
  for(const [intent,sends] of [[direct,'sent'],[purchase,'paid']]){
    const c=setup(t);
    const {operation}=await c.pay(1,intent);
    await c.step(operation.opId,included());
    await c.step(operation.opId,{kind:'unseen'});
    const world=c.world.read();
    assert.equal(world.signed,1);
    assert.equal(world[sends].length,2);
    assert.deepEqual(world[sends][1],world[sends][0]);
    assert.equal(c.row(operation.opId).phase,'reconciliation_required');
    assert.equal((await c.step(operation.opId,included())).phase,'confirmed');
  }
});

test('reconciled_receipt: a purchase identity is bound to one operation',async t=>{
  const c=setup(t);
  const {operation}=await c.pay(1,purchase);
  await c.step(operation.opId,included());
  const second={...agent,principalId:'agent-2'};
  await assert.rejects(c.pay(1,purchase,second),code('IDEMPOTENCY_CONFLICT'));
  assert.equal(c.world.read().signed,1);
});

const {startSignerWorker}=await import('../../off-chain/gateway/dist/signer-worker.js');
const {createSignerClient,ipcMac,MAX_FRAME}=await import('../../off-chain/gateway/dist/signer-ipc.js');
const {createConnection,createServer}=await import('node:net');
const {randomBytes}=await import('node:crypto');
const {once}=await import('node:events');

const signing=async()=>{
  const wallet=fx.createWallet(fx.createWorld());
  const preview=await wallet.preview(accountId,direct,null);
  return {preview,draft:await wallet.buildPay(preview,preview.stateRef),wallet};
};
async function signer(t,overrides={}) {
  const dir=scratch(t),socketPath=join(dir,'signer.sock'),secret=randomBytes(32);
  const backend=fx.createWallet(fx.createWorld());
  const worker=await startSignerWorker({socketPath,secret,backend,accounts:new Set([accountId]),clock:()=>fixtureClock,...overrides});
  t.after(()=>worker.close());
  return {socketPath,secret,client:createSignerClient({socketPath,secret,timeoutMs:2000})};
}
const raw=(socketPath,write)=>new Promise(resolve=>{
  const socket=createConnection(socketPath);let received='';
  socket.on('data',chunk=>{received+=chunk;if(received.split('\n').length===2)write(socket,JSON.parse(received.split('\n')[0]));});
  socket.on('error',()=>{});
  socket.on('close',()=>resolve(received.split('\n').filter(Boolean).slice(1)));
});

test('signer: one typed method over a private socket, authenticated both ways',async t=>{
  const s=await signer(t),{draft,preview}=await signing();
  assert.equal(statSync(s.socketPath).mode&0o777,0o600);
  const attempt=await s.client.authorizePay(draft,preview);
  assert.deepEqual([attempt.inputRef,attempt.validToSlot],[draft.inputRef,draft.validToSlot]);
  const stranger=createSignerClient({socketPath:s.socketPath,secret:randomBytes(32),timeoutMs:500});
  await assert.rejects(stranger.authorizePay(draft,preview),code('PROVIDER_UNAVAILABLE'));
});

test('signer: refuses foreign accounts, other inputs, expiry, extra methods and oversized frames',async t=>{
  const s=await signer(t),{draft,preview}=await signing();
  await assert.rejects(s.client.authorizePay(draft,{...preview,accountId:otherAccount}),code('SIGN_DENIED'));
  await assert.rejects(s.client.authorizePay({...draft,inputRef:'ab'.repeat(32)+'#1'},preview),code('SIGN_DENIED'));
  await assert.rejects(s.client.authorizePay(draft,{...preview,expiresAtMs:String(fixtureClock)}),code('STALE_STATE'));
  for(const request of [{v:1,method:'signBytes',draft,preview},{v:1,method:'authorizePay',draft,preview,bytes:'00'}]){
    const [reply]=await raw(s.socketPath,(socket,hello)=>socket.write(JSON.stringify({...request,mac:ipcMac(s.secret,'request',hello.nonce,request)})+'\n'));
    assert.deepEqual([JSON.parse(reply).ok,JSON.parse(reply).code],[false,'SIGN_DENIED']);
  }
  assert.deepEqual(await raw(s.socketPath,socket=>socket.write('x'.repeat(MAX_FRAME+10))),[]);
  assert.deepEqual(await raw(s.socketPath,socket=>socket.write('{"v":1,"v":1}\n')),[]);
  await s.client.authorizePay(draft,preview);
});

test('signer: one signature at a time per account, and no backend means refusal',async t=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const inner=fx.createWallet(fx.createWorld());
  const s=await signer(t,{backend:{async authorizePay(...args){await gate;return inner.authorizePay(...args);}}});
  const {draft,preview}=await signing();
  const first=s.client.authorizePay(draft,preview);
  await new Promise(resolve=>setTimeout(resolve,50));
  await assert.rejects(s.client.authorizePay(draft,preview),code('BUSY'));
  release();await first;

  const closed=await signer(t,{backend:null});
  await assert.rejects(closed.client.authorizePay(draft,preview),code('PROVIDER_UNAVAILABLE'));
});

test('signer: rejects an impostor socket and an exposed or occupied socket path',async t=>{
  const dir=scratch(t),socketPath=join(dir,'rogue.sock');
  const rogue=createServer(socket=>{
    socket.write(JSON.stringify({v:1,nonce:'a'.repeat(64)})+'\n');
    socket.once('data',()=>socket.end(JSON.stringify({v:1,ok:true,attempt:{},mac:'0'.repeat(64)})+'\n'));
  });
  rogue.listen(socketPath);await once(rogue,'listening');t.after(()=>rogue.close());
  const {draft,preview}=await signing();
  await assert.rejects(createSignerClient({socketPath,secret:randomBytes(32)}).authorizePay(draft,preview),code('SIGN_DENIED'));

  const options={secret:randomBytes(32),backend:null,accounts:new Set()};
  await assert.rejects(startSignerWorker({...options,socketPath}),/already listening/);
  const file=join(dir,'file');writeFileSync(file,'');
  await assert.rejects(startSignerWorker({...options,socketPath:file}),/occupied/);
  chmodSync(dir,0o755);
  await assert.rejects(startSignerWorker({...options,socketPath:join(dir,'new.sock')}),/open to other users/);
});

test('signer: a gateway signs through a separate signer process and survives its loss',async t=>{
  const dir=scratch(t),socketPath=join(dir,'signer.sock'),secretPath=join(dir,'ipc.key');
  const secret=loadSecret(secretPath,{create:true});
  const script=`
    const {startSignerWorker}=await import('./off-chain/gateway/dist/signer-worker.js');
    const {loadSecret}=await import('./off-chain/gateway/dist/auth.js');
    const {accountId,fixtureClock}=await import('@warppact/v1/testing');
    const fx=await import('./verification/E04/fixtures.mjs');
    await startSignerWorker({socketPath:${JSON.stringify(socketPath)},secret:loadSecret(${JSON.stringify(secretPath)}),
      backend:fx.createWallet(fx.createWorld()),accounts:new Set([accountId]),clock:()=>fixtureClock});
    console.log('ready');`;
  const child=spawn(process.execPath,['--input-type=module','-e',script],{stdio:['ignore','pipe','inherit']});
  t.after(()=>child.kill('SIGKILL'));
  await once(child.stdout,'data');
  const c=setup(t);
  const client=createSignerClient({socketPath,secret,timeoutMs:2000});
  c.store.close();c.store=openStore(c.path,{exclusive:true});
  c.gateway=createGateway({store:c.store,wallet:{...fx.createWallet(c.world),authorizePay:client.authorizePay},
    commerce:null,network:'preprod',clock:()=>fixtureClock});
  c.port=c.gateway.scoped(agent);
  const {operation}=await c.pay();
  assert.equal(operation.phase,'submitted');
  await c.step(operation.opId,included());
  child.kill('SIGKILL');await once(child,'exit');
  await assert.rejects(c.pay(2),code('PROVIDER_UNAVAILABLE'));
  assert.equal(c.world.read().sent.length,1);
});
