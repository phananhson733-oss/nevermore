// @input  -- GET from a signed-in browser (the 批量导出 link in the /tasks dialog and on /tasks/<id>)
// @output -- one ZIP download, <drama title>.zip, of the drama's 系列资源 1 to 10 named 01-<clip title>.mp4 …, stored uncompressed and streamed from R2 clip by clip with an exact Content-Length; 404 for a drama that is not published or has under two clips, 413 when the clips would not fit one ZIP
// @pos    -- the only route that passes clip bytes through this server: a ZIP has to be put together somewhere, and here it is one ordinary download the browser shows progress for
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { clipZipEntries, zipFileName } from "../../../../../lib/task-center/clips-zip.ts";
import { canZip, isUuid } from "../../../../../lib/task-center/contracts.ts";
import { getPublishedDrama } from "../../../../../lib/task-center/dramas-store.ts";
import { attachmentDisposition } from "../../../../../lib/task-center/r2.ts";
import {
  authenticateAccountRequest,
  privateError,
  requireR2,
  requireTaskDb,
} from "../../../../../lib/task-center/route-http.ts";
import { zipLength, zipStream } from "../../../../../lib/task-center/zip-stream.ts";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { readonly params: Promise<{ dramaId: string }> },
): Promise<Response> {
  const { dramaId } = await context.params;
  if (!isUuid(dramaId)) return privateError("not_found", 404);
  const authentication = await authenticateAccountRequest();
  if (!authentication.ok) return authentication.response;
  const db = requireTaskDb();
  if (!db.ok) return db.response;
  const r2 = requireR2();
  if (!r2.ok) return r2.response;

  let found;
  try {
    found = await getPublishedDrama(db.value, dramaId);
  } catch (error) {
    console.error("[tasks] clips zip lookup failed", error);
    return privateError("tasks_unavailable", 503);
  }
  if (found === null || found.assets.length < 2) return privateError("not_found", 404);
  if (!canZip(found.assets)) return privateError("payload_too_large", 413);

  const entries = clipZipEntries(found.assets, r2.value);
  return new Response(zipStream(entries, { signal: request.signal }), {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-length": String(zipLength(entries)),
      "content-disposition": attachmentDisposition(zipFileName(found.drama.title)),
      "cache-control": "private, no-store",
    },
  });
}
