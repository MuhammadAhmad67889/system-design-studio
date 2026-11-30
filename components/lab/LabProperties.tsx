"use client";

/*
 * Design Lab properties panel: edit whatever is selected on the canvas.
 * A node shows its label, description, structured capacity (a number
 * plus its unit), latency, availability, replicas, region,
 * connections, failure behaviour, rate limit, auth/public/backup
 * flags, and custom key/value properties; an edge shows its label.
 * Nothing is shown here that the canvas does not show.
 */

import { useState } from "react";
import { ArrowRight, Plus, Trash, X } from "lucide-react";
import type {
  CapacityUnit,
  EdgeKind,
  FailureBehaviour,
  LabNodeData,
  NodeStatus,
} from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { MAX_LABEL_LENGTH } from "@/lib/lab-caps";
import { lookUpNode } from "./LabPalette";
import type { LabFlowEdge, LabFlowNode } from "./LabCanvas";

const STATUSES: NodeStatus[] = [
  "healthy",
  "busy",
  "degraded",
  "failed",
  "idle",
];

const STATUS_LABELS: Record<NodeStatus, string> = {
  healthy: "Healthy",
  busy: "Busy",
  degraded: "Degraded",
  failed: "Failed",
  idle: "Idle",
};

const EDGE_KINDS: EdgeKind[] = ["request", "response", "async", "replication"];

const EDGE_KIND_LABELS: Record<EdgeKind, string> = {
  request: "Request",
  response: "Response",
  async: "Async",
  replication: "Replication",
};

const CAPACITY_UNITS: CapacityUnit[] = [
  "req/s",
  "GB",
  "vCPU",
  "messages",
  "connections",
  "items",
];

const FAILURE_BEHAVIOURS: FailureBehaviour[] = [
  "fail-fast",
  "retry",
  "fallback",
  "degrade",
];

const FAILURE_BEHAVIOUR_LABELS: Record<FailureBehaviour, string> = {
  "fail-fast": "Fail fast",
  retry: "Retry",
  fallback: "Fall back to a safe answer",
  degrade: "Degrade gracefully",
};

interface LabPropertiesProps {
  selectedNode: LabFlowNode | null;
  selectedEdge: LabFlowEdge | null;
  /** Labels for the edge's endpoints, looked up by the caller. */
  edgeEndpointLabels?: { source: string; target: string } | null;
  onUpdateNode: (id: string, patch: Partial<LabNodeData>) => void;
  onDeleteNode: (id: string) => void;
  onUpdateEdge: (id: string, patch: { label?: string; kind?: EdgeKind }) => void;
  onDeleteEdge: (id: string) => void;
}

