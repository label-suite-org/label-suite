"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronRight, Disc3, Maximize2, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { resolveFileUrl } from "../../lib/storage-client";
import { formatCampaignDate, type CampaignOpenTask } from "../../lib/campaign-next-step";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type CampaignRailItem = {
  id: string;
  name: string;
  artist: string | null;
  purpose: string | null;
  cover: string | null;
};

function CampaignArtwork({ cover, name }: { cover: string | null; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    if (!cover) return;
    if (/^https?:\/\//i.test(cover)) {
      setSrc(cover);
      return;
    }
    resolveFileUrl(cover, 96).then((url) => {
      if (!cancelled) setSrc(url);
    }).catch(() => {
      if (!cancelled) setSrc(null);
    });
    return () => { cancelled = true; };
  }, [cover]);

  return src ? (
    <img src={src} alt="" className="size-full object-cover" onError={() => setSrc(null)} />
  ) : (
    <Disc3 aria-label={`No artwork for ${name}`} className="size-5 text-muted-foreground" />
  );
}

function CampaignList({ campaigns, selectedId, compact = false }: { campaigns: CampaignRailItem[]; selectedId: string; compact?: boolean }) {
  return <nav aria-label="Campaigns" className="flex flex-col gap-1">
    {campaigns.map((campaign) => <Item
      key={campaign.id}
      render={<a href={`/campaigns/${campaign.id}`} aria-current={campaign.id === selectedId ? "page" : undefined} aria-label={`${campaign.name}${campaign.artist ? ` by ${campaign.artist}` : ""}`} title={campaign.name} />}
      size="sm"
      className={`min-w-0 gap-3 rounded-md px-2 py-2 hover:bg-muted ${campaign.id === selectedId ? "bg-accent text-accent-foreground" : ""} ${compact ? "justify-center" : ""}`}
    >
      <ItemMedia className={`${compact ? "size-12" : "size-16"} shrink-0 overflow-hidden rounded-md bg-muted/70`} variant="image"><CampaignArtwork cover={campaign.cover} name={campaign.name} /></ItemMedia>
      {!compact && <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="line-clamp-2 w-full break-words">{campaign.name}</ItemTitle>
        {campaign.artist && <span className={`truncate text-xs ${campaign.id === selectedId ? "text-accent-foreground" : "text-muted-foreground"}`}>{campaign.artist}</span>}
        {campaign.purpose && <span className={`truncate text-xs ${campaign.id === selectedId ? "text-accent-foreground" : "text-muted-foreground"}`}>{campaign.purpose}</span>}
      </ItemContent>}
    </Item>)}
  </nav>;
}

