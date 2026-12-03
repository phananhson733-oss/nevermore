// @input  -- service-token.ts and readAdminMutation in route-http.ts, with the session admin check and the task DB stubbed
// @output -- proof that the bearer token acts as TASK_SERVICE_EMAIL only when it matches, is long enough and that email is an admin; that readAdminMutation takes it only on routes that opt in, skips the same-origin check for it, and answers a wrong token with the non-admin 404
// @pos    -- unit tests for the clip expert's machine door; no database
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const checkTaskAdmin = vi.hoisted(() => vi.fn());
const getTaskDb = vi.hoisted(() => vi.fn());

vi.mock("./admin.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./admin.ts")>();
  return { ...actual, checkTaskAdmin };
});
vi.mock("./db.ts", () => ({ getTaskDb }));

import { readAdminMutation } from "./route-http.ts";
import { bearerToken, serviceEmailFor } from "./service-token.ts";

const TOKEN = "t".repeat(40);
const ENV = {
  TASK_SERVICE_TOKEN: TOKEN,
  TASK_SERVICE_EMAIL: "Ops@Example.com",
  TASK_ADMIN_EMAILS: "ops@example.com, other@example.com",
};
const DB = { query: vi.fn() };

function post(headers: Record<string, string>, body: unknown = { status: "published" }): Request {
  return new Request("https://gengrowth.ai/api/admin/tasks/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("bearerToken", () => {
  it("reads a bearer header, tells a malformed one from none", () => {
    expect(bearerToken(post({}))).toBeNull();
    expect(bearerToken(post({ authorization: `Bearer ${TOKEN}` }))).toBe(TOKEN);
    expect(bearerToken(post({ authorization: `bearer  ${TOKEN} ` }))).toBe(TOKEN);
    expect(bearerToken(post({ authorization: "Basic abc" }))).toBe("");
  });
});

describe("serviceEmailFor", () => {
  it("acts as the service email, lowercased, when the token matches", () => {
    expect(serviceEmailFor(TOKEN, ENV)).toBe("ops@example.com");
  });
  it("refuses a wrong or empty token", () => {
    expect(serviceEmailFor(`${TOKEN}x`, ENV)).toBeNull();
    expect(serviceEmailFor("", ENV)).toBeNull();
  });
  it("stays shut with a short or missing token", () => {
    expect(serviceEmailFor("short", { ...ENV, TASK_SERVICE_TOKEN: "short" })).toBeNull();
    expect(serviceEmailFor(TOKEN, { ...ENV, TASK_SERVICE_TOKEN: undefined })).toBeNull();
  });
  it("stays shut when the service email is not an admin", () => {
    expect(serviceEmailFor(TOKEN, { ...ENV, TASK_ADMIN_EMAILS: "other@example.com" })).toBeNull();
    expect(serviceEmailFor(TOKEN, { ...ENV, TASK_SERVICE_EMAIL: undefined })).toBeNull();
  });
});

describe("readAdminMutation with a bearer token", () => {
  beforeEach(() => {
    for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
    getTaskDb.mockReturnValue(DB);
    checkTaskAdmin.mockResolvedValue({ status: "denied" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("takes the token where the route opts in, without an Origin header", async () => {
    const result = await readAdminMutation(post({ authorization: `Bearer ${TOKEN}` }), 256, { allowService: true });
    expect(result).toEqual({
      ok: true,
      value: { email: "ops@example.com", body: { status: "published" }, db: DB, viaService: true },
    });
    expect(checkTaskAdmin).not.toHaveBeenCalled();
  });

  it("answers 404 on a route that did not opt in", async () => {
    const result = await readAdminMutation(post({ authorization: `Bearer ${TOKEN}` }), 256);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
  });

  it("answers 404 to a wrong token, never falling back to the session", async () => {
    checkTaskAdmin.mockResolvedValue({ status: "admin", userId: "u", email: "ops@example.com" });
    const result = await readAdminMutation(post({ authorization: "Bearer wrong" }), 256, { allowService: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
    expect(checkTaskAdmin).not.toHaveBeenCalled();
  });

  it("still checks the body size for the token", async () => {
    const result = await readAdminMutation(
      post({ authorization: `Bearer ${TOKEN}` }, { caption: "x".repeat(500) }),
      256,
      { allowService: true },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });

  it("keeps the session path for a request without a token", async () => {
    const result = await readAdminMutation(post({}), 256, { allowService: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(404);
    expect(checkTaskAdmin).toHaveBeenCalledOnce();
  });
});
