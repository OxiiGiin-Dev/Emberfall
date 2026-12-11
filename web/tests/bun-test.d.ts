// Minimal types for bun:test so `tsc --noEmit` can check the tests without installing @types/bun.
declare module "bun:test" {
  interface Matchers {
    toBe(expected: unknown): void;
    toBeNull(): void;
    toBeTruthy(): void;
    toBeCloseTo(expected: number, digits?: number): void;
    toBeGreaterThan(n: number): void;
    toBeGreaterThanOrEqual(n: number): void;
    toBeLessThanOrEqual(n: number): void;
    toEqual(v: unknown): void;
    toBeLessThan(n: number): void;
    toContain(s: string): void;
    not: Matchers;
  }
  export function expect(value: unknown): Matchers;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function describe(name: string, fn: () => void): void;
}

declare const Bun: {
  build(options: { entrypoints: string[]; outdir: string; target: string; minify: boolean; sourcemap: string }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { path: string }[];
  }>;
};
declare const process: { argv: string[]; exit(code: number): never };
declare module "node:fs" {
  export function cpSync(from: string, to: string): void;
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function watch(path: string, options: { recursive?: boolean }, listener: () => void): void;
}
