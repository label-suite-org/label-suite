"use client";

import { Badge } from "@/components/ui/badge";

import { ReleaseDeliveryPanel } from "./ReleaseDeliveryPanel";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  FileAudio,
  Image as ImageIcon,
  MessageCircle,
  Pause,
  Play,
  Volume2,
  X,
} from "lucide-react";
import ReleaseSisensePanel from "../analytics/ReleaseSisensePanel";
import type { ReleaseSisenseSection } from "../../server/analytics";
import type { ReleaseCockpit } from "../../server/analytics-command-center-core";
import { resolveFileUrl } from "../../lib/storage-client";
import { formatUtcDate } from "../../lib/utc-format";
import { BudgetBucketSummary, type BudgetItemWithCategory } from "../budget/BudgetBucketSummary";
import { DspPitchForm } from "../pitches/DspPitchForm";
import type { Track } from "../tracks/TrackActionButtons";
import { ReleaseDeleteButton, ReleaseEditButton } from "./ReleaseActionButtons";
import { ReleaseFieldCorrection } from "./ReleaseFieldCorrection";
import type { ReleaseReadinessSnapshot } from "../../server/release-correction";
import { ReleaseOperationsBrief } from "./ReleaseOperationsBrief";
import { ReleaseTimeline } from "./ReleaseTimeline";
import type { Release } from "./ReleaseForm";
import type { ReleaseTimeline as ReleaseTimelineData } from "../../server/release-timeline-core";
import { buildReleaseOperationsBrief, type ReleaseBriefActionKey } from "../../server/release-operations-brief-core";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/ConfirmDialog";
interface ReleaseDetail extends Release {
  release_ready?: boolean | null;
  updated_at?: string | Date | null;
  artist_name?: string | null;
}

interface TrackRow extends Track {
  track_ready?: boolean | null;
  track_missing?: string | null;
  clearance_progress?: number | null;
  clearance_pub?: number | null;
  clearance_master?: number | null;
}

interface PitchRow {
  id: string;
  platform: string | null;
  status: string | null;
  sent_date: string | null;
  response: string | null;
}

interface SamplyReviewState {
  project: {
    id: string;
    remoteProjectId: string;
    remoteProjectName: string | null;
    uploadEnabled: boolean;
    primaryPlayerId: string | null;
  } | null;
  player: {
    id: string;
    remotePlayerId: string;
    name: string;
    playerType: string;
    embedUrl: string;
    shareUrl: string | null;
    public: boolean;
    downloadsEnabled: boolean;
    commentsEnabled: boolean;
    quality: string | null;
  } | null;
  fileCount: number;
  lastSyncedAt: string | null;
  artworkUrl: string | null;
  inventory: Array<{
    id: string;
    trackId: string | null;
    trackTitle: string | null;
    position: number | null;
    version: string | null;
    remoteBoxId: string;
    remoteStackId: string | null;
    fileName: string;
    duration: number | null;
    audioUrl: string | null;
    syncStatus: string;
    lastSyncedAt: string | null;
  }>;
}

interface SamplyProjectOption {
  id: string;
  name: string;
  creatorEmail: string | null;
  uploadEnabled: boolean;
  size: number;
  timeModified: number | null;
  linkedReleaseId: string | null;
  linkedReleaseTitle: string | null;
}

interface Props {
  initialSearch?: string;
  readiness?: ReleaseReadinessSnapshot | null;
  release: ReleaseDetail;
  tracks: TrackRow[];
  budgetItems: BudgetItemWithCategory[];
  pitches: PitchRow[];
  works: Array<{ id: string; title: string; isrc: string | null }>;
  artists: Array<{ id: string; name: string }>;
  cockpit: ReleaseCockpit | null;
  sisense?: ReleaseSisenseSection | null;
  samplyReview: SamplyReviewState | null;
  canManage: boolean;
  timeline: ReleaseTimelineData | null;
  parentReleases: Array<{ id: string; title: string; format?: string | null }>;
  campaigns: Array<{
    id: string;
    campaign_name: string;
    campaign_type: string | null;
    status: string | null;
    start_date: string | null;
    end_date: string | null;
    owner: string | null;
    budget_planned: number | null;
    performance_rating: number | null;
    main_platform: string | null;
    artist_name: string | null;
  }>;
  documents: Array<{
    id: string;
    name: string;
    doc_type: string | null;
    status: string | null;
    file_link: string | null;
    created_at: Date | null;
  }>;
  mediaAssets: Array<{
    id: string;
    asset_name: string;
    asset_type: string | null;
    version: string | null;
    approval_status: string | null;
    delivery_status: string | null;
    file_link: string | null;
    date_uploaded: string | null;
  }>;
  /** Workspace zone for date-times; the panels default it. */
  timeZone?: string;
}

type FixKey = "cover" | "upc" | "date" | "format" | "tracks" | "track-readiness" | "pitch" | "analytics";
type ReleaseOverviewFixFocus = Extract<FixKey, "cover" | "upc" | "date" | "format">;

type ParsedReleaseRoute = {
  section: ReleaseSection;
  focus: ReleaseOverviewFixFocus | null;
};

interface ReviewSelection {
  track: TrackRow | null;
  version: SamplyReviewState["inventory"][number];
}

interface SamplyReviewComment {
  id: string;
  message: string;
  completed: boolean;
  audioTimestamp: number | null;
  audioTimestampEnd: number | null;
  timeCreated: number | null;
  timeModified: number | null;
}

const WAVEFORM_BAR_COUNT = 220;
const COVER_FORM_FOCUS_ID = "release-cover-input";

type ReleaseSection = "overview" | "tracks" | "timeline" | "campaigns" | "budget" | "assets" | "analytics" | "details";

const RELEASE_SECTIONS: Array<{ key: ReleaseSection; label: string; description: string }> = [
  { key: "overview", label: "Overview", description: "Readiness and next actions" },
  { key: "tracks", label: "Tracks & rights", description: "Tracklist, review audio, and readiness" },
  { key: "timeline", label: "Timeline", description: "Milestones, tasks, and phase budget" },
  { key: "campaigns", label: "Campaigns", description: "Linked promotion and channels" },
  { key: "budget", label: "Budget", description: "Spend plan and DSP pitches" },
  { key: "assets", label: "Assets & delivery", description: "Release-linked files and manual delivery" },
  { key: "analytics", label: "Analytics", description: "Scoped performance data" },
  { key: "details", label: "Details", description: "Checks, evidence, and release administration" },
];

