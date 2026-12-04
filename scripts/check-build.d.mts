/** Per-page performance budgets in bytes of JavaScript + CSS (see docs/engineering-rules.md). */
export const BUDGETS: Record<string, { firstLoad: { raw: number; gzip: number }; total: { raw: number; gzip: number } }>;

/** One message per problem in the built site; an empty list means no problems. */
export function checkBuild(
  dir: string,
  options?: { secrets?: string[]; budgets?: Record<string, { firstLoad: { raw: number; gzip: number }; total: { raw: number; gzip: number } }> },
): Promise<string[]>;
export function secretValues(file: string): Promise<string[]>;

/** The JavaScript + CSS sizes of a page (first load and total, raw and gzipped bytes). */
export function pageSizes(
  dir: string,
  page: string,
): Promise<{ firstLoad: { raw: number; gzip: number }; total: { raw: number; gzip: number } }>;

/** The build values (for example VITE_FUNCTIONS_REGION) in every script a page of the build loads: name -> value. */
export function pageValues(dir: string, page: string, names: readonly string[]): Promise<Map<string, string>>;
