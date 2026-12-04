// @input  -- locale and drama id params; the task database; the verified session; R2 for the cover
// @output -- one published drama laid out like RS Boost's resource page: cover, title, chips, 上线时间 (the theater's day, when known) · 共 N 集 · 前 M 集免费, synopsis; numbered free clip downloads with 全部下载 beside them (every clip, one after another, when there are two or more) and previews, each with its 推荐文案 and hashtags to copy when it has them; the 推广链接 and 资源推广链接 (made for a signed-in visitor as the page opens, no 口令) and a link to the drama page the first opens, while PROMO_LINKS_VISIBLE is on; how it works (with a link to 我的推广 while PROMOTER_PAGES_VISIBLE is on); the episode list with paid locks
// @pos    -- /tasks/<id>, where a promoter copies their links and downloads clips
// 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md

import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ClaimPanel } from "@/components/task-center/claim-panel";
import { ClipCaption } from "@/components/task-center/clip-caption";
import { ClipDownloads, DramaChips, DramaFacts, HowTo } from "@/components/task-center/drama-info";
import { DownloadAll } from "@/components/task-center/download-all";
import { siteConfig } from "@/config/site";
import { getServerAuthenticatedUser } from "@/lib/auth/server-auth-user";
import { listClaimsForDrama } from "@/lib/task-center/claims-store";
import { isUuid, MAX_TAGS } from "@/lib/task-center/contracts";
import { clipDownloadHref, formatBytes, platformLabel, promoLink, resourceLink, taskCopy } from "@/lib/task-center/copy";
import { getTaskDb } from "@/lib/task-center/db";
import { getPublishedDrama } from "@/lib/task-center/dramas-store";
import { PROMO_LINKS_VISIBLE, PROMOTER_PAGES_VISIBLE } from "@/lib/task-center/visibility";
import { coverImageUrl, readR2Config } from "@/lib/task-center/r2";
import { localePath } from "@/lib/locale-path";
import { generatePageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; id: string }>;

async function load(id: string) {
  const db = getTaskDb();
  if (db === null || !isUuid(id)) return null;
  try {
    return { db, found: await getPublishedDrama(db, id) };
  } catch (error) {
    console.error("[tasks] detail failed", error);
    return null;
  }
}

export async function generateMetadata({ params }: { params: Params }) {
  const { locale, id } = await params;
  const copy = taskCopy(locale);
  const loaded = await load(id);
  const drama = loaded?.found?.drama;
  return generatePageMetadata({
    title: drama ? (locale === "zh" && drama.titleCn ? drama.titleCn : drama.title) : copy.tasksTitle,
    description: drama?.synopsis?.slice(0, 160) ?? copy.tasksSubtitle,
    locale,
    path: `/tasks/${id}`,
    noIndex: true,
  });
}

