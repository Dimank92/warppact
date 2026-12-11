import test from 'node:test';
import assert from 'node:assert/strict';
const v=await import('../../shared/v1/dist/index.js');
const f=await import('../../shared/v1/dist/testing.js');
const e=await import('../../off-chain/engine/dist/owner-server.js');

test('standalone owner listener serves bounded same-origin requests without a gateway',async()=>{
  const code='ab'.repeat(32),server=await e.listenOwner({port:0,network:'preprod',ownerKeyHash:f.ownerKeyHash,
    operatorCode:code,owner:f.createOwnerFixture('fixture'),descriptors:[],clock:()=>f.fixtureClock,
    browserBundle:'export const unavailable = true;'});
  try {
    const page=await fetch(server.origin);assert.equal(page.status,200);
    assert.match(await page.text(),/WarpPact owner recovery/);
    assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    const health=await fetch(server.origin+'/health');assert.equal((await health.json()).ready,false);
    const malformed=await fetch(server.origin+'/owner/v1/session',{method:'POST',headers:{origin:server.origin,'content-type':'application/json'},body:new Uint8Array([0xff])});
    assert.equal(malformed.status,400);assert.equal((await malformed.json()).code,'INVALID_INPUT');
    const pair=await fetch(server.origin+'/owner/v1/session',{method:'POST',headers:{origin:server.origin,'content-type':'application/json'},body:JSON.stringify({code})});
    assert.equal(pair.status,200);const cookie=pair.headers.get('set-cookie').split(';')[0];
    const list=await fetch(server.origin+'/owner/v1/accounts',{headers:{cookie}});assert.deepEqual(await list.json(),[]);
    const foreign=await fetch(server.origin+'/owner/v1/session',{method:'POST',headers:{origin:'https://foreign.invalid','content-type':'application/json'},body:JSON.stringify({code})});
    assert.equal(foreign.status,403);
    const oversized=await fetch(server.origin+'/owner/v1/build',{method:'POST',headers:{origin:server.origin,cookie,'content-type':'application/json'},body:JSON.stringify({data:'x'.repeat(65536)})});
    assert.equal(oversized.status,400);
  } finally {await server.close();}
  await assert.rejects(fetch(server.origin));
  assert.equal(v.SCHEMA_VERSION,'1.0.0');
});
