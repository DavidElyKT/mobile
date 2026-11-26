// Spots a new sub-machine that is probably one already on the asset.
//
// Site labels are inventory codes like "ME07-031-MST". Assessors retype them
// from the plate and drop or mangle the prefix ("ME-031-MST"), so an exact
// comparison misses the duplicate — which is how a nameplate photo meant for an
// existing record ended up on a new one (2026-11-03).

export interface NamedMachine {
  id: string;
  machineNameReference: string;
  description?: string | null;
}

/** Upper-cased alphanumeric tokens, leading zeros dropped from pure numbers. */
function tokens(value: string): string[] {
  return value
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map(t => (/^\d+$/.test(t) ? String(Number(t)) : t));
}

function sameTokens(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

/**
 * Everything after the first token, when that tail is distinctive enough to
 * identify a machine on its own: two or more tokens, at least one a number.
 */
function distinctiveTail(t: string[]): string[] | null {
  if (t.length < 3) return null;
  const tail = t.slice(1);
  return tail.some(x => /^\d+$/.test(x)) ? tail : null;
}

/** Existing machines whose name or description the typed name probably means. */
export function findSimilarMachines<T extends NamedMachine>(name: string, machines: T[]): T[] {
  const typed = tokens(name);
  if (!typed.length) return [];
  const typedTail = distinctiveTail(typed);
  return machines.filter(m => {
    const existing = tokens(m.machineNameReference ?? '');
    if (sameTokens(typed, existing)) return true;
    const existingTail = distinctiveTail(existing);
    if (typedTail && existingTail && sameTokens(typedTail, existingTail)) return true;
    const description = tokens(m.description ?? '');
    return description.length > 0 && sameTokens(typed, description);
  });
}
