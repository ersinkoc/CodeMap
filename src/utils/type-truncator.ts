/**
 * Truncate long type strings for readable map output.
 * @module
 */

const DEFAULT_MAX_LENGTH = 80;

/**
 * Truncate a type string if it exceeds the maximum length.
 *
 * @param type - Type string to potentially truncate
 * @param maxLength - Maximum allowed length (default: 80)
 * @returns Original type if short enough, or truncated with '...'
 *
 * @example
 * ```typescript
 * truncateType('string'); // 'string'
 * truncateType('Record<string, Array<{ id: number; name: string; ... }>>', 40);
 * // 'Record<string, Array<{ id: number; ...'
 * ```
 */
export function truncateType(type: string, maxLength: number = DEFAULT_MAX_LENGTH): string {
  if (type.length <= maxLength) {
    return type;
  }
  return type.slice(0, maxLength - 3) + '...';
}

/**
 * Simplify a complex type for compact display.
 * Removes excessive whitespace and normalizes formatting.
 *
 * @param type - Type string to simplify
 * @returns Simplified type string
 *
 * @example
 * ```typescript
 * simplifyType('  Record<  string ,  number  >  ');
 * // 'Record<string, number>'
 * ```
 */
export function simplifyType(type: string): string {
  return type
    .replace(/\s+/g, ' ')
    .replace(/\s*([<>,;{}[\]()])\s*/g, '$1')
    .replace(/,/g, ', ')
    .replace(/=>/g, ' => ')
    .replace(/->/g, ' -> ')
    .trim();
}

/**
 * Extract a clean return type string, handling multi-line return types.
 *
 * @param raw - Raw return type text (may contain newlines)
 * @returns Cleaned single-line return type
 */
export function cleanReturnType(raw: string): string {
  const cleaned = raw
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\{[\s\S]*$/, '')
    .trim();

  return truncateType(simplifyType(cleaned));
}

const OPENERS = '<([{';
const CLOSERS = '>)]}';

/**
 * Split a comma-separated type list at top-level commas only, so commas
 * inside generic arguments, parentheses, brackets or braces stay with their
 * type (`Map<K, V>, Runnable` → `['Map<K, V>', 'Runnable']`). Each part is
 * trimmed (inner whitespace runs collapsed to one space) and empty parts are
 * dropped. A `>` that is part of an arrow
 * (`->`, `=>`) does not close a bracket.
 *
 * @param list - Raw list text, e.g. a heritage clause
 * @returns Trimmed, non-empty top-level items
 *
 * @example
 * ```typescript
 * splitTopLevel('Base<A, B>(), Comparable<Pair<Int, Int>>');
 * // ['Base<A, B>()', 'Comparable<Pair<Int, Int>>']
 * ```
 */
export function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]!;
    if (OPENERS.includes(ch)) {
      depth++;
    } else if (CLOSERS.includes(ch)) {
      const arrow = ch === '>' && (list[i - 1] === '-' || list[i - 1] === '=');
      if (!arrow && depth > 0) depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
