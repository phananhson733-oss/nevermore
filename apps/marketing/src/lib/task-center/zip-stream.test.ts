// @input  -- zip-stream.ts fed in-memory files; unzip, python3 and (on macOS) ditto from the machine running the tests
// @output -- proof that the archive is exactly zipLength bytes and opens in real unzippers with the same bytes and names (Chinese ones included), that a file of the wrong size fails it, that a cancelled download aborts the file being read, and that zipSafeName gives names Windows takes
// @pos    -- unit test for the ZIP writer behind 批量导出
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { zipLength, zipSafeName, zipStream, type ZipEntry } from "./zip-stream.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function streamOf(bytes: Uint8Array, chunk = 7): ReadableStream<Uint8Array> {
  let at = 0;
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) controller.close();
      else controller.enqueue(bytes.slice(at, (at += chunk)));
    },
  });
}

function entry(name: string, bytes: Uint8Array, size = bytes.length): ZipEntry {
  return { name, size, open: async () => streamOf(bytes) };
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function bytesOf(text: string, repeat: number): Uint8Array {
  return new TextEncoder().encode(text.repeat(repeat));
}

describe("zipStream", () => {
  it("writes exactly zipLength bytes that unzip, python and ditto all open, names and bytes intact", async () => {
    const files = [
      entry("01-Kennel Heiress_ Her Dad Is The Mafia King Part 1.mp4", bytesOf("first clip ", 500)),
      entry("02-霸总的替身新娘 第2集.mp4", bytesOf("第二条 ", 300)),
      entry("03-empty.mp4", new Uint8Array(0)),
    ];
    const zip = await collect(zipStream(files, { now: new Date(2026, 11, 4, 12, 30, 0) }));
    expect(zip.length).toBe(zipLength(files));

    const dir = mkdtempSync(join(tmpdir(), "zip-stream-"));
    dirs.push(dir);
    const path = join(dir, "clips.zip");
    writeFileSync(path, zip);

    expect(execFileSync("unzip", ["-t", path], { encoding: "utf8" })).toContain("No errors detected");
    const listed = execFileSync(
      "python3",
      ["-I", "-c", "import sys, zipfile, json; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps([(i.filename, i.file_size) for i in z.infolist()]))", path],
      { encoding: "utf8" },
    );
    expect(JSON.parse(listed)).toEqual(files.map((file) => [file.name, file.size]));

    if (process.platform === "darwin") {
      const out = join(dir, "ditto");
      execFileSync("ditto", ["-x", "-k", path, out]);
      expect(readFileSync(join(out, "02-霸总的替身新娘 第2集.mp4"), "utf8")).toBe("第二条 ".repeat(300));
      expect(readFileSync(join(out, files[0]?.name ?? ""), "utf8")).toBe("first clip ".repeat(500));
    }
  });

  it("fails the archive when a file is shorter or longer than it was said to be", async () => {
    await expect(collect(zipStream([entry("a.mp4", bytesOf("x", 10), 11)]))).rejects.toThrow(/10 bytes, not 11/);
    await expect(collect(zipStream([entry("a.mp4", bytesOf("x", 10), 9)]))).rejects.toThrow(/longer than 9/);
  });

  it("aborts the file being read when the download is cancelled", async () => {
    let upstream: AbortSignal | undefined;
    const slow: ZipEntry = {
      name: "slow.mp4",
      size: 1000,
      open: async (signal) => {
        upstream = signal;
        return streamOf(bytesOf("y", 1000), 10);
      },
    };
    const reader = zipStream([slow]).getReader();
    await reader.read(); // the local header
    await reader.read(); // the first bytes of the file
    await reader.cancel("visitor left");
    expect(upstream?.aborted).toBe(true);
  });

  it("aborts when the request's signal fires", async () => {
    let upstream: AbortSignal | undefined;
    const request = new AbortController();
    const reader = zipStream(
      [{ name: "a.mp4", size: 5, open: async (signal) => ((upstream = signal), streamOf(bytesOf("z", 5))) }],
      { signal: request.signal },
    ).getReader();
    await reader.read();
    await reader.read();
    request.abort();
    expect(upstream?.aborted).toBe(true);
  });

  it("refuses an archive over 4 GiB before reading anything", () => {
    expect(() => zipStream([{ name: "big.mp4", size: 0xffffffff, open: async () => streamOf(new Uint8Array(0)) }])).toThrow(
      /over 4 GiB/,
    );
  });
});

describe("zipSafeName", () => {
  it("keeps names Windows Explorer can extract", () => {
    expect(zipSafeName('Kennel Heiress: Her Dad <Is> "The" Mafia|King?*')).toBe("Kennel Heiress_ Her Dad _Is_ _The_ Mafia_King__");
    expect(zipSafeName("a/b\\c")).toBe("a_b_c");
    expect(zipSafeName("trailing dots... ")).toBe("trailing dots");
    expect(zipSafeName("line\nbreak\ttab")).toBe("line_break_tab");
    expect(zipSafeName("  ")).toBe("clip");
    expect(zipSafeName("长".repeat(200))).toHaveLength(150);
    expect([...zipSafeName("🎬".repeat(200))]).toHaveLength(150);
  });
});
