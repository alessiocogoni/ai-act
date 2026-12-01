import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createAccountService, TERMS_VERSION, PRIVACY_VERSION, validAcceptance, hashToken } from "./account-service.js";
import { validLogoData, validateWorkspaceBackup } from "./risk.js";

function fixture(enabled=true) {
  const db=new DatabaseSync(":memory:");
  db.exec([
    "PRAGMA foreign_keys=ON;",
    "CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,salt TEXT,password TEXT);",
    "CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,expires INTEGER);",
    "CREATE TABLE organizations(id TEXT PRIMARY KEY,payload TEXT NOT NULL,version INTEGER DEFAULT 0,pdf BLOB);",
    "CREATE TABLE memberships(org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,role TEXT,PRIMARY KEY(org_id,user_id));"
  ].join("\n"));
  const messages=[];
  const error=(status,message)=>Object.assign(new Error(message),{status});
  const transaction=fn=>{db.exec("BEGIN IMMEDIATE");try{fn();db.exec("COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}};
  const svc=createAccountService({db,origin:new URL("https://test.example"),body:async req=>req.value,
    json:(res,data,status=200)=>{res.data=data;res.status=status;},error,limit:()=>{},transaction,
    cookie:(token,age)=>"session="+token+"; Max-Age="+age,
    normalizeWorkspace:(v,id)=>({payload:JSON.stringify({...v,id}),pdf:null}),
    aiEnabled:false,env:{ACCOUNT_PILOT_ENABLED:String(enabled),REGISTRATION_KEY:"test-only-key-at-least-24-characters"},
    deliver:async message=>messages.push(message)});
  const call=async (route,value={},method="POST",account=null,orgId=null)=>{
    const req={value,method,socket:{remoteAddress:"test"}}, res={setHeader(name,value){this[name]=value;}};
    if(orgId)await svc.invitationsRoute(req,res,orgId,account);
    else if(account)await svc.accountRoute(req,res,route,account);
    else await svc.publicRoute(req,res,route);
    return res;
  };
  const lastToken=purpose=>messages.at(-1).text.match(new RegExp("#"+purpose+"=([a-f0-9]{64})"))[1];
  return {db,svc,messages,call,lastToken};
}
const consent={acceptTerms:true,ackPrivacy:true,termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION};
const password="test-password-long-enough";
const accountData=email=>({email,password,key:"test-only-key-at-least-24-characters",firstName:"Test",lastName:"User",organization:"Demo test",kind:"Azienda privata",...consent});
async function registerAndVerify(f,email,extra={}){
  const created=await f.call("/api/register",{...accountData(email),...extra});
  assert.equal(created.status,201);
  assert.equal(created["Set-Cookie"],undefined);
  const token=f.lastToken("verify");
  await f.call("/api/verification/confirm",{token,password});
  const login=await f.call("/api/login",{email,password});
  const session=login["Set-Cookie"].match(/session=([a-f0-9]{64})/)[1];
  const identity=f.svc.authenticateToken(session);
  assert.ok(identity);
  return {identity,session};
}
test("pilot disabled by default; consent is explicit and versioned",async()=>{
  const f=fixture(false);
  try{
    assert.equal(f.svc.status().accountEnabled,false);
    await assert.rejects(f.call("/api/register",accountData("test@example.test")),{status:503});
    assert.equal(validAcceptance(consent),true);
    assert.equal(validAcceptance({...consent,acceptTerms:"true"}),false);
    assert.equal(validAcceptance({...consent,ackPrivacy:false}),false);
    assert.equal(validAcceptance({...consent,termsVersion:"old"}),false);
  }finally{f.db.close();}
});
test("registration, legal records, verification, session and recovery",async()=>{
  const f=fixture();
  const email="owner@example.test",data=accountData(email);
  try{
    await assert.rejects(f.call("/api/register",{...data,key:"wrong"}),{status:403});
    await assert.rejects(f.call("/api/register",{...data,acceptTerms:false}),{status:428});
    assert.equal(f.db.prepare("SELECT count(*) AS n FROM users").get().n,0);
    const created=await f.call("/api/register",data);
    assert.equal(created.status,201);
    assert.equal(created["Set-Cookie"],undefined);
    assert.equal(f.db.prepare("SELECT count(*) AS n FROM legal_acceptances").get().n,1);
    assert.equal(f.db.prepare("SELECT count(*) AS n FROM memberships").get().n,1);
    await assert.rejects(f.call("/api/login",{email,password}),{status:403});
    const verify=f.lastToken("verify");
    assert.equal(f.db.prepare("SELECT token_hash FROM account_tokens").get().token_hash,hashToken(verify));
    await assert.rejects(f.call("/api/verification/confirm",{token:verify,password:"incorrect-long-password"}),{status:400});
    await f.call("/api/verification/confirm",{token:verify,password});
    await assert.rejects(f.call("/api/verification/confirm",{token:verify,password}),{status:400});
    const signed=await f.call("/api/login",{email,password});
    const session=signed["Set-Cookie"].match(/session=([a-f0-9]{64})/)[1];
    const account=f.svc.authenticateToken(session);
    assert.equal(account.email,email);
    await f.call("/api/account/profile",{firstName:"New",lastName:"Name"},"PUT",account);
    assert.equal(f.svc.authenticateToken(session).first_name,"New");
    await f.call("/api/password/request",{email});
    const reset=f.lastToken("reset"),newPassword="new-password-long-enough";
    await f.call("/api/password/reset",{token:reset,password:newPassword});
    assert.equal(f.svc.authenticateToken(session),null);
    await assert.rejects(f.call("/api/password/reset",{token:reset,password}),{status:400});
    await assert.rejects(f.call("/api/login",{email,password}),{status:401});
    assert.equal((await f.call("/api/login",{email,password:newPassword})).status,200);
  }finally{f.db.close();}
});
test("invitations are owner-only, email-bound, revocable and single-use",async()=>{
  const f=fixture();
  try{
    const owner=await registerAndVerify(f,"owner@example.test");
    const outsider=await registerAndVerify(f,"outsider@example.test");
    const orgId=f.db.prepare("SELECT org_id FROM memberships WHERE user_id=?").get(owner.identity.id).org_id;
    await assert.rejects(f.call("",{email:"reader@example.test",role:"viewer"},"POST",outsider.identity,orgId),{status:403});
    await f.call("",{email:"reader@example.test",role:"viewer"},"POST",owner.identity,orgId);
    const token=f.lastToken("invite");
    await assert.rejects(f.call("/api/account/invitation",{token},"POST",outsider.identity),{status:400});
    const reader=await registerAndVerify(f,"reader@example.test",{key:"",organization:"",kind:"",invitation:token});
    assert.equal(f.db.prepare("SELECT count(*) AS n FROM memberships WHERE user_id=?").get(reader.identity.id).n,0);
    await f.call("/api/account/invitation",{token},"POST",reader.identity);
    assert.equal(f.db.prepare("SELECT role FROM memberships WHERE org_id=? AND user_id=?").get(orgId,reader.identity.id).role,"viewer");
    await assert.rejects(f.call("/api/account/invitation",{token},"POST",reader.identity),{status:400});
    await assert.rejects(f.call("",{email:"another@example.test",role:"editor"},"POST",reader.identity,orgId),{status:403});
    await f.call("",{email:"revoked@example.test",role:"editor"},"POST",owner.identity,orgId);
    const revoked=f.lastToken("invite");
    const pending=(await f.call("",{},"GET",owner.identity,orgId)).data;
    await f.call("",{id:pending[0].id},"DELETE",owner.identity,orgId);
    await assert.rejects(f.call("/api/register",{...accountData("revoked@example.test"),key:"",invitation:revoked}),{status:403});
  }finally{f.db.close();}
});
test("logo validation and independent backup copy",()=>{
  const logo="data:image/png;base64,iVBORw0KGgo=";
  assert.ok(validLogoData(logo));
  assert.equal(validLogoData("data:image/svg+xml;base64,PHN2Zz4="),false);
  assert.equal(validLogoData("javascript:alert(1)"),false);
  const copy=validateWorkspaceBackup({name:"Demo",city:"Roma",logoData:logo,data:{systems:[],tasks:[]}});
  assert.equal(copy.logoData,logo);
  assert.equal(copy.city,"Roma");
});
