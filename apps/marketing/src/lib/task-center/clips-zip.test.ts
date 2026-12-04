// @input  -- clips-zip.ts with a fake fetch standing in for R2
// @output -- proof that 批量导出 packs 系列资源 1 to 10 in order under numbered, Windows-safe names, fetches each clip only when the archive reaches it (with the abort signal), and fails an entry R2 answers wrongly; canZip's limits
// @pos    -- unit test for what /api/tasks/<dramaId>/clips.zip puts in the ZIP
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { describe, expect, it, vi } from "vitest";

import { clipZipEntries, zipFileName } from "./clips-zip.ts";
import { canZip, MAX_ZIP_CLIP_BYTES } from "./contracts.ts";
import type { DramaAsset } from "./dramas-store.ts";

const R2 = { accountId: "acct", bucket: "clips", accessKeyId: "key", secretAccessKey: "secret" };

function clip(n: number, overrides: Partial<DramaAsset> = {}): DramaAsset {
  return {
    id: `0000000${n}-0000-4000-8000-000000000000`.slice(-36),
    dramaId: "d",
    kind: "video",
    title: `Kennel Heiress: Part ${n}`,
    objectKey: `dramas/d/assets/${n}.mp4`,
    contentType: "video/mp4",
    byteSize: 3,
    status: "ready",
    sort: n,
    uploadedAt: "2026-12-04T00:00:00Z",
    clipType: "highlight",
    posterKey: null,
    caption: null,
    hashtags: [],
    ...overrides,
  };
}

describe("clipZipEntries", () => {
  it("takes 系列资源 1 to 10 in order, numbered, with names Windows can extract", () => {
    const entries = clipZipEntries(Array.from({ length: 12 }, (_, i) => clip(i + 1)), R2);
    expect(entries.map((entry) => entry.name)).toEqual(
      Array.from({ length: 10 }, (_, i) => `${String(i + 1).padStart(2, "0")}-Kennel Heiress_ Part ${i + 1}.mp4`),
    );
    expect(clipZipEntries([clip(1, { contentType: "video/quicktime" })], R2)[0]?.name).toBe("01-Kennel Heiress_ Part 1.mov");
  });

  it("fetches a clip from R2 only when opened, with the archive's abort signal", async () => {
    const fetchImpl = vi.fn(async () => new Response("abc", { headers: { "content-length": "3" } }));
    const [first] = clipZipEntries([clip(1), clip(2)], R2, fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).not.toHaveBeenCalled();
    const stop = new AbortController();
    const body = await first?.open(stop.signal);
    expect(await new Response(body).text()).toBe("abc");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("acct.r2.cloudflarestorage.com/clips/dramas/d/assets/1.mp4");
    expect(init.signal).toBe(stop.signal);
  });

  it("fails an entry R2 does not answer with the clip's bytes", async () => {
    const missing = clipZipEntries([clip(1)], R2, (async () => new Response("no", { status: 404 })) as typeof fetch);
    await expect(missing[0]?.open(new AbortController().signal)).rejects.toThrow(/R2 answered 404/);
    const resized = clipZipEntries(
      [clip(1)],
      R2,
      (async () => new Response("abcd", { headers: { "content-length": "4" } })) as typeof fetch,
    );
    await expect(resized[0]?.open(new AbortController().signal)).rejects.toThrow(/4 bytes for clip 1, not 3/);
  });

  it("names the ZIP after the drama", () => {
    expect(zipFileName("Kennel Heiress: Her Dad Is The Mafia King")).toBe("Kennel Heiress_ Her Dad Is The Mafia King.zip");
  });
});

describe("canZip", () => {
  it("needs two clips and their first ten within one ZIP", () => {
    expect(canZip([{ byteSize: 1 }])).toBe(false);
    expect(canZip([{ byteSize: 1 }, { byteSize: 1 }])).toBe(true);
    expect(canZip([{ byteSize: MAX_ZIP_CLIP_BYTES }, { byteSize: 1 }])).toBe(false);
    // Clip 11 onwards is not in the ZIP, so it does not count.
    const ten = Array.from({ length: 10 }, () => ({ byteSize: 1 }));
    expect(canZip([...ten, { byteSize: MAX_ZIP_CLIP_BYTES }])).toBe(true);
  });
});
