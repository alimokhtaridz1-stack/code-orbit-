// A lazy module load that can be retried: the loaded module is shared by every caller, but a failed
// load is forgotten, so the next call (for example Try again after a connection problem) loads afresh
// instead of failing instantly with the same cached rejection forever.

/** Wraps a dynamic import: one shared load while it runs or after it succeeds; a fresh load after it fails. */
export function lazyLoader<T>(load: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | undefined;
  return () => {
    if (!cached) {
      cached = load();
      const current = cached;
      // The caller still gets this rejection; this only stops it being cached for the next caller.
      current.catch(() => {
        if (cached === current) cached = undefined;
      });
    }
    return cached;
  };
}
