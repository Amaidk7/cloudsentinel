import { Suspense } from "react";
import { io } from "next/cache";
import Sidebar, { type NavItem } from "@/components/Sidebar";
import { requirePageContext } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { can, ROLE_LABEL, type Permission } from "@/lib/permissions";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted">Loading dashboard...</p>}>
      <DashboardContent>{children}</DashboardContent>
    </Suspense>
  );
}

async function DashboardContent({
  children,
}: {
  children: React.ReactNode;
}) {
  await io();
  const ctx = await requirePageContext();

  const [user, org] = await Promise.all([
    prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { name: true },
    }),
    prisma.organization.findUnique({
      where: { id: ctx.organizationId },
      select: { name: true },
    }),
  ]);

  const candidates: (NavItem & { needs: Permission[] })[] = [
    { href: "/dashboard", label: "Overview", needs: ["dashboard:read"] },
    { href: "/findings", label: "Findings", needs: ["findings:read", "findings:read_assigned"] },
    { href: "/remediation", label: "Remediation", needs: ["findings:read", "findings:read_assigned"] },
    { href: "/inventory", label: "Inventory", needs: ["inventory:read"] },
    { href: "/scans", label: "Scans", needs: ["inventory:read"] },
    { href: "/cloud-accounts", label: "Cloud accounts", needs: ["inventory:read"] },
    { href: "/audit", label: "Audit log", needs: ["audit:read"] },
    { href: "/settings", label: "Settings", needs: ["members:manage"] },
  ];

  const items = candidates
    .filter((c) => c.needs.some((p) => can(ctx.role, p)))
    .map(({ href, label }) => ({ href, label }));

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar
        items={items}
        userName={user?.name ?? "User"}
        orgName={org?.name ?? ""}
        roleLabel={ROLE_LABEL[ctx.role]}
      />
      <main className="w-full max-w-6xl flex-1 px-5 py-8 lg:px-10 lg:py-10">
        {children}
      </main>
    </div>
  );
}