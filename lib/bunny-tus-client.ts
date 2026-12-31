"use client";

export type BunnyTusSession = {
  endpoint: string;
  libraryId: string;
  videoId: string;
  signature: string;
  expirationTime: number;
};

export type BunnyTusUploadOptions = {
  file: File;
  title: string;
  session: BunnyTusSession;
  chunkSizeBytes?: number;
  maxRetriesPerChunk?: number;
  signal?: AbortSignal;
  onProgress?: (info: { loadedBytes: number; totalBytes: number; percent: number }) => void;
};

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildAuthHeaders(session: BunnyTusSession): Record<string, string> {
  return {
    "Tus-Resumable": "1.0.0",
    AuthorizationSignature: session.signature,
    AuthorizationExpire: String(session.expirationTime),
    LibraryId: session.libraryId,
    VideoId: session.videoId,
  };
}

function resolveLocationUrl(endpoint: string, locationHeader: string | null): string {
  if (!locationHeader) return endpoint;
  try {
    return new URL(locationHeader, endpoint).toString();
  } catch {
    return locationHeader;
  }
}

async function createTusUploadResource(
  file: File,
  title: string,
  session: BunnyTusSession,
  signal?: AbortSignal
): Promise<string> {
  const metadata = [
    `filetype ${encodeBase64Utf8(file.type || "video/mp4")}`,
    `title ${encodeBase64Utf8(title || file.name)}`,
  ].join(",");

  const res = await fetch(session.endpoint, {
    method: "POST",
    headers: {
      ...buildAuthHeaders(session),
      "Upload-Length": String(file.size),
      "Upload-Metadata": metadata,
    },
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Failed to start Bunny upload (${res.status})${errText ? `: ${errText.slice(0, 140)}` : ""}`
    );
  }

  const location = res.headers.get("Location") || res.headers.get("location");
  if (!location) {
    throw new Error("Bunny TUS endpoint did not return an upload Location URL.");
  }
  return resolveLocationUrl(session.endpoint, location);
}

async function fetchUploadOffset(
  uploadUrl: string,
  session: BunnyTusSession,
  signal?: AbortSignal
): Promise<number> {
  const res = await fetch(uploadUrl, {
    method: "HEAD",
    headers: buildAuthHeaders(session),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Could not query upload offset (${res.status})`);
  }
  const offsetHeader = res.headers.get("Upload-Offset") || res.headers.get("upload-offset");
  const parsed = Number(offsetHeader);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function patchChunk(
  uploadUrl: string,
  chunk: Blob,
  offset: number,
  session: BunnyTusSession,
  signal?: AbortSignal,
  onChunkProgress?: (chunkLoaded: number) => void
): Promise<number> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PATCH", uploadUrl, true);

    const headers = buildAuthHeaders(session);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.setRequestHeader("Content-Type", "application/offset+octet-stream");
    xhr.setRequestHeader("Upload-Offset", String(offset));

    const handleAbort = () => xhr.abort();
    if (signal) {
      if (signal.aborted) {
        reject(new DOMException("Upload cancelled", "AbortError"));
        return;
      }
      signal.addEventListener("abort", handleAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", handleAbort);
    };

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onChunkProgress) {
        onChunkProgress(e.loaded);
      }
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        const nextHeader =
          xhr.getResponseHeader("Upload-Offset") || xhr.getResponseHeader("upload-offset");
        const nextOffset = Number(nextHeader);
        resolve(
          Number.isFinite(nextOffset) && nextOffset >= offset
            ? nextOffset
            : offset + chunk.size
        );
      } else {
        reject(new Error(`Chunk upload failed (${xhr.status}): ${xhr.statusText || "error"}`));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("Network error while uploading video chunk."));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.send(chunk);
  });
}

/**
 * Streams a video file directly from the browser to Bunny Stream using the official
 * TUS 1.0.0 resumable protocol. Chunked with retries so huge HD videos upload reliably
 * and report exact real-time progress without touching Next.js server body limits.
 */
export async function uploadVideoToBunnyTus({
  file,
  title,
  session,
  chunkSizeBytes = 5 * 1024 * 1024, // 5 MB chunks
  maxRetriesPerChunk = 3,
  signal,
  onProgress,
}: BunnyTusUploadOptions): Promise<void> {
  const totalBytes = file.size;
  if (totalBytes <= 0) {
    throw new Error("Selected video file is empty.");
  }

  onProgress?.({ loadedBytes: 0, totalBytes, percent: 0 });

  const uploadUrl = await createTusUploadResource(file, title, session, signal);
  let offset = 0;

  while (offset < totalBytes) {
    const end = Math.min(offset + chunkSizeBytes, totalBytes);
    const chunk = file.slice(offset, end);
    let attempt = 0;
    let uploaded = false;

    while (!uploaded) {
      try {
        offset = await patchChunk(uploadUrl, chunk, offset, session, signal, (chunkLoaded) => {
          const loadedBytes = Math.min(totalBytes, offset + chunkLoaded);
          const percent = Math.min(100, Math.round((loadedBytes / totalBytes) * 100));
          onProgress?.({ loadedBytes, totalBytes, percent });
        });
        uploaded = true;
      } catch (err: any) {
        if (err?.name === "AbortError") throw err;
        attempt += 1;
        if (attempt > maxRetriesPerChunk) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1200 * attempt));
        try {
          offset = await fetchUploadOffset(uploadUrl, session, signal);
          if (offset >= end) {
            uploaded = true;
          }
        } catch {
          // Retry same offset
        }
      }
    }

    const percent = Math.min(100, Math.round((offset / totalBytes) * 100));
    onProgress?.({ loadedBytes: Math.min(offset, totalBytes), totalBytes, percent });
  }
}
