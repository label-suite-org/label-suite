import { useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Disc3,
  Search,
  Check,
  PanelRightClose,
  ArrowUpDown,
  Library,
  ChevronRight,
} from "lucide-react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Button as AstryxButton } from "@astryxdesign/core/Button";
import { Badge as AstryxBadge } from "@astryxdesign/core/Badge";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { Selector } from "@astryxdesign/core/Selector";
import {
  Table as AstryxTable,
  useTableSelectionState,
  useTableSelection,
  TableSelectionToolbar,
  proportional,
  pixel,
  type TableColumn,
} from "@astryxdesign/core/Table";
import { ResizeHandle, useResizable } from "@astryxdesign/core/Resizable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { CatalogBrowser } from "@/components/catalog/CatalogBrowser";
import { readiness, type Track } from "./fixtures";
import {
  demoData,
  fromSnapshot,
  displayDate,
  type CatalogData,
  type Snapshot,
} from "./snapshot";
import "./styles.css";

type Mode = "astryx" | "existing" | "reference";
function App({ catalog }: { catalog: CatalogData }) {
  const { artists, releases, tracks: initialTracks } = catalog;
  const realData = Boolean(catalog.capturedAt);
  const firstTrack =
    initialTracks.find((track) => track.artist === "True Blue") ??
    initialTracks[0];
  const [mode, setMode] = useState<Mode>("astryx");
  const [tracks, setTracks] = useState(initialTracks);
  const [query, setQuery] = useState("");
  const [artist, setArtist] = useState("all");
  const [release, setRelease] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("release");
  const [selected, setSelected] = useState(new Set<string>());
  const [activeId, setActiveId] = useState(firstTrack.id);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [referencePath, setReferencePath] = useState({
    artist: "",
    release: "",
    track: firstTrack.id,
  });
  const lastTrigger = useRef<HTMLButtonElement | null>(null);
  const tableRegion = useRef<HTMLElement | null>(null);
  const panel = useResizable({ defaultSize: 320, minSize: 280, maxSize: 440 });
  const astryx = mode === "astryx";
  const active = tracks.find((track) => track.id === activeId)!;
  const visible = tracks
    .filter(
      (track) =>
        (artist === "all" || track.artistId === artist) &&
        (release === "all" || track.releaseId === release) &&
        (status === "all" ||
          (status === "attention"
            ? !["Metadata complete", "Ready"].includes(readiness(track))
            : !track.reviewed)) &&
        `${track.title} ${track.artist} ${track.release} ${track.isrc}`
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : sort === "artist"
          ? a.artist.localeCompare(b.artist) || a.position - b.position
          : (a.date || "9999").localeCompare(b.date || "9999") ||
            a.release.localeCompare(b.release) ||
            a.position - b.position,
    );
  const { selectionConfig, selectionState } = useTableSelectionState({
    data: visible,
    idKey: "id",
    selectedKeys: selected,
    setSelectedKeys: setSelected,
  });
  const selection = useTableSelection({
    ...selectionConfig,
    getRowLabel: (track: Track) => track.title,
  });
  const selectedVisible = visible.filter((track) =>
    selected.has(track.id),
  ).length;

  function changeFilter(action: () => void) {
    action();
    setSelected(new Set());
    setMessage("");
  }
  function clearFilters() {
    changeFilter(() => {
      setQuery("");
      setArtist("all");
      setRelease("all");
      setStatus("all");
    });
  }
  function openTrack(track: Track, event: MouseEvent<HTMLButtonElement>) {
    lastTrigger.current = event.currentTarget;
    setActiveId(track.id);
    setInspectorOpen(true);
    setMessage("");
  }
  function closeInspector() {
    setInspectorOpen(false);
    requestAnimationFrame(() => {
      if (lastTrigger.current?.isConnected) lastTrigger.current.focus();
      else tableRegion.current?.focus();
    });
  }
  function markReviewed(reviewed: boolean) {
    setTracks((current) =>
      current.map((track) =>
        selected.has(track.id) ? { ...track, reviewed } : track,
      ),
    );
    setMessage(
      `${selected.size} ${selected.size === 1 ? "track" : "tracks"} marked ${reviewed ? "reviewed" : "for review"} in this preview.`,
    );
    setSelected(new Set());
  }
  function saveNote() {
    setTracks((current) =>
      current.map((track) =>
        track.id === activeId
          ? { ...track, notes: drafts[activeId] ?? track.notes }
          : track,
      ),
    );
    setDrafts((current) => {
      const next = { ...current };
      delete next[activeId];
      return next;
    });
    setMessage(`Notes saved for ${active.title} in this preview.`);
  }
  function reset() {
    setTracks(initialTracks);
    setDrafts({});
    clearFilters();
    setSort("release");
    setActiveId(firstTrack.id);
    setInspectorOpen(true);
    panel.resize(320);
    setReferencePath({ artist: "", release: "", track: firstTrack.id });
    setMessage("Preview changes reset.");
  }
  function action(
    label: string,
    onClick: () => void,
    primary = false,
    disabled = false,
  ) {
    return astryx ? (
      <AstryxButton
        label={label}
        onClick={onClick}
        variant={primary ? "primary" : "secondary"}
        isDisabled={disabled}
      />
    ) : (
      <Button
        onClick={onClick}
        variant={primary ? "default" : "outline"}
        disabled={disabled}
      >
        {label}
      </Button>
    );
  }
  function filter(
    label: string,
    value: string,
    options: { value: string; label: string }[],
    onChange: (value: string) => void,
  ) {
    return astryx ? (
      <Selector
        label={label}
        value={value}
        options={options}
        onChange={(value) => changeFilter(() => onChange(value))}
        width="100%"
      />
    ) : (
      <label className="filter-field">
        <span>{label}</span>
        <NativeSelect
          aria-label={label}
          value={value}
          onChange={(event) => changeFilter(() => onChange(event.target.value))}
          className="w-full"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </label>
    );
  }
  function statusBadge(track: Track) {
    const complete = ["Metadata complete", "Ready"].includes(readiness(track));
    return astryx ? (
      <AstryxBadge
        label={readiness(track)}
        variant={complete ? "success" : "warning"}
      />
    ) : (
      <Badge variant={complete ? "success" : "warning"}>
        {readiness(track)}
      </Badge>
    );
  }
  const columns: TableColumn<Track>[] = [
    {
      key: "title",
      header: "Track",
      width: proportional(2, { minWidth: 205 }),
      renderCell: (track) => (
        <button
          className="track-link"
          aria-label={`Inspect ${track.title}`}
          aria-expanded={inspectorOpen && activeId === track.id}
          onClick={(event) => openTrack(track, event)}
        >
          <span className="track-number">
            {track.position ? String(track.position).padStart(2, "0") : "—"}
          </span>
          <span>
            <strong>{track.title}</strong>
            <small>{track.artist}</small>
          </span>
          {activeId === track.id && inspectorOpen && (
            <ChevronRight size={14} aria-hidden />
          )}
        </button>
      ),
    },
    {
      key: "release",
      header: "Release",
      width: proportional(1, { minWidth: 125 }),
      renderCell: (track) => (
        <span className="release-cell">
          {track.release}
          <small>{displayDate(track.date)}</small>
        </span>
      ),
    },
    {
      key: "audio",
      header: "Readiness",
      width: pixel(155),
      renderCell: statusBadge,
    },
    {
      key: "reviewed",
      header: realData ? "Preview review" : "Review",
      width: pixel(105),
      renderCell: (track) => (
        <span className={`review-state ${track.reviewed ? "reviewed" : ""}`}>
          {track.reviewed && <Check size={13} aria-hidden />}
          {track.reviewed ? "Reviewed" : "To review"}
        </span>
      ),
    },
  ];
  const bulkActions = (
    <div className="action-row">
      {action("Mark reviewed", () => markReviewed(true), true)}
      {action("Needs review", () => markReviewed(false))}
    </div>
  );

  return (
    <Theme theme={neutralTheme} mode="light">
      <div className="prototype-bar">
        <div>
          <strong>Catalog comparison</strong>
          <span>
            {realData
              ? `${catalog.workspace} · Snapshot ${new Date(catalog.capturedAt!).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ET · Preview edits only`
              : "Fictional records · Changes stay in this preview"}
          </span>
        </div>
        <div
          className="comparison-switch"
          role="group"
          aria-label="Comparison view"
        >
          {(
            [
              ["astryx", "Astryx"],
              ["existing", "Existing components"],
              ["reference", "Current catalog"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={mode === value ? "default" : "ghost"}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button variant="ghost" onClick={reset}>
          Reset preview
        </Button>
      </div>
      <div className="app-shell">
        <aside className="suite-sidebar" aria-label="Catalog navigation">
          <div className="brand">
            <span className="brand-mark">
              <Disc3 size={21} />
            </span>
            <span>
              Label Suite
              <small>{catalog.workspace ?? "Sample workspace"}</small>
            </span>
          </div>
          <div className="nav-current">
            <Library size={17} aria-hidden />
            <span>Catalog</span>
          </div>
          <div className="browse-heading">Artists</div>
          <button
            className={`browse-item ${artist === "all" ? "is-active" : ""}`}
            onClick={clearFilters}
          >
            <span>All artists</span>
            <small>{tracks.length}</small>
          </button>
          {artists.map((item) => (
            <div key={item.id}>
              <button
                className={`browse-item ${artist === item.id ? "is-active" : ""}`}
                onClick={() =>
                  changeFilter(() => {
                    setArtist(item.id);
                    setRelease("all");
                    if (mode === "reference")
                      setReferencePath({
                        artist: item.id,
                        release: "",
                        track: "",
                      });
                  })
                }
              >
                <span>{item.name}</span>
                <small>
                  {tracks.filter((track) => track.artistId === item.id).length}
                </small>
              </button>
              {artist === item.id &&
                releases
                  .filter((record) => record.artist_id === item.id)
                  .map((record) => (
                    <button
                      key={record.id}
                      className={`browse-release ${release === record.id ? "is-active" : ""}`}
                      onClick={() =>
                        changeFilter(() => {
                          setRelease(record.id);
                          if (mode === "reference")
                            setReferencePath({
                              artist: "",
                              release: record.id,
                              track: "",
                            });
                        })
                      }
                    >
                      <Disc3 size={14} aria-hidden />
                      {record.title}
                    </button>
                  ))}
            </div>
          ))}
          <div className="sidebar-footer">
            <span className="sample-dot" />
            Local prototype<small>Astryx 0.7.11</small>
          </div>
        </aside>
        <main className="main-workspace">
          {mode === "reference" ? (
            <>
              <div className="reference-note">
                <strong>Current catalog browser</strong>
                <p>
                  The existing production component, rendered unchanged with the
                  same {realData ? "catalog snapshot" : "fictional titles"}.
                  Catalog links stay inside this preview; record-editor links
                  are unavailable here. Audio playback is omitted from this
                  comparison.
                </p>
              </div>
              <div
                className="reference-content"
                onClick={(event) => {
                  const link = (event.target as HTMLElement).closest("a");
                  if (!link) return;
                  event.preventDefault();
                  const url = new URL(link.href);
                  if (
                    url.pathname === "/catalog" &&
                    !url.searchParams.has("view")
                  )
                    setReferencePath({
                      artist: url.searchParams.get("artist") ?? "",
                      release: url.searchParams.get("release") ?? "",
                      track: url.searchParams.get("track") ?? "",
                    });
                  else
                    setMessage(
                      "The record editor is outside this isolated catalog preview.",
                    );
                }}
              >
                <CatalogBrowser
                  {...catalog.reference}
                  selectedArtistId={referencePath.artist}
                  selectedReleaseId={referencePath.release}
                  selectedTrackId={referencePath.track}
                />
              </div>
            </>
          ) : (
            <>
              <header className="workspace-heading">
                <div>
                  <div className="eyebrow">
                    {artist === "all"
                      ? "All artists"
                      : artists.find((item) => item.id === artist)?.name}
                    <ChevronRight size={13} />
                    <span>Tracks</span>
                  </div>
                  <h1>
                    {release === "all"
                      ? "Track library"
                      : releases.find((item) => item.id === release)?.title}
                  </h1>
                  <p>
                    {tracks.length} tracks across {releases.length} releases
                  </p>
                </div>
                <div className="heading-actions">
                  <span className="library-label">
                    {astryx ? "Astryx controls" : "Existing controls"}
                  </span>
                  {!inspectorOpen &&
                    action("Show inspector", () => setInspectorOpen(true))}
                </div>
              </header>
              <div
                className="catalog-workspace"
                style={
                  { "--inspector-width": `${panel.size}px` } as CSSProperties
                }
              >
                <section
                  ref={tableRegion}
                  tabIndex={-1}
                  className="table-region"
                  aria-label="Track library"
                >
                  <div className="filter-grid">
                    {astryx ? (
                      <TextInput
                        label="Search catalog"
                        value={query}
                        onChange={(value) =>
                          changeFilter(() => setQuery(value))
                        }
                        placeholder="Track, artist, release or ISRC"
                        startIcon={Search}
                        hasClear
                        width="100%"
                      />
                    ) : (
                      <label className="filter-field">
                        <span>Search catalog</span>
                        <div className="search-input">
                          <Search size={15} aria-hidden />
                          <Input
                            aria-label="Search catalog"
                            value={query}
                            onChange={(event) =>
                              changeFilter(() => setQuery(event.target.value))
                            }
                            placeholder="Track, artist, release or ISRC"
                          />
                        </div>
                      </label>
                    )}
                    {filter(
                      "Artist",
                      artist,
                      [
                        { value: "all", label: "All artists" },
                        ...artists.map((item) => ({
                          value: item.id,
                          label: item.name,
                        })),
                      ],
                      (value) => {
                        setArtist(value);
                        setRelease("all");
                      },
                    )}
                    {filter(
                      "Release",
                      release,
                      [
                        { value: "all", label: "All releases" },
                        ...releases
                          .filter(
                            (item) =>
                              artist === "all" || item.artist_id === artist,
                          )
                          .map((item) => ({
                            value: item.id,
                            label: item.title,
                          })),
                      ],
                      setRelease,
                    )}
                    {filter(
                      "Show",
                      status,
                      [
                        { value: "all", label: "All tracks" },
                        { value: "attention", label: "Needs attention" },
                        { value: "unreviewed", label: "Not reviewed" },
                      ],
                      setStatus,
                    )}
                  </div>
                  <div className="list-toolbar">
                    <span aria-live="polite">
                      {visible.length}{" "}
                      {visible.length === 1 ? "track" : "tracks"}
                      {selected.size ? ` · ${selected.size} selected` : ""}
                    </span>
                    <div className="action-row">
                      {(query ||
                        artist !== "all" ||
                        release !== "all" ||
                        status !== "all") &&
                        action("Clear filters", clearFilters)}
                      <label className="sort-control">
                        <ArrowUpDown size={14} aria-hidden />
                        <span className="sr-only">Sort tracks</span>
                        <select
                          aria-label="Sort tracks"
                          value={sort}
                          onChange={(event) => setSort(event.target.value)}
                        >
                          <option value="release">Release order</option>
                          <option value="title">Track title</option>
                          <option value="artist">Artist name</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  {selected.size > 0 && (
                    <div className="bulk-toolbar">
                      {astryx ? (
                        <TableSelectionToolbar
                          selection={selectionState}
                          startContent={bulkActions}
                          clearLabel="Clear selection"
                        />
                      ) : (
                        <div
                          role="toolbar"
                          aria-label="Bulk actions"
                          className="existing-bulk"
                        >
                          <strong>{selected.size} selected</strong>
                          {bulkActions}
                          <Button
                            variant="ghost"
                            onClick={() => setSelected(new Set())}
                          >
                            Clear selection
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                  {visible.length ? (
                    astryx ? (
                      <AstryxTable
                        data={visible}
                        columns={columns}
                        idKey="id"
                        density="balanced"
                        hasHover
                        plugins={{ selection }}
                      />
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">
                              <Checkbox
                                aria-label="Select all tracks"
                                checked={selectedVisible === visible.length}
                                indeterminate={
                                  selectedVisible > 0 &&
                                  selectedVisible < visible.length
                                }
                                onCheckedChange={(checked) =>
                                  setSelected(
                                    new Set(
                                      checked
                                        ? visible.map((track) => track.id)
                                        : [],
                                    ),
                                  )
                                }
                              />
                            </TableHead>
                            {columns.map((column) => (
                              <TableHead key={column.key}>
                                {column.header}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {visible.map((track) => (
                            <TableRow
                              key={track.id}
                              data-state={
                                selected.has(track.id) ? "selected" : undefined
                              }
                            >
                              <TableCell>
                                <Checkbox
                                  aria-label={`Select ${track.title}`}
                                  checked={selected.has(track.id)}
                                  onCheckedChange={(checked) =>
                                    setSelected((current) => {
                                      const next = new Set(current);
                                      checked
                                        ? next.add(track.id)
                                        : next.delete(track.id);
                                      return next;
                                    })
                                  }
                                />
                              </TableCell>
                              {columns.map((column) => (
                                <TableCell key={column.key}>
                                  {column.renderCell?.(track)}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )
                  ) : (
                    <div className="empty-state">
                      <Search size={24} aria-hidden />
                      <h2>No tracks match this view</h2>
                      <p>Try another title or clear the filters.</p>
                      {action("Clear filters", clearFilters)}
                    </div>
                  )}
                  <p className="table-footnote">
                    Select rows for bulk review. Open a track name to inspect
                    its details.
                  </p>
                </section>
                {inspectorOpen && (
                  <>
                    <div className="resize-slot">
                      {astryx ? (
                        <ResizeHandle
                          resizable={panel}
                          isReversed
                          label="Resize track inspector"
                          hasDivider
                        />
                      ) : (
                        <div
                          role="separator"
                          tabIndex={0}
                          aria-label="Resize track inspector"
                          aria-orientation="vertical"
                          aria-valuenow={panel.size}
                          aria-valuemin={280}
                          aria-valuemax={440}
                          className="existing-resize"
                          onKeyDown={(event) => {
                            if (
                              [
                                "ArrowLeft",
                                "ArrowRight",
                                "Home",
                                "End",
                              ].includes(event.key)
                            ) {
                              event.preventDefault();
                              panel.resize(
                                event.key === "Home"
                                  ? 280
                                  : event.key === "End"
                                    ? 440
                                    : Math.max(
                                        280,
                                        Math.min(
                                          440,
                                          panel.size +
                                            (event.key === "ArrowLeft"
                                              ? 10
                                              : -10),
                                        ),
                                      ),
                              );
                            }
                          }}
                          onPointerDown={(event) => {
                            event.currentTarget.setPointerCapture(
                              event.pointerId,
                            );
                          }}
                          onPointerMove={(event) => {
                            if (
                              event.currentTarget.hasPointerCapture(
                                event.pointerId,
                              )
                            )
                              panel.resize(
                                Math.max(
                                  280,
                                  Math.min(440, panel.size - event.movementX),
                                ),
                              );
                          }}
                        >
                          <span />
                        </div>
                      )}
                    </div>
                    <aside
                      className="inspector"
                      aria-label="Track inspector"
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          closeInspector();
                        }
                      }}
                    >
                      <div className="inspector-toolbar">
                        <span>Track details</span>
                        {astryx ? (
                          <AstryxButton
                            label="Close inspector"
                            icon={<PanelRightClose size={16} />}
                            isIconOnly
                            variant="ghost"
                            onClick={closeInspector}
                          />
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Close inspector"
                            onClick={closeInspector}
                          >
                            <PanelRightClose />
                          </Button>
                        )}
                      </div>
                      <div className="record-identity">
                        <div
                          className="record-art"
                          aria-label={
                            active.cover
                              ? `${active.release} artwork`
                              : "No artwork available"
                          }
                        >
                          {active.cover ? (
                            <img
                              key={active.cover}
                              src={active.cover}
                              alt={`${active.release} cover`}
                              referrerPolicy="no-referrer"
                              onError={(event) => {
                                event.currentTarget.hidden = true;
                              }}
                            />
                          ) : (
                            <Disc3 size={38} strokeWidth={1} />
                          )}
                        </div>
                        <div>
                          <small>
                            {active.artist} · {active.release}
                          </small>
                          <h2>{active.title}</h2>
                          <p>
                            Track {active.position || "—"} · {active.duration}
                          </p>
                        </div>
                      </div>
                      {statusBadge(active)}
                      {realData && active.sourceMissing && (
                        <p className="source-missing">{active.sourceMissing}</p>
                      )}
                      <dl className="metadata">
                        <div>
                          <dt>Release date</dt>
                          <dd>{displayDate(active.date, true)}</dd>
                        </div>
                        <div>
                          <dt>ISRC</dt>
                          <dd>{active.isrc || "Not assigned"}</dd>
                        </div>
                        <div>
                          <dt>Master</dt>
                          <dd>
                            {active.audio
                              ? realData
                                ? "Linked in catalog"
                                : "Received (sample status)"
                              : "Not attached"}
                          </dd>
                        </div>
                        <div>
                          <dt>{realData ? "Preview review" : "Review"}</dt>
                          <dd>{active.reviewed ? "Reviewed" : "To review"}</dd>
                        </div>
                      </dl>
                      <div className="inspector-note">
                        {astryx ? (
                          <TextArea
                            label="Working notes"
                            value={drafts[activeId] ?? active.notes}
                            onChange={(value) =>
                              setDrafts((current) => ({
                                ...current,
                                [activeId]: value,
                              }))
                            }
                            placeholder="Add a note for this track"
                          />
                        ) : (
                          <label className="filter-field">
                            <span>Working notes</span>
                            <Textarea
                              aria-label="Working notes"
                              rows={4}
                              value={drafts[activeId] ?? active.notes}
                              onChange={(event) =>
                                setDrafts((current) => ({
                                  ...current,
                                  [activeId]: event.target.value,
                                }))
                              }
                              placeholder="Add a note for this track"
                            />
                          </label>
                        )}
                        <div className="note-actions">
                          {action(
                            "Save note",
                            saveNote,
                            true,
                            drafts[activeId] === undefined ||
                              drafts[activeId] === active.notes,
                          )}
                          <span>
                            {drafts[activeId] !== undefined &&
                            drafts[activeId] !== active.notes
                              ? "Unsaved draft"
                              : "Saved in preview"}
                          </span>
                        </div>
                      </div>
                      <p className="inspector-footnote">
                        {realData
                          ? "Read-only catalog snapshot. Readiness is the saved application status, not a fresh validation. Reviews and notes here are preview-only."
                          : "Sample identifiers and file statuses. Metadata completeness does not establish rights clearance or delivery readiness."}
                      </p>
                    </aside>
                  </>
                )}
              </div>
            </>
          )}
          <div className="feedback-message" role="status">
            {message}
          </div>
        </main>
      </div>
    </Theme>
  );
}

const root = createRoot(document.getElementById("root")!);
root.render(<p className="reference-note">Loading catalog…</p>);
async function loadCatalog() {
  const response = await fetch("/catalog-snapshot.json", { cache: "no-store" });
  if (response.status === 404) return demoData;
  if (!response.ok)
    throw new Error("Could not load the local catalog snapshot.");
  const snapshot = (await response.json()) as Snapshot;
  if (
    !snapshot.capturedAt ||
    !Array.isArray(snapshot.artists) ||
    !Array.isArray(snapshot.releases) ||
    !Array.isArray(snapshot.tracks)
  )
    throw new Error("The local catalog snapshot is incomplete.");
  return fromSnapshot(snapshot);
}
loadCatalog()
  .then((catalog) => {
    if (!catalog.tracks.length) {
      root.render(
        <p className="reference-note">No tracks in this catalog snapshot.</p>,
      );
      return;
    }
    root.render(<App catalog={catalog} />);
  })
  .catch((error) =>
    root.render(
      <p role="alert" className="reference-note">
        {error.message} Refresh to retry.
      </p>,
    ),
  );
