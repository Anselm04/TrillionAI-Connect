export type Permission = "connectors:read" | "github:repos:read";
export type Principal = { id: string; tenantId: string; permissions: ReadonlySet<Permission> };
export type ConnectorAction = { id: string; permission: Permission; description: string };
export type ConnectorManifest = { id: string; version: string; actions: readonly ConnectorAction[] };
export const manifests: readonly ConnectorManifest[] = Object.freeze([
  { id:"github", version:"1.0.0", actions:[
    {id:"repositories.list",permission:"github:repos:read",description:"Read repositories accessible to an authorized GitHub token"}
  ]}
]);
export type ServiceKey = { id: string; tenantId: string; sha256: string; permissions: Permission[] };
export type GithubConnection = { tenantId: string; connectionId: string; tokenEnv: string };
