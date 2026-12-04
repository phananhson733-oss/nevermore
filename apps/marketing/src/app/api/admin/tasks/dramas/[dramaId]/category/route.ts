// @input  -- POST {audience: male|female|bl|gl|general, genre?, overwrite?} for one drama, by an admin or the clip expert's bearer token (service-token.ts)
// @output -- 200 with the drama's Category and genre afterwards and whether anything changed (without overwrite only empty ones are filled); 404 for an unknown drama
// @pos    -- how the clip expert tags a drama's 内容分类 when it uploads, without the full edit (PUT) that would replace every field
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { dramaCategoryInputSchema, isUuid } from "../../../../../../../lib/task-center/contracts.ts";
import { setDramaCategory } from "../../../../../../../lib/task-center/dramas-store.ts";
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
  const parsed = dramaCategoryInputSchema.safeParse(mutation.value.body);
  if (!parsed.success) return invalidInput(parsed.error.issues);
  const { audience, genre, overwrite } = parsed.data;
  try {
    const result = await setDramaCategory(mutation.value.db, dramaId, audience, genre, overwrite);
    if (!result.ok) return privateError(result.code, 404);
    return privateJson({ data: { audience: result.audience, genre: result.genre, changed: result.changed } });
  } catch (error) {
    console.error("[admin tasks] category failed", error);
    return privateError("tasks_unavailable", 503);
  }
}
