"use client";

/*
 * Design Lab palette: the draggable component cards, grouped by category.
 *
 * The palette data lives in lib/palette-data.ts, shared with the
 * canvas, the properties panel, and the assistant — the canvas
 * resolves a dropped card to its defaults, and the properties
 * panel looks up a node's icon and tint.
 * A node keeps its kind and label in its own data, so the lookup is
 * best-effort: if a label was renamed, the canvas falls back to the
 * defaults for that kind.
 *
 * The list follows the named components from the 2.0 brief: every
 * item has its own node kind, so two items are never told apart by
 * label alone. The cloud group holds one generic educational
 * representation of a cloud region — no vendor names, no vendor
 * logos. Capacities are structured numbers with a unit, matching
 * the node config the inspector edits.
 */

import { useState } from "react";
import {
  Activity,
  Archive,
  ArrowLeftRight,
  BadgeCheck,
  BellRing,
  Boxes,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudLightning,
  Cog,
  Container,
  Copy,
  Cpu,
  Database,
  DatabaseZap,
  DoorOpen,
  FileLock,
  FileText,
  Fingerprint,
  Folder,
  Gauge,
  GitBranch,
  Globe,
  HardDrive,
  Inbox,
  KeyRound,
  Layers,
  ListOrdered,
  Lock,
  LockKeyhole,
  MessagesSquare,
  Network,
  Package,
  Plus,
  Rabbit,
  Radar,
  Radio,
  Repeat,
  Rss,
  Search,
  Server,
  Share2,
  Shield,
  ShieldCheck,
  ShieldHalf,
  TrendingUp,
  UserCheck,
  Users,
  Waves,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { NodeKind } from "@/lib/types";
import { Button } from "@/components/ui/Button";

import { PALETTE_GROUPS, type PaletteItem } from "@/lib/palette-data";


/** Fallbacks for a node whose palette card cannot be found by label. */
const KIND_DEFAULTS: Record<
  NodeKind,
  { icon: LucideIcon; tint: string; category: string }
> = {
  user: { icon: Users, tint: "bg-sky", category: "Networking" },
  client: { icon: Users, tint: "bg-sky", category: "Networking" },
  dns: { icon: Globe, tint: "bg-sky", category: "Networking" },
  cdn: { icon: Cloud, tint: "bg-sky", category: "Networking" },
  lb: { icon: Network, tint: "bg-sky", category: "Networking" },
  gateway: { icon: DoorOpen, tint: "bg-sky", category: "Networking" },
  "reverse-proxy": { icon: ArrowLeftRight, tint: "bg-sky", category: "Networking" },
  firewall: { icon: ShieldHalf, tint: "bg-sky", category: "Networking" },
  waf: { icon: ShieldCheck, tint: "bg-sky", category: "Networking" },
  "nat-gateway": { icon: Repeat, tint: "bg-sky", category: "Networking" },
  vpn: { icon: Lock, tint: "bg-sky", category: "Networking" },
  "internet-gateway": { icon: Radio, tint: "bg-sky", category: "Networking" },
  server: { icon: Server, tint: "bg-leaf", category: "Compute" },
  vm: { icon: Cpu, tint: "bg-leaf", category: "Compute" },
  "k8s-pod": { icon: Package, tint: "bg-leaf", category: "Compute" },
  "k8s-node": { icon: Layers, tint: "bg-leaf", category: "Compute" },
  serverless: { icon: CloudLightning, tint: "bg-leaf", category: "Compute" },
  worker: { icon: Cog, tint: "bg-leaf", category: "Compute" },
  db: { icon: Database, tint: "bg-amber", category: "Databases" },
  postgres: { icon: Database, tint: "bg-amber", category: "Databases" },
  mysql: { icon: Database, tint: "bg-amber", category: "Databases" },
  mongodb: { icon: Database, tint: "bg-amber", category: "Databases" },
  cassandra: { icon: Database, tint: "bg-amber", category: "Databases" },
  dynamodb: { icon: Database, tint: "bg-amber", category: "Databases" },
  elasticsearch: { icon: Search, tint: "bg-amber", category: "Databases" },
  "read-replica": { icon: Copy, tint: "bg-amber", category: "Databases" },
  "primary-db": { icon: Database, tint: "bg-amber", category: "Databases" },
  cache: { icon: Zap, tint: "bg-amber", category: "Storage" },
  queue: { icon: ListOrdered, tint: "bg-lilac", category: "Messaging" },
  "object-storage": { icon: Package, tint: "bg-amber", category: "Storage" },
  "block-storage": { icon: HardDrive, tint: "bg-amber", category: "Storage" },
  "file-storage": { icon: Folder, tint: "bg-amber", category: "Storage" },
  "distributed-storage": { icon: Share2, tint: "bg-amber", category: "Storage" },
  "cdn-storage": { icon: Cloud, tint: "bg-amber", category: "Storage" },
  service: { icon: Boxes, tint: "bg-leaf", category: "Compute" },
  "auth-service": { icon: KeyRound, tint: "bg-sky", category: "Security" },
  redis: { icon: DatabaseZap, tint: "bg-amber", category: "Databases" },
  kafka: { icon: MessagesSquare, tint: "bg-lilac", category: "Messaging" },
  rabbitmq: { icon: Rabbit, tint: "bg-lilac", category: "Messaging" },
  "redis-streams": { icon: Waves, tint: "bg-lilac", category: "Messaging" },
  sqs: { icon: Inbox, tint: "bg-lilac", category: "Messaging" },
  pubsub: { icon: Rss, tint: "bg-lilac", category: "Messaging" },
  dlq: { icon: Archive, tint: "bg-lilac", category: "Messaging" },
  k8s: { icon: Boxes, tint: "bg-leaf", category: "Platform" },
  docker: { icon: Container, tint: "bg-leaf", category: "Platform" },
  monitoring: { icon: Activity, tint: "bg-surface", category: "Monitoring" },
  prometheus: { icon: Gauge, tint: "bg-surface", category: "Monitoring" },
  grafana: { icon: TrendingUp, tint: "bg-surface", category: "Monitoring" },
  "otel-collector": { icon: Radar, tint: "bg-surface", category: "Monitoring" },
  "alert-manager": { icon: BellRing, tint: "bg-surface", category: "Monitoring" },
  logging: { icon: FileText, tint: "bg-surface", category: "Monitoring" },
  tracing: { icon: GitBranch, tint: "bg-surface", category: "Monitoring" },
  security: { icon: Shield, tint: "bg-sky", category: "Security" },
  "authz-service": { icon: UserCheck, tint: "bg-sky", category: "Security" },
  "oauth-provider": { icon: Fingerprint, tint: "bg-sky", category: "Security" },
  "jwt-service": { icon: BadgeCheck, tint: "bg-sky", category: "Security" },
  iam: { icon: Users, tint: "bg-sky", category: "Security" },
  "secrets-manager": { icon: LockKeyhole, tint: "bg-sky", category: "Security" },
  "encryption-service": { icon: FileLock, tint: "bg-sky", category: "Security" },
  "cloud-region": { icon: Cloud, tint: "bg-sky", category: "Cloud" },
};

export function findPaletteItem(id: string): PaletteItem | undefined {
  for (const group of PALETTE_GROUPS) {
    const found = group.items.find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

export interface NodeLook {
  icon: LucideIcon;
  tint: string;
  category: string;
}

/** Icon, tint and category for a node, by its current label then its kind. */
export function lookUpNode(label: string, kind: NodeKind): NodeLook {
  for (const group of PALETTE_GROUPS) {
    const found = group.items.find(
      (item) => item.label === label && item.kind === kind,
    );
    if (found) {
      return { icon: found.icon, tint: group.tint, category: group.category };
    }
  }
  return KIND_DEFAULTS[kind];
}

interface LabPaletteProps {
  onAddNode: (item: PaletteItem) => void;
}

export default function LabPalette({ onAddNode }: LabPaletteProps) {
  // On small screens the palette is a horizontal strip that can be
  // folded away; on large screens it is always open as a side column.
  // It starts folded: with 62 items the open strip is taller than
  // the phone viewport and would push the canvas below the fold.
  // (On large screens `lg:block` shows the list regardless.)
  const [collapsed, setCollapsed] = useState(true);

  return (
    <aside className="border-b-2 border-line bg-surface lg:w-[240px] lg:shrink-0 lg:border-b-0 lg:border-r-2 lg:max-h-dvh lg:overflow-y-auto">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="font-display text-sm font-bold">Components</h2>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setCollapsed((value) => !value)}
          aria-expanded={!collapsed}
          className="text-xs lg:hidden"
        >
          {collapsed ? (
            <>
              Show <ChevronDown className="h-4 w-4" aria-hidden />
            </>
          ) : (
            <>
              Hide <ChevronUp className="h-4 w-4" aria-hidden />
            </>
          )}
        </Button>
      </div>

      <div className={collapsed ? "hidden lg:block" : "block"}>
        <p className="px-4 pb-2 text-xs text-muted">
          Drag a card onto the canvas, or tap + to add it.
        </p>
        <div className="flex gap-3 overflow-x-auto px-4 pb-4 lg:flex-col lg:overflow-visible lg:pb-6">
          {PALETTE_GROUPS.map((group) => (
            <section
              key={group.category}
              className="w-[220px] shrink-0 lg:w-auto"
            >
              <h3 className="font-display text-xs font-bold text-muted">
                {group.category}
              </h3>
              <ul className="mt-2 space-y-2">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.id}>
                      <div
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData(
                            "application/reactflow",
                            item.id,
                          );
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        className={`flex cursor-grab items-center gap-2.5 rounded-md border-2 border-ink ${group.tint} px-3 py-2 active:cursor-grabbing`}
                      >
                        <Icon className="h-5 w-5 shrink-0" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">
                            {item.label}
                          </span>
                          <span className="block truncate text-xs text-ink">
                            {item.description}
                          </span>
                        </span>
                        <Button
                          size="icon"
                          variant="secondary"
                          onClick={() => onAddNode(item)}
                          aria-label={`Add ${item.label} to the canvas`}
                          title={`Add ${item.label}`}
                          className="h-6 w-6 shrink-0 bg-surface p-0.5 hover:bg-leaf"
                        >
                          <Plus className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </aside>
  );
}
