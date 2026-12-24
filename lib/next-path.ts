/** ?next= when it is a plain path on this site, else null. Anything else could send people elsewhere. */
export function nextPathFrom(search: string): string | null {
  const next = new URLSearchParams(search).get("next");
  return next && /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(next) ? next : null;
}