export function ReleaseWorkspace({
  initialSearch = "",
  release: initialRelease,
  readiness: initialReadiness = null,
  tracks,
  budgetItems,
  pitches,
  works,
  artists,
  cockpit,
  sisense = null,
  samplyReview: initialSamplyReview,
  canManage,
  timeline,
  parentReleases,
  campaigns,
  documents,
  mediaAssets,
  timeZone,
}: Props) {
  const [release, setRelease] = useState<ReleaseDetail>({ ...initialRelease, ...initialReadiness?.release,
    release_ready: initialReadiness?.readiness.isReady ?? initialRelease.release_ready });
  const [readiness, setReadiness] = useState(initialReadiness);
  const [routeSearch, setRouteSearch] = useState(initialSearch);
  const [fromToday, setFromToday] = useState(() => new URLSearchParams(initialSearch).get("returnTo") === "today");
  const correctionDirty = useRef(false);
  const scheduleDirty = useRef(false);
  const correctionTrigger = useRef<HTMLElement | null>(null);
  const currentLocation = useRef("");
  const onCorrectionDirty = useCallback((dirty: boolean) => { correctionDirty.current = dirty; }, []);
  const onScheduleDirty = useCallback((dirty: boolean) => { scheduleDirty.current = dirty; }, []);
  const [confirm, dialog] = useConfirm();
  const confirmDeparture = () => confirm(scheduleDirty.current
    ? { title: "Leave the schedule?", description: "Unsaved edits will be discarded; an in-flight save may still complete.", confirmLabel: "Discard changes", cancelLabel: "Keep editing", destructive: true }
    : { title: "Leave this correction?", description: "Unsaved input will be discarded; an in-flight save may still complete.", confirmLabel: "Discard changes", cancelLabel: "Keep editing", destructive: true });
  const acceptReadiness = (snapshot: ReleaseReadinessSnapshot) => {
    setReadiness(snapshot);
    setRelease(current => ({ ...current, ...snapshot.release, release_ready: snapshot.readiness.isReady }));
  };
  const [activeFix, setActiveFix] = useState<FixKey | null>(null);
  const [activeSection, setActiveSection] = useState<ReleaseSection>(() => routeFromLocation(initialSearch, "").section);
  const [pendingSectionFocus, setPendingSectionFocus] = useState<ReleaseOverviewFixFocus | null>(null);
  const [pitchOpen, setPitchOpen] = useState(false);
  const [samplyReview, setSamplyReview] = useState<SamplyReviewState | null>(initialSamplyReview);
  const [reviewSelection, setReviewSelection] = useState<ReviewSelection | null>(null);
  const [reviewComments, setReviewComments] = useState<SamplyReviewComment[]>([]);
  const [reviewCommentsLoading, setReviewCommentsLoading] = useState(false);
  const [reviewCommentsError, setReviewCommentsError] = useState("");
  const [reviewAudioError, setReviewAudioError] = useState("");
  const [reviewWaveformRequested, setReviewWaveformRequested] = useState(false);
  const [reviewWaveformPeaks, setReviewWaveformPeaks] = useState<number[]>([]);
  const [reviewWaveformLoading, setReviewWaveformLoading] = useState(false);
  const [reviewWaveformError, setReviewWaveformError] = useState("");
  const [reviewAutoplay, setReviewAutoplay] = useState(false);
  const [reviewPlaying, setReviewPlaying] = useState(false);
  const [reviewCurrentTime, setReviewCurrentTime] = useState(0);
  const [reviewDuration, setReviewDuration] = useState(0);
  const reviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const reviewTrigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const applyLocation = () => {
      currentLocation.current = window.location.href;
      correctionTrigger.current = null;
      setRouteSearch(window.location.search);
      setFromToday(new URLSearchParams(window.location.search).get("returnTo") === "today");
      const route = routeFromLocation(window.location.search, window.location.hash);
      setActiveSection(route.section);
      setActiveFix(route.section === "overview" || route.section === "details" ? route.focus : null);
      setPendingSectionFocus(route.section === "overview" || route.section === "details" ? route.focus : null);
    };
    let bypassHref: string | null = null;
    const applyRoute = async () => {
      const target = window.location.href;
      if (target === currentLocation.current) return;
      if (bypassHref === target) {
        // The user confirmed the departure; the history entry we restored sits directly before the target.
        bypassHref = null;
        currentLocation.current = target;
        applyLocation();
        return;
      }
      if (scheduleDirty.current || correctionDirty.current) {
        // The browser has already navigated: keep the user's place and draft while they decide, then return to the target without adding a history entry.
        window.history.pushState(null, "", currentLocation.current);
        if (!(await confirmDeparture())) return;
        bypassHref = target;
        window.history.back();
        return;
      }
      currentLocation.current = target;
      applyLocation();
    };
    applyLocation();
    window.addEventListener("hashchange", applyRoute);
    window.addEventListener("popstate", applyRoute);
    return () => {
      window.removeEventListener("hashchange", applyRoute);
      window.removeEventListener("popstate", applyRoute);
    };
  }, []);

  useEffect(() => {
    if (!pendingSectionFocus || (activeSection !== "overview" && activeSection !== "details")) return;
    const timeout = window.setTimeout(() => {
      setPendingSectionFocus(null);
      const fieldId = releaseFocusId(pendingSectionFocus);
      const element = document.getElementById(fieldId);
      if (!element || !(element instanceof HTMLElement)) return;
      element.scrollIntoView({ behavior: "smooth", block: "start" });
      element.focus();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [activeSection, pendingSectionFocus]);

  useEffect(() => {
    if (!reviewSelection) return;
    const controller = new AbortController();
    setReviewComments([]);
    setReviewCommentsError("");
    setReviewCommentsLoading(true);
    fetch(`/api/releases/${encodeURIComponent(release.id)}/samply/files/${encodeURIComponent(reviewSelection.version.remoteBoxId)}/comments`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not load Samply comments");
        setReviewComments(Array.isArray(data.comments) ? data.comments : []);
      })
      .catch((err: any) => {
        if (err.name !== "AbortError") setReviewCommentsError(err.message || "Could not load Samply comments");
      })
      .finally(() => {
        if (!controller.signal.aborted) setReviewCommentsLoading(false);
      });
    return () => controller.abort();
  }, [release.id, reviewSelection]);

  useEffect(() => {
    if (!reviewSelection) return;
    setReviewCurrentTime(0);
    setReviewDuration(0);
    setReviewAudioError("");
    const audio = reviewAudioRef.current;
    if (!audio || !reviewAutoplay) return;
    void audio.play()
      .then(() => setReviewPlaying(true))
      .catch(() => {
        setReviewPlaying(false);
        setReviewAudioError("Audio playback needs a click, or the Samply download link could not be opened.");
      });
  }, [reviewAutoplay, reviewSelection]);

  useEffect(() => {
    const audioUrl = reviewSelection?.version.audioUrl;
    if (!audioUrl || !reviewWaveformRequested) {
      setReviewWaveformPeaks([]);
      setReviewWaveformLoading(false);
      setReviewWaveformError("");
      return;
    }

    const waveformAudioUrl = audioUrl;
    const controller = new AbortController();
    let audioContext: AudioContext | null = null;
    setReviewWaveformPeaks([]);
    setReviewWaveformError("");
    setReviewWaveformLoading(true);

    async function loadWaveform() {
      try {
        const response = await fetch(waveformAudioUrl, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Waveform audio request failed");
        const audioData = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextClass) throw new Error("Web Audio is unavailable");
        audioContext = new AudioContextClass();
        const decoded = await audioContext.decodeAudioData(audioData.slice(0));
        if (!controller.signal.aborted) {
          setReviewWaveformPeaks(buildWaveformPeaks(decoded, WAVEFORM_BAR_COUNT));
        }
      } catch (err: any) {
        if (err.name !== "AbortError") setReviewWaveformError("Waveform unavailable");
      } finally {
        if (!controller.signal.aborted) setReviewWaveformLoading(false);
        void audioContext?.close().catch(() => {});
      }
    }

    void loadWaveform();
    return () => {
      controller.abort();
      void audioContext?.close().catch(() => {});
    };
  }, [reviewSelection?.version.audioUrl, reviewWaveformRequested]);

  useEffect(() => {
    if (!reviewPlaying) return;
    let frame = 0;
    const syncPlaybackClock = () => {
      const audio = reviewAudioRef.current;
      if (audio) {
        setReviewCurrentTime(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setReviewDuration(audio.duration);
        }
      }
      frame = requestAnimationFrame(syncPlaybackClock);
    };
    frame = requestAnimationFrame(syncPlaybackClock);
    return () => cancelAnimationFrame(frame);
  }, [reviewPlaying, reviewSelection?.version.remoteBoxId]);

  const hasScopedAnalytics = Boolean(
    cockpit?.dataQuality === "current" &&
      (
        cockpit.periods.some((period) => period.streamTotal > 0) ||
        cockpit.leaderboard.some((track) => track.combinedStreams > 0) ||
        cockpit.cities.some((city) => city.streams > 0) ||
        cockpit.playlists.some((playlist) => playlist.streams > 0) ||
        cockpit.shazams.some((row) => row.shazams > 0)
      ),
  );

  const operationsBrief = useMemo(() => {
    const brief = buildReleaseOperationsBrief({
      today: timeline?.today ?? new Date().toISOString().slice(0, 10),
      release: {
        id: release.id,
        title: release.title,
        artistName: release.artist_name ?? null,
        releaseDate: release.release_date ?? null,
        format: release.format ?? null,
        upcEan: release.upc_ean ?? null,
        coverArtUrl: release.cover_art_url ?? null,
        releaseReady: release.release_ready ?? null,
        status: release.status ?? null,
      },
      tracks: tracks.map((track) => ({
        id: track.id,
        title: track.title,
        ready: track.track_ready ?? null,
        missing: track.track_missing ?? null,
        workId: track.work_id ?? null,
      })),
      pitches: pitches.map((pitch) => ({ id: pitch.id, status: pitch.status ?? null })),
      timeline,
      hasScopedAnalytics,
    });
    if (fromToday) {
      for (const item of brief.items) {
        const url = new URL(item.evidence.href, "https://label-suite.invalid");
        if (url.pathname === `/releases/${release.id}` || url.pathname === `/releases/${release.id}/tracks` || (url.pathname.startsWith("/works/") && url.searchParams.get("release") === release.id)) {
          url.searchParams.set("returnTo", "today");
          item.evidence.href = `${url.pathname}${url.search}${url.hash}`;
        }
      }
    }
    return brief;
  }, [fromToday, hasScopedAnalytics, pitches, release, timeline, tracks]);
  const handleFixSelect = async (key: FixKey) => {
    if (key === "pitch") {
      if (await selectSection("budget")) setPitchOpen(true);
    } else if (key === "tracks" || key === "track-readiness") {
      selectSection("tracks");
    } else if (key === "cover" || key === "upc" || key === "date" || key === "format") {
      selectSection(activeSection === "details" ? "details" : "overview", key);
    } else {
      selectSection(key);
    }
  };
  const selectSection = async (section: ReleaseSection, focus?: ReleaseOverviewFixFocus) => {
    const trigger = document.activeElement as HTMLElement | null;
    if ((scheduleDirty.current || correctionDirty.current) && !(await confirmDeparture())) return false;
    if (focus) correctionTrigger.current = trigger;
    setActiveSection(section);
    setActiveFix(section === "overview" || section === "details" ? focus ?? null : null);
    if ((section === "overview" || section === "details") && focus) {
      setPendingSectionFocus(focus);
    } else {
      setPendingSectionFocus(null);
    }
    const search = new URLSearchParams(window.location.search);
    if (section === "overview") {
      search.set("section", "overview");
      if (focus) {
        search.set("focus", focus);
      } else {
        search.delete("focus");
      }
    } else {
      search.set("section", section);
      if (focus) search.set("focus", focus); else search.delete("focus");
    }
    const nextSearch = search.toString();
    setRouteSearch(nextSearch);
    const hash = `#${sectionHash(section)}`;
    window.history.replaceState(null, "", `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${hash}`);
    currentLocation.current = window.location.href;
    return true;
  };
  const handleBriefAction = (key: ReleaseBriefActionKey, evidenceHref?: string) => {
    const navigationTarget = briefActionNavigationTarget(key, evidenceHref);
    if (navigationTarget) {
      window.location.assign(navigationTarget);
      return;
    }
    if (key === "timeline" || key === "analytics") {
      selectSection(key === "timeline" ? "timeline" : "analytics");
      return;
    }
    handleFixSelect(key);
  };
  const handleReviewSelect = (track: TrackRow | null, version: SamplyReviewState["inventory"][number], trigger: HTMLElement) => {
    // Keep the control that opened the dock; switching versions inside an open dock does not replace it.
    if (!reviewSelection) reviewTrigger.current = trigger;
    setReviewAudioError("");
    setReviewWaveformRequested(false);
    setReviewSelection({ track, version });
    setReviewAutoplay(true);
  };
  const handleReviewClose = () => {
    reviewAudioRef.current?.pause();
    setReviewPlaying(false);
    setReviewAutoplay(false);
    setReviewSelection(null);
    const trigger = reviewTrigger.current;
    reviewTrigger.current = null;
    requestAnimationFrame(() => (trigger?.isConnected ? trigger : document.getElementById("release-tab-tracks"))?.focus());
  };
  const toggleReviewPlayback = () => {
    const audio = reviewAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      setReviewAudioError("");
      void audio.play()
        .then(() => setReviewPlaying(true))
        .catch(() => {
          setReviewPlaying(false);
          setReviewAudioError("Could not start audio. The Samply download link may be unavailable or the token may need attention.");
        });
    } else {
      audio.pause();
      setReviewPlaying(false);
    }
  };
  const seekReview = (time: number) => {
    const audio = reviewAudioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, time);
    setReviewCurrentTime(audio.currentTime);
    void audio.play().then(() => setReviewPlaying(true)).catch(() => setReviewPlaying(false));
  };

  const correctionFix = activeFix === "cover" || activeFix === "upc" || activeFix === "date" || activeFix === "format" ? activeFix : null;
  const correctionEditor = correctionFix && (
    <section aria-label="Release action editor" className="border-t border-border pt-5">
      <ReleaseFieldCorrection key={correctionFix} releaseId={release.id}
        field={({ cover: "cover_art_url", upc: "upc_ean", date: "release_date", format: "format" } as const)[correctionFix]}
        fallbackValue={({ cover: release.cover_art_url, upc: release.upc_ean, date: release.release_date, format: release.format })[correctionFix]}
        inputId={releaseFocusId(correctionFix)} initial={readiness} canManage={canManage}
        onSnapshot={acceptReadiness} onDirtyChange={onCorrectionDirty}
        onClose={async () => { if (await selectSection(activeSection)) requestAnimationFrame(() => (correctionTrigger.current?.isConnected ? correctionTrigger.current : document.getElementById(activeSection === "details" ? `release-correct-${correctionFix}` : "release-tab-overview"))?.focus()); }} />
    </section>
  );
  const manageTracksHref = `/releases/${release.id}/tracks${fromToday ? "?returnTo=today" : ""}`;
  const missingCheckCount = readiness?.readiness.missing.length ?? 0;
  const samplyInventory = samplyReview?.inventory ?? [];

  return (
    <div className={cn("min-w-0 space-y-6", reviewSelection && "pb-44 md:pb-24")}>
      {dialog}
      <ReleaseHeader release={release} coverActive={activeFix === "cover"}
        onOpenCover={() => selectSection("overview", "cover")} canManage={canManage}
        artists={artists} parentReleases={parentReleases} />

      <ReleaseSectionNavigation releaseId={release.id} routeSearch={routeSearch}
        activeSection={activeSection} onSelect={selectSection} />

      {activeSection === "overview" && (
        <section id="release-overview" aria-label="Release tracklist" className="scroll-mt-16 space-y-6">
          {readiness && !readiness.readiness.isReady && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-4 py-3">
              <p className="text-sm text-foreground"><span className="font-medium">Needs attention</span> · {readiness.readiness.missing[0] || "Required checks need review"}</p>
              <Button variant="outline" type="button" onClick={() => selectSection("details")}>Review checks</Button>
            </div>
          )}
          {!readiness && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-4 py-3"><p className="text-sm text-muted-foreground">Required checks are unavailable.</p><Button variant="outline" type="button" onClick={() => selectSection("details")}>View details</Button></div>}
          <ReleaseTracklist releaseId={release.id} tracks={tracks} fromToday={fromToday} />
        </section>
      )}
      {activeSection === "overview" && correctionEditor}

      {activeSection === "details" && <>
        <div id="release-details" className="scroll-mt-16"><ReleaseOperationsBrief brief={operationsBrief} onAction={handleBriefAction} /></div>
        <section id="release-readiness" aria-labelledby="release-readiness-heading" className="scroll-mt-16 space-y-4 border-t border-border pt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h2 id="release-readiness-heading" className="text-lg font-semibold tracking-tight">{readiness ? readiness.readiness.isReady ? "Required release checks pass" : "Release needs attention" : "Required checks have not been refreshed"}</h2>
              <p className="text-sm text-muted-foreground">{!readiness
                ? "Required metadata, track audio, and rights checks are unavailable. Open a field to compare the latest record."
                : readiness.readiness.isReady
                  ? "Required metadata, track audio, and rights checks pass."
                  : `${missingCheckCount} required check${missingCheckCount === 1 ? " needs" : "s need"} attention. The operations brief above lists each one with its next action.`}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a href={manageTracksHref} className={SECTION_LINK}>Manage tracks</a>
              {fromToday && <a className="text-sm underline underline-offset-4" href="/today">Back to Today</a>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["cover", "upc", "date", "format"] as const).map(key => <Button id={`release-correct-${key}`} key={key} type="button" variant="outline" aria-pressed={correctionFix === key} onClick={() => selectSection("details", key)}>{canManage ? "Correct" : "Inspect"} {key === "upc" ? "UPC/EAN" : key === "cover" ? "cover art" : key}</Button>)}
            <Button type="button" variant="outline" onClick={() => selectSection("tracks")}>Review track evidence</Button>
          </div>
          {correctionEditor}
        </section>
        <Accordion className="border-y border-border"><AccordionItem value="evidence"><AccordionTrigger>Record evidence</AccordionTrigger><AccordionContent><ReleaseAuthorityPanel release={release} tracks={tracks} works={works} /></AccordionContent></AccordionItem></Accordion>
        <div className="flex justify-end"><ReleaseDeleteButton release={release} /></div>
      </>}

      {activeSection === "timeline" && <div id="release-timeline" className="scroll-mt-4">
        <ReleaseTimeline releaseId={release.id} canManage={canManage} timeline={timeline} initialTaskId={new URLSearchParams(routeSearch).get("task")} returnToToday={fromToday} onDirtyChange={onScheduleDirty} timeZone={timeZone} />
      </div>}

      {activeSection === "tracks" && (
        <section id="release-tracks" aria-labelledby="release-tracks-heading" className="scroll-mt-16 space-y-4">
          <SectionHeader id="release-tracks-heading" title="Track audio and rights" count={tracks.length}>
            <a href={manageTracksHref} className={SECTION_LINK}>Manage tracks</a>
          </SectionHeader>
          <TrackTable
            releaseId={release.id}
            fromToday={fromToday}
            tracks={tracks}
            samplyInventory={samplyInventory}
            activeRemoteBoxId={reviewSelection?.version.remoteBoxId ?? null}
            onReviewSelect={handleReviewSelect}
          />
          <Accordion className="border-y border-border">
            {samplyInventory.length > 0 && (
              <AccordionItem value="samply-recordings">
                <AccordionTrigger>Samply recordings ({samplyInventory.length})</AccordionTrigger>
                <AccordionContent>
                  <p className="text-sm text-muted-foreground">Listen to any version before choosing recordings for the catalogue.</p>
                  <ol className="max-h-96 divide-y divide-border overflow-y-auto border-y border-border">
                    {samplyInventory.map((version) => (
                      <li key={version.remoteBoxId} className="flex items-center gap-3 px-2 py-2">
                        <Button variant="outline" size="icon" aria-label={`Play ${version.fileName}`} disabled={!version.audioUrl}
                          onClick={(event) => handleReviewSelect(tracks.find(track => track.id === version.trackId || track.audio_url === version.audioUrl) ?? null, version, event.currentTarget)}>
                          <Play className="size-4" />
                        </Button>
                        <div className="min-w-0">
                          <p className="break-words text-sm font-medium">{version.fileName}</p>
                          <p className="text-xs text-muted-foreground">{version.trackTitle ?? "Samply recording"}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </AccordionContent>
              </AccordionItem>
            )}
            <AccordionItem value="audio-review">
              <AccordionTrigger>Audio review & Samply setup</AccordionTrigger>
              <AccordionContent>
                <SamplyReviewPanel releaseId={release.id} canManage={canManage} review={samplyReview} onUpdate={setSamplyReview} />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </section>
      )}

      {activeSection === "campaigns" && <ReleaseCampaignsPanel campaigns={campaigns} />}

      {activeSection === "budget" && (
        <div id="release-budget" className="scroll-mt-16 space-y-10">
          <section aria-labelledby="release-budget-heading" className="space-y-4">
            <SectionHeader id="release-budget-heading" title="Spend plan">
              <a href="/budget" className={SECTION_LINK}>Open budgets</a>
            </SectionHeader>
            <BudgetBucketSummary items={budgetItems} />
          </section>
          <section id="dsp-pitches" aria-labelledby="dsp-pitches-heading" className="scroll-mt-4 space-y-4">
            <SectionHeader id="dsp-pitches-heading" title="DSP pitches" count={pitches.length}>
              <Button variant="outline" type="button" onClick={() => setPitchOpen(true)}>Add pitch</Button>
            </SectionHeader>
            <PitchList pitches={pitches} />
          </section>
        </div>
      )}

      {activeSection === "assets" && (
        <div id="release-assets" className="scroll-mt-16 space-y-10">
          <ReleaseDeliveryPanel releaseId={release.id} canManage={canManage} onOpen={() => selectSection("assets")} onInspect={tracks => tracks ? selectSection("tracks") : selectSection("overview", "upc")} timeZone={timeZone} />
          <ReleaseAssetsPanel documents={documents} mediaAssets={mediaAssets} />
        </div>
      )}

      {activeSection === "analytics" && (
        <section id="performance-data" aria-labelledby="performance-data-heading" className="scroll-mt-4 space-y-6">
          <SectionHeader id="performance-data-heading" title="Performance data">
            <span className="text-xs text-muted-foreground">{cockpit?.dataWindow.from ? `${formatDate(cockpit.dataWindow.from)} to ${cockpit.dataWindow.to ? formatDate(cockpit.dataWindow.to) : "now"}` : "No scoped window"}</span>
          </SectionHeader>
          <ReleaseDataPanel cockpit={cockpit} hasScopedAnalytics={hasScopedAnalytics} />
          <ReleaseSisensePanel section={sisense} />
        </section>
      )}

      {pitchOpen && (
        <Modal title="Add DSP pitch" onClose={() => setPitchOpen(false)}>
          <DspPitchForm releaseId={release.id} onClose={() => setPitchOpen(false)} />
        </Modal>
      )}

      {reviewSelection && (
        <ReviewPlaybackDock
          selection={reviewSelection}
          comments={reviewComments}
          commentsLoading={reviewCommentsLoading}
          commentsError={reviewCommentsError}
          audioError={reviewAudioError}
          waveformPeaks={reviewWaveformPeaks}
          waveformLoading={reviewWaveformLoading}
          waveformError={reviewWaveformError}
          waveformRequested={reviewWaveformRequested}
          onLoadWaveform={() => setReviewWaveformRequested(true)}
          audioRef={reviewAudioRef}
          playing={reviewPlaying}
          currentTime={reviewCurrentTime}
          duration={reviewDuration}
          onTogglePlayback={toggleReviewPlayback}
          onSeek={seekReview}
          onClose={handleReviewClose}
          onTimeUpdate={(time) => setReviewCurrentTime(time)}
          onDurationChange={(duration) => setReviewDuration(duration)}
          onPlayingChange={setReviewPlaying}
          onAudioError={() => setReviewAudioError("Could not load audio from Samply. Try syncing the project or checking Samply download permissions.")}
        />
      )}
    </div>
  );
}

function ReleaseAuthorityPanel({
  release,
  tracks,
  works,
}: {
  release: ReleaseDetail;
  tracks: TrackRow[];
  works: Array<{ id: string; title: string; isrc: string | null }>;
}) {
  const linkedTrackCount = tracks.filter((track) => Boolean(track.work_id && works.some((work) => work.id === track.work_id))).length;
  const missingWorkCount = tracks.length - linkedTrackCount;
  const publishingReadyCount = tracks.filter((track) => (track.clearance_pub ?? 0) >= 1).length;
  const masterReadyCount = tracks.filter((track) => (track.clearance_master ?? 0) >= 1).length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Record authority & sign-off evidence from the release, catalog, track and work records.</p>
      <dl className="divide-y divide-border border-y border-border">
        <EvidenceRow
          label="Canonical record chain"
          value={release.catalog_number ? "Release → catalog entry" : "Release → catalog entry pending"}
          detail={`${tracks.length} track${tracks.length === 1 ? "" : "s"} · ${works.length} work${works.length === 1 ? "" : "s"}`}
          ready={Boolean(release.catalog_number)}
        />
        <EvidenceRow
          label="Track → work links"
          value={`${linkedTrackCount}/${tracks.length || 0} linked`}
          detail={missingWorkCount ? `${missingWorkCount} track${missingWorkCount === 1 ? "" : "s"} need an explicit work link` : "Every release track has a linked work"}
          ready={!missingWorkCount}
        />
        <EvidenceRow
          label="Rights readiness"
          value={`${publishingReadyCount}/${tracks.length || 0} publishing · ${masterReadyCount}/${tracks.length || 0} master`}
          detail={release.release_ready ? "Release readiness is currently true" : "Missing rights or release fields remain visible"}
          ready={Boolean(release.release_ready)}
        />
      </dl>
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Source boundary:</span> Label Suite release, catalog, track, work, and rights fields are canonical. Airtable may be consulted as read-only reference evidence; this workspace performs no Airtable writes or destructive migration.
      </p>
    </div>
  );
}

