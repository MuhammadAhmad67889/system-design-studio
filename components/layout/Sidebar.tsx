"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { SIDEBAR_LINKS } from "@/lib/nav-links";
import { ChapterTree } from "@/components/learn/ChapterTree";
import { Tooltip } from "@/components/ui/Tooltip";

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
}

/*
 * App sidebar: the 11 sections, plus the course tree under Learn.
 * Expanded shows labels and the tree; collapsed shows icons only,
 * each with a tooltip. The width flips instantly — width is never
 * animated. Hidden below the lg breakpoint, where the drawer
 * (MobileDrawer) takes over.
 */
export function Sidebar({ collapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <aside
      aria-label="Sections"
      className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r-[1.5px] border-line bg-surface lg:flex ${
        collapsed ? "w-[68px]" : "w-64"
      }`}
    >
      <div className="flex h-16 shrink-0 items-center border-b border-line px-3">
        <Link
          href="/"
          className="flex min-w-0 items-baseline gap-2 whitespace-nowrap"
          aria-label="System Design Studio home"
        >
          <span className="font-display text-base font-bold tracking-tight text-ink">
            {collapsed ? "SD" : "SYSTEM DESIGN"}
          </span>
          {collapsed ? null : (
            <span className="rounded-md bg-leaf px-1.5 py-0.5 font-display text-xs font-bold text-ink">
              Studio
            </span>
          )}
        </Link>
      </div>

      <nav aria-label="Main" className="shrink-0 px-2 py-2">
        {SIDEBAR_LINKS.map((link) => {
          const Icon = link.icon;
          const active = isActive(link.href);
          const item = (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              aria-label={collapsed ? link.label : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 font-display text-sm font-bold transition-colors ${
                collapsed ? "justify-center px-0" : ""
              } ${
                active
                  ? "bg-leaf text-ink"
                  : "text-muted hover:bg-raised hover:text-ink"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden />
              {collapsed ? null : (
                <span className="min-w-0 flex-1 truncate">{link.label}</span>
              )}
            </Link>
          );
          if (!collapsed) return item;
          return (
            <Tooltip key={link.href} label={link.label} className="flex w-full">
              {item}
            </Tooltip>
          );
        })}
      </nav>

      {collapsed ? null : (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 py-3">
          <p className="px-1 pb-2 font-display text-xs font-bold text-muted">
            Learn
          </p>
          <ChapterTree />
        </div>
      )}

      <div className="mt-auto shrink-0 border-t border-line p-2">
        <Tooltip
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="block w-full"
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line bg-raised font-display text-sm font-bold text-ink hover:bg-surface ${
              collapsed ? "px-0" : "px-3"
            }`}
          >
            {collapsed ? (
              <ChevronsRight className="h-5 w-5" aria-hidden />
            ) : (
              <>
                <ChevronsLeft className="h-5 w-5" aria-hidden />
                Collapse
              </>
            )}
          </button>
        </Tooltip>
      </div>
    </aside>
  );
}
