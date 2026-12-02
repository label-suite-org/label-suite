"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Search,
} from "lucide-react";
import { ReleaseDeleteButton, ReleaseEditButton } from "./ReleaseActionButtons";
import { ReleaseCreateDialog } from "./ReleaseCreateDialog";
import type { Release } from "./ReleaseForm";
import type { ReleaseRosterRow } from "../../server/releases";
import { resolveFileUrl } from "../../lib/storage-client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
type FilterMode = "all" | "upcoming" | "ready" | "attention" | "released";
type SortMode = "date" | "readiness" | "budget" | "title";

const RELEASES_PER_PAGE = 24;
const COVER_SIZE = 800;

function dateLabel(value: string | null): string {
  if (!value) return "No date";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

function daysUntil(value: string | null): number | null {
  if (!value) return null;
  const target = new Date(`${value}T00:00:00`).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target - today.getTime()) / 86_400_000);
}

function readiness(row: ReleaseRosterRow): number {
  const checks = [
    Boolean(row.artist_id),
    Boolean(row.release_date),
    Boolean(row.format),
    Boolean(row.upc_ean),
    Boolean(row.cover_art_url),
    row.track_count > 0,
    row.track_count > 0 && row.ready_track_count === row.track_count,
    row.pitch_count > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function initials(title: string): string {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "R";
}

function normalizedStatus(value: string | null): string {
  const key = (value || "draft").toLowerCase().replace(/[\s-]+/g, "_");
  if (key === "in_production" || key === "production") return "in_production";
  if (key === "scheduled") return "scheduled";
  if (key === "released") return "released";
  if (key === "archived") return "archived";
  return "draft";
}

function statusStyle(row: ReleaseRosterRow): { label: string; variant: React.ComponentProps<typeof Badge>["variant"] } {
  const status = normalizedStatus(row.status);
  if (row.release_ready) return { label: "Ready", variant: "success" };
  if (status === "released") return { label: "Released", variant: "secondary" };
  if (status === "scheduled") return { label: "Scheduled", variant: "secondary" };
  if (status === "in_production") return { label: "In Production", variant: "secondary" };
  if (row.missing_release_fields.length >= 4) return { label: "Setup", variant: "warning" };
  return { label: row.status || "Draft", variant: "secondary" };
}

function nextAction(row: ReleaseRosterRow): string {
  if (!row.artist_id) return "Assign artist";
  if (!row.release_date) return "Set date";
  if (!row.cover_art_url) return "Add cover";
  if (!row.upc_ean) return "Add UPC/EAN";
  if (!row.track_count) return "Add tracks";
  if (row.ready_track_count < row.track_count) return "Finish track readiness";
  if (!row.pitch_count) return "Create DSP pitch";
  if (!row.release_ready) return "Run readiness sweep";
  return "Monitor release";
}

function attentionScore(row: ReleaseRosterRow): number {
  return row.missing_release_fields.length + (row.release_ready ? 0 : 2) + (row.track_count ? 0 : 2);
}

function releaseTimingLabel(value: string | null): string {
  const days = daysUntil(value);
  if (days == null) return "Date to be set";
  if (days < 0) return `${Math.abs(days)}d ago`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `${days}d out`;
}

export function ReleaseRoster({
  releases,
  artists,
  canMutate = true,
}: {
  releases: ReleaseRosterRow[];
  artists: Array<{ id: string; name: string }>;
  canMutate?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sort, setSort] = useState<SortMode>("date");
  const [page, setPage] = useState(1);
  const gridRef = useRef<HTMLUListElement>(null);

  const [routeReady, setRouteReady] = useState(false);
  useEffect(() => {
    const restore = () => {
      const params = new URLSearchParams(window.location.search);
      setQuery(params.get("q") || "");
      const nextFilter = params.get("filter") as FilterMode;
      const nextSort = params.get("sort") as SortMode;
      setFilter(["all", "upcoming", "ready", "attention", "released"].includes(nextFilter) ? nextFilter : "all");
      setSort(["date", "readiness", "budget", "title"].includes(nextSort) ? nextSort : "date");
      const nextPage = Number(params.get("page"));
      setPage(Number.isSafeInteger(nextPage) && nextPage > 0 ? nextPage : 1);
    };
    restore();
    setRouteReady(true);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return releases
      .filter((release) => {
        if (!q) return true;
        return [
          release.title,
          release.artist_name,
          release.format,
          release.status,
          release.upc_ean,
          release.release_missing,
        ].some((value) => (value || "").toLowerCase().includes(q));
      })
      .filter((release) => {
        const days = daysUntil(release.release_date);
        if (filter === "upcoming") return days != null && days >= 0 && normalizedStatus(release.status) !== "released";
        if (filter === "ready") return Boolean(release.release_ready);
        if (filter === "attention") return !release.release_ready || release.missing_release_fields.length > 0;
        if (filter === "released") return normalizedStatus(release.status) === "released";
        return true;
      })
      .sort((a, b) => {
        if (sort === "readiness") return readiness(a) - readiness(b) || attentionScore(b) - attentionScore(a);
        if (sort === "budget") return b.budget_planned - a.budget_planned || a.title.localeCompare(b.title);
        if (sort === "title") return a.title.localeCompare(b.title);
        const aDate = a.release_date ? new Date(`${a.release_date}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
        const bDate = b.release_date ? new Date(`${b.release_date}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY;
        return bDate - aDate || a.title.localeCompare(b.title);
      });
  }, [filter, query, releases, sort]);

  const pageCount = Math.max(1, Math.ceil(visible.length / RELEASES_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * RELEASES_PER_PAGE;

  useEffect(() => {
    if (!routeReady) return;
    const url = new URL(window.location.href);
    for (const [key, value] of [
      ["q", query],
      ["filter", filter === "all" ? "" : filter],
      ["sort", sort === "date" ? "" : sort],
      ["page", currentPage > 1 ? String(currentPage) : ""],
    ]) {
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, "", url);
  }, [query, filter, sort, currentPage, routeReady]);

  function goToPage(nextPage: number) {
    setPage(nextPage);
    gridRef.current?.focus({ preventScroll: true });
    gridRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="space-y-6">
      <section className="border-b border-border pb-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPage(1); }}
              aria-label="Search releases"
              placeholder="Search the record catalog..."
              className="w-full pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Select value={filter} onValueChange={value => { setFilter((value ?? "all") as FilterMode); setPage(1); }} aria-label="Filter releases by status" className="max-sm:w-full" options={[{ value: "all", label: "All records" }, { value: "upcoming", label: "Upcoming" }, { value: "ready", label: "Ready" }, { value: "attention", label: "Needs care" }, { value: "released", label: "Released" }]} />
            <Select value={sort} onValueChange={value => { setSort((value ?? "date") as SortMode); setPage(1); }} aria-label="Sort releases" className="max-sm:w-full" options={[{ value: "date", label: "Release date" }, { value: "readiness", label: "Most urgent" }, { value: "budget", label: "Budget" }, { value: "title", label: "Title" }]} />
            {canMutate ? <ReleaseCreateDialog artists={artists} parentReleases={releases} /> : <ReadOnlyNotice />}
          </div>
        </div>
      </section>

      {visible.length ? (
        <div className="@container space-y-6">
          <ul
            ref={gridRef}
            role="list"
            aria-label="Release artwork"
            tabIndex={-1}
            className="grid scroll-mt-20 grid-cols-2 items-start gap-x-3 gap-y-6 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring @min-[36rem]:grid-cols-3 @min-[36rem]:gap-x-6 @min-[56rem]:grid-cols-4 @min-[76rem]:grid-cols-5"
          >
            {visible.slice(pageStart, pageStart + RELEASES_PER_PAGE).map((release, index) => (
              <ReleaseTile key={release.id} release={release} artists={artists} parentReleases={releases} canMutate={canMutate} eager={currentPage === 1 && index < 4} />
            ))}
          </ul>
          {pageCount > 1 && (
            <nav aria-label="Release pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground" role="status">{pageStart + 1}–{Math.min(pageStart + RELEASES_PER_PAGE, visible.length)} of {visible.length} releases</p>
              <div className="flex gap-2">
                <Button variant="outline" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Previous</Button>
                <Button variant="outline" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>Next</Button>
              </div>
            </nav>
          )}
        </div>
      ) : (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-foreground">{releases.length ? "No releases match this catalog view." : "No releases yet."}</p>
          <p className="mt-1 text-sm text-muted-foreground">{releases.length ? "Adjust search or filters to bring the records back." : "Create the first release to connect tracks, budgets, DSP pitches, and royalty records."}</p>
          {releases.length > 0 && <Button variant="outline" className="mt-4" onClick={() => { setQuery(""); setFilter("all"); setPage(1); }}>Clear filters</Button>}
        </div>
      )}
    </div>
  );
}

function ReleaseTile({
  release,
  artists,
  parentReleases,
  canMutate,
  eager,
}: {
  release: ReleaseRosterRow;
  artists: Array<{ id: string; name: string }>;
  parentReleases: ReleaseRosterRow[];
  canMutate: boolean;
  eager: boolean;
}) {
  const titleId = useId();
  const artistId = useId();
  const infoId = useId();
  const status = statusStyle(release);
  const [dismissed, setDismissed] = useState(false);

  return (
    <li className="min-w-0">
      <a
        href={`/releases/${release.id}`}
        aria-labelledby={titleId}
        aria-describedby={`${artistId} ${infoId}`}
        className="group grid min-w-0 grid-cols-1 gap-y-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        onBlur={() => setDismissed(false)}
        onPointerEnter={() => setDismissed(false)}
        onKeyDown={(event) => { if (event.key === "Escape") setDismissed(true); }}
      >
        <div className="col-start-1 row-start-1 aspect-square overflow-hidden rounded-lg bg-muted">
          <ReleaseCoverImage key={release.cover_art_url} release={release} eager={eager} />
        </div>
        <div className="col-start-1 row-start-2 min-w-0 space-y-0.5">
          <h2 id={titleId} className="text-base font-semibold leading-snug break-words group-hover:underline">{release.title}</h2>
          <p id={artistId} className="break-words text-sm text-muted-foreground">{release.artist_name || "No artist"}</p>
        </div>
        <div id={infoId} className={`col-start-1 row-start-3 self-end space-y-2 text-xs text-muted-foreground pointer-fine:row-start-1 pointer-fine:z-10 pointer-fine:rounded-b-lg pointer-fine:bg-black/85 pointer-fine:p-3 pointer-fine:text-white pointer-fine:opacity-0 motion-safe:pointer-fine:transition-opacity motion-safe:pointer-fine:duration-200 ${dismissed ? "" : "pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-visible:opacity-100 motion-safe:pointer-fine:group-hover:duration-500 motion-safe:pointer-fine:group-focus-visible:duration-300"}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={status.variant}>{status.label}</Badge>
            <span>{release.format || "No format"}</span>
          </div>
          <p>{dateLabel(release.release_date)}</p>
          <p className="flex items-start gap-1.5 font-medium">
            {release.release_ready ? <CheckCircle2 className="mt-px size-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />}
            {nextAction(release)}
          </p>
        </div>
      </a>
      <Accordion className="mt-1">
        <AccordionItem value="details">
          <AccordionTrigger headingLevel={3} className="min-h-11 py-1.5 pointer-fine:min-h-8">Details <span className="sr-only">for {release.title}</span></AccordionTrigger>
          <AccordionContent className="space-y-3">
            <p className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
              {dateLabel(release.release_date)} · {releaseTimingLabel(release.release_date)}
            </p>
            <p className="text-xs text-muted-foreground">{readiness(release)}% metadata complete · {release.ready_track_count} of {release.track_count} tracks ready{release.catalog_number ? ` · ${release.catalog_number}` : ""}</p>
            {canMutate && <div className="flex flex-wrap gap-2">
              <ReleaseEditButton release={release as Release} artists={artists} parentReleases={parentReleases} />
              <ReleaseDeleteButton release={release as Release} />
            </div>}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </li>
  );
}

function ReadOnlyNotice() {
  return <span className="text-sm text-muted-foreground">Read-only for your role</span>;
}

function ReleaseCoverImage({ release, eager }: { release: ReleaseRosterRow; eager: boolean }) {
  const cover = release.cover_art_url;
  const [src, setSrc] = useState(() => isUsableRemoteImageUrl(cover) ? cover : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!cover || /^https?:\/\//i.test(cover)) return;
    let cancelled = false;
    resolveFileUrl(cover, COVER_SIZE).then(
      (url) => { if (!cancelled) setSrc(url); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, [cover]);

  if (src && !failed) {
    return (
      <img
        ref={(image) => {
          // An eager image can fail before React hydrates and attaches onError.
          if (image?.complete && image.naturalWidth === 0) setFailed(true);
        }}
        src={src}
        alt=""
        width={COVER_SIZE}
        height={COVER_SIZE}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="h-full w-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-muted-foreground">
      <span className="text-3xl font-semibold tracking-tight" aria-hidden="true">{initials(release.title)}</span>
      <span className="text-xs">{cover ? "Cover preview unavailable" : "No cover yet"}</span>
    </div>
  );
}

function isUsableRemoteImageUrl(value: string | null | undefined): value is string {
  if (!value || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    // Airtable attachment URLs expire; attempting to render stale imports creates noisy 410s.
    return !url.hostname.endsWith("airtableusercontent.com");
  } catch {
    return false;
  }
}