function EvidenceRow({ label, value, detail, ready }: { label: string; value: string; detail: string; ready: boolean }) {
  return (
    <div className="grid gap-1 px-2 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        <p className="break-words text-sm font-medium text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </dd>
      <dd><Badge variant={ready ? "success" : "warning"}>{ready ? "Complete" : "Needs work"}</Badge></dd>
    </div>
  );
}

function SamplyReviewPanel({
  releaseId,
  canManage,
  review,
  onUpdate,
}: {
  releaseId: string;
  canManage: boolean;
  review: SamplyReviewState | null;
  onUpdate: (next: SamplyReviewState) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [linkMode, setLinkMode] = useState(false);
  const [projectOptions, setProjectOptions] = useState<SamplyProjectOption[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [manualProjectId, setManualProjectId] = useState("");

  const hasProject = Boolean(review?.project);
  const audioVersionCount = review?.inventory.length ?? 0;
  const syncedTrackCount = new Set(review?.inventory.map((item) => item.trackId).filter(Boolean)).size;
  const projectSelectId = useId();
  const projectInputId = useId();

  function toggleLinkMode() {
    const next = !linkMode;
    setLinkMode(next);
    if (next && !projectOptions.length) void loadProjects();
  }

  async function loadProjects() {
    setProjectsLoading(true);
    setError("");
    try {
      const res = await fetch("/api/samply/projects");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not load Samply projects");
      }
      const options = (data.projects || []) as SamplyProjectOption[];
      setProjectOptions(options);
      if (!selectedProjectId && options[0]?.id) setSelectedProjectId(options[0].id);
    } catch (err: any) {
      setError(err.message || "Could not load Samply projects");
    } finally {
      setProjectsLoading(false);
    }
  }

  async function createProjectWorkspace() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/releases/${releaseId}/samply`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not create Samply project");
      }
      onUpdate(data as SamplyReviewState);
    } catch (err: any) {
      setError(err.message || "Could not create Samply project");
    } finally {
      setLoading(false);
    }
  }

  async function linkExistingProject() {
    const remoteProjectId = (manualProjectId.trim() || selectedProjectId).trim();
    if (!remoteProjectId) {
      setError("Choose a Samply project or paste a project id");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/releases/${releaseId}/samply/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remoteProjectId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not link Samply project");
      }
      onUpdate(data as SamplyReviewState);
      setLinkMode(false);
      setManualProjectId("");
    } catch (err: any) {
      setError(err.message || "Could not link Samply project");
    } finally {
      setLoading(false);
    }
  }

  async function syncProject() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/releases/${releaseId}/samply/sync`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not sync Samply project");
      }
      onUpdate(data as SamplyReviewState);
      window.location.reload();
    } catch (err: any) {
      setError(err.message || "Could not sync Samply project");
    } finally {
      setLoading(false);
    }
  }

  const linkForm = (title: string, description: string) => (
    <div className="space-y-3 border-t border-border pt-4">
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="space-y-2">
        <label htmlFor={projectSelectId} className="block text-sm font-medium">Choose from your Samply projects</label>
        <NativeSelect id={projectSelectId} value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)} className="w-full">
          <option value="">{projectsLoading ? "Loading..." : "Select a project..."}</option>
          {projectOptions.map((projectOption) => (
            <option key={projectOption.id} value={projectOption.id}>
              {projectOption.name}
              {projectOption.linkedReleaseTitle ? ` (linked to ${projectOption.linkedReleaseTitle})` : ""}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="space-y-2">
        <label htmlFor={projectInputId} className="block text-sm font-medium">Or paste a Samply project URL/id</label>
        <Input id={projectInputId} value={manualProjectId} onChange={(event) => setManualProjectId(event.target.value)} placeholder="https://next.samply.app/p/EqiEV20qyJgYFD9n2PUq" />
      </div>
      <Button type="button" onClick={linkExistingProject} disabled={loading || projectsLoading}>
        {loading ? "Linking..." : "Link Samply project"}
      </Button>
    </div>
  );

  if (!hasProject) {
    return (
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">No Samply release project is linked yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a Samply project for this release, or link an existing Samply project that should act as the authoritative home for artwork, tracklist, audio, versions, and review activity.
          </p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={createProjectWorkspace} disabled={loading}>
              {loading ? "Creating..." : "Create Samply project"}
            </Button>
            <Button type="button" variant="outline" onClick={toggleLinkMode}>
              {linkMode ? "Cancel link" : "Link existing project"}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Ask an owner or operator to link a Samply project for this release.</p>
        )}
        {canManage && linkMode && linkForm("Link an existing Samply project", "This tells Label Suite which Samply project should be treated as the release’s authoritative audio workspace.")}
      </div>
    );
  }

  const player = review?.player ?? null;
  const project = review!.project;

  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">Source: Samply</Badge>
            <p className="break-words text-sm font-medium text-foreground">{project?.remoteProjectName || "Samply project"}</p>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{syncedTrackCount} release track{syncedTrackCount === 1 ? "" : "s"}</span>
            <span>{audioVersionCount} audio version{audioVersionCount === 1 ? "" : "s"}</span>
            <span>{review?.artworkUrl ? "cover synced" : "no Samply cover"}</span>
            <span>{review?.lastSyncedAt ? `last sync ${formatSamplyDateTime(review.lastSyncedAt)}` : "not synced yet"}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {canManage && (
            <Button type="button" size="sm" onClick={syncProject} disabled={loading}>
              {loading ? "Syncing..." : "Sync from Samply"}
            </Button>
          )}
          {canManage && (
            <Button type="button" variant="outline" size="sm" onClick={toggleLinkMode}>
              {linkMode ? "Cancel relink" : "Link different project"}
            </Button>
          )}
          {player && (
            <a href={player.shareUrl || player.embedUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Open link
              <ArrowUpRight />
            </a>
          )}
        </div>
      </div>

      {!audioVersionCount && (
        <p className="rounded-lg bg-warning px-3 py-2 text-sm text-warning-foreground">
          The project is linked, but Label Suite has not pulled the Samply file inventory yet. Run sync to ingest cover art, tracklist, and stable audio links.
        </p>
      )}

      {canManage && linkMode && linkForm("Relink to a different Samply project", "Use this if the release should follow a different Samply project as its authoritative audio/review workspace.")}
    </div>
  );
}

