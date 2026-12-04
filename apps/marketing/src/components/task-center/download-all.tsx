// @input  -- the page locale and a drama's ready clips in their 系列资源 order (id and size)
// @output -- 批量导出: one button that downloads 系列资源 1 to 10 (fewer when the drama has fewer; labelled 批量导出 1–10 when it has more), each as its own file whose name starts with its number (01-…, 02-…), one after another through the same asset route as 下载本集, and on to the last one even if the dialog is closed meanwhile; while it starts them it says which one it is on; nothing for a drama with fewer than two clips
// @pos    -- beside 下载本集 under the player in the /tasks dialog, and beside the numbered downloads on /tasks/<id>; no zip, so no clip's bytes pass through this server
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
"use client";

import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { clipDownloadHref, formatBytes, taskCopy } from "../../lib/task-center/copy.ts";

/** 批量导出 takes the first ten of 系列资源, as the operators asked. */
export const BATCH_LIMIT = 10;
/** Time between two clips: a browser lets a page start several downloads, but not all in the same instant. */
const GAP_MS = 1200;
/** How long a download's hidden frame stays: long enough for the 302 to R2 to turn into a download. */
const FRAME_MS = 60_000;

export interface DownloadAllClip {
  readonly id: string;
  readonly byteSize: number;
}

/**
 * Each clip is fetched in a hidden iframe: the asset route answers with a
 * 302 to R2 whose Content-Disposition is attachment, so the frame turns into
 * a download and the page stays where it is. A link click per clip would
 * navigate the page and cancel the downloads before it.
 */
export function DownloadAll({
  locale,
  clips,
  className,
}: {
  locale: string;
  clips: readonly DownloadAllClip[];
  className?: string;
}) {
  const copy = taskCopy(locale);
  const [started, setStarted] = useState<number | null>(null);
  // The downloads go on when the dialog closes (it unmounts this button):
  // only the progress line stops.
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (clips.length < 2) return null;
  const batch = clips.slice(0, BATCH_LIMIT);
  const total = formatBytes(batch.reduce((sum, clip) => sum + clip.byteSize, 0));
  const busy = started !== null;

  function downloadAll(): void {
    if (busy) return;
    setStarted(0);
    batch.forEach((clip, index) => {
      window.setTimeout(() => {
        const frame = document.createElement("iframe");
        frame.hidden = true;
        frame.src = clipDownloadHref(clip.id, index + 1);
        document.body.append(frame);
        window.setTimeout(() => frame.remove(), FRAME_MS);
        if (mounted.current) setStarted(index + 1 === batch.length ? null : index + 1);
      }, index * GAP_MS);
    });
  }

  return (
    <button
      type="button"
      onClick={downloadAll}
      disabled={busy}
      aria-live="polite"
      title={copy.downloadAllTitle(batch.length, total)}
      className={
        className ??
        "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
      }
    >
      <Download aria-hidden className="size-4 shrink-0" />
      {busy
        ? copy.downloadingAll(started + 1, batch.length)
        : clips.length > BATCH_LIMIT
          ? copy.downloadFirst(BATCH_LIMIT)
          : copy.downloadAll}
    </button>
  );
}
