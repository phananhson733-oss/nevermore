// @input  -- zod
// @output -- claim channels, account platforms and statuses, drama categories (the audience column), clip types, suggested genres, the 选剧台 lookup's platforms and languages (and which platforms 查剧 also reads from their own site), the theaters only ever typed in by hand (Webeye 端原生), the platform drama id shape, a calendar day (YYYY-MM-DD) check, upload limits, what one 批量导出 ZIP may hold (ZIP_CLIP_LIMIT clips, MAX_ZIP_CLIP_BYTES) and whether a drama's clips fit (canZip), a clip's 推荐文案 limits and the hashtag parsing the admin upload box, the clip editor and the server share, and the parsers admin and promoter requests go through (the status change with its optional onlyFrom, and the Category fill with its optional genre and overwrite)
// @pos    -- the task center's request contract; the SQL checks in db/tasks repeat these limits
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { z } from "zod";

export const PROMO_CHANNELS = [
  "tiktok",
  "facebook",
  "instagram",
  "youtube",
] as const;
export type PromoChannel = (typeof PROMO_CHANNELS)[number];

/**
 * A claim's channel. New claims are always "all": one link per drama, posted
 * anywhere. The four named channels are codes handed out before that and
 * still redirect.
 */
export const CLAIM_CHANNELS = [...PROMO_CHANNELS, "all"] as const;
export type ClaimChannel = (typeof CLAIM_CHANNELS)[number];

/** Where a promoter can ask the operators to whitelist an account. */
export const ACCOUNT_PLATFORMS = ["tiktok", "facebook"] as const;
export type AccountPlatform = (typeof ACCOUNT_PLATFORMS)[number];

