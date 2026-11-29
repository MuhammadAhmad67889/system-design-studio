"use client";

/*
 * Design Lab: drag components onto a canvas, connect them, edit their
 * details, save the design to the browser, and run a small traffic
 * simulation over it.
 *
 * The flow itself (nodes and edges, undo/redo history, scenarios and
 * the event log) lives in the shared `useLabFlow` hook; this page
 * keeps only what is its own: the project name, save/load panels,
 * file import/export, and the toolbar and simulation bar around the
 * canvas.
 *
 * SVG export is a custom serializer (`lib/lab-export.ts`), not the
 * React Flow SVG layer: React Flow draws nodes as HTML divs and only
 * edges as SVG, so serializing that layer would export the arrows
 * without the boxes — an incomplete file.
 */

import { useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReactFlowProvider } from "@xyflow/react";
import { toPng } from "html-to-image";
import {
  Download,
  FileCode,
  FilePlus,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  Pause,
  Play,
  Redo,
  Save,
  Trash,
  Undo,
  Upload,
} from "lucide-react";
import type { DesignProject } from "@/lib/types";
import {
  DEFAULT_EDGE_OPTIONS,
  RATE_DURATIONS,
  flowToProject,
  parseSavedProjects,
  projectToFlow,
  type LabFlowEdge,
  type LabFlowNode,
} from "@/lib/lab-flow";
import {
  flowToSvgInput,
  parseProjectFile,
  projectFilename,
  serializeLabSvg,
  serializeProjectJson,
} from "@/lib/lab-export";
import { KIND_ICON } from "@/lib/iso-node-svg";
import type { NodeKind } from "@/lib/types";
import LabCanvas from "@/components/lab/LabCanvas";
import { useLabFlow } from "@/components/lab/useLabFlow";
import { Button } from "@/components/ui/Button";
import LabPalette, { type PaletteItem } from "@/components/lab/LabPalette";
import LabProperties from "@/components/lab/LabProperties";

const STORAGE_KEY = "sds-lab-projects";

/** A small starter design so the canvas is never an empty grid. */
function starterNodes(): LabFlowNode[] {
  const base = (
    id: string,
    label: string,
    kind: LabFlowNode["data"]["kind"],
    x: number,
    y: number,
    description: string,
    capacity: string,
  ): LabFlowNode => ({
    id,
    type: "lab",
    position: { x, y },
    data: { label, kind, description, capacity, status: "healthy" },
  });
  return [
    base(
      "node-users",
      "Users",
      "client",
      40,
      160,
      "People using the product from their browsers.",
      "10k concurrent",
    ),
    base(
      "node-lb",
      "Load Balancer",
      "lb",
      280,
      160,
      "Spreads incoming requests across healthy servers.",
      "50k req / sec",
    ),
    base(
      "node-app",
      "App Server",
      "server",
      520,
      160,
      "Runs the application logic and talks to storage.",
      "4 vCPU · 8 GB RAM",
    ),
    base(
      "node-db",
      "SQL Database",
      "db",
      780,
      70,
      "Relational store for structured data that must stay consistent.",
      "500 GB · primary + replica",
    ),
    base(
      "node-cache",
      "Cache / Redis",
      "cache",
      780,
      250,
      "In-memory store for hot data and session state.",
      "8 GB · TTL 1 h",
    ),
  ];
}

function starterEdges(): LabFlowEdge[] {
  const edge = (
    id: string,
    source: string,
    target: string,
    label: string,
  ): LabFlowEdge => ({
    id,
    source,
    target,
    label,
    data: { kind: "request" },
    ...DEFAULT_EDGE_OPTIONS,
  });
  return [
    edge("edge-users-lb", "node-users", "node-lb", "HTTPS requests"),
    edge("edge-lb-app", "node-lb", "node-app", "forwards"),
    edge("edge-app-db", "node-app", "node-db", "reads / writes"),
    edge("edge-app-cache", "node-app", "node-cache", "cache reads"),
  ];
}