function numberField(
  value: number | undefined,
  onChange: (next: number | undefined) => void,
  min: number,
  max: number,
  step: number,
  placeholder: string,
  ariaLabel: string,
) {
  return (
    <Input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value === undefined ? "" : String(value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => {
        const raw = event.target.value;
        if (raw === "") {
          onChange(undefined);
          return;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;
        onChange(Math.min(max, Math.max(min, parsed)));
      }}
      className="mt-1 bg-bg px-2.5 py-1.5"
    />
  );
}

export default function LabProperties({
  selectedNode,
  selectedEdge,
  edgeEndpointLabels,
  onUpdateNode,
  onDeleteNode,
  onUpdateEdge,
  onDeleteEdge,
}: LabPropertiesProps) {
  // Draft key/value for the custom-property adder, kept local: it is
  // only written to the node when the user taps Add.
  const [newPropKey, setNewPropKey] = useState("");
  const [newPropValue, setNewPropValue] = useState("");

  if (selectedNode) {
    const look = lookUpNode(selectedNode.data.label, selectedNode.data.kind);
    const Icon = look.icon;
    const data = selectedNode.data;
    const capacity = data.capacity;
    const custom = data.customProperties ?? {};
    const customEntries = Object.entries(custom);

    const setCapacity = (value: number | undefined, unit: CapacityUnit) => {
      if (value === undefined) {
        onUpdateNode(selectedNode.id, { capacity: undefined });
        return;
      }
      onUpdateNode(selectedNode.id, { capacity: { value, unit } });
    };
    const addCustomProperty = () => {
      const key = newPropKey.trim();
      if (!key) return;
      onUpdateNode(selectedNode.id, {
        customProperties: { ...custom, [key]: newPropValue },
      });
      setNewPropKey("");
      setNewPropValue("");
    };
    const removeCustomProperty = (key: string) => {
      const next = { ...custom };
      delete next[key];
      onUpdateNode(selectedNode.id, {
        customProperties: Object.keys(next).length > 0 ? next : undefined,
      });
    };

    return (
      <aside className="border-t-2 border-line bg-surface p-4 lg:w-[280px] lg:shrink-0 lg:border-l-2 lg:border-t-0">
        <h2 className="font-display text-sm font-bold">Node properties</h2>

        <div className="mt-3 flex items-center gap-2">
          <span className={`rounded-md border-2 border-ink p-1.5 ${look.tint}`}>
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-bold">{selectedNode.data.label}</p>
            <p className="text-xs text-muted">
              {look.category} · {selectedNode.data.kind}
            </p>
          </div>
        </div>

        <label className="mt-4 block">
          <span className="font-display text-xs font-bold">Label</span>
          <Input
            type="text"
            maxLength={MAX_LABEL_LENGTH}
            value={selectedNode.data.label}
            onChange={(event) =>
              onUpdateNode(selectedNode.id, { label: event.target.value })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          />
        </label>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Description</span>
          <Textarea
            rows={3}
            value={selectedNode.data.description ?? ""}
            onChange={(event) =>
              onUpdateNode(selectedNode.id, { description: event.target.value })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          />
        </label>

        <div className="mt-3">
          <span className="font-display text-xs font-bold">Capacity</span>
          <div className="mt-1 flex gap-2">
            {numberField(
              capacity?.value,
              (next) => setCapacity(next, capacity?.unit ?? "req/s"),
              0,
              100000000,
              1,
              "e.g. 500",
              "Capacity value",
            )}
            <Select
              value={capacity?.unit ?? "req/s"}
              aria-label="Capacity unit"
              onChange={(event) =>
                setCapacity(
                  capacity?.value ?? 100,
                  event.target.value as CapacityUnit,
                )
              }
              className="w-32 shrink-0 bg-bg px-2.5 py-1.5"
            >
              {CAPACITY_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </Select>
          </div>
          <p className="mt-1 text-xs text-muted">
            A number, so validation and the simulator can compute from it.
          </p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="font-display text-xs font-bold">Latency (ms)</span>
            {numberField(
              data.latencyMs,
              (next) => onUpdateNode(selectedNode.id, { latencyMs: next }),
              0,
              60000,
              1,
              "e.g. 20",
              "Latency in milliseconds",
            )}
          </label>
          <label className="block">
            <span className="font-display text-xs font-bold">Availability (%)</span>
            {numberField(
              data.availabilityPct,
              (next) => onUpdateNode(selectedNode.id, { availabilityPct: next }),
              0,
              100,
              0.1,
              "e.g. 99.9",
              "Availability percent",
            )}
          </label>
          <label className="block">
            <span className="font-display text-xs font-bold">Replicas</span>
            {numberField(
              data.replicas,
              (next) => onUpdateNode(selectedNode.id, { replicas: next }),
              1,
              1000,
              1,
              "e.g. 2",
              "Replica count",
            )}
          </label>
          <label className="block">
            <span className="font-display text-xs font-bold">Connections</span>
            {numberField(
              data.maxConnections,
              (next) => onUpdateNode(selectedNode.id, { maxConnections: next }),
              0,
              100000000,
              1,
              "e.g. 1000",
              "Maximum connections",
            )}
          </label>
        </div>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Region</span>
          <Input
            type="text"
            maxLength={64}
            value={data.region ?? ""}
            placeholder="e.g. eu-west-1"
            onChange={(event) =>
              onUpdateNode(selectedNode.id, {
                region: event.target.value || undefined,
              })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          />
        </label>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Rate limit (req/s)</span>
          {numberField(
            data.rateLimitRps,
            (next) => onUpdateNode(selectedNode.id, { rateLimitRps: next }),
            0,
            100000000,
            1,
            "Leave empty for no limit",
            "Rate limit in requests per second",
          )}
        </label>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Failure behaviour</span>
          <Select
            value={data.failureBehaviour ?? ""}
            onChange={(event) =>
              onUpdateNode(selectedNode.id, {
                failureBehaviour:
                  event.target.value === ""
                    ? undefined
                    : (event.target.value as FailureBehaviour),
              })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          >
            <option value="">Not set</option>
            {FAILURE_BEHAVIOURS.map((option) => (
              <option key={option} value={option}>
                {FAILURE_BEHAVIOUR_LABELS[option]}
              </option>
            ))}
          </Select>
        </label>

        <fieldset className="mt-3">
          <legend className="font-display text-xs font-bold">Access and safety</legend>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={data.requiresAuth === true}
              onChange={(event) =>
                onUpdateNode(selectedNode.id, {
                  requiresAuth: event.target.checked,
                })
              }
            />
            Requires authentication
          </label>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={data.isPublic === true}
              onChange={(event) =>
                onUpdateNode(selectedNode.id, {
                  isPublic: event.target.checked,
                })
              }
            />
            Reachable from the internet
          </label>
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={data.backupEnabled === true}
              onChange={(event) =>
                onUpdateNode(selectedNode.id, {
                  backupEnabled: event.target.checked,
                })
              }
            />
            Backups enabled
          </label>
        </fieldset>

        <div className="mt-3">
          <span className="font-display text-xs font-bold">Custom properties</span>
          {customEntries.length > 0 && (
            <ul className="mt-1 space-y-1">
              {customEntries.map(([key, value]) => (
                <li key={key} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-bold">{key}</span>: {value}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => removeCustomProperty(key)}
                    aria-label={`Remove custom property ${key}`}
                    className="h-6 w-6 shrink-0"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 flex gap-2">
            <Input
              type="text"
              value={newPropKey}
              placeholder="Key"
              aria-label="Custom property key"
              onChange={(event) => setNewPropKey(event.target.value)}
              className="min-w-0 bg-bg px-2 py-1.5 text-sm"
            />
            <Input
              type="text"
              value={newPropValue}
              placeholder="Value"
              aria-label="Custom property value"
              onChange={(event) => setNewPropValue(event.target.value)}
              className="min-w-0 bg-bg px-2 py-1.5 text-sm"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={addCustomProperty}
              disabled={newPropKey.trim() === ""}
              aria-label="Add custom property"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </div>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Status</span>
          <Select
            value={selectedNode.data.status ?? "healthy"}
            onChange={(event) =>
              onUpdateNode(selectedNode.id, {
                status: event.target.value as NodeStatus,
              })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </label>

        <Button
          size="sm"
          onClick={() => onDeleteNode(selectedNode.id)}
          className="mt-5 border-danger bg-transparent text-danger"
        >
          <Trash className="h-4 w-4" aria-hidden />
          Delete node
        </Button>
      </aside>
    );
  }

  if (selectedEdge) {
    const label =
      typeof selectedEdge.label === "string" ? selectedEdge.label : "";
    const kind: EdgeKind = selectedEdge.data?.kind ?? "request";
    const sourceLabel = edgeEndpointLabels?.source ?? selectedEdge.source;
    const targetLabel = edgeEndpointLabels?.target ?? selectedEdge.target;
    return (
      <aside className="border-t-2 border-line bg-surface p-4 lg:w-[280px] lg:shrink-0 lg:border-l-2 lg:border-t-0">
        <h2 className="font-display text-sm font-bold">Edge properties</h2>
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm">
          <span className="font-bold">{sourceLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
          <span className="font-bold">{targetLabel}</span>
        </p>
        <p className="mt-1 text-xs text-muted">
          Connects two nodes. Edit the label to say what flows across it.
        </p>

        <label className="mt-4 block">
          <span className="font-display text-xs font-bold">Label</span>
          <Input
            type="text"
            maxLength={MAX_LABEL_LENGTH}
            value={label}
            onChange={(event) =>
              onUpdateEdge(selectedEdge.id, { label: event.target.value })
            }
            placeholder="e.g. HTTP requests"
            className="mt-1 bg-bg px-2.5 py-1.5"
          />
        </label>

        <label className="mt-3 block">
          <span className="font-display text-xs font-bold">Kind</span>
          <Select
            value={kind}
            onChange={(event) =>
              onUpdateEdge(selectedEdge.id, {
                kind: event.target.value as EdgeKind,
              })
            }
            className="mt-1 bg-bg px-2.5 py-1.5"
          >
            {EDGE_KINDS.map((option) => (
              <option key={option} value={option}>
                {EDGE_KIND_LABELS[option]}
              </option>
            ))}
          </Select>
        </label>
        <p className="mt-1 text-xs text-muted">
          Async edges draw dashed on the canvas.
        </p>

        <Button
          size="sm"
          onClick={() => onDeleteEdge(selectedEdge.id)}
          className="mt-5 border-danger bg-transparent text-danger"
        >
          <Trash className="h-4 w-4" aria-hidden />
          Delete edge
        </Button>
      </aside>
    );
  }

  return (
    <aside className="border-t-2 border-line bg-surface p-4 lg:w-[280px] lg:shrink-0 lg:border-l-2 lg:border-t-0">
      <h2 className="font-display text-sm font-bold">Properties</h2>
      <p className="mt-2 text-sm text-muted">
        Select a node or an edge on the canvas to see and edit its details here.
        Drag components from the palette to add them.
      </p>
    </aside>
  );
}
