let cachedPdfJsModule: any = null;
let inFlightPromise: Promise<any> | null = null;

const PDFJS_MODULE_URL = "/pdfjs/pdf.min.mjs?v=6.5.438-es2020";
const PDFJS_WORKER_URL = "/pdfjs/pdf.worker.min.mjs?v=6.5.438-es2020";

/**
 * Loads the ES2020-transpiled PDF.js static ESM asset from /public/pdfjs/.
 * Using webpackIgnore avoids splitting pdfjs-dist into a deployment-hashed chunk,
 * and ES2020 compilation avoids "Unexpected token '{'" syntax errors on older
 * iOS Safari / Android WebViews.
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
      mod = await import(/* webpackIgnore: true */ "/pdfjs/pdf.min.mjs?v=6.5.438-es2020");
    } catch (firstErr) {
      inFlightPromise = null;
      throw firstErr;
    }

    if (mod?.GlobalWorkerOptions) {
      mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    }

    cachedPdfJsModule = mod;
    inFlightPromise = null;
    return mod;
  })();

  return inFlightPromise;
}

export { PDFJS_MODULE_URL, PDFJS_WORKER_URL };

export function warmupPdfJs(): void {
  if (typeof window === "undefined") return;
  loadPdfJs().catch(() => {});
}
