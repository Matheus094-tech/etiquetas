// @vitest-environment node
import { test } from "vitest";
import assert from "node:assert/strict";
import {handleBank,normalizeAccounts} from "../functions/nexo-bank.mjs";
const owner="11111111-1111-4111-8111-111111111111";
const ledger="22222222-2222-4222-8222-222222222222";
const item="33333333-3333-4333-8333-333333333333";
const account="44444444-4444-4444-8444-444444444444";
const env={NEXO_BANK_ENABLED:"true",NEXO_PLUGGY_OWNER_ID:owner,NEXO_PLUGGY_ITEM_ID:item,NEXO_PLUGGY_CLIENT_ID:"fake-id",NEXO_PLUGGY_CLIENT_SECRET:"fake-secret",NEXO_NEON_DATA_URL:"https://ep-test.apirest.c-2.sa-east-1.aws.neon.tech/test"};
const tokenFor=sub=>"fake."+Buffer.from(JSON.stringify({sub,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")+".signature";
const req=(token=tokenFor(owner),method="GET")=>new Request("https://example.com/.netlify/functions/nexo-bank?ledger="+ledger,{method,headers:token?{Authorization:"Bearer "+token}:{}});
const row={id:account,itemId:item,type:"BANK",currencyCode:"BRL",name:"Conta corrente",balance:-1090.03,number:"secret-account",taxNumber:"secret-tax",owner:"private-name",updatedAt:"2026-12-30T10:00:00Z"};
test("keeps signed cents and strips identifying bank fields; ignores foreign currency, credit and other item",()=>{
  const data=normalizeAccounts([row,{...row,type:"CREDIT"},{...row,currencyCode:"USD"},{...row,itemId:"other"}],item);
  assert.equal(data.length,1);assert.equal(data[0].balanceCents,-109003);
  assert.equal(data[0].number,undefined);assert.equal(data[0].taxNumber,undefined);
  assert.equal(normalizeAccounts([{...row,balance:null}],item)[0].balanceCents,null);
});
test("no config, no bearer, other method and mismatched user never call provider",async()=>{
  const never=()=>{throw Error("unexpected fetch")};
  assert.equal((await handleBank(req(),{},never)).status,503);
  assert.equal((await handleBank(req(""),env,never)).status,401);
  assert.equal((await handleBank(req(tokenFor(owner),"POST"),env,never)).status,405);
  assert.equal((await handleBank(req(tokenFor("other")),env,never)).status,403);
});
test("a superficially valid but unverified JWT cannot access provider",async()=>{
  let calls=0;
  const res=await handleBank(req(),env,async url=>{calls++;assert.ok(url.startsWith(env.NEXO_NEON_DATA_URL));return new Response(null,{status:401});});
  assert.equal(res.status,403);assert.equal(calls,1);
});
test("a shared or missing ledger is denied even if Neon responds successfully",async()=>{
  for(const rows of [[],[{id:ledger,scope:"shared",owner_user_id:owner}]]){
    let calls=0;
    const r=await handleBank(req(),env,async()=>{calls++;return Response.json(rows)});
    assert.equal(r.status,403);assert.equal(calls,1);
  }
});
test("read-only calls retrieve owner balance and never return credentials",async()=>{
  let calls=[];
  const r=await handleBank(req(),env,async(url,options)=>{
    calls.push([url,options.method||"GET"]);
    if(url.startsWith(env.NEXO_NEON_DATA_URL))return Response.json([{id:ledger,scope:"personal",owner_user_id:owner}]);
    if(url.endsWith("/auth"))return Response.json({apiKey:"fake-key"});
    if(url.endsWith("/items/"+item))return Response.json({id:item,status:"UPDATED",executionStatus:"SUCCESS",lastUpdatedAt:"2026-12-30T10:00:00Z"});
    if(url.includes("/accounts?"))return Response.json({results:[row],totalPages:1});
    throw Error("unexpected request");
  });
  assert.equal(r.status,200);assert.match(r.headers.get("cache-control"),/no-store/);
  const data=await r.json();
  assert.equal(data.accounts[0].balanceCents,-109003);assert.equal(data.status,"connected");
  assert.ok(!JSON.stringify(data).includes("fake-key"));assert.ok(!JSON.stringify(data).includes("secret-tax"));
  assert.equal(calls.filter(c=>c[1]==="POST").length,1);
  assert.ok(calls.every(c=>!c[0].includes("/payments")));
});
test("revoked or failed item does not retrieve account balances",async()=>{
  let accountsCalled=false;
  const r=await handleBank(req(),env,async url=>{
    if(url.startsWith(env.NEXO_NEON_DATA_URL))return Response.json([{id:ledger,scope:"personal",owner_user_id:owner}]);
    if(url.endsWith("/auth"))return Response.json({apiKey:"fake-key"});
    if(url.endsWith("/items/"+item))return Response.json({id:item,status:"LOGIN_ERROR",executionStatus:"INVALID_CREDENTIALS"});
    accountsCalled=true;throw Error("unexpected request");
  });
  assert.equal(r.status,409);assert.equal(accountsCalled,false);
});

test("integration stays paused even with credentials present",async()=>{assert.equal((await handleBank(req(),{...env,NEXO_BANK_ENABLED:"false"},()=>{throw Error("unexpected fetch")})).status,503);});
