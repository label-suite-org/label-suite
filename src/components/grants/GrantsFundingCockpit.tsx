import { useMemo, useState } from "react";
import {
  CalendarRange,
  ChevronRight,
  FileCheck2,
  Files,
  HandCoins,
  Library,
  ListChecks,
  Target,
} from "lucide-react";
import {
  ApplicationsView,
  AssetsView,
  CalendarReportingView,
  formatMoney,
  FundingPlanView,
  GrantsCatalogView,
  ProjectDetailPanel,
} from "./GrantsWorkspaceViews";
import { GrantApplicationDrawer, type ApplicationDrawerSeed } from "./GrantApplicationDrawer";
import { FundingNeedModal, GrantOpportunityModal } from "./GrantOperatingModals";
import { GrantWorkspaceTools } from "./GrantWorkspaceTools";
import GrantsWorklistView from "./GrantsWorklistView";
import type { GrantsWorklistItem } from "../../server/grants-worklist-core";
import {
  buildWorkspaceSummary,
  type FundingProjectView,
  type GrantsWorkspacePayload,
} from "./grants-workspace-ui";

import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
type WorkspaceView = "worklist" | "funding" | "applications" | "opportunities" | "assets" | "calendar";

const VIEWS: Array<{ id: WorkspaceView; label: string; icon: typeof Target }> = [
  { id: "worklist", label: "What needs doing", icon: ListChecks },
  { id: "funding", label: "Funding plan", icon: Target },
  { id: "applications", label: "Applications", icon: FileCheck2 },
  { id: "opportunities", label: "Grants", icon: Library },
  { id: "assets", label: "Assets", icon: Files },
  { id: "calendar", label: "Calendar & reporting", icon: CalendarRange },
];

