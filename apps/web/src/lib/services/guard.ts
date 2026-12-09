import { forbidden } from "@/lib/errors";
import { can, type Permission, type Role } from "@/lib/permissions";

export function assertCan(role: Role, permission: Permission): void {
  if (!can(role, permission)) throw forbidden();
}