export const ACCOUNT_STATUSES = ["submitted", "whitelisted", "rejected"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** How many accounts one person may have on file; plenty for real use, a cap on junk. */
export const MAX_ACCOUNTS_PER_USER = 20;

export const DRAMA_STATUSES = ["draft", "published", "archived"] as const;
export type DramaStatus = (typeof DRAMA_STATUSES)[number];

/**
 * A drama's Category (内容分类): who it is written for. Male- and
 * Female-Oriented are the platforms' 男频 / 女频; BL and GL are 男男 and 女女
 * romance; General is for everyone. In the order the /tasks filter lists
 * them. 0009 repeats this list in a check.
 */
export const DRAMA_AUDIENCES = ["male", "female", "bl", "gl", "general"] as const;
export type DramaAudience = (typeof DRAMA_AUDIENCES)[number];

/** What kind of cut a clip is. 0003 repeats this list in a check. */
export const CLIP_TYPES = ["recap", "mixcut", "highlight", "trailer", "episode"] as const;
export type ClipType = (typeof CLIP_TYPES)[number];

/** A genre is a free slug like the platform: lowercase, digits and dashes. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Words that name an audience, not a genre; typed into 题材 they belong in 内容分类. */
export const AUDIENCE_WORDS: ReadonlySet<string> = new Set(["male", "female", "man", "woman", "men", "women"]);

/** Genres the admin form suggests; any other slug is still accepted. */
export const SUGGESTED_GENRES = [
  "romance", "revenge", "billionaire", "werewolf", "ceo", "mafia", "fantasy", "urban",
  "apocalypse", "system", "comeback", "family", "thriller", "historical", "comedy",
] as const;

/** The platform keys the 选剧台 lookup knows (its BEIDOU_APPS, minus the alias kalos). */
export const LOOKUP_PLATFORMS = [
  "reelshort", "dramabox", "shortmax", "moboreels", "flickreels", "kalostv",
  "netshort", "goodshort", "flareflow", "stardusttv", "yourchannel",
] as const;
export type LookupPlatform = (typeof LOOKUP_PLATFORMS)[number];

/**
 * Theaters 查剧 does not know, so a drama on one is always typed in by hand
 * (or created by the clip expert). Webeye 端原生 is Webeye's own 端原生分销
 * dramas, whose episodes come from its Baidu pan shares rather than 北斗. The
 * /tasks 剧场 filter offers these even before one is published.
 */
export const MANUAL_PLATFORMS = ["webeye"] as const;
export type ManualPlatform = (typeof MANUAL_PLATFORMS)[number];

export function isManualPlatform(slug: string): slug is ManualPlatform {
  return (MANUAL_PLATFORMS as readonly string[]).includes(slug);
}

/**
 * The lookup platforms 选剧台 first answers from its own 剧库, in a second or
 * two, before it asks 北斗 (its CATALOG_FIRST). Only what the 查剧 panel says
 * while it waits; nothing else depends on it.
 */
export const CATALOG_FIRST_PLATFORMS: ReadonlySet<string> = new Set<LookupPlatform>([
  "reelshort", "stardusttv", "moboreels", "netshort",
]);

/** The lookup platforms 查剧 also reads from their own site (theater-details.ts); the others keep 北斗's details (DramaBox: its site refuses the server). */
export const THEATER_PLATFORMS: ReadonlySet<string> = new Set<LookupPlatform>([
  "reelshort", "stardusttv", "moboreels", "netshort", "yourchannel",
]);

/**
 * A platform's own drama id as 北斗 gives it and the dramas table keeps it
 * (0004, widened by 0005): letters, digits, `_` and `-`, or base64, which is
 * what 北斗 has for GoodShort (`157KwomEt0CA6EFVXKKgcQ==`). Never a path or a
 * query: `/` only ever sits inside a base64 id, which no site is asked about.
 */
export const PLATFORM_DRAMA_ID = /^(?:[A-Za-z0-9_-]{1,64}|[A-Za-z0-9+/]{1,62}={0,2})$/;

/** 北斗's languages, as the lookup names them. */
export const LOOKUP_LANGUAGES = [
  "en", "es", "pt", "fr", "de", "it", "ru", "tr", "ar", "id", "th", "vi", "ja", "ko", "zh-TW", "ro", "pl", "cs",
] as const;

/** 0004 caps a drama's tags at 20. */
export const MAX_TAGS = 20;

export const VIDEO_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type UploadContentType = (typeof VIDEO_TYPES)[number] | (typeof IMAGE_TYPES)[number];

/** The extension an object key gets; keys never carry the uploader's file name. */
export const CONTENT_TYPE_EXTENSIONS: Readonly<Record<UploadContentType, string>> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Under R2's single-PUT ceiling of about 5 GiB, with room to spare. */
export const MAX_VIDEO_BYTES = 4 * 1024 ** 3;
export const MAX_IMAGE_BYTES = 20 * 1024 ** 2;

/** 批量导出 packs 系列资源 1 to this many into one ZIP. */
export const ZIP_CLIP_LIMIT = 10;
/**
 * Clip bytes one ZIP may hold: under the 4 GiB a classic ZIP can address,
 * with room for its headers. Real dramas are far below (2026-12-04: the
 * largest first ten clips were 410 MB); beyond it 批量导出 is not offered.
 */
export const MAX_ZIP_CLIP_BYTES = 4_000_000_000;

/** The clips 批量导出 takes: the first ZIP_CLIP_LIMIT, in the order 系列资源 numbers them. */
export function zipBatch<T>(clips: readonly T[]): readonly T[] {
  return clips.slice(0, ZIP_CLIP_LIMIT);
}

/** Whether 批量导出 is offered: two clips or more, and their bytes within one ZIP. */
export function canZip(clips: readonly { readonly byteSize: number }[]): boolean {
  return clips.length > 1 && zipBatch(clips).reduce((sum, clip) => sum + clip.byteSize, 0) <= MAX_ZIP_CLIP_BYTES;
}

export const PAGE_SIZE = 24;

/**
 * A calendar day as YYYY-MM-DD, or null for anything else: the wrong shape,
 * a day that does not exist (2026-02-30) or a year outside 2000–2100. What
 * the lookup's listedOn and the /tasks 上架时间 filter go through before
 * reaching a ::date cast, which would throw on them.
 */
export function calendarDay(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? "");
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && year >= 2000 && year <= 2100 ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional()
    .transform((value) => value ?? null);

const optionalCount = (max: number) =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .nullable()
    .optional()
    .transform((value) => value ?? null);

export const dramaInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    titleCn: optionalText(200),
    platform: z.string().trim().toLowerCase().regex(SLUG_PATTERN),
    language: z
      .string()
      .trim()
      .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/),
    episodes: optionalCount(2000),
    payStart: optionalCount(2000),
    synopsis: optionalText(4000),
    promoTargetUrl: optionalText(2048).refine(
      (value) => value === null || isHttpsUrl(value),
      { message: "https_required" },
    ),
    promoCodeParam: optionalText(32).refine(
      (value) => value === null || /^[A-Za-z0-9_]{1,32}$/.test(value),
      { message: "invalid_param" },
    ),
    // Optional so a form opened before these existed still saves.
    audience: z
      .enum(DRAMA_AUDIENCES)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
    genre: optionalText(32)
      .transform((value) => value?.toLowerCase() ?? null)
      .refine((value) => value === null || SLUG_PATTERN.test(value), { message: "invalid_genre" })
      .refine((value) => value === null || !AUDIENCE_WORDS.has(value), { message: "genre_is_audience" }),
    // Left out, an edit keeps the tags the drama has (an import's, say).
    tags: z.array(z.string().trim().min(1).max(40)).max(MAX_TAGS).optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.payStart === null ||
      value.episodes === null ||
      value.payStart <= value.episodes,
    { message: "pay_start_after_last_episode", path: ["payStart"] },
  );
