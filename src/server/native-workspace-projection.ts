import { serializeClientCapabilities } from "./native-capabilities";
import type { ActiveOrg } from "./tenant";

export interface NativeWorkspaceMembershipSource {
  listUserMemberships(userId: string): Promise<ActiveOrg[]>;
}

/** The workspace the native app sees. The org is picked field by field so workspace settings such as the time zone stay out of the native session API. */
type NativeWorkspace = Pick<ActiveOrg, "role"> & { org: Pick<ActiveOrg["org"], "id" | "name" | "slug" | "plan"> };

export interface NativeWorkspaceProjection {
  list(userId: string): Promise<Array<NativeWorkspace & { capabilities: ReturnType<typeof serializeClientCapabilities> & { "budgets.read": boolean; "royalties.read": boolean; "analytics.read": boolean; "resources.read": boolean; "radio.read": boolean; "publicPages.read": boolean; "publicPages.publish": boolean } }>>;
  select(userId: string, workspaceId: string): Promise<(NativeWorkspace & { capabilities: ReturnType<typeof serializeClientCapabilities> & { "budgets.read": boolean; "royalties.read": boolean; "analytics.read": boolean; "resources.read": boolean; "radio.read": boolean; "publicPages.read": boolean; "publicPages.publish": boolean } }) | null>;
}

export function createNativeWorkspaceProjection(source: NativeWorkspaceMembershipSource): NativeWorkspaceProjection {
  const project = ({ org, role }: ActiveOrg) => ({
    org: { id: org.id, name: org.name, slug: org.slug, plan: org.plan },
    role,
    capabilities: { ...serializeClientCapabilities(role), "budgets.read": role !== "payee", "royalties.read": role !== "payee", "analytics.read": role !== "payee", "resources.read": role !== "payee", "radio.read": role !== "payee", "publicPages.read": role !== "payee", "publicPages.publish": role === "owner" },
  });

  return {
    async list(userId) {
      return (await source.listUserMemberships(userId)).map(project);
    },
    async select(userId, workspaceId) {
      const membership = (await source.listUserMemberships(userId)).find(({ org }) => org.id === workspaceId);
      return membership ? project(membership) : null;
    },
  };
}
