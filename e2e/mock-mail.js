// Playwright-only mail sink. Loaded explicitly by the test server, never in production.
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname } from "node:path";
const file=process.env.TEST_MAIL_FILE;
if(!file)throw new Error("TEST_MAIL_FILE missing");
mkdirSync(dirname(file),{recursive:true});
writeFileSync(file,"",{mode:0o600});
const realFetch=globalThis.fetch;
globalThis.fetch=async (input,init)=>{
  if(String(input)==="https://api.resend.com/emails"){
    appendFileSync(file,JSON.stringify(JSON.parse(init.body))+"\n");
    return new Response(JSON.stringify({id:"test-mail"}),{status:200,headers:{"Content-Type":"application/json"}});
  }
  return realFetch(input,init);
};
