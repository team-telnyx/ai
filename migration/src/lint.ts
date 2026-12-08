import type { Knowledge } from './knowledge.js';
import { parameterKeys } from './plan.js';

/**
 * Non-fatal quality warnings for knowledge authors: parameter rows whose names
 * the planner cannot match against what a classifier records from code, and
 * Telnyx targets missing a snippet for a language Telnyx has a server SDK for.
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
  // Every Telnyx target shows its code in each language Telnyx publishes a server SDK for.
  for (const [flow, target] of knowledge.telnyx) {
    const have = new Set(Object.keys(target.snippets ?? {}));
    if (have.size === 0) continue;
    const missing = SERVER_LANGUAGES.filter((language) => !have.has(language));
    if (missing.length > 0) warnings.push(`telnyx/${flow}.yaml: no snippet for ${missing.join(', ')} (Telnyx publishes SDKs for all of ${SERVER_LANGUAGES.join(', ')})`);
  }
  return warnings;
}

/** Languages with an official Telnyx server SDK. */
export const SERVER_LANGUAGES = ['python', 'javascript', 'go', 'java', 'ruby', 'php', 'csharp'];