/** The existing release identity and actions, shared with Storybook. */
export function ReleaseHeader({ release, coverActive = false, onOpenCover, canManage = false, artists = [], parentReleases = [] }: {
  release: ReleaseDetail;
  coverActive?: boolean;
  onOpenCover: () => void;
  canManage?: boolean;
  artists?: Props["artists"];
  parentReleases?: Props["parentReleases"];
}) {
  return (
    <header className="flex flex-wrap items-center gap-4 border-b border-border pb-5">
        <CoverWorkbench
          release={release}
          active={coverActive}
          onOpen={onOpenCover}
        />

        <div className="min-w-0 flex-1 basis-44">
          <div>
            <h1 className="break-words text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{release.title}</h1>
            <p className="mt-2 break-words text-sm text-muted-foreground">{release.artist_name || "No artist"}</p>
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {[release.status?.replace(/_/g, " "), release.format, release.release_date ? formatDate(release.release_date) : null, release.catalog_number].filter(Boolean).join(" · ") || "Release details pending"}
            </p>
            {release.parent_release_id && <a href={`/releases/${release.parent_release_id}`} className="mt-1 inline-block text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground">Part of an EP rollout</a>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusPill ready={Boolean(release.release_ready)} />
          {canManage && <ReleaseEditButton release={release} artists={artists} parentReleases={parentReleases} />}
          {canManage && <a href={`/sync?release=${encodeURIComponent(release.id)}`} className={buttonVariants({ variant: "ghost" })}>Sync deals</a>}
        </div>
    </header>
  );
}

/** Release links retain their URLs, modifier-click behaviour and More menu. */
export function ReleaseSectionNavigation({ releaseId, routeSearch, activeSection, onSelect }: {
  releaseId: string;
  routeSearch: string;
  activeSection: ReleaseSection;
  onSelect: (section: ReleaseSection) => void;
}) {
  return (
    <nav className="sticky top-0 z-20 flex h-11 items-center gap-1 overflow-x-auto border-b border-border bg-background" aria-label="Release sections">
        {RELEASE_SECTIONS.slice(0, 4).map((section) => {
          const search = new URLSearchParams(routeSearch);
          search.set("section", section.key);
          search.delete("focus");
          return (
          <a
            key={section.key}
            id={`release-tab-${section.key}`}
            href={`/releases/${releaseId}?${search.toString()}#${sectionHash(section.key)}`}
            aria-current={activeSection === section.key ? "page" : undefined}
            title={section.description}
            onClick={(event) => {
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onSelect(section.key);
            }}
            className={cn(buttonVariants({ variant: "ghost" }), "h-11 shrink-0 rounded-none border-0 border-b-2 px-3 text-sm font-medium transition", (section.key === "timeline" || section.key === "campaigns") && activeSection !== section.key && "hidden sm:inline-flex", activeSection === section.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {section.label}
          </a>
          );
        })}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" type="button" className={cn("h-11 shrink-0 rounded-none border-0 border-b-2 px-3 text-sm", RELEASE_SECTIONS.slice(4).some((section) => section.key === activeSection) ? "border-primary text-primary" : "border-transparent text-muted-foreground")} aria-label="More release sections" />}>
            {RELEASE_SECTIONS.slice(4).find((section) => section.key === activeSection)?.label ?? "More"}
            <ChevronDown className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {RELEASE_SECTIONS.slice(2, 4).map((section) => (
              <DropdownMenuItem key={section.key} className="sm:hidden" onClick={() => onSelect(section.key)}>{section.label}</DropdownMenuItem>
            ))}
            {RELEASE_SECTIONS.slice(4).map((section) => (
              <DropdownMenuItem key={section.key} onClick={() => onSelect(section.key)}>{section.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
    </nav>
  );
}

/** The release overview's linked track rows, including its empty state. */
export function ReleaseTracklist({ releaseId, tracks, fromToday = false }: { releaseId: string; tracks: TrackRow[]; fromToday?: boolean }) {
  return <div className="space-y-4">
    <SectionHeader title="Tracks" count={tracks.length}>
      <a href={`/releases/${releaseId}/tracks${fromToday ? "?returnTo=today" : ""}`} className={SECTION_LINK}>Manage tracks</a>
    </SectionHeader>
    {tracks.length ? (
      <ol className="divide-y divide-border border-y border-border">
        {tracks.map((track, index) => (
          <li key={track.id}>
            <a href={trackEditorHref(releaseId, track.id, fromToday)} className={ROW_LINK}>
              <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{track.position ?? index + 1}</span>
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">{track.title}</span>
              <Badge variant={track.track_ready ? "success" : "warning"}>{track.track_ready ? "Ready" : "Needs work"}</Badge>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
            </a>
          </li>
        ))}
      </ol>
    ) : <div className={EMPTY_STATE}>No tracks yet. Add the first track to build this release.</div>}
  </div>;
}

const SECTION_LINK = buttonVariants({ variant: "ghost", className: "text-sm" });
const ROW_LINK = "group flex min-h-14 items-center gap-4 px-2 py-2 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const EMPTY_STATE = "border-y border-border py-8 text-sm text-muted-foreground";

/** One sentence-case heading per release section, with an optional count and its actions. */
function SectionHeader({ id, title, count, children }: { id?: string; title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2 id={id} className="text-lg font-semibold tracking-tight">{title}{count !== undefined && <>{" "}<span className="ml-1 text-sm font-normal text-muted-foreground">{count}</span></>}</h2>
      {children}
    </div>
  );
}

function trackEditorHref(releaseId: string, trackId: string, fromToday: boolean): string {
  return `/releases/${releaseId}/tracks?track=${encodeURIComponent(trackId)}${fromToday ? "&returnTo=today" : ""}`;
}

function CoverWorkbench({
  release,
  active,
  onOpen,
}: {
  release: ReleaseDetail;
  active: boolean;
  onOpen: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    if (!release.cover_art_url) {
      setSrc(null);
      return;
    }
    if (/^https?:\/\//i.test(release.cover_art_url)) {
      setSrc(release.cover_art_url);
      return;
    }
    resolveFileUrl(release.cover_art_url, 320)
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [release.cover_art_url]);

  return (
    <div className="w-20 shrink-0 sm:w-24">
      <Button
        type="button"
        onClick={onOpen}
        id="release-cover-button"
        aria-label="Review release cover"
        variant="outline"
        className={`group relative block aspect-square h-auto w-full overflow-hidden rounded-lg border p-0 text-left whitespace-normal transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${active ? "border-foreground" : "border-border hover:border-foreground/60"}`}
      >
        {src && !failed ? (
          <img
            src={src}
            alt=""
            width={320}
            height={320}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => {
              setFailed(true);
            }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-muted text-foreground">
            <ImageIcon className="h-6 w-6 opacity-80" />
            <span className="mt-2 px-2 text-center text-xs font-medium">{release.cover_art_url ? "Preview unavailable" : "Add cover"}</span>
          </div>
        )}
        <span className="absolute inset-x-2 bottom-2 rounded-md bg-background/95 px-2 py-1.5 text-center text-xs font-medium text-foreground opacity-0 shadow-sm transition group-hover:opacity-100 group-focus-visible:opacity-100">
          Replace
        </span>
      </Button>
    </div>
  );
}

function TrackTable({
  releaseId,
  fromToday,
  tracks,
  samplyInventory,
  activeRemoteBoxId,
  onReviewSelect,
}: {
  releaseId: string;
  fromToday: boolean;
  tracks: TrackRow[];
  samplyInventory: SamplyReviewState["inventory"];
  activeRemoteBoxId: string | null;
  onReviewSelect: (track: TrackRow, version: SamplyReviewState["inventory"][number], trigger: HTMLElement) => void;
}) {
  if (!tracks.length) {
    return <div className={EMPTY_STATE}>No tracks yet. Add tracks so release readiness can become meaningful.</div>;
  }

  return (
    <ol className="divide-y divide-border border-y border-border">
      {tracks.map((track, index) => {
        const selectedVersion = samplyInventory.find(version => version.audioUrl === track.audio_url);
        const versions = samplyInventory.filter(version => version.trackId === track.id || version === selectedVersion
          || (selectedVersion?.remoteStackId && version.remoteStackId === selectedVersion.remoteStackId));
        const primaryVersion = versions.find((version) => version.audioUrl === track.audio_url) ?? versions.at(-1) ?? null;
        const activeOnTrack = versions.some((version) => activeRemoteBoxId === version.remoteBoxId);
        const audio = primaryVersion ? `${versions.length || 1} audio version${versions.length === 1 ? "" : "s"}` : track.audio_url ? "Audio linked" : "No audio";
        const clearance = track.clearance_progress == null ? "Clearance not recorded" : `${Math.round(track.clearance_progress * 100)}% cleared`;
        return (
          <li key={track.id} className={cn("flex items-start gap-3 px-2 py-3 transition-colors", activeOnTrack && "bg-muted/40")}>
            <span className="w-6 shrink-0 pt-1.5 text-right text-sm tabular-nums text-muted-foreground">{track.position ?? index + 1}</span>
            {primaryVersion ? (
              <Button
                type="button"
                variant={activeOnTrack ? "default" : "outline"}
                size="icon"
                onClick={(event: MouseEvent<HTMLButtonElement>) => onReviewSelect(track, primaryVersion, event.currentTarget)}
                disabled={!primaryVersion.audioUrl}
                aria-label={`Review ${track.title}`}
                title={primaryVersion.audioUrl ? `Play ${track.title}` : "No playable audio URL"}
              >
                <Play />
              </Button>
            ) : (
              <span className="grid size-8 shrink-0 place-items-center text-muted-foreground" title="No Samply audio">
                <FileAudio className="size-4" />
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <a href={trackEditorHref(releaseId, track.id, fromToday)} className="group inline-flex max-w-full items-center gap-1 rounded-sm pt-1 text-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="break-words">{track.title}</span>
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
              </a>
              <p className="text-xs text-muted-foreground">{[audio, track.isrc || "No ISRC", clearance].join(" · ")}</p>
              {track.track_missing && <p className="text-xs text-muted-foreground">Missing: {track.track_missing}</p>}
              {versions.length > 1 && (
                <div className="flex flex-wrap gap-1 pt-1" role="group" aria-label={`${track.title} audio versions`}>
                  {versions.map((version, versionIndex) => (
                    <Button
                      type="button"
                      key={version.remoteBoxId}
                      variant={activeRemoteBoxId === version.remoteBoxId ? "secondary" : "ghost"}
                      size="xs"
                      aria-pressed={activeRemoteBoxId === version.remoteBoxId}
                      onClick={(event: MouseEvent<HTMLButtonElement>) => onReviewSelect(track, version, event.currentTarget)}
                      disabled={!version.audioUrl}
                      title={version.fileName}
                    >
                      {version.version ?? version.fileName.match(/\bv\d+(?:\.\d+)?\b/i)?.[0] ?? `v${versionIndex + 1}`}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <Badge variant={track.track_ready ? "success" : "warning"} className="mt-1.5">{track.track_ready ? "Ready" : "Needs work"}</Badge>
          </li>
        );
      })}
    </ol>
  );
}

function ReviewPlaybackDock({
  selection,
  comments,
  commentsLoading,
  commentsError,
  audioError,
  waveformPeaks,
  waveformLoading,
  waveformError,
  waveformRequested,
  onLoadWaveform,
  audioRef,
  playing,
  currentTime,
  duration,
  onTogglePlayback,
  onSeek,
  onClose,
  onTimeUpdate,
  onDurationChange,
  onPlayingChange,
  onAudioError,
}: {
  selection: ReviewSelection;
  comments: SamplyReviewComment[];
  commentsLoading: boolean;
  commentsError: string;
  audioError: string;
  waveformPeaks: number[];
  waveformLoading: boolean;
  waveformError: string;
  waveformRequested: boolean;
  onLoadWaveform: () => void;
  audioRef: RefObject<HTMLAudioElement | null>;
  playing: boolean;
  currentTime: number;
  duration: number;
  onTogglePlayback: () => void;
  onSeek: (time: number) => void;
  onClose: () => void;
  onTimeUpdate: (time: number) => void;
  onDurationChange: (duration: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onAudioError: () => void;
}) {
  const versionLabel = selection.version.version
    ?? selection.version.fileName.match(/\bv\d+(?:\.\d+)?\b/i)?.[0]
    ?? "Main";
  const progressMax = duration > 0 ? duration : Math.max(currentTime, 1);
  const displayDuration = duration || selection.version.duration || 0;
  const progressPct = displayDuration > 0 ? Math.min(100, Math.max(0, (currentTime / displayDuration) * 100)) : 0;
  const timedComments = comments.filter((comment) => comment.audioTimestamp != null && displayDuration > 0);
  const [volume, setVolume] = useState(1);

  const updateVolume = (nextVolume: number) => {
    const safeVolume = Math.min(1, Math.max(0, nextVolume));
    setVolume(safeVolume);
    if (audioRef.current) audioRef.current.volume = safeVolume;
  };

  return (
    <aside
      data-review-dock
      aria-label="Audio reviewer"
      onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onClose(); } }}
      className="fixed inset-x-0 bottom-16 z-40 border-t border-border bg-card text-card-foreground shadow-lg md:bottom-0"
    >
      <audio
        ref={audioRef}
        preload="metadata"
        src={selection.version.audioUrl ?? undefined}
        onLoadedMetadata={(event) => {
          onDurationChange(event.currentTarget.duration || 0);
          onTimeUpdate(event.currentTarget.currentTime);
        }}
        onDurationChange={(event) => onDurationChange(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => onTimeUpdate(event.currentTarget.currentTime)}
        onPlay={() => onPlayingChange(true)}
        onPause={() => onPlayingChange(false)}
        onEnded={() => onPlayingChange(false)}
        onError={onAudioError}
        className="hidden"
      />

      <div className="flex min-h-24 md:h-20 md:min-h-0">
        <div className="flex w-12 shrink-0 flex-col border-r border-border">
          <Button
            variant="ghost"
            type="button"
            onClick={onTogglePlayback}
            disabled={!selection.version.audioUrl}
            className="size-12 rounded-none"
            aria-label={playing ? "Pause audio" : "Play audio"}
          >
            {playing ? <Pause /> : <Play />}
          </Button>
          <Button
            variant="ghost"
            type="button"
            onClick={onClose}
            className="size-12 rounded-none border-t border-border text-muted-foreground md:hidden"
            aria-label="Close reviewer"
          >
            <X />
          </Button>
        </div>

        <div className="flex min-w-0 flex-1 flex-col px-3 py-2 md:px-4">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight">{selection.track?.title ?? selection.version.fileName}</p>
              <p className="truncate text-xs leading-tight text-muted-foreground">{versionLabel} · {selection.version.fileName}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
              {!waveformRequested && <Button variant="ghost" size="sm" onClick={onLoadWaveform} title="Downloads the full recording to draw its waveform">Load waveform</Button>}
              <span data-review-current-time>{formatDuration(currentTime)}</span>
              <span>/</span>
              <span>{displayDuration ? formatDuration(displayDuration) : "--:--"}</span>
            </div>
          </div>

          <div className="relative mt-2 h-12 min-w-0">
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
            <WaveformBars peaks={waveformPeaks} progressPct={progressPct} loading={waveformLoading} />
            {waveformError && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                {waveformError}
              </span>
            )}
            {timedComments.map((comment) => {
              const left = Math.min(99, Math.max(1, ((comment.audioTimestamp ?? 0) / displayDuration) * 100));
              return (
                <div
                  key={comment.id}
                  className="group/comment absolute inset-y-0 z-10 -translate-x-1/2"
                  style={{ left: `${left}%` }}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onSeek(comment.audioTimestamp ?? 0)}
                    className="relative h-full w-4 rounded-none p-0 hover:bg-transparent"
                    aria-label={`Jump to comment at ${formatDuration(comment.audioTimestamp)}`}
                  >
                    <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-muted-foreground transition-colors group-hover/comment:bg-foreground group-focus-visible/comment:bg-foreground" />
                    <span className="absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 bg-foreground transition-transform group-hover/comment:scale-150 group-focus-visible/comment:scale-150" />
                  </Button>
                  <div className="pointer-events-none absolute bottom-full left-1/2 mb-3 w-64 -translate-x-1/2 translate-y-1 rounded-lg bg-popover p-3 text-xs text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-all duration-200 ease-out group-hover/comment:translate-y-0 group-hover/comment:opacity-100 group-focus-within/comment:translate-y-0 group-focus-within/comment:opacity-100">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{formatDuration(comment.audioTimestamp)}</span>
                      <span>{comment.completed ? "Resolved" : "Open"}</span>
                    </div>
                    <p className="line-clamp-4 whitespace-pre-wrap">{comment.message}</p>
                  </div>
                </div>
              );
            })}
            <div className="absolute inset-y-0 w-px bg-foreground" style={{ left: `${progressPct}%` }} />
            <Input
              type="range"
              min={0}
              max={progressMax}
              step={0.1}
              value={Math.min(currentTime, progressMax)}
              onChange={(event) => onSeek(Number(event.target.value))}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label="Audio progress"
            />
          </div>

          {(audioError || commentsError) && (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {audioError || commentsError}
            </p>
          )}
        </div>

        <div className="hidden w-44 shrink-0 items-center gap-3 border-l border-border px-3 md:flex">
          <Volume2 className="size-4 text-muted-foreground" />
          <Input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(event) => updateVolume(Number(event.target.value))}
            className="h-1 flex-1 accent-primary"
            aria-label="Volume"
          />
        </div>

        <div className="group/notes relative hidden w-14 shrink-0 border-l border-border md:block">
          <Button
            variant="ghost"
            type="button"
            className="h-full w-full rounded-none text-muted-foreground"
            aria-label={`${comments.length} Samply comments`}
          >
            <MessageCircle />
            {comments.length > 0 && <span className="absolute right-2 top-2 text-xs tabular-nums">{comments.length}</span>}
          </Button>
          <div className="pointer-events-none absolute bottom-full right-2 mb-3 w-72 translate-y-1 rounded-lg bg-popover p-3 text-xs text-popover-foreground opacity-0 shadow-md ring-1 ring-foreground/10 transition-all duration-200 ease-out group-hover/notes:pointer-events-auto group-hover/notes:translate-y-0 group-hover/notes:opacity-100 group-focus-within/notes:pointer-events-auto group-focus-within/notes:translate-y-0 group-focus-within/notes:opacity-100">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Samply notes</span>
              <span>{comments.length} synced</span>
            </div>
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {commentsLoading && <p className="text-muted-foreground">Loading comments...</p>}
              {!commentsLoading && !comments.length && !commentsError && <p className="text-muted-foreground">No comments on this version yet.</p>}
              {comments.slice(0, 5).map((comment) => (
                <Button
                  type="button"
                  variant="ghost"
                  key={comment.id}
                  onClick={() => comment.audioTimestamp != null && onSeek(comment.audioTimestamp)}
                  className="block h-auto w-full whitespace-normal rounded-none border-l border-border px-2 py-0.5 text-left text-xs font-normal hover:border-foreground"
                >
                  <span className="mb-0.5 block text-xs text-muted-foreground">
                    {comment.audioTimestamp == null ? "General note" : formatDuration(comment.audioTimestamp)}
                  </span>
                  <span className="line-clamp-2">{comment.message}</span>
                </Button>
              ))}
            </div>
          </div>
        </div>

        <Button
          variant="ghost"
          type="button"
          onClick={onClose}
          className="hidden h-auto w-12 shrink-0 rounded-none border-l border-border text-muted-foreground md:inline-flex"
          aria-label="Close reviewer"
        >
          <X />
        </Button>
      </div>
    </aside>
  );
}

function WaveformBars({
  peaks,
  progressPct,
  loading,
}: {
  peaks: number[];
  progressPct: number;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 items-center gap-px">
        {Array.from({ length: 64 }).map((_, index) => (
          <span
            key={index}
            className="h-2 flex-1 animate-pulse bg-muted-foreground/20 motion-reduce:animate-none"
            style={{ animationDelay: `${index * 16}ms` }}
          />
        ))}
      </div>
    );
  }

  if (!peaks.length) return null;

  return (
    <div data-review-waveform className="absolute inset-0 overflow-hidden">
      <WaveformLayer peaks={peaks} className="bg-muted-foreground/30" />
      <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${progressPct}%` }}>
        <WaveformLayer peaks={peaks} className="bg-primary" />
      </div>
    </div>
  );
}

function WaveformLayer({ peaks, className }: { peaks: number[]; className: string }) {
  return (
    <div className="absolute inset-0 flex items-center gap-px">
      {peaks.map((peak, index) => (
        <span
          key={`${index}-${peak.toFixed(3)}`}
          data-review-waveform-bar
          className={`w-px min-w-px ${className}`}
          style={{ height: `${Math.max(1, peak * 28)}px`, flex: "1 1 0" }}
        />
      ))}
    </div>
  );
}

export function ReleaseDataPanel({ cockpit, hasScopedAnalytics }: { cockpit: ReleaseCockpit | null; hasScopedAnalytics: boolean }) {
  if (!cockpit || cockpit.dataQuality !== "current" || !hasScopedAnalytics) {
    return (
      <div className="space-y-1 border-y border-border py-6">
        <p className="text-sm font-medium text-foreground">No trustworthy release-level stream data yet.</p>
        <p className="text-sm text-muted-foreground">
          {cockpit && cockpit.dataQuality !== "current"
            ? cockpit.dataQuality === "stale" ? "Source data is stale. Current release totals are unavailable."
            : cockpit.dataQuality === "partial" ? "Source coverage is incomplete. Release totals are unavailable."
            : cockpit.dataQuality === "empty" ? "The current import contains no source data. Release totals are unavailable."
            : cockpit.dataQuality === "failed" ? "Recent source imports have failed. Release totals are unavailable."
            : "Source freshness is unknown. Release totals are unavailable."
            : "This release has no matched nonzero analytics rows yet."}
        </p>
        {cockpit?.dataWindow.to && <p className="text-sm text-muted-foreground">Reporting period: {cockpit.dataWindow.from} – {cockpit.dataWindow.to}</p>}
        <a href="/analytics?section=data-health" className="inline-block pt-2 text-sm font-medium text-foreground underline underline-offset-4 hover:text-foreground/70">Open Data Health</a>
      </div>
    );
  }

  const period = cockpit.periods.find((item) => item.key === cockpit.defaultPeriod) ?? cockpit.periods[0];
  const topTrack = cockpit.leaderboard[0] ?? null;
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Reporting period: {period.from} – {period.to}</p>
        <dl className="divide-y divide-border border-y border-border">
          <MetricRow label="Period streams" value={formatNumber(period.streamTotal)} detail={period.label} />
          <MetricRow label="Top track" value={topTrack?.trackTitle ?? "No track data"} detail={topTrack ? `${formatNumber(topTrack.combinedStreams)} streams` : "not enough data"} />
          <MetricRow label="Top city" value={period.topCity?.city ?? "No city data"} detail={period.topCity ? `${formatNumber(period.topCity.streams)} streams` : "not enough data"} />
          <MetricRow label="Top source" value={period.topSource?.source ?? "No source data"} detail={period.topSource ? `${Math.round(period.topSource.sharePct * 100)}% share` : "not enough data"} />
        </dl>
      </div>

      <section aria-labelledby="release-track-leaderboard" className="space-y-2">
        <h3 id="release-track-leaderboard" className="text-base font-semibold">Track leaderboard</h3>
        {cockpit.leaderboard.length ? (
          <ol className="divide-y divide-border border-y border-border">
            {cockpit.leaderboard.slice(0, 5).map((track) => (
              <li key={track.id} className="flex items-center justify-between gap-3 px-2 py-2 text-sm">
                <span className="min-w-0 break-words text-muted-foreground">{track.trackTitle}</span>
                <span className="font-medium tabular-nums">{formatNumber(track.combinedStreams)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={EMPTY_STATE}>No nonzero track-level rows matched this release yet.</p>
        )}
      </section>
    </div>
  );
}

function MetricRow({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-2 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">
        <p className="break-words text-sm font-medium tabular-nums text-foreground">{value}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </dd>
    </div>
  );
}

function PitchList({ pitches }: { pitches: PitchRow[] }) {
  if (!pitches.length) {
    return <p className={EMPTY_STATE}>No DSP pitches yet.</p>;
  }
  return (
    <ol className="divide-y divide-border border-y border-border">
      {pitches.map((pitch) => (
        <li key={pitch.id} className="flex items-start justify-between gap-3 px-2 py-3">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-foreground">{pitch.platform || "DSP pitch"}</p>
            <p className="text-xs text-muted-foreground">{pitch.sent_date ? formatDate(pitch.sent_date) : "No sent date"}</p>
            {pitch.response && <p className="mt-1 text-xs text-muted-foreground">{pitch.response}</p>}
          </div>
          <Badge variant="secondary">{pitch.status || "draft"}</Badge>
        </li>
      ))}
    </ol>
  );
}

function ReleaseCampaignsPanel({
  campaigns,
}: {
  campaigns: Props["campaigns"];
}) {
  return (
    <section id="release-campaigns" aria-labelledby="release-campaigns-heading" className="scroll-mt-16 space-y-4">
      <SectionHeader id="release-campaigns-heading" title="Linked campaigns" count={campaigns.length}>
        <a href="/campaigns" className={SECTION_LINK}>Open campaigns</a>
      </SectionHeader>
      {campaigns.length ? (
        <ol className="divide-y divide-border border-y border-border">
          {campaigns.map((campaign) => (
            <li key={campaign.id}>
              <a href={`/campaigns/${campaign.id}`} className={ROW_LINK}>
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-foreground">{campaign.campaign_name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[campaign.campaign_type, campaign.main_platform, campaign.artist_name].filter(Boolean).join(" · ") || "Campaign context"}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {[campaign.start_date ? formatUtcDate(campaign.start_date) ?? campaign.start_date : null, campaign.end_date ? `→ ${formatUtcDate(campaign.end_date) ?? campaign.end_date}` : null, campaign.owner].filter(Boolean).join(" ") || "No schedule or owner"}
                  </span>
                </span>
                <Badge variant="secondary">{campaign.status || "planning"}</Badge>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <div className={EMPTY_STATE}>
          No campaigns are linked to this release yet. Create or link one from the campaigns workspace before planning a channel.
        </div>
      )}
    </section>
  );
}

function ReleaseAssetsPanel({
  documents,
  mediaAssets,
}: {
  documents: Props["documents"];
  mediaAssets: Props["mediaAssets"];
}) {
  return (
    <>
      <section aria-labelledby="release-media-assets-heading" className="space-y-4">
        <SectionHeader id="release-media-assets-heading" title="Media assets" count={mediaAssets.length}>
          <a href="/media-assets" className={SECTION_LINK}>Open assets</a>
        </SectionHeader>
        {mediaAssets.length ? (
          <ol className="divide-y divide-border border-y border-border">
            {mediaAssets.map((asset) => (
              <li key={asset.id}>
                <AssetRow href={asset.file_link} fallbackHref="/media-assets" name={asset.asset_name} status={asset.approval_status || "pending"}
                  detail={[asset.asset_type, asset.version, asset.delivery_status].filter(Boolean).join(" · ") || "Release asset"} />
              </li>
            ))}
          </ol>
        ) : (
          <p className={EMPTY_STATE}>No release-linked media assets yet.</p>
        )}
      </section>
      <section aria-labelledby="release-documents-heading" className="space-y-4">
        <SectionHeader id="release-documents-heading" title="Documents" count={documents.length}>
          <a href="/documents" className={SECTION_LINK}>Open documents</a>
        </SectionHeader>
        {documents.length ? (
          <ol className="divide-y divide-border border-y border-border">
            {documents.map((document) => (
              <li key={document.id}>
                <AssetRow href={document.file_link} fallbackHref="/documents" name={document.name} status={document.status || "draft"} detail={document.doc_type || "Release document"} />
              </li>
            ))}
          </ol>
        ) : (
          <p className={EMPTY_STATE}>No release-linked documents yet.</p>
        )}
      </section>
    </>
  );
}

function AssetRow({ href, fallbackHref, name, status, detail }: { href: string | null; fallbackHref: string; name: string; status: string; detail: string }) {
  return (
    <a href={href || fallbackHref} target={href ? "_blank" : undefined} rel={href ? "noreferrer" : undefined} className={ROW_LINK}>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium text-foreground">{name}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{status}</span>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
    </a>
  );
}

function sectionFromHash(hash: string): ReleaseSection {
  const value = hash.replace(/^#/, "");
  if (value === "release-timeline") return "timeline";
  if (value === "dsp-pitches") return "budget";
  if (value === "performance-data") return "analytics";
  const section = value.replace(/^release-/, "") as ReleaseSection;
  return RELEASE_SECTIONS.some((item) => item.key === section) ? section : "overview";
}

function sectionHash(section: ReleaseSection): string {
  if (section === "timeline") return "release-timeline";
  if (section === "analytics") return "performance-data";
  return `release-${section}`;
}

function sectionFromSearch(value: string | null): ReleaseSection | null {
  return RELEASE_SECTIONS.some((section) => section.key === value) ? (value as ReleaseSection) : null;
}

function releaseFixFromSearch(value: string | null): ReleaseOverviewFixFocus | null {
  if (value === "cover" || value === "upc" || value === "date" || value === "format") return value;
  return null;
}

export function routeFromLocation(search: string, hash: string): ParsedReleaseRoute {
  const params = new URLSearchParams(search);
  const section = sectionFromSearch(params.get("section")) ?? sectionFromHash(hash);
  const focus = section === "overview" || section === "details" ? releaseFixFromSearch(params.get("focus")) : null;
  return { section, focus };
}

export function briefActionNavigationTarget(key: ReleaseBriefActionKey, evidenceHref?: string): string | null {
  if (key === "track-readiness" && evidenceHref) {
    return evidenceHref;
  }
  return null;
}

export function releaseFocusId(focus: ReleaseOverviewFixFocus): string {
  if (focus === "upc") return "release-upc-ean";
  if (focus === "date") return "release-date";
  if (focus === "format") return "release-format";
  return COVER_FORM_FOCUS_ID;
}

function StatusPill({ ready }: { ready: boolean }) {
  return ready ? (
    <Badge variant="success">Ready</Badge>
  ) : (
    <Badge variant="warning">Needs finishing</Badge>
  );
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      {children}
    </DialogContent>
  </Dialog>;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatDuration(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "--:--";
  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function buildWaveformPeaks(audioBuffer: AudioBuffer, barCount: number): number[] {
  const channelData = audioBuffer.getChannelData(0);
  const samplesPerBar = Math.max(1, Math.floor(channelData.length / barCount));
  const peaks: number[] = [];

  for (let barIndex = 0; barIndex < barCount; barIndex += 1) {
    const start = barIndex * samplesPerBar;
    const end = Math.min(start + samplesPerBar, channelData.length);
    let peak = 0;

    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      peak = Math.max(peak, Math.abs(channelData[sampleIndex] ?? 0));
    }

    peaks.push(peak);
  }

  const maxPeak = Math.max(...peaks, 0.001);
  return peaks.map((peak) => Math.max(0.08, peak / maxPeak));
}

function formatDate(value: string | null): string {
  if (!value) return "-";
  const date = new Date(value.length <= 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

function formatSamplyDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
