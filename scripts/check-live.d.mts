export const APP_NAME: string;
export const PAGES: Record<string, string>;
/** The script files a page loads or preloads, as addresses relative to the site. */
export function scriptsOf(html: string): string[];
/** Problems with one page of the live site; an empty list means it is fine. */
export function checkPage(base: string, page: string, fetchImpl: typeof fetch, built: string | undefined): Promise<string[]>;
/** Checks every page, trying again while there are problems; returns the problems of the last try. */
export function checkLive(opts: {
  base: string;
  fetchImpl?: typeof fetch;
  dist?: string;
  tries?: number;
  waitMs?: number;
  log?: (line: string) => void;
}): Promise<string[]>;
