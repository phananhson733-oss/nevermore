// @input  -- POST to ./route.ts with readAdminMutation and setDramaCategory stubbed
// @output -- proof that the clip expert's token may tag a drama's Category, that overwrite defaults to off, that bad values are refused before the store, and that an unknown drama is 404
// @pos    -- boundary tests of the Category fill; the SQL behind setDramaCategory is covered by task-center.integration.test.ts
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
import { afterEach, describe, expect, it, vi } from "vitest";

const readAdminMutation = vi.hoisted(() => vi.fn());
const setDramaCategory = vi.hoisted(() => vi.fn());

vi.mock("../../../../../../../lib/task-center/route-http.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../../../lib/task-center/route-http.ts")>();
  return { ...actual, readAdminMutation };
});
vi.mock("../../../../../../../lib/task-center/dramas-store.ts", () => ({ setDramaCategory }));

import { POST } from "./route.ts";

const DB = { query: vi.fn() };
const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

function call(body: unknown, viaService = true, dramaId = ID) {
  readAdminMutation.mockResolvedValue({
    ok: true,
    value: { email: "ops@example.com", body, db: DB, ...(viaService ? { viaService: true } : {}) },
  });
  return POST(new Request("https://gengrowth.ai/x", { method: "POST" }), { params: Promise.resolve({ dramaId }) });
}

afterEach(() => vi.clearAllMocks());

describe("category route", () => {
  it("lets the token fill a Category and genre, overwrite off by default", async () => {
    setDramaCategory.mockResolvedValue({ ok: true, audience: "bl", genre: "romance", changed: true });
    const response = await call({ audience: "bl", genre: "Romance" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { audience: "bl", genre: "romance", changed: true } });
    expect(setDramaCategory).toHaveBeenCalledWith(DB, ID, "bl", "romance", false);
  });

  it("passes overwrite and a missing genre through", async () => {
    setDramaCategory.mockResolvedValue({ ok: true, audience: "general", genre: "revenge", changed: true });
    await call({ audience: "general", overwrite: true });
    expect(setDramaCategory).toHaveBeenCalledWith(DB, ID, "general", null, true);
  });

  it("refuses an unknown Category, an audience word as genre and extra fields", async () => {
    for (const body of [
      { audience: "lgbtq" },
      {},
      { audience: "male", genre: "female" },
      { audience: "male", genre: "not a slug" },
      { audience: "male", title: "x" },
    ]) {
      const response = await call(body);
      expect(response.status).toBe(400);
    }
    expect(setDramaCategory).not.toHaveBeenCalled();
  });

  it("answers 404 for an unknown drama", async () => {
    setDramaCategory.mockResolvedValue({ ok: false, code: "not_found" });
    expect((await call({ audience: "male" })).status).toBe(404);
    expect((await call({ audience: "male" }, true, "not-a-uuid")).status).toBe(404);
  });
});
