import { describe, expect, it } from "vitest";
import {
  MAX_CUSTOM_PROPERTIES,
  MAX_EDGES,
  MAX_FILE_SIZE_BYTES,
  MAX_LABEL_LENGTH,
  MAX_NODES,
  MAX_SAVED_PROJECTS,
  MAX_VERSIONS_PER_PROJECT,
  edgeCapMessage,
  fileSizeCapMessage,
  nodeCapMessage,
  wouldExceedEdgeCap,
  wouldExceedNodeCap,
} from "./lab-caps";

describe("resource caps", () => {
  it("states the limits", () => {
    expect(MAX_NODES).toBe(200);
    expect(MAX_EDGES).toBe(400);
    expect(MAX_LABEL_LENGTH).toBe(120);
    expect(MAX_FILE_SIZE_BYTES).toBe(1024 * 1024);
    expect(MAX_SAVED_PROJECTS).toBe(50);
    expect(MAX_VERSIONS_PER_PROJECT).toBe(20);
    expect(MAX_CUSTOM_PROPERTIES).toBe(20);
  });

  it("reports when one more node or edge would break the cap", () => {
    expect(wouldExceedNodeCap(199)).toBe(false);
    expect(wouldExceedNodeCap(200)).toBe(true);
    expect(wouldExceedEdgeCap(399)).toBe(false);
    expect(wouldExceedEdgeCap(400)).toBe(true);
  });

  it("writes plain cap messages that name the limit", () => {
    expect(nodeCapMessage(200)).toContain("200");
    expect(nodeCapMessage(200)).toContain("Remove a node");
    expect(edgeCapMessage(400)).toContain("400");
    expect(edgeCapMessage(400)).toContain("Remove an edge");
    expect(fileSizeCapMessage(2 * 1024 * 1024)).toContain("1024 KB");
  });
});