export default function GrantsFundingCockpit({
  workspace, currentUserName = null, canMutate = true, initialWorklist = [],
  initialNewApplicationProjectId = null, initialGrantId = null, initialApplicationId = null, initialProjectId = null,
}: {
  workspace: GrantsWorkspacePayload;
  currentUserName?: string | null;
  canMutate?: boolean;
  initialWorklist?: GrantsWorklistItem[];
  initialNewApplicationProjectId?: string | null;
  initialGrantId?: string | null;
  initialApplicationId?: string | null;
  initialProjectId?: string | null;
}) {
  const [liveWorkspace, setLiveWorkspace] = useState(workspace);
  const [selectedProject, setSelectedProject] = useState<FundingProjectView | null>(null);
  const [applicationDrawer, setApplicationDrawer] = useState<ApplicationDrawerSeed | null>(() => {
    if (!canMutate) return null;
    if (initialApplicationId) {
      const application = workspace.applications.find(item => item.id === initialApplicationId);
      return application ? { application } : null;
    }
    return initialNewApplicationProjectId ? { projectId: initialNewApplicationProjectId } : null;
  });
  const [opportunityEditor, setOpportunityEditor] = useState<GrantsWorkspacePayload["opportunities"][number] | "new" | null>(null);
  const [needEditor, setNeedEditor] = useState<{ project: FundingProjectView; need?: FundingProjectView["needs"][number] } | null>(null);
  const summary = useMemo(() => buildWorkspaceSummary(liveWorkspace), [liveWorkspace]);
  const primaryFunding = summary.fundingByCurrency[0];
  const hasMultipleCurrencies = summary.fundingByCurrency.length > 1;

  async function completeWorklistAction(item: GrantsWorklistItem) {
    const response = await fetch("/api/grant-applications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(item.kind === "reporting"
        ? { id: item.applicationId, reporting_due: null }
        : { id: item.applicationId, next_action: null, next_action_due: null }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(result?.error ?? "The action could not be completed.");
    }
    await refreshWorkspace();
  }

  async function refreshWorkspace() {
    const response = await fetch("/api/grants-workspace");
    if (response.ok) setLiveWorkspace(await response.json());
  }

  return (
    <div className="min-w-0 space-y-6">
      {initialApplicationId && !liveWorkspace.applications.some(item => item.id === initialApplicationId) && <p role="status">This application is unavailable in this workspace.</p>}
      {!canMutate && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">Read-only for your role</p>}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight">Grants & funding</h1>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Plan what each project needs, move applications forward, and keep every deadline and submission material visible.
          </p>
        </div>
        <a href="/budget" className={cn(buttonVariants({ variant: "outline" }), "h-11 w-fit sm:h-10")}>
          <HandCoins className="size-4" aria-hidden="true" />
          Open Budget
        </a>
      </header>

      <Tabs defaultValue={initialApplicationId ? "applications" : initialGrantId ? "opportunities" : "worklist"} className="min-w-0 gap-4">
        <div className="overflow-x-auto border-b border-border">
          <TabsList variant="line" aria-label="Grants workspace views" className="min-w-full justify-start p-0 group-data-horizontal/tabs:h-11">
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <TabsTrigger key={id} value={id} className="h-11 flex-none rounded-none px-3 focus-visible:-outline-offset-2 group-data-horizontal/tabs:after:bottom-0 sm:px-4">
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="worklist" keepMounted>
          <GrantsWorklistView
            applications={liveWorkspace.applications}
            projects={liveWorkspace.projects}
            currentUserName={currentUserName}
            canMutate={canMutate}
            additionalItems={initialWorklist}
            initialProjectId={initialProjectId}
            onEdit={canMutate ? (application) => setApplicationDrawer({ application }) : undefined}
            onComplete={canMutate ? completeWorklistAction : undefined}
          />
        </TabsContent>
        <TabsContent value="funding">
          <FundingPlanView projects={liveWorkspace.projects} onSelectProject={setSelectedProject} />
        </TabsContent>
        <TabsContent value="applications">
          <ApplicationsView
            applications={liveWorkspace.applications}
            currentUserName={currentUserName}
            onCreate={canMutate ? () => setApplicationDrawer({}) : undefined}
            onEdit={canMutate ? (application) => setApplicationDrawer({ application }) : undefined}
          />
        </TabsContent>
        <TabsContent value="opportunities">
          <GrantsCatalogView
            initialGrantId={initialGrantId}
            grants={liveWorkspace.opportunities}
            applications={liveWorkspace.applications}
            projects={liveWorkspace.projects}
            onStartApplication={canMutate ? (grant) => setApplicationDrawer({ opportunity: grant }) : undefined}
            onEditApplication={canMutate ? (application) => setApplicationDrawer({ application }) : undefined}
            onCreate={canMutate ? () => setOpportunityEditor("new") : undefined}
            onEdit={canMutate ? setOpportunityEditor : undefined}
          />
        </TabsContent>
        <TabsContent value="assets">
          <AssetsView assets={liveWorkspace.assets} />
        </TabsContent>
        <TabsContent value="calendar">
          <CalendarReportingView events={liveWorkspace.calendarEvents} />
        </TabsContent>
      </Tabs>

      {canMutate && (
        <details className="group border-y border-border">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:min-h-9 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 shrink-0 group-open:rotate-90" aria-hidden="true" />
            Fundraising setup tools
          </summary>
          <div className="pb-3">
            <GrantWorkspaceTools workspace={liveWorkspace} />
          </div>
        </details>
      )}

      <section className="grid gap-px border border-border bg-border sm:grid-cols-2 xl:grid-cols-4" aria-label="Funding workspace summary">
        <SummaryCell
          label={hasMultipleCurrencies ? "Funding gap by currency" : "Confirmed funding gap"}
          value={hasMultipleCurrencies
            ? summary.fundingByCurrency.map((row) => formatMoney(row.gap, row.currency)).join(" · ")
            : primaryFunding ? formatMoney(primaryFunding.gap, primaryFunding.currency) : "Not available"}
          detail={hasMultipleCurrencies ? "Currencies kept separate"
            : primaryFunding ? `${formatMoney(primaryFunding.pending, primaryFunding.currency)} expected from pipeline (weighted)`
            : "No funding projects to compare"}
        />
        <SummaryCell label="Funding projects" value={liveWorkspace.projects.length.toString()} detail={`${liveWorkspace.projects.filter((project) => project.priority === "high").length} high priority`} />
        <SummaryCell label="Active applications" value={summary.activeApplications.toString()} detail={`${summary.upcomingDeadlines} upcoming deadlines`} />
        <SummaryCell label="Materials to fix" value={summary.materialsNeedingAttention.toString()} detail="missing or stale requirements" />
      </section>

      {selectedProject && (
        <ProjectDetailPanel
          project={selectedProject}
          applications={liveWorkspace.applications}
          assets={liveWorkspace.assets}
          onCreateNeed={canMutate ? () => setNeedEditor({ project: selectedProject }) : undefined}
          onEditNeed={canMutate ? (need) => setNeedEditor({ project: selectedProject, need }) : undefined}
          onClose={() => setSelectedProject(null)}
        />
      )}

      {applicationDrawer && (
        <GrantApplicationDrawer
          seed={applicationDrawer}
          projects={liveWorkspace.projects}
          opportunities={liveWorkspace.opportunities}
          contacts={liveWorkspace.contacts ?? []}
          members={liveWorkspace.members ?? []}
          onClose={() => setApplicationDrawer(null)}
          onSaved={async () => { setApplicationDrawer(null); await refreshWorkspace(); }}
        />
      )}

      {opportunityEditor && (
        <GrantOpportunityModal
          opportunity={opportunityEditor === "new" ? undefined : opportunityEditor}
          onClose={() => setOpportunityEditor(null)}
          onSaved={async () => { setOpportunityEditor(null); await refreshWorkspace(); }}
        />
      )}

      {needEditor && (
        <FundingNeedModal
          project={needEditor.project}
          need={needEditor.need}
          onClose={() => setNeedEditor(null)}
          onSaved={async () => { setNeedEditor(null); await refreshWorkspace(); }}
        />
      )}
    </div>
  );
}

function SummaryCell({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 bg-background p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 wrap-break-word text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}
