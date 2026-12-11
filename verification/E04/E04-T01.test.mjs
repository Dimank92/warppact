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
