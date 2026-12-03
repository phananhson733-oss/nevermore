// @input  -- POST to ./route.ts with readAdminMutation and setDramaStatus stubbed
// @output -- proof that the clip expert's token may only publish a draft (onlyFrom [draft]), that an admin keeps every status change, and that onlyFrom's unchanged answer hands back the drama's own status
// @pos    -- boundary tests of the publish switch; the SQL behind setDramaStatus is covered by task-center.integration.test.ts
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
import { afterEach, describe, expect, it, vi } from "vitest";

const readAdminMutation = vi.hoisted(() => vi.fn());
const setDramaStatus = vi.hoisted(() => vi.fn());

vi.mock("../../../../../../../lib/task-center/route-http.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../../../lib/task-center/route-http.ts")>();
  return { ...actual, readAdminMutation };
});
vi.mock("../../../../../../../lib/task-center/dramas-store.ts", () => ({ setDramaStatus }));

import { POST } from "./route.ts";

const DB = { query: vi.fn() };
const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function call(body: unknown, viaService: boolean) {
  readAdminMutation.mockResolvedValue({
    ok: true,
    value: { email: "ops@example.com", body, db: DB, ...(viaService ? { viaService: true } : {}) },
  });
  return POST(new Request("https://gengrowth.ai/x", { method: "POST" }), { params: Promise.resolve({ dramaId: ID }) });
}

afterEach(() => vi.clearAllMocks());

describe("status route", () => {
  it("lets the token publish a draft and reports a drama it left alone", async () => {
    setDramaStatus.mockResolvedValue({ ok: false, code: "status_unchanged", current: "archived" });
    const response = await call({ status: "published", onlyFrom: ["draft"] }, true);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: "archived", changed: false } });
    expect(setDramaStatus).toHaveBeenCalledWith(DB, ID, "published", ["draft"]);
  });

  it("refuses the token anything else", async () => {
    for (const body of [
      { status: "archived" },
      { status: "published" },
      { status: "published", onlyFrom: ["draft", "archived"] },
      { status: "draft", onlyFrom: ["draft"] },
    ]) {
      const response = await call(body, true);
      expect(response.status).toBe(404);
    }
    expect(setDramaStatus).not.toHaveBeenCalled();
  });

  it("keeps every change for an admin session", async () => {
    setDramaStatus.mockResolvedValue({ ok: true });
    const response = await call({ status: "archived" }, false);
    expect(await response.json()).toEqual({ data: { status: "archived", changed: true } });
    expect(setDramaStatus).toHaveBeenCalledWith(DB, ID, "archived", undefined);
  });
});