function readSavedProjects(): DesignProject[] {
  if (typeof window === "undefined") return [];
  return parseSavedProjects(window.localStorage.getItem(STORAGE_KEY));
}

function DesignLabInner() {
  const flow = useLabFlow({
    initialNodes: starterNodes(),
    initialEdges: starterEdges(),
  });
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onReconnect,
    tidyUp,
    view,
    toggleView,
    blockedEdgeIds,
    addNode,
    updateNode,
    deleteNode,
    updateEdge,
    deleteEdge,
    loadFlow,
    undo,
    redo,
    canUndo,
    canRedo,
    pushHistory,
    selectedNode,
    selectedEdge,
    handleSelectionChange,
    handleNodeDragStart,
    handleNodeDragStop,
    refit,
    playing,
    togglePlaying,
    trafficRate,
    setTrafficRate,
    scenario,
    handleScenario,
    eventLog,
  } = flow;

  const [projectId, setProjectId] = useState<string>("starter");
  const [projectName, setProjectName] = useState("Untitled design");
  // Lazy initializer instead of an effect: localStorage is read once,
  // on the client, when this component first renders.
  const [savedProjects, setSavedProjects] = useState<DesignProject[]>(() =>
    typeof window === "undefined" ? [] : readSavedProjects(),
  );
  const [showLoadPanel, setShowLoadPanel] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [importError, setImportError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function handleNew() {
    pushHistory();
    loadFlow([], []);
    setProjectId(`project-${Date.now()}`);
    setProjectName("Untitled design");
    setSaveMessage("");
  }

  function handleClear() {
    pushHistory();
    loadFlow([], []);
  }

  function handleSave() {
    const name = projectName.trim() || "Untitled design";
    const project = flowToProject({
      id: projectId,
      name,
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
    });
    const saved = readSavedProjects();
    const index = saved.findIndex((item) => item.id === project.id);
    if (index >= 0) {
      saved[index] = project;
    } else {
      saved.push(project);
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    setSavedProjects(saved);
    setProjectName(name);
    setSaveMessage(`Saved “${name}” to this browser.`);
  }

  function handleLoad(project: DesignProject) {
    pushHistory();
    const loaded = projectToFlow(project);
    loadFlow(loaded.nodes, loaded.edges);
    setProjectId(project.id);
    setProjectName(project.name);
    setShowLoadPanel(false);
    setSaveMessage(`Loaded “${project.name}”.`);
  }

  function handleDeleteSaved(id: string) {
    const saved = readSavedProjects().filter((project) => project.id !== id);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    setSavedProjects(saved);
  }

  /** Download a file the browser just built, from a blob or a data URL. */
  function downloadFile(filename: string, contents: Blob | string) {
    const url =
      typeof contents === "string" ? contents : URL.createObjectURL(contents);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    if (typeof contents !== "string") {
      // Let the download start before releasing the object URL.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function handleExportJson() {
    const name = projectName.trim() || "Untitled design";
    const project = flowToProject({
      id: projectId,
      name,
      updatedAt: new Date().toISOString(),
      nodes,
      edges,
    });
    downloadFile(
      projectFilename(name, "json"),
      new Blob([serializeProjectJson(project)], { type: "application/json" }),
    );
    setSaveMessage(`Exported “${name}” as JSON.`);
  }

  function handleImportFile(file: File) {
    void file.text().then((text) => {
      const result = parseProjectFile(text);
      if ("error" in result) {
        setImportError(result.error);
        return;
      }
      setImportError("");
      pushHistory();
      const loaded = projectToFlow(result.project);
      loadFlow(loaded.nodes, loaded.edges);
      setProjectId(result.project.id);
      setProjectName(result.project.name);
      setSaveMessage(`Imported “${result.project.name}”.`);
    });
  }

  /** Rasterize the canvas viewport; the nodes are HTML, so a rasterizer is required. */
  function handleExportPng() {
    const viewport = document.querySelector(".react-flow__viewport");
    if (!(viewport instanceof HTMLElement)) {
      setSaveMessage("PNG export failed: the canvas was not ready.");
      return;
    }
    const name = projectName.trim() || "Untitled design";
    void toPng(viewport, {
      cacheBust: true,
      backgroundColor: getComputedStyle(document.body).backgroundColor,
    })
      .then((dataUrl) => {
        downloadFile(projectFilename(name, "png"), dataUrl);
        setSaveMessage(`Exported “${name}” as PNG.`);
      })
      .catch(() => {
        setSaveMessage("PNG export failed: the canvas could not be captured.");
      });
  }

  /** Vector export from the custom serializer, with the kind icons inlined. */
  function handleExportSvg() {
    const name = projectName.trim() || "Untitled design";
    const kinds = new Set(nodes.map((node) => node.data.kind));
    const iconInner: Partial<Record<NodeKind, string>> = {};
    for (const kind of kinds) {
      const Icon = KIND_ICON[kind];
      const markup = renderToStaticMarkup(
        // The serializer wraps the inner markup in its own <g>, so
        // only the paths inside the icon's <svg> are kept.
        <Icon size={16} color="#0a0d13" />,
      );
      iconInner[kind] = markup
        .replace(/^<svg[^>]*>/, "")
        .replace(/<\/svg>$/, "");
    }
    const svg = serializeLabSvg({ ...flowToSvgInput({ nodes, edges }), view, iconInner });
    downloadFile(
      projectFilename(name, "svg"),
      new Blob([svg], { type: "image/svg+xml" }),
    );
    setSaveMessage(`Exported “${name}” as SVG.`);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-ink">
      {/* Top toolbar */}
      <header className="border-b-2 border-line bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
            <span className="sr-only">Project name</span>
            <input
              type="text"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              aria-label="Project name"
              className="w-full min-w-0 rounded-md border-2 border-line-strong bg-bg px-2.5 py-1.5 font-display text-sm font-bold sm:w-56"
            />
          </label>
          <Button variant="secondary" size="sm" onClick={handleSave}>
            <Save className="h-4 w-4" aria-hidden /> Save
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowLoadPanel((value) => !value)}
            aria-expanded={showLoadPanel}
          >
            <FolderOpen className="h-4 w-4" aria-hidden /> Load
          </Button>
          <Button variant="secondary" size="sm" onClick={handleNew}>
            <FilePlus className="h-4 w-4" aria-hidden /> New
          </Button>
          <Button variant="secondary" size="sm" onClick={handleClear}>
            <Trash className="h-4 w-4" aria-hidden /> Clear
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={undo}
            disabled={!canUndo}
          >
            <Undo className="h-4 w-4" aria-hidden /> Undo
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={redo}
            disabled={!canRedo}
          >
            <Redo className="h-4 w-4" aria-hidden /> Redo
          </Button>
          <Button variant="secondary" size="sm" onClick={refit}>
            <Maximize2 className="h-4 w-4" aria-hidden /> Fit view
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportJson}>
            <Download className="h-4 w-4" aria-hidden /> Export JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden /> Import JSON
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportPng}>
            <ImageIcon className="h-4 w-4" aria-hidden /> Export PNG
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportSvg}>
            <FileCode className="h-4 w-4" aria-hidden /> Export SVG
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Import a design JSON file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) handleImportFile(file);
              // Reset so importing the same file twice still fires.
              event.target.value = "";
            }}
          />
        </div>
        {importError && (
          <p className="mt-2 text-sm text-danger" role="alert">
            {importError}
          </p>
        )}
        {saveMessage && (
          <p className="mt-2 text-sm text-muted" role="status">
            {saveMessage}
          </p>
        )}
        {showLoadPanel && (
          <div className="mt-3 rounded-lg border-2 border-line bg-bg p-3">
            <h2 className="font-display text-sm font-bold">Saved projects</h2>
            {savedProjects.length === 0 ? (
              <p className="mt-1 text-sm text-muted">
                Nothing saved yet. Save this design and it will appear here.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {savedProjects.map((project) => (
                  <li
                    key={project.id}
                    className="flex flex-wrap items-center gap-2 text-sm"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleLoad(project)}
                      className="px-1 underline"
                    >
                      {project.name}
                    </Button>
                    <span className="text-muted">
                      {project.nodes.length} nodes ·{" "}
                      {new Date(project.updatedAt).toLocaleString()}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDeleteSaved(project.id)}
                      aria-label={`Delete saved project ${project.name}`}
                      className="h-7 px-2 text-xs"
                    >
                      <Trash className="h-3.5 w-3.5" aria-hidden /> Delete
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </header>

      {/* Palette, canvas, properties */}
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <LabPalette onAddNode={(item: PaletteItem) => addNode(item)} />

        <div
          className={`lab-flow relative h-[480px] min-h-[420px] flex-1 lg:h-auto ${
            playing ? "" : "sim-paused"
          }`}
        >
          {/* Traffic rate drives how fast the edge dashes travel. */}
          <style>{`.lab-flow .sim-flow-line { animation-duration: ${RATE_DURATIONS[trafficRate]}s; }`}</style>
          <LabCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onReconnect={onReconnect}
            onAddNode={(item, position) => addNode(item, position)}
            onSelectionChange={handleSelectionChange}
            onNodeDragStart={handleNodeDragStart}
            onNodeDragStop={handleNodeDragStop}
            fitViewRef={flow.fitViewRef}
            view={view}
            onToggleView={toggleView}
            onTidyUp={tidyUp}
            blockedEdgeIds={blockedEdgeIds}
          />
        </div>

        <LabProperties
          selectedNode={selectedNode}
          selectedEdge={selectedEdge}
          edgeEndpointLabels={
            selectedEdge
              ? {
                  source:
                    nodes.find((node) => node.id === selectedEdge.source)
                      ?.data.label ?? selectedEdge.source,
                  target:
                    nodes.find((node) => node.id === selectedEdge.target)
                      ?.data.label ?? selectedEdge.target,
                }
              : null
          }
          onUpdateNode={updateNode}
          onDeleteNode={deleteNode}
          onUpdateEdge={updateEdge}
          onDeleteEdge={deleteEdge}
        />
      </div>

      {/* Bottom simulation bar */}
      <footer className="border-t-2 border-line bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={togglePlaying}>
            {playing ? (
              <>
                <Pause className="h-4 w-4" aria-hidden /> Pause traffic
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden /> Play traffic
              </>
            )}
          </Button>

          <label className="inline-flex items-center gap-2 text-sm">
            <span className="font-display text-xs font-bold">Traffic rate</span>
            <select
              value={trafficRate}
              onChange={(event) =>
                setTrafficRate(
                  event.target.value as typeof trafficRate,
                )
              }
              className="rounded-md border-2 border-line-strong bg-bg px-2 py-1.5 text-sm"
            >
              <option value="Low">Low</option>
              <option value="Normal">Normal</option>
              <option value="High">High</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-2 text-sm">
            <span className="font-display text-xs font-bold">Scenario</span>
            <select
              value={scenario}
              onChange={(event) =>
                handleScenario(
                  event.target.value as typeof scenario,
                )
              }
              className="rounded-md border-2 border-line-strong bg-bg px-2 py-1.5 text-sm"
            >
              <option value="normal">Normal</option>
              <option value="spike">Traffic spike</option>
              <option value="failure">Node failure</option>
            </select>
          </label>
        </div>

        <div className="mt-3">
          <h2 className="font-display text-xs font-bold text-muted">
            Event log
          </h2>
          {eventLog.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              Press Play traffic or pick a scenario. Events will appear here.
            </p>
          ) : (
            <ul
              className="mt-1 max-h-32 space-y-1 overflow-y-auto text-sm"
              aria-live="polite"
            >
              {eventLog.map((entry) => (
                <li key={entry.id} className="flex gap-2">
                  <span className="shrink-0 font-mono text-xs text-muted">
                    {entry.time}
                  </span>
                  <span>{entry.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </footer>
    </div>
  );
}

export default function DesignLabPage() {
  return (
    <ReactFlowProvider>
      <DesignLabInner />
    </ReactFlowProvider>
  );
}
