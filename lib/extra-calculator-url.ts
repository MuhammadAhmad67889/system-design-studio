/*
 * Shareable URLs for the extra calculator tools: the active tool and
 * its field values travel in the query string, so a link reproduces
 * the exact numbers on screen. Field keys are namespaced by tool
 * (toolId.fieldKey) so two tools can share a field name, like
 * readRps, without colliding. Pure, so Vitest can test it directly.
 */

import { extraTools, getExtraTool } from '@/lib/extra-calculators';

/** The tool a query string asks for, or 'capacity' when it asks for none it can have. */
export function parseExtraTool(search: URLSearchParams): string {
  const raw = search.get('tool');
  if (raw === null) return 'capacity';
  if (raw === 'capacity') return 'capacity';
  return getExtraTool(raw) !== undefined ? raw : 'capacity';
}

/** Read a tool's field values from a query string. Only finite numbers are kept. */
export function parseExtraToolParams(
  search: URLSearchParams,
  toolId: string,
): Record<string, string> {
  const tool = getExtraTool(toolId);
  const values: Record<string, string> = {};
  if (!tool) return values;
  for (const field of tool.fields) {
    const raw = search.get(`${toolId}.${field.key}`);
    if (raw === null || raw.trim() === '') continue;
    if (!Number.isFinite(Number(raw))) continue;
    values[field.key] = raw;
  }
  return values;
}

/** Encode a tool and its field values into a query string, in field order. */
export function buildExtraToolSearch(
  toolId: string,
  values: Record<string, string>,
): string {
  const search = new URLSearchParams();
  search.set('tool', toolId);
  const tool = getExtraTool(toolId);
  if (!tool) return search.toString();
  for (const field of tool.fields) {
    search.set(`${toolId}.${field.key}`, values[field.key] ?? field.defaultValue);
  }
  return search.toString();
}

/** All tools the calculator page offers, capacity first. */
export function calculatorToolTabs(): { id: string; title: string }[] {
  return [
    { id: 'capacity', title: 'Capacity' },
    ...extraTools.map((tool) => ({ id: tool.id, title: tool.title })),
  ];
}
