type HeaderBlock = { source?: string; regex?: string; headers: { key: string; value: string }[] };
type Hosting = { cleanUrls?: boolean; headers?: HeaderBlock[] };

/** The headers Hosting sends for this request path: lower-case name -> value. */
export function headersFor(hosting: Hosting, urlPath: string): Record<string, string>;
/** With cleanUrls, where an address ending in .html moves to, else undefined. */
export function cleanUrlRedirect(hosting: Hosting, urlPath: string): string | undefined;
/** The file in the public folder for this request path, or undefined if the path leaves the folder. */
export function fileForPath(hosting: Hosting, urlPath: string): string | undefined;
/** A Content-Security-Policy as directive -> sources. */
export function parseCsp(value: string): Map<string, string[]>;
/** The policy with these addresses added to connect-src (for the local emulators in tests only). */
export function withConnectSources(value: string, sources: readonly string[]): string;
/** One message per disagreement between the build in `dir` and the Hosting headers. */
export function checkHosting(dir: string, hosting: Hosting): Promise<string[]>;
