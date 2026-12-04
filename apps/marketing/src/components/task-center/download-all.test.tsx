// @vitest-environment jsdom
// @input  -- download-all.tsx with fake timers
// @output -- proof that 批量导出 starts one numbered download per clip, in order and spaced out, through the asset route; that it stops at 系列资源 10; that a second click while it runs starts nothing more; that closing the dialog does not stop it; and that a drama with one clip gets no button
// @pos    -- unit tests for the 批量导出 button on /tasks and /tasks/<id>; no network
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DownloadAll } from "./download-all.tsx";

const CLIPS = [
  { id: "11111111-1111-4111-8111-111111111111", byteSize: 1024 ** 2 },
  { id: "22222222-2222-4222-8222-222222222222", byteSize: 2 * 1024 ** 2 },
  { id: "33333333-3333-4333-8333-333333333333", byteSize: 3 * 1024 ** 2 },
];

describe("DownloadAll", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    for (const frame of document.querySelectorAll("iframe")) frame.remove();
    vi.useRealTimers();
  });

  const frames = () => [...document.querySelectorAll("iframe")].map((frame) => frame.getAttribute("src"));

  it("downloads every clip in order, one at a time, and says which one it is on", () => {
    act(() => root.render(<DownloadAll locale="zh" clips={CLIPS} />));
    const button = host.querySelector("button");
    if (button === null) throw new Error("no button");
    expect(button.textContent).toBe("批量导出");

    act(() => button.click());
    act(() => vi.advanceTimersByTime(0));
    expect(frames()).toEqual([`/api/tasks/assets/${CLIPS[0]?.id}?download=1&n=1`]);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe("正在导出 2/3…");

    act(() => button.click());
    act(() => vi.advanceTimersByTime(5000));
    expect(frames()).toEqual(CLIPS.map((clip, index) => `/api/tasks/assets/${clip.id}?download=1&n=${index + 1}`));
    expect(button.disabled).toBe(false);
  });

  it("takes 系列资源 1 to 10 when the drama has more", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `${String(index).padStart(8, "0")}-0000-4000-8000-000000000000`,
      byteSize: 1,
    }));
    act(() => root.render(<DownloadAll locale="zh" clips={many} />));
    expect(host.querySelector("button")?.textContent).toBe("批量导出 1–10");
    act(() => host.querySelector("button")?.click());
    act(() => vi.advanceTimersByTime(60_000 - 1));
    expect(frames()).toEqual(many.slice(0, 10).map((clip, index) => `/api/tasks/assets/${clip.id}?download=1&n=${index + 1}`));
  });

  it("finishes the batch when the dialog closes halfway", () => {
    act(() => root.render(<DownloadAll locale="zh" clips={CLIPS} />));
    act(() => host.querySelector("button")?.click());
    act(() => vi.advanceTimersByTime(1500));
    act(() => root.render(<p />));
    act(() => vi.advanceTimersByTime(5000));
    expect(frames()).toHaveLength(CLIPS.length);
  });

  it("shows nothing for a drama with a single clip", () => {
    act(() => root.render(<DownloadAll locale="en" clips={CLIPS.slice(0, 1)} />));
    expect(host.querySelector("button")).toBeNull();
  });
});
