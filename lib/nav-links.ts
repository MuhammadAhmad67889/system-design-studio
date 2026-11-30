/*
 * The site's main navigation, shared by the sidebar, the mobile
 * drawer and the footer so the three can never drift apart.
 * The 11 sidebar entries are the app's sections; the dashboard,
 * projects, settings, simulations and interview-arena pages land
 * alongside them.
 */

import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Briefcase,
  Calculator,
  FileText,
  FlaskConical,
  FolderOpen,
  LayoutDashboard,
  MessagesSquare,
  PenTool,
  Play,
  Settings,
} from "lucide-react";

export interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const SIDEBAR_LINKS: NavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/learn", label: "Learn", icon: BookOpen },
  { href: "/design-lab", label: "Design Studio", icon: PenTool },
  { href: "/playground", label: "Playground", icon: FlaskConical },
  { href: "/simulations", label: "Simulations", icon: Play },
  { href: "/case-studies", label: "Case Studies", icon: Briefcase },
  { href: "/interview-arena", label: "Interview Arena", icon: MessagesSquare },
  { href: "/cheatsheets", label: "Cheatsheets", icon: FileText },
  { href: "/calculator", label: "Calculators", icon: Calculator },
  { href: "/projects", label: "My Projects", icon: FolderOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

/* The footer and any legacy nav reuse the same list. */
export const NAV_LINKS: NavLink[] = SIDEBAR_LINKS;
