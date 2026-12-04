// @input  -- the page locale, a drama's id and its ready clips in 系列资源 order (sizes only), a class for where it sits
// @output -- 批量导出: one link that downloads 系列资源 1 to 10 as a single ZIP (/api/tasks/<dramaId>/clips.zip), labelled 批量导出 1–10 when the drama has more, its title giving the count and size; nothing for a drama with fewer than two clips or too big for one ZIP
// @pos    -- beside 下载本集 under the player in the /tasks dialog, and beside the numbered downloads on /tasks/<id>; no state, so either side can render it
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { Download } from "lucide-react";

import { canZip, ZIP_CLIP_LIMIT, zipBatch } from "../../lib/task-center/contracts.ts";
import { formatBytes, taskCopy } from "../../lib/task-center/copy.ts";

export function clipsZipHref(dramaId: string): string {
  return `/api/tasks/${dramaId}/clips.zip`;
}

export function ClipsZipLink({
  locale,
  dramaId,
  clips,
  className,
}: {
  locale: string;
  dramaId: string;
  clips: readonly { readonly byteSize: number }[];
  className?: string;
}) {
  if (!canZip(clips)) return null;
  const copy = taskCopy(locale);
  const batch = zipBatch(clips);
  const size = formatBytes(batch.reduce((sum, clip) => sum + clip.byteSize, 0));
  return (
    <a
      href={clipsZipHref(dramaId)}
      download
      title={copy.downloadAllTitle(batch.length, size)}
      className={
        className ??
        "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-4 text-[14px] font-medium text-primary-foreground hover:bg-primary/90"
      }
    >
      <Download aria-hidden className="size-4 shrink-0" />
      {clips.length > ZIP_CLIP_LIMIT ? copy.downloadFirst(ZIP_CLIP_LIMIT) : copy.downloadAll}
    </a>
  );
}
