// @input  -- a published drama's title and its ready clips in 系列资源 order; the R2 config
// @output -- what 批量导出 packs: 系列资源 1 to ZIP_CLIP_LIMIT as ZIP entries named 01-<title>.mp4 …, each read from R2 only when the archive reaches it; the ZIP's own file name (which clips and whether they fit is contracts.ts's zipBatch and canZip, shared with the page)
// @pos    -- between /api/tasks/<dramaId>/clips.zip and zip-stream.ts; kept out of the route file, which may only export handlers
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { CONTENT_TYPE_EXTENSIONS, zipBatch } from "./contracts.ts";
import type { DramaAsset } from "./dramas-store.ts";
import { r2ObjectUrl, type R2Config } from "./r2.ts";
import { zipSafeName, type ZipEntry } from "./zip-stream.ts";

/** The download's name: the drama's title, made safe like the entries. */
export function zipFileName(dramaTitle: string): string {
  return `${zipSafeName(dramaTitle)}.zip`;
}

/**
 * The entries for a drama's clips. Each one fetches its clip from R2 with a
 * short-lived signed URL when the archive gets to it, and checks R2 answers
 * 200 with the size the clip was verified at on upload.
 */
export function clipZipEntries(
  clips: readonly DramaAsset[],
  r2: R2Config,
  fetchImpl: typeof fetch = fetch,
): readonly ZipEntry[] {
  return zipBatch(clips).map((clip, index) => {
    const extension = CONTENT_TYPE_EXTENSIONS[clip.contentType as keyof typeof CONTENT_TYPE_EXTENSIONS] ?? "bin";
    return {
      name: `${String(index + 1).padStart(2, "0")}-${zipSafeName(clip.title)}.${extension}`,
      size: clip.byteSize,
      open: async (signal: AbortSignal) => {
        const url = r2ObjectUrl(r2, "GET", clip.objectKey, { expiresSeconds: 900 });
        const response = await fetchImpl(url, { signal });
        const length = response.headers.get("content-length");
        if (!response.ok || response.body === null) {
          throw new Error(`zip: R2 answered ${response.status} for clip ${index + 1}`);
        }
        if (length !== null && Number(length) !== clip.byteSize) {
          await response.body.cancel();
          throw new Error(`zip: R2 has ${length} bytes for clip ${index + 1}, not ${clip.byteSize}`);
        }
        return response.body;
      },
    };
  });
}
