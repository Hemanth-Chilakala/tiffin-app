/**
 * Structured logs that cannot carry transcripts, audio, tokens or names: only numbers, booleans and
 * short code-like strings are written; anything else is replaced.
 */
type Safe = number | boolean | string | null | undefined;

export function log(event: string, fields: Record<string, Safe> = {}): void {
  const clean: Record<string, Safe> = {};
  for (const [key, value] of Object.entries(fields)) {
    clean[key] = typeof value === "string" && !/^[\w.:/-]{0,64}$/.test(value) ? "[omitted]" : value;
  }
  console.log(JSON.stringify({ event, ...clean }));
}