export default async function TaskDetailPage({ params }: { params: Params }) {
  const { locale, id } = await params;
  const copy = taskCopy(locale);
  const loaded = await load(id);
  if (loaded === null) {
    // Malformed ids are simply not pages; an outage is said plainly.
    if (!isUuid(id)) notFound();
    return (
      <section className="bg-brand-bg px-6 pt-14 pb-24 md:px-8">
        <p className={`mx-auto max-w-4xl ${NOTE}`}>{copy.unavailable}</p>
      </section>
    );
  }
  if (loaded.found === null) notFound();
  const { drama, assets } = loaded.found;

  const user = await getServerAuthenticatedUser().catch(() => ({ status: "unavailable" as const }));
  const signedIn = user.status === "authenticated";
  // Only the "all" claim is this drama's one pair of links; per-channel codes
  // from before are listed on /promotions (while that page is shown).
  let code: string | null = null;
  if (PROMO_LINKS_VISIBLE && user.status === "authenticated") {
    const claims = await listClaimsForDrama(loaded.db, user.userId, drama.id).catch(() => []);
    code = claims.find((claim) => claim.channel === "all")?.code ?? null;
  }
  const here = localePath(locale, `/tasks/${drama.id}`);
  const signInHref = `/api/auth/google/start?next=${encodeURIComponent(here)}`;
  const r2 = readR2Config();
  const coverUrl = r2 !== null && drama.coverKey !== null ? coverImageUrl(r2, drama.coverKey) : null;
  const title = locale === "zh" && drama.titleCn ? drama.titleCn : drama.title;
  const subtitle = locale === "zh" ? (drama.titleCn ? drama.title : null) : drama.titleCn;

  const initialLink =
    code === null
      ? null
      : { link: promoLink(siteConfig.url, code), resourceLink: resourceLink(siteConfig.url, code) };

  return (
    <section className="bg-brand-bg px-6 pt-10 pb-24 md:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href={localePath(locale, "/tasks")} className="text-[13.5px] text-brand-accent-text hover:underline">
          ← {copy.back}
        </Link>

        <div className="mt-6 grid gap-8 md:grid-cols-[220px_1fr]">
          <div className="aspect-[3/4] overflow-hidden rounded-card border border-brand-border-card bg-brand-panel-raised">
            {coverUrl !== null && <img src={coverUrl} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="space-y-3">
            <h1 className="text-page-title text-text-dark-primary">{title}</h1>
            {subtitle && <p className="text-[15px] text-text-dark-secondary">{subtitle}</p>}
            <DramaChips
              locale={locale}
              language={drama.language}
              audience={drama.audience}
              genre={drama.genre}
              tags={drama.tags}
              max={MAX_TAGS}
            />
            <DramaFacts locale={locale} launchedOn={drama.launchedOn} episodes={drama.episodes} payStart={drama.payStart} />
            <p className="text-[13px] text-text-dark-secondary">
              {copy.platform} {platformLabel(drama.platform, locale)} · {copy.promoters(drama.promoterCount)}
            </p>
            {drama.synopsis && (
              <div className="pt-2">
                <h2 className="sr-only">{copy.synopsis}</h2>
                <p className="text-[14.5px] leading-[1.7] whitespace-pre-line text-text-dark-secondary">{drama.synopsis}</p>
              </div>
            )}
          </div>
        </div>

        <div className="mt-10">
          <h2 className={H2}>{copy.clips}</h2>
          {assets.length === 0 ? (
            <p className={`mt-3 ${NOTE}`}>{copy.noClips}</p>
          ) : !signedIn ? (
            <p className={`mt-3 ${NOTE}`}>
              {copy.signInForClips}{" "}
              <a href={signInHref} className="text-brand-accent-text hover:underline">
                {copy.signIn}
              </a>
            </p>
          ) : (
            <>
              <p className="mt-2 text-[14px] text-text-dark-secondary">{copy.clipsBody}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <ClipDownloads locale={locale} clips={assets} />
                <DownloadAll locale={locale} clips={assets} />
              </div>
              {assets.length > 1 && <p className="mt-2 text-[12.5px] text-text-dark-secondary">{copy.downloadAllNote}</p>}
              <details className="mt-5">
                <summary className="cursor-pointer text-[14px] text-brand-accent-text">{copy.previewClips}</summary>
                <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {assets.map((asset, index) => (
                    <li key={asset.id} className="overflow-hidden rounded-card border border-brand-border-card bg-brand-panel">
                      {asset.kind === "video" ? (
                        <video
                          controls
                          preload="none"
                          className="aspect-[9/16] max-h-90 w-full bg-brand-panel-sunken"
                          src={`/api/tasks/assets/${asset.id}`}
                        />
                      ) : (
                        <img src={`/api/tasks/assets/${asset.id}`} alt="" loading="lazy" className="w-full" />
                      )}
                      <div className="flex items-center justify-between gap-3 p-4 text-[13.5px]">
                        <span className="min-w-0 truncate text-text-dark-primary">
                          <span className="mr-2 font-mono text-text-dark-secondary">{index + 1}</span>
                          {asset.title}
                        </span>
                        <a
                          href={clipDownloadHref(asset.id, index + 1)}
                          className="shrink-0 text-brand-accent-text hover:underline"
                        >
                          {copy.download} · {formatBytes(asset.byteSize)}
                        </a>
                      </div>
                      {(asset.caption !== null || asset.hashtags.length > 0) && (
                        <div className="px-4 pb-4">
                          <ClipCaption locale={locale} caption={asset.caption} hashtags={asset.hashtags} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </div>

        {PROMO_LINKS_VISIBLE && (
          <div className="mt-10 rounded-card border border-brand-border-card bg-brand-panel p-6">
            <h2 className={H2}>{copy.promote}</h2>
            <p className="mt-2 text-[14px] leading-[1.6] text-text-dark-secondary">{copy.promoteBody}</p>
            <div className="mt-5 max-w-2xl">
              <ClaimPanel
                dramaId={drama.id}
                watchHref={localePath(locale, `/watch/${drama.id}`)}
                locale={locale}
                signedIn={signedIn}
                signInHref={signInHref}
                initialLink={initialLink}
                linkLevel={3}
              />
            </div>
          </div>
        )}

        <div className="mt-10 rounded-card border border-brand-border-card bg-brand-panel p-6">
          <h2 className={H2}>{copy.howTo}</h2>
          <div className="mt-4">
            <HowTo locale={locale} />
          </div>
          {PROMOTER_PAGES_VISIBLE && (
            <p className="mt-4 text-[13.5px]">
              <Link href={localePath(locale, "/promotions")} className="text-brand-accent-text hover:underline">
                {copy.tabPromotions} →
              </Link>
            </p>
          )}
        </div>

        <div className="mt-10">
          <h2 className={H2}>{copy.contents}</h2>
          {drama.episodes === null ? (
            <p className={`mt-3 ${NOTE}`}>{copy.contentsUnknown}</p>
          ) : (
            <>
              <ol className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10">
                {Array.from({ length: drama.episodes }, (_, index) => index + 1).map((episode) => {
                  const locked = drama.payStart !== null && episode >= drama.payStart;
                  return (
                    <li
                      key={episode}
                      className="flex h-10 items-center justify-center gap-1 rounded-[8px] border border-brand-border-card bg-brand-panel font-mono text-[13px] text-text-dark-secondary"
                    >
                      {episode}
                      {locked && <Lock aria-label="locked" className="size-3 text-text-dark-secondary" />}
                    </li>
                  );
                })}
              </ol>
              {drama.payStart !== null && (
                <p className="mt-3 text-[13px] text-text-dark-secondary">{copy.lockedNote}</p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

const H2 = "text-[18px] font-semibold text-text-dark-primary";
const NOTE =
  "rounded-card border border-brand-border-card bg-brand-panel p-6 text-[14px] leading-[1.6] text-text-dark-secondary";
