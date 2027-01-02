/** --head/--tail only shape the rendered page; the token still authorizes the file. */
export function resolveDisplayLimitWarning(opts: { head?: string; tail?: string }): string | null {
  if (!opts.head && !opts.tail) return null;
  return 'Warning: --head/--tail only limit what the page displays; anyone with the link can still open the full file. '
    + 'To share only part of a file, pipe it instead, e.g. head -n 50 FILE | drop share';
}
