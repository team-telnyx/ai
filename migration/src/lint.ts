import type { Knowledge } from './knowledge.js';
import { parameterKeys } from './plan.js';

/**
 * Non-fatal quality warnings for knowledge authors: parameter rows whose names
 * the planner cannot match against what a classifier records from code.
 */
export function lintKnowledge(knowledge: Knowledge): string[] {
  const warnings: string[] = [];
  for (const competitor of knowledge.competitors) {
    for (const product of competitor.products) {
      for (const mapping of product.mappings ?? []) {
        for (const parameter of mapping.parameters ?? []) {
          if (parameterKeys(String(parameter.competitor ?? '')).length === 0) {
            warnings.push(`${product.file} (${mapping.flow}): parameter name "${parameter.competitor}" is not matchable; use Verb@attribute, a dotted path or a plain name`);
          }
        }
      }
    }
  }
  return warnings;
}