export type DramaInput = z.infer<typeof dramaInputSchema>;

/** 查剧: what the operator types on /admin/tasks. */
export const dramaLookupSchema = z
  .object({
    platform: z.enum(LOOKUP_PLATFORMS),
    title: z.string().trim().min(1).max(200).transform((value) => value.replace(/\s+/g, " ")),
    language: z
      .enum(LOOKUP_LANGUAGES)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
  })
  .strict();
export type DramaLookup = z.infer<typeof dramaLookupSchema>;

/** 用这部: the same query plus which of its results to list. */
export const dramaImportSchema = z
  .object({
    platform: z.enum(LOOKUP_PLATFORMS),
    title: z.string().trim().min(1).max(200).transform((value) => value.replace(/\s+/g, " ")),
    language: z
      .enum(LOOKUP_LANGUAGES)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
    platformDramaId: z.string().regex(PLATFORM_DRAMA_ID),
  })
  .strict();
export type DramaImport = z.infer<typeof dramaImportSchema>;

export const dramaStatusInputSchema = z
  .object({
    status: z.enum(DRAMA_STATUSES),
    // Change only a drama now in one of these (the clip expert: publish a draft, never a take-down).
    onlyFrom: z.array(z.enum(DRAMA_STATUSES)).min(1).max(DRAMA_STATUSES.length).optional(),
  })
  .strict();

/**
 * 内容分类 (and optionally a genre) for one drama, from the clip expert's
 * upload or an admin. Only fills what the drama does not have yet, unless
 * overwrite says the operator asked for a change.
 */
export const dramaCategoryInputSchema = z
  .object({
    audience: z.enum(DRAMA_AUDIENCES),
    genre: optionalText(32)
      .transform((value) => value?.toLowerCase() ?? null)
      .refine((value) => value === null || SLUG_PATTERN.test(value), { message: "invalid_genre" })
      .refine((value) => value === null || !AUDIENCE_WORDS.has(value), { message: "genre_is_audience" }),
    overwrite: z.boolean().optional().default(false),
  })
  .strict();
export type DramaCategoryInput = z.infer<typeof dramaCategoryInputSchema>;

/** A clip's 推荐文案 at most this long: TikTok's caption limit. The SQL check repeats it. */
export const MAX_CAPTION = 2200;
/** At most this many hashtags under a clip. The SQL check repeats it. */
export const MAX_HASHTAGS = 30;
/** One hashtag, stored without its #: letters (any script), digits and _, as TikTok and Instagram link them. */
const HASHTAG = /^[\p{L}\p{M}\p{N}_]{1,100}$/u;

/**
 * Hashtags as an admin types or pastes them: "#FamilyLove #WitchPact",
 * "FamilyLove, WitchPact" or one per line. Each loses its # (or a full-width
 * ＃); a repeat in another case is dropped, the first spelling kept. What is
 * not a hashtag (a dash, an emoji, "#") comes back in `invalid`, unchanged.
 */
