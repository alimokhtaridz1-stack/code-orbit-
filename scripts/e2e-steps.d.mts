type Platform = 'win32' | 'linux' | 'darwin' | string;
export type Step = { label: string; command: string; args: string[]; cwd: string; env: Record<string, string> };

/** One argument quoted for cmd.exe (Windows) or sh. Throws on Windows for characters cmd.exe would change. */
export function quoteArg(arg: string, platform: Platform): string;
/** The build and test steps of `npm run test:e2e`, run with Node and no shell. */
export function e2eSteps(options: { root: string; platform: Platform; names: string[]; node: string }): Step[];
