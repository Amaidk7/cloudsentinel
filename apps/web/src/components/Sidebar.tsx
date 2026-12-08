"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/dashboard", label: "Overview" },
  { href: "/findings", label: "Findings" },
  { href: "/inventory", label: "Inventory" },
  { href: "/cloud-accounts", label: "Cloud accounts" },
];

export default function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="bg-rail text-white lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0">
      <div className="flex items-center gap-3 px-5 py-4 lg:py-6">
        <span aria-hidden className="grid h-8 w-8 place-items-center rounded-md bg-accent text-sm font-bold">CS</span>
        <span className="text-lg font-semibold tracking-tight">CloudSentinel</span>
      </div>
      <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
        {NAV.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-white ${
                active ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <p className="hidden px-5 pt-8 text-xs leading-relaxed text-white/60 lg:block">
        Demo mode. Every resource shown is synthetic. No real AWS account is connected.
      </p>
    </aside>
  );
}
