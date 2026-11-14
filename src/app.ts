import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { authorize, can, manifests } from "./config.js";
import type { ServiceKey } from "./contracts.js";
import { listGithubRepositories, ProviderError } from "./github.js";
import type { GithubConnection } from "./contracts.js";
export type Dependencies = { keys: ServiceKey[]; connections: GithubConnection[]; env?: NodeJS.ProcessEnv; http?: typeof fetch };
const MAX_BODY_BYTES=4096;
function send(res:ServerResponse,status:number,data:unknown): void {
  res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
  res.end(JSON.stringify(data));
}
async function readJson(req:IncomingMessage):Promise<unknown> {
  const chunks: Buffer[]=[];
  let bytes=0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    bytes+=buf.length;
    if(bytes>MAX_BODY_BYTES) throw new ProviderError(413,"Request body too large");
    chunks.push(buf);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;} catch {throw new ProviderError(400,"Invalid JSON body");}
}
export function createConnectServer(deps:Dependencies) {
  return createServer(async(req,res)=>{
    try {
      if(req.method==="GET" && req.url==="/health") return send(res,200,{status:"ok",service:"trillionai-connect"});
      const principal=authorize(req.headers.authorization,deps.keys);
      if (!principal) return send(res,401,{error:"Unauthorized"});
      if(req.method==="GET" && req.url==="/v1/connectors") {
        if(!can(principal,"connectors:read")) return send(res,403,{error:"Forbidden"});
        return send(res,200,{connectors:manifests});
      }
      if(req.method==="POST" && req.url==="/v1/actions/github.repositories.list") {
        if(!can(principal,"github:repos:read")) return send(res,403,{error:"Forbidden"});
        if(!String(req.headers["content-type"]??"").toLowerCase().startsWith("application/json")) return send(res,415,{error:"JSON required"});
        const input=await readJson(req);
        if(!input || typeof input!=="object" || Array.isArray(input) || typeof (input as Record<string,unknown>).connectionId!=="string" || Object.keys(input).some(k=>k!=="connectionId")) return send(res,400,{error:"Only connectionId is accepted; tenant is derived from the authorized service principal"});
        const connectionId=(input as {connectionId:string}).connectionId;
        if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(connectionId)) return send(res,400,{error:"Invalid connectionId"});
        const repositories=await listGithubRepositories(principal,connectionId,deps.connections,deps.env,deps.http);
        return send(res,200,{repositories});
      }
      return send(res,404,{error:"Not found"});
    } catch(e){
      if(e instanceof ProviderError) return send(res,e.status,{error:e.message});
      // Never print request headers, credentials or upstream response bodies.
      console.error("Connect request failed:",e instanceof Error?e.name:"UnknownError");
      return send(res,500,{error:"Internal server error"});
    }
  });
}