export function CampaignContextRail({ campaigns, selectedId }: { campaigns: CampaignRailItem[]; selectedId: string }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const change = (event: Event) => setCollapsed(!(event as CustomEvent<{ open: boolean }>).detail.open);
    window.addEventListener("label-suite:campaign-rail-state-change", change);
    return () => window.removeEventListener("label-suite:campaign-rail-state-change", change);
  }, []);
  return <aside data-campaign-rail-state={collapsed ? "collapsed" : "expanded"} aria-label="Campaign list" className={`hidden shrink-0 overflow-hidden border-r border-border bg-background transition-[width] duration-300 ease-out motion-reduce:transition-none xl:block ${collapsed ? "w-[72px]" : "w-80"}`}>
    <div className="sticky top-0 max-h-[calc(100vh-3rem)] overflow-y-auto px-2 py-3">
      <div className={`mb-3 flex h-8 items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}>
        {!collapsed && <span className="text-xs font-medium text-muted-foreground">Browse</span>}
        <Button variant="ghost" size="icon-sm" aria-label={collapsed ? "Expand campaign list" : "Collapse campaign list"} aria-expanded={!collapsed} aria-controls="campaign-rail-items" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
      </div>
      <div id="campaign-rail-items"><CampaignList campaigns={campaigns} selectedId={selectedId} compact={collapsed} /></div>
    </div>
  </aside>;
}

/** `group` labels a secondary destination inside More; the three daily sections stay visible. */
type Section = { key: string; label: string; group?: string };

const PRIMARY_SECTIONS = ["overview", "outreach", "content"];
const tabClass = (active: boolean) => cn(
  buttonVariants({ variant: "ghost" }),
  "h-11 shrink-0 rounded-none border-b-[3px] px-2.5 text-sm sm:px-4 sm:text-base",
  active ? "border-b-primary text-primary" : "border-b-transparent text-muted-foreground",
);
const EDGE_FADE = "2rem";

/** Keeps the selected section in view and fades whichever edge of the strip hides more sections, so phone users can tell it scrolls. */
function useOverflowFade() {
  const ref = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  useEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    const update = () => setEdges({
      start: strip.scrollLeft > 1,
      end: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1,
    });
    // Runs on mount and whenever the strip's width changes (rotation, column collapse).
    const observer = new ResizeObserver(() => {
      const active = strip.querySelector<HTMLElement>("[data-active]");
      const hiddenBy = active ? active.offsetLeft + active.offsetWidth - strip.scrollLeft - strip.clientWidth : 0;
      if (hiddenBy > 0) strip.scrollLeft += hiddenBy;
      update();
    });
    observer.observe(strip);
    strip.addEventListener("scroll", update, { passive: true });
    return () => { strip.removeEventListener("scroll", update); observer.disconnect(); };
  }, []);
  const mask = edges.start || edges.end
    ? `linear-gradient(to right, ${edges.start ? "transparent" : "black"}, black ${EDGE_FADE}, black calc(100% - ${EDGE_FADE}), ${edges.end ? "transparent" : "black"})`
    : undefined;
  return { ref, style: mask ? { maskImage: mask, WebkitMaskImage: mask } satisfies CSSProperties : undefined };
}

export function CampaignWorkspaceNavigation({ campaignId, campaignName, status, activeTab, sections, campaigns }: {
  campaignId: string;
  campaignName: string;
  status: string | null;
  activeTab: string;
  sections: Section[];
  campaigns: CampaignRailItem[];
}) {
  const [columnsBeforeFocus, setColumnsBeforeFocus] = useState<{ rail: boolean; sidebar: boolean } | null>(null);
  const strip = useOverflowFade();
  const toggleFocus = () => {
    const previous = columnsBeforeFocus ?? {
      rail: document.querySelector("[data-campaign-rail-state]")?.getAttribute("data-campaign-rail-state") === "expanded",
      sidebar: document.querySelector('[data-slot="sidebar"][data-state]')?.getAttribute("data-state") === "expanded",
    };
    window.dispatchEvent(new CustomEvent("label-suite:campaign-rail-state-change", { detail: { open: columnsBeforeFocus ? previous.rail : false } }));
    window.dispatchEvent(new CustomEvent("label-suite:sidebar-state-change", { detail: { open: columnsBeforeFocus ? previous.sidebar : false } }));
    setColumnsBeforeFocus(columnsBeforeFocus ? null : previous);
  };
  const primary = sections.filter((section) => PRIMARY_SECTIONS.includes(section.key));
  const more = sections.filter((section) => !PRIMARY_SECTIONS.includes(section.key));
  const moreGroups = [...new Set(more.map((section) => section.group))].map((group) => ({ group, items: more.filter((section) => section.group === group) }));
  const activeMore = more.find((section) => section.key === activeTab);
  const href = (key: string) => `/campaigns/${campaignId}?tab=${key}`;

  return <div className="space-y-4">
    <h1 className="sr-only">{campaignName}</h1>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <Breadcrumb className="min-w-0 flex-1 basis-64">
        <BreadcrumbList className="min-w-0 flex-nowrap">
          <BreadcrumbItem className="shrink-0"><BreadcrumbLink href="/campaigns">Campaigns</BreadcrumbLink></BreadcrumbItem>
          <BreadcrumbSeparator><ChevronRight /></BreadcrumbSeparator>
          <BreadcrumbItem className="min-w-0"><BreadcrumbPage className="line-clamp-2 break-words" title={campaignName}>{campaignName}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex items-center gap-2">
        <Badge variant="ghost" className="capitalize">{status === "active" && <span className="size-1.5 rounded-full bg-emerald-600" />}{status || "planning"}</Badge>
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" size="sm" className="hidden aria-pressed:bg-muted xl:inline-flex" aria-label="Focus: hide side columns" aria-pressed={columnsBeforeFocus !== null} onClick={toggleFocus} />}>
            <Maximize2 /> Focus
          </TooltipTrigger>
          <TooltipContent side="bottom">{columnsBeforeFocus ? "Show the sidebar and campaign list again" : "Hide the sidebar and campaign list"}</TooltipContent>
        </Tooltip>
        <Sheet>
          <SheetTrigger render={<Button variant="outline" size="sm" className="xl:hidden" />}><PanelLeftOpen /> Campaign list</SheetTrigger>
          <SheetContent side="left" className="w-[min(88vw,22rem)] overflow-y-auto">
            <SheetHeader><SheetTitle>Campaigns</SheetTitle></SheetHeader>
            <div className="px-3"><CampaignList campaigns={campaigns} selectedId={campaignId} /></div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
    <div className="border-b border-border">
      <nav ref={strip.ref} style={strip.style} aria-label="Campaign sections" className="relative -mb-px flex items-center gap-0 overflow-x-auto sm:gap-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {primary.map((section) => <a key={section.key} href={href(section.key)} aria-current={activeTab === section.key ? "page" : undefined} data-active={activeTab === section.key ? "" : undefined} className={tabClass(activeTab === section.key)}>{section.label}</a>)}
        <DropdownMenu>
          <DropdownMenuTrigger data-active={activeMore ? "" : undefined} render={<Button variant="ghost" className={tabClass(Boolean(activeMore))} aria-label={activeMore ? `More: ${activeMore.label}` : "More campaign sections"} />}>
            {activeMore?.label ?? "More"} <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-auto min-w-44">
            {moreGroups.map(({ group, items }, index) => <Fragment key={group ?? "ungrouped"}>
              {index > 0 && <DropdownMenuSeparator />}
              <DropdownMenuGroup>
                {group && <DropdownMenuLabel>{group}</DropdownMenuLabel>}
                {items.map((section) => <DropdownMenuItem key={section.key} render={<a href={href(section.key)} aria-current={activeTab === section.key ? "page" : undefined} />}>{section.label}</DropdownMenuItem>)}
              </DropdownMenuGroup>
            </Fragment>)}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </div>
  </div>;
}

/** Open tasks in next-step order; the first one is the same next step the board card shows. */
export function CampaignWorkingTasks({ tasks }: { tasks: CampaignOpenTask[] }) {
  return <section className="max-w-4xl" aria-label="Working now">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Working now</h2>
      <Button variant="link" size="sm" nativeButton={false} render={<a href="/ops-tasks" />}>All tasks <ChevronRight /></Button>
    </div>
    {tasks.length ? <ItemGroup className="gap-0 divide-y divide-border border-y border-border">
      {tasks.map((task, index) => <Item key={task.id} render={<a href={`/ops-tasks?task=${task.id}`} />} className="rounded-none px-1 py-3 hover:bg-muted">
        <ItemContent className="min-w-0"><ItemTitle className="truncate">{task.title}</ItemTitle>{task.nextAction && <span className="truncate text-xs text-muted-foreground">{task.nextAction}</span>}</ItemContent>
        {(index === 0 || task.dueDate) && <ItemActions className="text-xs">
          {index === 0 && <Badge variant="secondary">Next</Badge>}
          {task.dueDate && <span className={task.overdue ? "text-destructive" : "text-muted-foreground"}>{task.overdue ? "Overdue · " : ""}{formatCampaignDate(task.dueDate)}</span>}
        </ItemActions>}
      </Item>)}
    </ItemGroup> : <p className="border-y border-border py-4 text-sm text-muted-foreground">No open tasks linked to this campaign.</p>}
  </section>;
}
