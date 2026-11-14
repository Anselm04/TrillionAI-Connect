import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createConnectServer } from "../src/app.js";
import { loadConfig } from "../src/config.js";

const bearer="test_secret_1234567890_super_long_secret_for_testing";
const digest=createHash("sha256").update(bearer).digest("hex");
const config=loadConfig({
 CONNECT_SERVICE_KEYS_JSON:JSON.stringify([
  {id:"appforge",tenantId:"tenant-a",sha256:digest,permissions:["connectors:read","github:repos:read"]},
  {id:"marketing",tenantId:"tenant-b",sha256:createHash("sha256").update("marketingsecret").digest("hex"),permissions:["connectors:read"]}
 ]),
 GITHUB_CONNECTIONS_JSON:JSON.stringify([{tenantId:"tenant-a",connectionId:"github-main",tokenEnv:"GITHUB_TOKEN_TEST"}])
});
async function withApp(fn:(url:string)=>Promise<void>, upstream:typeof fetch=async()=>Response.json([{id:5,full_name:"example/repo",private:true,html_url:"https://github.com/example/repo"}])) {
 const server=createConnectServer({...config,env:{GITHUB_TOKEN_TEST:"placeholder-mocked-test-token"},http:upstream});
 server.listen(0,"127.0.0.1");
 await once(server,"listening");
 const addr=server.address();
 if(!addr||typeof addr==="string")throw Error("Missing test address");
 try{await fn(`http://127.0.0.1:${addr.port}`);}finally{await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()));}
}
test("health has no keys or external dependency",async()=>withApp(async url=>{
 const r=await fetch(url+"/health");assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:"ok",service:"trillionai-connect"});
}));
test("unauthorized access is rejected",async()=>withApp(async url=>{
 assert.equal((await fetch(url+"/v1/connectors")).status,401);
 assert.equal((await fetch(url+"/v1/connectors",{headers:{authorization:"Bearer wrong"}})).status,401);
}));
test("valid service principal reads manifest",async()=>withApp(async url=>{
 const r=await fetch(url+"/v1/connectors",{headers:{authorization:`Bearer ${bearer}`}});
 assert.equal(r.status,200);assert.equal((await r.json()).connectors[0].id,"github");
}));
test("tenant spoofing in request is rejected",async()=>withApp(async url=>{
 const r=await fetch(url+"/v1/actions/github.repositories.list",{method:"POST",headers:{authorization:`Bearer ${bearer}`,"content-type":"application/json"},body:JSON.stringify({connectionId:"github-main",tenantId:"tenant-b"})});
 assert.equal(r.status,400);
}));
test("real GitHub connector validates connection and normalizes authorized response",async()=>withApp(async url=>{
 const h={authorization:`Bearer ${bearer}`,"content-type":"application/json"};
 let r=await fetch(url+"/v1/actions/github.repositories.list",{method:"POST",headers:h,body:JSON.stringify({connectionId:"github-main"})});
 assert.equal(r.status,200);assert.deepEqual((await r.json()).repositories,[{id:5,fullName:"example/repo",private:true,htmlUrl:"https://github.com/example/repo"}]);
 r=await fetch(url+"/v1/actions/github.repositories.list",{method:"POST",headers:h,body:JSON.stringify({connectionId:"other"})});
 assert.equal(r.status,404);
}));
test("principal without action permission cannot use provider",async()=>withApp(async url=>{
 const r=await fetch(url+"/v1/actions/github.repositories.list",{method:"POST",headers:{authorization:"Bearer marketingsecret","content-type":"application/json"},body:JSON.stringify({connectionId:"github-main"})});
 assert.equal(r.status,403);
}));
test("provider failures are explicit; no invented success",async()=>withApp(async url=>{
 const r=await fetch(url+"/v1/actions/github.repositories.list",{method:"POST",headers:{authorization:`Bearer ${bearer}`,"content-type":"application/json"},body:JSON.stringify({connectionId:"github-main"})});
 assert.equal(r.status,502);
},async()=>new Response("bad credentials",{status:401})));
