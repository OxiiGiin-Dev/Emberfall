// Minimal types for bun:test so `tsc --noEmit` can check the tests without installing @types/bun.
declare module "bun:test" {
  interface Matchers {
    toBe(expected: unknown): void;
    toBeNull(): void;
    toBeCloseTo(expected: number, digits?: number): void;
    toBeGreaterThan(n: number): void;
    toBeGreaterThanOrEqual(n: number): void;
    toBeLessThan(n: number): void;
    toContain(s: string): void;
    not: Matchers;
  }
  export function expect(value: unknown): Matchers;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function describe(name: string, fn: () => void): void;
}
