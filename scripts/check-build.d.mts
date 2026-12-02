/** One message per problem in the built site; an empty list means no problems. */
export function checkBuild(dir: string, options?: { secrets?: string[] }): Promise<string[]>;
export function secretValues(file: string): Promise<string[]>;

/** The build values (for example VITE_FUNCTIONS_REGION) in every script a page of the build loads: name -> value. */
export function pageValues(dir: string, page: string, names: readonly string[]): Promise<Map<string, string>>;
