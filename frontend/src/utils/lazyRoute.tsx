import { lazy, useState, type ComponentType } from 'react';

type Factory = () => Promise<{ default: ComponentType<any> }>;

/**
 * Route-level code splitting that does NOT make every navigation look like a
 * full page reload.
 *
 * Plain `React.lazy` downloads a route's chunk the first time you click it.
 * While that download runs the component suspends, the nearest <Suspense>
 * swaps in its fallback, and because the app's boundary sits above
 * DefaultLayout the sidebar and header unmount too -- so moving between pages
 * flashed a full-screen spinner every single time.
 *
 * Two things fix that, and both live here:
 *
 *   1. Every factory registers itself, and prefetchRoutes() pulls all of them
 *      in the background once the first page is painted and the browser is
 *      idle. By the time anyone clicks a sidebar item the chunk is already in
 *      memory.
 *
 *   2. Once a chunk is in memory we render the real component directly instead
 *      of going back through React.lazy. React.lazy tracks its resolved state
 *      per lazy() call, so even an already-downloaded module still suspends
 *      for a tick and still paints the fallback. Rendering the module straight
 *      away means zero suspension and zero spinner -- navigation behaves
 *      exactly like the old static imports.
 *
 * The choice between the two is made once per mount (useState initialiser), so
 * a page that starts out suspended is never swapped for a different component
 * type mid-life, which would remount it and refire its data loading.
 *
 * Initial load is still split: only the entry chunk plus the landing route is
 * fetched before first paint. The rest arrives afterwards, off the critical
 * path.
 */

const warmers: Array<() => Promise<unknown>> = [];
let prefetchStarted = false;

export function lazyRoute(factory: Factory) {
  let Loaded: ComponentType<any> | null = null;

  const warm = () =>
    factory().then((mod) => {
      Loaded = mod.default;
      return mod;
    });

  warmers.push(warm);

  const Suspending = lazy(factory);

  return function Route(props: any) {
    const [Chosen] = useState<ComponentType<any>>(() => Loaded ?? Suspending);
    return <Chosen {...props} />;
  };
}

function whenIdle(fn: () => void) {
  const ric = (window as any).requestIdleCallback;
  if (typeof ric === 'function') ric(fn, { timeout: 2000 });
  else setTimeout(fn, 200);
}

/**
 * Warm every registered route in the background. Safe to call more than once;
 * only the first call does anything.
 *
 * Chunks are pulled a couple at a time, each batch waiting for an idle moment,
 * so the prefetch never competes with the API calls or images of the page the
 * user is actually looking at.
 */
export function prefetchRoutes(concurrency = 2) {
  if (prefetchStarted || typeof window === 'undefined') return;
  prefetchStarted = true;

  // Respect Data Saver and very slow connections -- there, paying for
  // chunks nobody asked for is worse than a spinner.
  const conn = (navigator as any).connection;
  if (conn?.saveData) return;
  if (typeof conn?.effectiveType === 'string' && conn.effectiveType.includes('2g')) return;

  const queue = warmers.slice();

  const runNext = () => {
    const next = queue.shift();
    if (!next) return;
    next()
      .catch(() => {
        // A chunk that fails to prefetch is not an error: React.lazy will
        // simply fetch it again when the route is actually visited.
      })
      .then(() => whenIdle(runNext));
  };

  whenIdle(() => {
    for (let i = 0; i < concurrency; i++) runNext();
  });
}
