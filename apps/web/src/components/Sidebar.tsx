"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/(auth)/actions";

export interface NavItem { href: string; label: string }

export default function Sidebar({
  items, userName, orgName, roleLabel,
}: { items: NavItem[]; userName: string; orgName: string; roleLabel: string }) {
  const pathname = usePathname();
  return (
    <aside className="flex flex-col bg-rail text-white lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0">
      <div className="flex items-center gap-3 px-5 py-4 lg:py-6">
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-accent text-sm font-bold">CS</span>
        <span className="text-lg font-semibold tracking-tight">CloudSentinel</span>
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-white ${
                active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto border-t border-white/10 px-5 py-4 text-sm">
        <p className="font-medium">{userName}</p>
        <p className="text-white/60">{orgName} · {roleLabel}</p>
        <form action={logoutAction} className="mt-3">
          <button type="submit" className="rounded-md border border-white/30 px-3 py-1.5 text-sm hover:bg-white/10 focus-visible:outline-white">
            Sign out
          </button>
        </form>
        <p className="mt-4 hidden text-xs leading-relaxed text-white/50 lg:block">
          Demo mode. All resources are synthetic.
        </p>
      </div>
    </aside>
  );
}