export function parseHashtags(text: string): { readonly tags: readonly string[]; readonly invalid: readonly string[] } {
  const tags: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const word of text.split(/[\s,，、;；]+/u)) {
    if (word === "") continue;
    const tag = word.replace(/^[#＃]+/u, "");
    if (!HASHTAG.test(tag)) {
      invalid.push(word);
      continue;
    }
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return { tags, invalid };
}

/**
 * A caption pasted whole, hashtags and all, split in two: the trailing lines
 * made only of #words become hashtags, the rest is the caption. A # inside a
 * sentence stays in it. Blank lines at either end are dropped.
 */
export function splitCaption(text: string): { readonly caption: string; readonly hashtags: string } {
  const lines = text.replace(/\r\n?/g, "\n").trimEnd().split("\n");
  const tagLines: string[] = [];
  for (;;) {
    const last = lines.at(-1);
    if (last === undefined) break;
    const words = last.trim().split(/\s+/u).filter((word) => word !== "");
    if (words.length > 0 && !words.every((word) => /^[#＃]\S/u.test(word))) break;
    lines.pop();
    if (words.length > 0) tagLines.unshift(words.join(" "));
  }
  return { caption: lines.join("\n").trim(), hashtags: tagLines.join(" ") };
}

/** 推荐文案 as a request sends it: trimmed, empty clears it, counted in characters as Postgres counts them. */
const captionField = z
  .string()
  .max(MAX_CAPTION * 2)
  .nullable()
  .optional()
  .transform((value) => (value === undefined ? undefined : value === null ? null : value.trim() || null))
  .refine((value) => value == null || [...value].length <= MAX_CAPTION, { message: "caption_too_long" });

/** Hashtags as a request sends them, already split with parseHashtags; a # left on is dropped. */
const hashtagsField = z
  .array(
    z
      .string()
      .trim()
      .transform((tag) => tag.replace(/^[#＃]+/u, ""))
      .refine((tag) => HASHTAG.test(tag), { message: "hashtag_invalid" }),
  )
  .max(MAX_HASHTAGS)
  .optional();

export const uploadRequestSchema = z
  .object({
    purpose: z.enum(["cover", "asset"]),
    title: optionalText(200),
    clipType: z
      .enum(CLIP_TYPES)
      .nullable()
      .optional()
      .transform((value) => value ?? null),
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum([...VIDEO_TYPES, ...IMAGE_TYPES]),
    byteSize: z.number().int().min(1),
    // The clip's 推荐文案, written in the upload box; a cover ignores them.
    caption: captionField,
    hashtags: hashtagsField,
  })
  .strict()
  .refine(
    (value) =>
      value.purpose === "asset" ||
      (IMAGE_TYPES as readonly string[]).includes(value.contentType),
    { message: "cover_must_be_image", path: ["contentType"] },
  )
  .refine(
    (value) =>
      value.byteSize <=
      (isVideoType(value.contentType) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES),
    { message: "too_large", path: ["byteSize"] },
  );
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

export const uploadCompleteSchema = z.union([
  z
    .object({
      purpose: z.literal("asset"),
      assetId: z.string().uuid(),
      // Set when the browser managed to cut and upload a still; optional so a
      // page opened before posters existed still completes its upload.
      posterKey: z.string().min(1).max(512).optional(),
    })
    .strict(),
  z
    .object({ purpose: z.literal("cover"), objectKey: z.string().min(1).max(512) })
    .strict(),
]);


/**
 * An admin retagging, renaming or writing a clip's 推荐文案: any of the fields;
 * a null type clears it, an empty caption clears it, an empty list clears the
 * hashtags. The editor sends hashtags already split with parseHashtags.
 */
export const assetUpdateSchema = z
  .object({
    clipType: z.enum(CLIP_TYPES).nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    caption: captionField,
    hashtags: hashtagsField,
  })
  .strict()
  .refine(
    (value) =>
      value.clipType !== undefined ||
      value.title !== undefined ||
      value.caption !== undefined ||
      value.hashtags !== undefined,
    { message: "nothing_to_change" },
  );
export type AssetUpdate = z.infer<typeof assetUpdateSchema>;

/**
 * A claim needs no input: the drama is in the path and the channel is always
 * "all". A named channel is still accepted, and ignored, so a page opened
 * before the one-link change can still claim while a deploy rolls out.
 */

export const claimInputSchema = z
  .object({ channel: z.enum(PROMO_CHANNELS).optional() })
  .strict();

export const accountInputSchema = z
  .object({
    platform: z.enum(ACCOUNT_PLATFORMS),
    // A handle like @name or a profile URL; whichever the promoter has.
    handle: z.string().trim().min(1).max(200),
  })
  .strict();
export type AccountInput = z.infer<typeof accountInputSchema>;

export const accountReviewSchema = z
  .object({ status: z.enum(["whitelisted", "rejected"]) })
  .strict();

export function isVideoType(contentType: string): boolean {
  return contentType.startsWith("video/");
}

/**
 * A link the database will take as written: the CHECKs on dramas want a
 * literal lowercase "https://" and no whitespace, while URL also parses
 * "HTTPS://x" and "https:x". Either form would pass here and then fail the
 * insert as a 503, so the raw string must match too.
 */
export function isHttpsUrl(value: string): boolean {
  if (!/^https:\/\/\S+$/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "";
  } catch {
    return false;
  }
}

/** Codes are 8 characters of this alphabet: lowercase, no 0/o/1/l/i. */
export const PROMO_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const PROMO_CODE_PATTERN = /^[a-hjkmnp-z2-9]{8}$/;

export function normalizePromoCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toLowerCase();
  return PROMO_CODE_PATTERN.test(code) ? code : null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
