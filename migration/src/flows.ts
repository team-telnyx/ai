import type { Knowledge } from './knowledge.js';

export const FLOWS_SCHEMA_VERSION = 1;

export interface Location {
  path: string;
  start_line?: number;
  end_line?: number;
}

/** A literal parameter value: scalars, or JSON for structured provider options. */
export type ParameterValue = string | number | boolean | null | ParameterValue[] | { [key: string]: ParameterValue };

export interface FlowInstance {
  /** Short unique id chosen by the classifier, e.g. "f1". */
  id: string;
  /** A flow type id from flows.yaml. */
  flow: string;
  /** Competitor id, e.g. "twilio". */
  competitor: string;
  /** One sentence on what this flow does in the customer's product. */
  summary: string;
  locations: Location[];
  /** Competitor constructs in use, e.g. "<Gather>", "client.messages.create". */
  constructs?: string[];
  /** Competitor parameter name to the value used, e.g. { "speechTimeout": "auto" }. */
  parameters?: Record<string, ParameterValue>;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
}

export interface UnclassifiedItem {
  competitor: string;
  description: string;
  locations: Location[];
}

export interface FlowsDoc {
  schema_version: number;
  flows: FlowInstance[];
  unclassified?: UnclassifiedItem[];
}

const CONFIDENCE = new Set(['high', 'medium', 'low']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkLocations(label: string, value: unknown, errors: string[]): void {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${label}.locations: expected at least one location`);
    return;
  }
  value.forEach((location, i) => {
    if (!isRecord(location) || typeof location.path !== 'string' || location.path.length === 0) {
      errors.push(`${label}.locations[${i}]: expected an object with a "path" string`);
      return;
    }
    for (const key of ['start_line', 'end_line'] as const) {
      const line = location[key];
      if (line !== undefined && (!Number.isInteger(line) || (line as number) < 1)) {
        errors.push(`${label}.locations[${i}].${key}: expected a positive integer`);
      }
    }
  });
}

/** Validates a flows.json document. Returns human-readable errors; empty means valid. */
export function validateFlows(doc: unknown, knowledge: Knowledge): string[] {
  const errors: string[] = [];
  if (!isRecord(doc)) return ['flows.json: expected a JSON object'];
  if (doc.schema_version !== FLOWS_SCHEMA_VERSION) {
    errors.push(`schema_version: expected ${FLOWS_SCHEMA_VERSION}, got ${JSON.stringify(doc.schema_version)}`);
  }
  if (!Array.isArray(doc.flows)) {
    errors.push('flows: expected an array');
    return errors;
  }
  const ids = new Set<string>();
  doc.flows.forEach((flow, i) => {
    const label = `flows[${i}]`;
    if (!isRecord(flow)) {
      errors.push(`${label}: expected an object`);
      return;
    }
    if (typeof flow.id !== 'string' || flow.id.length === 0) errors.push(`${label}.id: expected a string`);
    else if (ids.has(flow.id)) errors.push(`${label}.id: duplicate id "${flow.id}"`);
    else ids.add(flow.id);
    if (typeof flow.flow !== 'string' || !knowledge.flowById.has(flow.flow)) {
      const known = knowledge.flows.map((f) => f.id).join(', ');
      errors.push(`${label}.flow: "${String(flow.flow)}" is not a known flow type (known: ${known})`);
    }
    if (typeof flow.competitor !== 'string' || !knowledge.competitorById.has(flow.competitor)) {
      const known = knowledge.competitors.map((c) => c.id).join(', ');
      errors.push(`${label}.competitor: "${String(flow.competitor)}" is not a known competitor (known: ${known})`);
    }
    if (typeof flow.summary !== 'string' || flow.summary.trim().length === 0) {
      errors.push(`${label}.summary: expected a non-empty string`);
    }
    if (flow.notes !== undefined && typeof flow.notes !== 'string') {
      errors.push(`${label}.notes: expected a string`);
    }
    checkLocations(label, flow.locations, errors);
    if (flow.constructs !== undefined && (!Array.isArray(flow.constructs) || flow.constructs.some((c) => typeof c !== 'string'))) {
      errors.push(`${label}.constructs: expected an array of strings`);
    }
    if (flow.parameters !== undefined) {
      if (!isRecord(flow.parameters)) errors.push(`${label}.parameters: expected an object`);
      else {
        for (const [key, value] of Object.entries(flow.parameters)) {
          // Structured provider parameters (assistantOverrides, tags, params) keep their JSON value.
          if (value === undefined || typeof value === 'function') {
            errors.push(`${label}.parameters.${key}: expected a JSON value`);
          } else if (JSON.stringify(value).length > 4000) {
            errors.push(`${label}.parameters.${key}: value too long; record the shape, not the whole payload`);
          }
        }
      }
    }
    if (typeof flow.confidence !== 'string' || !CONFIDENCE.has(flow.confidence)) {
      errors.push(`${label}.confidence: expected "high", "medium" or "low"`);
    }
  });
  if (doc.unclassified !== undefined) {
    if (!Array.isArray(doc.unclassified)) errors.push('unclassified: expected an array');
    else {
      doc.unclassified.forEach((item, i) => {
        const label = `unclassified[${i}]`;
        if (!isRecord(item)) {
          errors.push(`${label}: expected an object`);
          return;
        }
        if (typeof item.competitor !== 'string') errors.push(`${label}.competitor: expected a string`);
        if (typeof item.description !== 'string' || item.description.trim().length === 0) {
          errors.push(`${label}.description: expected a non-empty string`);
        }
        checkLocations(label, item.locations, errors);
      });
    }
  }
  return errors;
}
