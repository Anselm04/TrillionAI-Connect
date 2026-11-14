import type { GithubConnection, Principal } from "./contracts.js";
export type RepositorySummary = { id:number; fullName:string; private:boolean; htmlUrl:string };
export class ProviderError extends Error { constructor(public readonly status: number, message: string) {super(message);} }
type Fetcher = typeof fetch;
export async function listGithubRepositories(
  principal: Principal,
  connectionId: string,
  connections: GithubConnection[],
  env: NodeJS.ProcessEnv = process.env,
  http: Fetcher = fetch
): Promise<RepositorySummary[]> {
  const connection = connections.find(c=>c.tenantId===principal.tenantId && c.connectionId===connectionId);
  if (!connection) throw new ProviderError(404,"GitHub connection not found for this tenant");
  const token = env[connection.tokenEnv];
  if (!token) throw new ProviderError(503,"GitHub connection credentials unavailable");
  let response: Response;
  try {
    response = await http("https://api.github.com/user/repos?per_page=30&sort=updated",{
      method:"GET",
      headers:{"Authorization":`Bearer ${token}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"TrillionAI-Connect"},
      signal:AbortSignal.timeout(12000),
      redirect:"error"
    });
  } catch {throw new ProviderError(502,"GitHub request failed");}
  if (response.status===401 || response.status===403) throw new ProviderError(502,"GitHub refused the authorized connection");
  if (!response.ok) throw new ProviderError(502,`GitHub returned HTTP ${response.status}`);
  const payload: unknown = await response.json().catch(()=>null);
  if (!Array.isArray(payload)) throw new ProviderError(502,"Invalid GitHub response");
  return payload.map(item=>{
    if (!item || typeof item !== "object") throw new ProviderError(502,"Invalid GitHub repository item");
    const v=item as Record<string,unknown>;
    if (!Number.isSafeInteger(v.id) || typeof v.full_name!=="string" || typeof v.private!=="boolean" || typeof v.html_url!=="string" || !v.html_url.startsWith("https://github.com/")) throw new ProviderError(502,"Invalid GitHub repository payload");
    return {id:v.id as number,fullName:v.full_name,private:v.private,htmlUrl:v.html_url};
  });
}
