export interface Disposable {
  dispose(): void;
}

export type DisposableLike = Disposable | (() => void) | void;

export function toDisposable(dispose: () => void): Disposable {
  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      dispose();
    },
  };
}

export function asDisposable(value: DisposableLike): Disposable | undefined {
  if (typeof value === "function") return toDisposable(value);
  if (value && typeof value.dispose === "function") return value;
  return undefined;
}
