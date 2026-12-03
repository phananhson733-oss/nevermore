// @input  -- TASK_SERVICE_TOKEN, TASK_SERVICE_EMAIL, TASK_ADMIN_EMAILS and a request's Authorization header
// @output -- whether a request carries a bearer token at all, and the admin email it acts as when the token matches
// @pos    -- the machine door for the 选剧台 clip expert's uploads; only routes that opt in (readAdminMutation's allowService) accept it
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { createHash, timingSafeEqual } from "node:crypto";

import { isTaskAdminEmail } from "./admin.ts";

/** Shorter than this is refused as a configuration error, never accepted. */
const MIN_TOKEN_LENGTH = 32;

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header === null) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match === null ? "" : match[1]!;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * The admin email a bearer token acts as, or null. The service email must
 * itself be on TASK_ADMIN_EMAILS, so taking an email off that list also
 * closes this door.
 */
export function serviceEmailFor(
  token: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const expected = env.TASK_SERVICE_TOKEN?.trim() ?? "";
  const email = env.TASK_SERVICE_EMAIL?.trim().toLowerCase() ?? "";
  if (expected.length < MIN_TOKEN_LENGTH || token === "") return null;
  if (!isTaskAdminEmail(email, env)) return null;
  return timingSafeEqual(digest(token), digest(expected)) ? email : null;
}
