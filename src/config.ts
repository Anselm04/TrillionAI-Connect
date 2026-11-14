import { createHash, timingSafeEqual } from "node:crypto";
import { manifests, type GithubConnection, type Permission, type Principal, type ServiceKey } from "./contracts.js";

const ALL_PERMISSIONS = new Set<Permission>(["connectors:read","github:repos:read"]);
function parseArray(name: string): unknown[] {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required configuration: ${name}`);
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error(`${name} must be a JSON array`);
  return parsed;
}
function nonempty(x: unknown): x is string { return typeof x === "string" && x.trim().length > 0; }
export function loadConfig(env = process.env): { keys: ServiceKey[]; connections: GithubConnection[] } {
  // Parsing env explicitly supports deterministic tests.
  function getArray(name: string): unknown[] {
    if (!env[name]) throw new Error(`Missing required configuration: ${name}`);
    const value: unknown = JSON.parse(env[name]!);
    if (!Array.isArray(value)) throw new Error(`${name} must be an array`);
    return value;
  }
  const keys = getArray("CONNECT_SERVICE_KEYS_JSON").map((v): ServiceKey => {
    if (!v || typeof v !== "object") throw new Error("Invalid service key entry");
    const k = v as Record<string, unknown>;
    if (!nonempty(k.id) || !nonempty(k.tenantId) || typeof k.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(k.sha256) || !Array.isArray(k.permissions) || !k.permissions.every(p=>ALL_PERMISSIONS.has(p as Permission))) throw new Error("Invalid service principal; use SHA256 of a random bearer token");
    return {id:k.id,tenantId:k.tenantId,sha256:k.sha256.toLowerCase(),permissions:k.permissions as Permission[]};
  });
  const connections = getArray("GITHUB_CONNECTIONS_JSON").map((v): GithubConnection => {
    if (!v || typeof v !== "object") throw new Error("Invalid GitHub connection");
    const c=v as Record<string,unknown>;
    if (!nonempty(c.tenantId) || !nonempty(c.connectionId) || !nonempty(c.tokenEnv) || !/^[A-Z][A-Z0-9_]*$/.test(c.tokenEnv)) throw new Error("Invalid GitHub connection");
    return {tenantId:c.tenantId,connectionId:c.connectionId,tokenEnv:c.tokenEnv};
  });
  if (!keys.length || new Set(keys.map(k=>k.id)).size!==keys.length) throw new Error("Service key IDs must be unique and nonempty");
  if (new Set(connections.map(c=>c.tenantId+"\0"+c.connectionId)).size!==connections.length) throw new Error("Duplicate tenant GitHub connection ID");
  return {keys,connections};
}
export function authorize(header: string | undefined, keys: ServiceKey[]): Principal | undefined {
  const match = /^Bearer ([A-Za-z0-9_\-\.~]+)$/.exec(header ?? "");
  if (!match) return undefined;
  const hash = createHash("sha256").update(match[1]!).digest();
  // Compare all configured digests in constant-time to avoid short-circuit identifier leaks.
  let found: ServiceKey | undefined;
  for (const candidate of keys) {
    const expected = Buffer.from(candidate.sha256,"hex");
    if (timingSafeEqual(hash,expected)) found = candidate;
  }
  return found ? {id:found.id,tenantId:found.tenantId,permissions:new Set(found.permissions)} : undefined;
}
export function can(principal: Principal, permission: Permission): boolean { return principal.permissions.has(permission); }
export { manifests };
