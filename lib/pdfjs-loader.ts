let cachedPdfJsModule: any = null;
let inFlightPromise: Promise<any> | null = null;

/**
 * Loads PDF.js from the un-hashed static ESM asset in /public/pdfjs/pdf.min.mjs.
 * Using webpackIgnore avoids splitting pdfjs-dist into a deployment-hashed Next.js
 * chunk (_next/static/chunks/xxxx.js), preventing "Loading chunk failed" errors
 * when students keep a page open across deployments.
 */
export async function loadPdfJs(): Promise<any> {
  if (cachedPdfJsModule) {
    return cachedPdfJsModule;
  }
  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    let mod: any = null;

    try {
      // @ts-expect-error Static public ESM file resolved by the browser at runtime
      mod = await import(/* webpackIgnore: true */ "/pdfjs/pdf.min.mjs");
    } catch {
      try {
        // @ts-expect-error External CDN ESM fallback (cdn.jsdelivr.net allowed in CSP script-src)
        mod = await import(/* webpackIgnore: true */ "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/legacy/build/pdf.min.mjs");
      } catch (cdnErr) {
        inFlightPromise = null;
        throw cdnErr;
      }
    }

    if (mod?.GlobalWorkerOptions) {
      mod.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    }

    cachedPdfJsModule = mod;
    inFlightPromise = null;
    return mod;
  })();

  return inFlightPromise;
}

export function warmupPdfJs(): void {
  if (typeof window === "undefined") return;
  loadPdfJs().catch(() => {});
}
