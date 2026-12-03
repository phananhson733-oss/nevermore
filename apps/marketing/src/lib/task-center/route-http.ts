// @input  -- task center API requests, getTaskDb(), readR2Config(), checkTaskAdmin(), the clip expert's bearer token (service-token.ts)
// @output -- the database, R2 config and admin identity a route needs, or the private error response to return
// @pos    -- shared HTTP policy for /api/tasks/* and /api/admin/tasks/*
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import {
  privateError,
  privateJson,
  readAccountMutationJson,
} from "../account-websites/route-http.ts";
import { readPublicToolJson } from "../tools/public-tool-request.ts";
import { checkTaskAdmin } from "./admin.ts";
import { getTaskDb, type TaskDb } from "./db.ts";
import { readR2Config, type R2Config } from "./r2.ts";
import { bearerToken, serviceEmailFor } from "./service-token.ts";

export {
  authenticateAccountRequest,
  privateError,
  privateJson,
  readAccountMutationJson,
} from "../account-websites/route-http.ts";

export type Required<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly response: Response };

export function requireTaskDb(): Required<TaskDb> {
  const db = getTaskDb();
  return db === null
    ? { ok: false, response: privateError("tasks_unavailable", 503) }
    : { ok: true, value: db };
}

export function requireR2(): Required<R2Config> {
  const config = readR2Config();
  return config === null
    ? { ok: false, response: privateError("storage_unavailable", 503) }
    : { ok: true, value: config };
}

/**
 * 404 for anyone who is not an admin, signed in or not, so the admin API
 * looks the same as a path that does not exist.
 */
export async function requireTaskAdmin(): Promise<Required<{ readonly email: string }>> {
  const admin = await checkTaskAdmin();
  if (admin.status === "unavailable") {
    return { ok: false, response: privateError("auth_unavailable", 503) };
  }
  if (admin.status === "denied") {
    return { ok: false, response: privateError("not_found", 404) };
  }
  return { ok: true, value: { email: admin.email } };
}

/** The service request's JSON body; no same-origin check, since a bearer token is never sent by a browser on its own. */
async function readServiceJson(request: Request, maxBytes: number): Promise<Required<unknown>> {
  const body = await readPublicToolJson(request, maxBytes);
  if (body.ok) return { ok: true, value: body.value };
  const status =
    body.code === "unsupported_media_type" ? 415 : body.code === "payload_too_large" ? 413 : 400;
  return { ok: false, response: privateError(body.code, status) };
}

/**
 * The opening of every admin write: admin first, so nobody else can tell a
 * malformed body from a missing endpoint; then the same-origin JSON body; then
 * the database.
 *
 * With `allowService`, a request carrying `Authorization: Bearer` is checked
 * against TASK_SERVICE_TOKEN instead and acts as TASK_SERVICE_EMAIL (the 选剧台
 * clip expert's uploads). A bearer request to any other route, or with a wrong
 * token, gets the same 404 as a visitor who is not an admin.
 */
export async function readAdminMutation(
  request: Request,
  maxBytes: number,
  options: { readonly allowService?: boolean } = {},
): Promise<
  Required<{ readonly email: string; readonly body: unknown; readonly db: TaskDb; readonly viaService?: true }>
> {
  const token = bearerToken(request);
  if (token !== null) {
    const email = options.allowService === true ? serviceEmailFor(token) : null;
    if (email === null) return { ok: false, response: privateError("not_found", 404) };
    const body = await readServiceJson(request, maxBytes);
    if (!body.ok) return body;
    const db = requireTaskDb();
    if (!db.ok) return db;
    return { ok: true, value: { email, body: body.value, db: db.value, viaService: true } };
  }
  const admin = await requireTaskAdmin();
  if (!admin.ok) return admin;
  const body = await readAccountMutationJson(request, maxBytes);
  if (!body.ok) return body;
  const db = requireTaskDb();
  if (!db.ok) return db;
  return { ok: true, value: { email: admin.value.email, body: body.value, db: db.value } };
}

/** Field errors from a zod parse, as `path: message` codes the admin form shows. */
export function invalidInput(issues: readonly { path: PropertyKey[]; message: string }[]): Response {
  return privateJson(
    {
      error: {
        code: "invalid_input",
        fields: issues.map((issue) => `${issue.path.map(String).join(".") || "body"}: ${issue.message}`),
      },
    },
    400,
  );
}
