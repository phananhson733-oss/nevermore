// @input  -- GET to ./route.ts with sign-in, the task DB, R2's config and fetch stubbed (R2 answers with each clip's bytes)
// @output -- proof that 批量导出 answers one ZIP whose Content-Length is its real length and that unzip opens with 01-…, 02-… inside; that signed-out visitors, unknown or single-clip dramas and oversize ones get no archive
// @pos    -- boundary tests of /api/tasks/<dramaId>/clips.zip; the writer itself is covered by zip-stream.test.ts
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

const authenticateAccountRequest = vi.hoisted(() => vi.fn());
const getPublishedDrama = vi.hoisted(() => vi.fn());

vi.mock("../../../../../lib/task-center/route-http.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../../lib/task-center/route-http.ts")>();
  return {
    ...actual,
    authenticateAccountRequest,
    requireTaskDb: () => ({ ok: true, value: { query: vi.fn() } }),
    requireR2: () => ({ ok: true, value: { accountId: "acct", bucket: "clips", accessKeyId: "k", secretAccessKey: "s" } }),
  };
});
vi.mock("../../../../../lib/task-center/dramas-store.ts", () => ({ getPublishedDrama }));

import { MAX_ZIP_CLIP_BYTES } from "../../../../../lib/task-center/contracts.ts";
import { GET } from "./route.ts";

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const BYTES: Record<string, string> = { "k/1.mp4": "one ".repeat(40), "k/2.mp4": "two ".repeat(25), "k/3.mp4": "three" };

function asset(n: number, byteSize = BYTES[`k/${n}.mp4`]?.length ?? 1) {
  return { id: `a${n}`, dramaId: ID, kind: "video", title: `霸总: Part ${n}`, objectKey: `k/${n}.mp4`, contentType: "video/mp4", byteSize };
}

function call(dramaId = ID) {
  return GET(new Request(`https://gengrowth.ai/api/tasks/${dramaId}/clips.zip`), { params: Promise.resolve({ dramaId }) });
}

const dirs: string[] = [];
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("clips.zip route", () => {
  it("streams one ZIP of the clips, its length announced exactly, that unzip opens", async () => {
    authenticateAccountRequest.mockResolvedValue({ ok: true, userId: "u" });
    getPublishedDrama.mockResolvedValue({ drama: { id: ID, title: "Kennel Heiress: Her Dad" }, assets: [asset(1), asset(2), asset(3)] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const key = new URL(url).pathname.replace("/clips/", "");
        const body = BYTES[key] ?? "";
        return new Response(body, { headers: { "content-length": String(body.length) } });
      }),
    );

    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain('filename="Kennel Heiress_ Her Dad.zip"');
    const zip = new Uint8Array(await response.arrayBuffer());
    expect(zip.length).toBe(Number(response.headers.get("content-length")));

    const dir = mkdtempSync(join(tmpdir(), "clips-zip-"));
    dirs.push(dir);
    writeFileSync(join(dir, "c.zip"), zip);
    expect(execFileSync("unzip", ["-t", join(dir, "c.zip")], { encoding: "utf8" })).toContain("No errors detected");
    const names = execFileSync("python3", ["-I", "-c", "import sys, zipfile; print('\\n'.join(zipfile.ZipFile(sys.argv[1]).namelist()))", join(dir, "c.zip")], {
      encoding: "utf8",
    });
    expect(names.trim().split("\n")).toEqual(["01-霸总_ Part 1.mp4", "02-霸总_ Part 2.mp4", "03-霸总_ Part 3.mp4"]);
  });

  it("gives a signed-out visitor no archive", async () => {
    authenticateAccountRequest.mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await call()).status).toBe(401);
    expect(getPublishedDrama).not.toHaveBeenCalled();
  });

  it("is 404 for a bad id, an unpublished drama or one with a single clip", async () => {
    authenticateAccountRequest.mockResolvedValue({ ok: true, userId: "u" });
    expect((await call("not-a-uuid")).status).toBe(404);
    getPublishedDrama.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(404);
    getPublishedDrama.mockResolvedValueOnce({ drama: { id: ID, title: "T" }, assets: [asset(1)] });
    expect((await call()).status).toBe(404);
  });

  it("is 413 when the clips would not fit one ZIP", async () => {
    authenticateAccountRequest.mockResolvedValue({ ok: true, userId: "u" });
    getPublishedDrama.mockResolvedValue({ drama: { id: ID, title: "T" }, assets: [asset(1, MAX_ZIP_CLIP_BYTES), asset(2, 1)] });
    expect((await call()).status).toBe(413);
  });
});
