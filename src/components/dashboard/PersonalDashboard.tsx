import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import {
  defaultDashboardPreferences,
  type DashboardPreferences,
  type DashboardSectionId,
} from "../../lib/dashboard-preferences";
import type {
  DashboardIndicator,
  DashboardSection,
  PersonalDashboardModel,
} from "../../server/dashboard-view-model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const urgencyBadge = {
  critical: { label: "Blocker", variant: "destructive" },
  urgent: { label: "Urgent", variant: "warning" },
  overdue: { label: "Overdue", variant: "warning" },
  normal: { label: "Next", variant: "outline" },
} as const;

const sectionSummaryPins: Partial<Record<DashboardSectionId, DashboardPreferences["pinnedIndicatorIds"][number]>> = {
  releases: "release_readiness",
  tasks: "due_tasks",
  catalog: "catalog_issues",
  royalties: "unpaid_statements",
  analytics: "analytics_health",
};

export function PersonalDashboard({
  model,
  initialPreferences,
  canMutate = false,
}: {
  model: PersonalDashboardModel;
  initialPreferences: DashboardPreferences;
  canMutate?: boolean;
}) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [draft, setDraft] = useState(initialPreferences);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const indicatorById = useMemo(
    () => new Map(model.allIndicators.map((item) => [item.id, item])),
    [model.allIndicators],
  );
  const sectionById = useMemo(
    () => new Map(model.allSections.map((item) => [item.id, item])),
    [model.allSections],
  );
  const indicators = preferences.pinnedIndicatorIds
    .map((id) => indicatorById.get(id))
    .filter(Boolean) as DashboardIndicator[];
  const sections = preferences.sectionOrder
    .filter((id) => !preferences.hiddenSectionIds.includes(id))
    .map((id) => sectionById.get(id))
    .filter(Boolean) as DashboardSection[];

  function setEditorOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setDraft(clonePreferences(preferences));
      setMessage("");
    }
  }

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/dashboard/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const result = await response.json().catch(() => null) as (DashboardPreferences & { error?: string }) | null;
      if (!response.ok || !result) throw new Error(result?.error ?? "Could not save dashboard. Try again.");
      setPreferences(result);
      setOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save dashboard. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function togglePin(id: DashboardPreferences["pinnedIndicatorIds"][number]) {
    setDraft((current) =>
      current.pinnedIndicatorIds.includes(id)
        ? {
            ...current,
            pinnedIndicatorIds: current.pinnedIndicatorIds.filter(
              (item) => item !== id,
            ),
          }
        : current.pinnedIndicatorIds.length < 3
          ? {
              ...current,
              pinnedIndicatorIds: [...current.pinnedIndicatorIds, id],
            }
          : current,
    );
  }

  function toggleSection(id: DashboardSectionId) {
    setDraft((current) => ({
      ...current,
      hiddenSectionIds: current.hiddenSectionIds.includes(id)
        ? current.hiddenSectionIds.filter((item) => item !== id)
        : [...current.hiddenSectionIds, id],
    }));
  }

  function moveSection(id: DashboardSectionId, direction: -1 | 1) {
    setDraft((current) => {
      const from = current.sectionOrder.indexOf(id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.sectionOrder.length)
        return current;
      const sectionOrder = [...current.sectionOrder];
      [sectionOrder[from], sectionOrder[to]] = [
        sectionOrder[to],
        sectionOrder[from],
      ];
      return { ...current, sectionOrder };
    });
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">Dashboard</h1>
        <Sheet open={open} onOpenChange={(next) => { if (!saving) setEditorOpen(next); }}>
          <SheetTrigger render={<Button variant="outline" type="button" aria-label="Customize dashboard" className="min-h-11 gap-2 bg-card px-3" />}><SlidersHorizontal className="size-4" aria-hidden="true" />Customize</SheetTrigger>
          <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
            <SheetHeader>
              <SheetTitle>Customize dashboard</SheetTitle>
              <SheetDescription>
                Choose up to three indicators, then show and order your
                sections. Changes apply when you save.
              </SheetDescription>
            </SheetHeader>
            <div className="flex-1 space-y-7 overflow-y-auto px-4 pb-4">
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">
                  Pinned indicators{" "}
                  <span className="font-normal text-muted-foreground">
                    ({draft.pinnedIndicatorIds.length}/3)
                  </span>
                </legend>
                {model.allIndicators.map((item) => (
                  <Label
                    key={item.id}
                    className="flex min-h-11 items-center gap-3 border-b border-border/60 py-2 text-sm font-normal"
                  >
                    <Checkbox
                      checked={draft.pinnedIndicatorIds.includes(item.id)}
                      onCheckedChange={() => togglePin(item.id)}
                      disabled={
                        !draft.pinnedIndicatorIds.includes(item.id) &&
                        draft.pinnedIndicatorIds.length >= 3
                      }
                    />
                    <span>{item.label}</span>
                  </Label>
                ))}
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Sections</legend>
                {draft.sectionOrder.map((id, index) => {
                  const item = sectionById.get(id);
                  if (!item) return null;
                  const visible = !draft.hiddenSectionIds.includes(id);
                  return (
                    <div
                      key={id}
                      className="flex min-h-12 items-center gap-2 border-b border-border/60 py-2"
                    >
                      <Label className="flex min-w-0 flex-1 items-center gap-3 text-sm font-normal">
                        <Checkbox
                          checked={visible}
                          onCheckedChange={() => toggleSection(id)}
                        />
                        <span className="truncate">{item.title}</span>
                      </Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="max-md:size-11"
                        aria-label={`Move ${item.title} up`}
                        disabled={index === 0}
                        onClick={() => moveSection(id, -1)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="max-md:size-11"
                        aria-label={`Move ${item.title} down`}
                        disabled={index === draft.sectionOrder.length - 1}
                        onClick={() => moveSection(id, 1)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                    </div>
                  );
                })}
              </fieldset>
              <p
                aria-live="polite"
                className="min-h-5 text-sm text-muted-foreground"
              >
                {message}
              </p>
            </div>
            <SheetFooter className="border-t border-border sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(defaultDashboardPreferences());
                  setMessage("Defaults selected. Save dashboard to apply them.");
                }}
                className="text-muted-foreground max-md:min-h-11"
              >
                Reset to defaults
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="max-md:min-h-11"
                  disabled={saving}
                  onClick={() => setEditorOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="button" disabled={saving} onClick={save} className="max-md:min-h-11" aria-busy={saving}>
                  Save dashboard
                </Button>
              </div>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </header>

      {model.setup ? (
        <section aria-labelledby="setup-title" className="grid gap-6 rounded-xl border border-border bg-card p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Getting started</p>
            <h2 id="setup-title" className="mt-2 max-w-sm text-xl font-semibold leading-tight tracking-tight">{model.setup.hasArtists ? "Give your first release a home." : "Start with your artists."}</h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">{canMutate ? "Add an artist, bring in a release, then plan the work around it. You can fill in the details as you go." : "Your workspace is ready for its first records. An owner or operator can add artists, releases, and tasks."}</p>
            <a href={model.setup.hasArtists ? "/releases" : "/artists"} className="mt-4 inline-flex min-h-11 items-center gap-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{canMutate ? model.setup.hasArtists ? "Create your first release" : "Add your first artist" : "Explore the roster"}<span aria-hidden="true">→</span></a>
          </div>
          <ol className="divide-y divide-border border-t border-border">
            <li><a href="/artists" className="flex gap-3 py-4 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs tabular-nums text-accent-foreground">01</span><div><h3 className="font-semibold">{model.setup.hasArtists ? "Your roster has started" : "Add an artist"}</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{model.setup.hasArtists ? "Keep building your roster, or move on to a release." : "A name is enough to begin. Add a photo and profile details when ready."}</p></div><span aria-hidden="true" className="ml-auto">↗</span></a></li>
            <li><a href="/releases" className="flex gap-3 py-4 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs tabular-nums text-accent-foreground">02</span><div><h3 className="font-semibold">Create a release</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">Bring the music, artwork, and release details together.</p></div><span aria-hidden="true" className="ml-auto">↗</span></a></li>
            <li><a href="/ops-tasks" className="flex gap-3 py-4 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs tabular-nums text-accent-foreground">03</span><div><h3 className="font-semibold">Plan the next task</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">Choose what needs doing next and give it a deadline.</p></div><span aria-hidden="true" className="ml-auto">↗</span></a></li>
          </ol>
          <p className="text-sm text-muted-foreground lg:col-span-2">Release readiness and priorities will appear here as your workspace takes shape. <a href="/analytics?section=data-health" className="underline underline-offset-4 hover:text-foreground">Import analytics when you’re ready.</a></p>
        </section>
      ) : <>
      <section aria-labelledby="attention-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h2 id="attention-title" className="text-base font-semibold">Needs attention</h2>
          <a href="/today" className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Open Today <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
        </div>
        {model.attention.length ? (
          <ul role="list" className="divide-y divide-border rounded-xl border border-border bg-card">
            {model.attention.map((item) => {
              const badge = item.urgency === "warning" ? null : urgencyBadge[item.urgency];
              return (
                <li key={item.id}>
                  <a
                    href={item.href}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-lg px-3 py-3 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <p className="min-w-0 break-words text-sm font-semibold">{item.title}</p>
                        <span className="text-xs text-muted-foreground">{item.domain}</span>
                        {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
                      </div>
                      {(item.detail || item.action) && (
                        <p className="break-words text-xs leading-relaxed text-muted-foreground">
                          {item.detail}{item.detail && item.action && " · "}{item.action}
                        </p>
                      )}
                    </div>
                    {item.meta && <span className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-start-auto sm:row-start-auto">{item.meta}</span>}
                    <ArrowUpRight className="col-start-2 row-start-1 size-4 text-primary sm:col-start-3" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Nothing needs immediate attention.
          </p>
        )}
      </section>

      {indicators.length > 0 && <section aria-labelledby="pinned-title" className="space-y-3">
        <h2 id="pinned-title" className="text-sm font-semibold">
          Pinned
        </h2>
        <div className={`grid gap-2 sm:gap-3 ${indicators.length === 3 ? "grid-cols-3" : indicators.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {indicators.map((item) => (
            <Card
              key={item.id}
              className="gap-0 py-0 transition-colors hover:ring-primary/40"
            >
              <CardContent className="p-0">
                <a href={item.href} className="block rounded-xl p-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-4">
                  <p className="flex items-center justify-between gap-2 break-words text-xs text-muted-foreground">{item.label}<ArrowUpRight className="hidden size-4 shrink-0 text-primary sm:block" aria-hidden="true" /></p>
                  <p className="mt-1 text-lg font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
                    {item.value}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.detail}
                  </p>
                </a>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>}

      <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
        {sections.map((section) => (
          <Card key={section.id} role="region" aria-labelledby={`section-${section.id}`} className="gap-0 py-0">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <h2 id={`section-${section.id}`} className="font-semibold">{section.title}</h2>
                {(!section.rows.length || !preferences.pinnedIndicatorIds.some(id => id === sectionSummaryPins[section.id])) && (
                  <p className="mt-1 text-sm text-muted-foreground">{section.summary}</p>
                )}
              </div>
              <a
                href={section.href}
                aria-label={`View all ${section.title.toLowerCase()}`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                View all <ArrowUpRight className="size-3" aria-hidden="true" />
              </a>
            </div>
            {section.rows.length > 0 && (
              <CardContent className="divide-y divide-border/60 border-t border-border/60 p-0">
                {section.rows.map((row) => (
                  <a
                    key={row.id}
                    href={row.href}
                    className="grid gap-1 px-4 py-3 transition-colors hover:bg-accent/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{row.title}</p>
                      {row.detail && <p className="mt-1 break-words text-xs text-muted-foreground">{row.detail}</p>}
                    </div>
                    {row.meta && <span className="text-xs text-muted-foreground sm:text-right">{row.meta}</span>}
                  </a>
                ))}
              </CardContent>
            )}
          </Card>
        ))}
      </div>
      </>}
    </div>
  );
}

function clonePreferences(
  preferences: DashboardPreferences,
): DashboardPreferences {
  return {
    ...preferences,
    pinnedIndicatorIds: [...preferences.pinnedIndicatorIds],
    sectionOrder: [...preferences.sectionOrder],
    hiddenSectionIds: [...preferences.hiddenSectionIds],
  };
}
