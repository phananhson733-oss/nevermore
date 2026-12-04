// @input  -- entries in order (a name, the exact byte size, and a way to open the bytes as a stream), an AbortSignal
// @output -- one ZIP archive as a pull-based byte stream, files stored as they are (no compression: clips are already compressed video), names flagged UTF-8, each CRC in a data descriptor after its bytes; its exact length in advance; a ZIP-safe file name
// @pos    -- the writer behind 批量导出's /api/tasks/<dramaId>/clips.zip; nothing here knows about R2 or dramas
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
//
// Hand-rolled like r2.ts: a stored ZIP is a few fixed headers around the
// files, and the CRC comes from node:zlib. The writer never holds a whole
// file: it reads one clip at a time, as fast as the download takes it.
// Classic ZIP only (no ZIP64), so the archive must stay under 4 GiB:
// zipLength says how long it will be, and the caller refuses beyond that.

import { crc32 } from "node:zlib";

export interface ZipEntry {
  /** The name inside the archive; see zipEntryName. */
  readonly name: string;
  /** The file's exact size; a file that turns out longer or shorter fails the archive. */
  readonly size: number;
  /** Opens the file's bytes. Called only when the archive reaches it. */
  readonly open: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>;
}

const LOCAL_HEADER = 30;
const DATA_DESCRIPTOR = 16;
const CENTRAL_HEADER = 46;
const END_OF_CENTRAL_DIRECTORY = 22;
/** Classic ZIP keeps sizes and offsets in 32 bits. */
export const MAX_ZIP_LENGTH = 0xffffffff;
/** Bit 3: CRC and sizes follow the data. Bit 11: the name is UTF-8. */
const FLAGS = 0x0008 | 0x0800;
/** 2.0, the version that has data descriptors. */
const VERSION = 20;

const encoder = new TextEncoder();

/** The archive's exact length for these names and sizes. */
export function zipLength(entries: readonly Pick<ZipEntry, "name" | "size">[]): number {
  let total = END_OF_CENTRAL_DIRECTORY;
  for (const entry of entries) {
    const name = encoder.encode(entry.name).length;
    total += LOCAL_HEADER + name + entry.size + DATA_DESCRIPTOR + CENTRAL_HEADER + name;
  }
  return total;
}

/**
 * A file name every unzipper takes, Windows Explorer included: no path
 * separators, none of <>:"|?*, no control characters, no trailing dot or
 * space, at most 150 characters. Empty becomes "clip".
 */
export function zipSafeName(value: string): string {
  const cleaned = [...value]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f || '<>:"/\\|?*'.includes(character) ? "_" : character;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  // Cut by character, not UTF-16 unit, so an emoji is never split in half.
  const short = [...cleaned].slice(0, 150).join("").replace(/[. ]+$/, "");
  return short === "" ? "clip" : short;
}

/** A DOS date and time, as ZIP headers carry them. */
function dosDateTime(date: Date): { readonly time: number; readonly date: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function localHeader(name: Uint8Array, stamp: { time: number; date: number }): Uint8Array {
  const bytes = new Uint8Array(LOCAL_HEADER + name.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, FLAGS, true);
  view.setUint16(8, 0, true); // stored
  view.setUint16(10, stamp.time, true);
  view.setUint16(12, stamp.date, true);
  // CRC and both sizes stay 0 here: bit 3 puts them in the data descriptor.
  view.setUint16(26, name.length, true);
  bytes.set(name, LOCAL_HEADER);
  return bytes;
}

function dataDescriptor(crc: number, size: number): Uint8Array {
  const bytes = new Uint8Array(DATA_DESCRIPTOR);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x08074b50, true);
  view.setUint32(4, crc, true);
  view.setUint32(8, size, true);
  view.setUint32(12, size, true);
  return bytes;
}

interface Written {
  readonly name: Uint8Array;
  readonly crc: number;
  readonly size: number;
  readonly offset: number;
}

function centralDirectory(files: readonly Written[], offset: number, stamp: { time: number; date: number }): Uint8Array {
  const length = files.reduce((sum, file) => sum + CENTRAL_HEADER + file.name.length, 0);
  const bytes = new Uint8Array(length + END_OF_CENTRAL_DIRECTORY);
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const file of files) {
    view.setUint32(at, 0x02014b50, true);
    view.setUint16(at + 4, VERSION, true);
    view.setUint16(at + 6, VERSION, true);
    view.setUint16(at + 8, FLAGS, true);
    view.setUint16(at + 10, 0, true);
    view.setUint16(at + 12, stamp.time, true);
    view.setUint16(at + 14, stamp.date, true);
    view.setUint32(at + 16, file.crc, true);
    view.setUint32(at + 20, file.size, true);
    view.setUint32(at + 24, file.size, true);
    view.setUint16(at + 28, file.name.length, true);
    view.setUint32(at + 42, file.offset, true);
    bytes.set(file.name, at + CENTRAL_HEADER);
    at += CENTRAL_HEADER + file.name.length;
  }
  view.setUint32(at, 0x06054b50, true);
  view.setUint16(at + 8, files.length, true);
  view.setUint16(at + 10, files.length, true);
  view.setUint32(at + 12, length, true);
  view.setUint32(at + 16, offset, true);
  return bytes;
}

async function* archive(
  entries: readonly ZipEntry[],
  signal: AbortSignal,
  stamp: { time: number; date: number },
): AsyncGenerator<Uint8Array> {
  const written: Written[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const header = localHeader(name, stamp);
    yield header;
    const body = await entry.open(signal);
    const reader = body.getReader();
    let crc = 0;
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > entry.size) throw new Error(`zip: ${entry.name} is longer than ${entry.size} bytes`);
        crc = crc32(value, crc);
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
    if (size !== entry.size) throw new Error(`zip: ${entry.name} is ${size} bytes, not ${entry.size}`);
    yield dataDescriptor(crc >>> 0, size);
    written.push({ name, crc: crc >>> 0, size, offset });
    offset += header.length + size + DATA_DESCRIPTOR;
  }
  yield centralDirectory(written, offset, stamp);
}

/**
 * The archive as a stream that reads a file only when the download asks for
 * more. A cancelled download, or `signal` firing (the visitor went away),
 * aborts the file being read and stops. A file that is not the size it was
 * said to be errors the stream, so a broken archive never looks complete.
 */
export function zipStream(
  entries: readonly ZipEntry[],
  options: { readonly signal?: AbortSignal; readonly now?: Date } = {},
): ReadableStream<Uint8Array> {
  if (zipLength(entries) > MAX_ZIP_LENGTH) throw new RangeError("zip: over 4 GiB");
  const stop = new AbortController();
  options.signal?.addEventListener("abort", () => stop.abort(options.signal?.reason), { once: true });
  const parts = archive(entries, stop.signal, dosDateTime(options.now ?? new Date()));
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const next = await parts.next();
          if (next.done) controller.close();
          else controller.enqueue(next.value);
        } catch (error) {
          stop.abort(error);
          controller.error(error);
        }
      },
      async cancel(reason) {
        stop.abort(reason);
        await parts.return(undefined);
      },
    },
    { highWaterMark: 0 },
  );
}
