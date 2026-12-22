// vitest-axe@0.1.0 augments the Vi.Assertion namespace, which Vitest no longer
// has. this declares its matcher as jest-dom declares its own, returning R:
// nothing on a plain expect, and a promise after `.resolves`
export {};

declare module 'vitest' {
  /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- merging
     needs the type parameters of Vitest's own Assertion<R, T> */
  interface Assertion<R, T> {
    toHaveNoViolations(): R;
  }
  interface AsymmetricMatchersContaining {
    toHaveNoViolations(): void;
  }
}
