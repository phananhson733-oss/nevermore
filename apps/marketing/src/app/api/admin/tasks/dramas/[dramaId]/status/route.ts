// @input  -- POST {status: draft|published|archived, onlyFrom?: [status…]} from /admin/tasks/<id>, by an admin; also the clip expert's bearer token (service-token.ts), which may only send {status: published, onlyFrom: [draft]}
// @output -- 200 with changed:true when changed, or changed:false and the drama's own status when onlyFrom left it alone (a drama publishes without a platform link: promoters' links open its page on our site); 404 for an unknown drama
// @pos    -- the admin publish / take-down switch
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { dramaStatusInputSchema, isUuid } from "../../../../../../../lib/task-center/contracts.ts";
import { setDramaStatus } from "../../../../../../../lib/task-center/dramas-store.ts";
import {
  invalidInput,
  privateError,
  privateJson,
  readAdminMutation,
} from "../../../../../../../lib/task-center/route-http.ts";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { readonly params: Promise<{ dramaId: string }> },
): Promise<Response> {
  const { dramaId } = await context.params;
  const mutation = await readAdminMutation(request, 256, { allowService: true });
  if (!mutation.ok) return mutation.response;
  if (!isUuid(dramaId)) return privateError("not_found", 404);
  const parsed = dramaStatusInputSchema.safeParse(mutation.value.body);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  // The clip expert's token only ever publishes a draft: it cannot take a drama
  // down or bring back one an admin took down.
  const { status, onlyFrom } = parsed.data;
  if (
    mutation.value.viaService === true &&
    !(status === "published" && onlyFrom?.length === 1 && onlyFrom[0] === "draft")
  ) {
    return privateError("not_found", 404);
  }
  try {
    const result = await setDramaStatus(mutation.value.db, dramaId, parsed.data.status, parsed.data.onlyFrom);
    if (result.ok) return privateJson({ data: { status: parsed.data.status, changed: true } });
    if (result.code === "status_unchanged") {
      return privateJson({ data: { status: result.current, changed: false } });
    }
    return privateError(result.code, 404);
  } catch (error) {
    console.error("[admin tasks] status failed", error);
    return privateError("tasks_unavailable", 503);
  }
}
