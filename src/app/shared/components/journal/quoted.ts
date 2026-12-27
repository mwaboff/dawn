const MAX_LENGTH = 42;

/** A name in quotes for a sentence. A long one is cut. */
export function quoted(name: string): string {
  return name.length > MAX_LENGTH ? `“${name.slice(0, MAX_LENGTH - 2).trim()}…”` : `“${name}”`;
}
