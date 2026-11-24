import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProjectFiles, type ProjectDocumentRecord, type ProjectMediaRecord } from "./ProjectFiles";
import { ProjectGrantApplications, ProjectMoneySummary, type GrantApplicationSummary } from "./ProjectMoneySummary";
import { ProjectOverview } from "./ProjectOverview";
import { ProjectPeople, type ProjectPersonRecord } from "./ProjectPeople";
import { ProjectSchedule } from "./ProjectSchedule";
import { ProjectTasks, type ProjectTaskRecord } from "./ProjectTasks";
import type { ProjectEventRecord, ProjectRecord } from "./ProjectsEventsWorkspace";

const sharedTabs = [
  ["overview", "Overview"], ["schedule", "Schedule"], ["tasks", "Tasks"],
  ["money", "Money"], ["people", "People"], ["files", "Files"],
] as const;
type ProjectTab = typeof sharedTabs[number][0] | "master-tour";

export type ProjectWorkspaceRecord = ProjectRecord & {
  events?: ProjectEventRecord[];
  tasks?: ProjectTaskRecord[];
  people?: ProjectPersonRecord[];
  documents?: ProjectDocumentRecord[];
  mediaAssets?: ProjectMediaRecord[];
  grantApplications?: GrantApplicationSummary[];
};

export type ProjectWorkspaceOptions = {
  artists: { id: string; name: string }[];
  releases: { id: string; title: string }[];
  campaigns: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  projects: { id: string; name: string }[];
};

export function resolveProjectTab(projectType: string, requested: string | null | undefined): ProjectTab {
  const tabs = new Set<ProjectTab>(sharedTabs.map(([id]) => id));
  if (projectType === "tour") tabs.add("master-tour");
  if (requested && tabs.has(requested as ProjectTab)) return requested as ProjectTab;
  return "overview";
}

export default function ProjectWorkspace({ workspace, initialTab, options }: { workspace: ProjectWorkspaceRecord; initialTab?: string | null; options?: ProjectWorkspaceOptions }) {
  const tab = resolveProjectTab(workspace.project_type, initialTab);
  return <div className="min-w-0 space-y-6">
    <header>
      <a href="/projects" className="inline-flex h-11 items-center text-sm text-muted-foreground no-underline hover:text-foreground sm:h-auto">Projects</a>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 wrap-break-word text-2xl font-semibold tracking-tight">{workspace.name}</h1>
        <span className="border border-border px-2 py-1 text-xs capitalize text-muted-foreground">{workspace.project_type.replaceAll("_", " ")}</span>
        <span className="text-xs capitalize text-muted-foreground">{workspace.status || "planning"}</span>
      </div>
    </header>
    <nav aria-label="Project workspace" className="flex flex-wrap border-b border-border">
      {sharedTabs.map(([id, title]) => (
        <a
          key={id}
          href={`/projects/${encodeURIComponent(workspace.id)}?tab=${id}`}
          aria-current={tab === id ? "page" : undefined}
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "h-11 rounded-none border-x-0 border-t-0 border-b-2 px-3 focus-visible:-outline-offset-2 sm:px-4",
            tab === id ? "border-primary text-primary" : "border-transparent text-muted-foreground",
          )}
        >
          {title}
        </a>
      ))}
    </nav>
    {tab === "overview" && <ProjectOverview project={workspace} />}
    {tab === "schedule" && <ProjectSchedule events={workspace.events} />}
    {tab === "tasks" && <ProjectTasks tasks={workspace.tasks} />}
    {tab === "money" && <ProjectMoneySummary project={workspace} grantApplications={workspace.grantApplications} />}
    {tab === "people" && <ProjectPeople people={workspace.people} />}
    {tab === "files" && <ProjectFiles documents={workspace.documents} mediaAssets={workspace.mediaAssets} />}
    {tab !== "money" && <ProjectGrantApplications applications={workspace.grantApplications} title="Grant context" />}
    {options && (
      <details className="border-y border-border text-sm">
        <summary className="min-h-11 cursor-pointer content-center py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9">
          Related records in this workspace
        </summary>
        <p className="mb-2 text-muted-foreground">Records available to select when linking work.</p>
        <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
          <div className="flex gap-2"><dt>Artists</dt><dd>{options.artists.length}</dd></div>
          <div className="flex gap-2"><dt>Releases</dt><dd>{options.releases.length}</dd></div>
          <div className="flex gap-2"><dt>Contacts</dt><dd>{options.contacts.length}</dd></div>
          <div className="flex gap-2"><dt>Campaigns</dt><dd>{options.campaigns.length}</dd></div>
          <div className="flex gap-2"><dt>Projects</dt><dd>{options.projects.length}</dd></div>
        </dl>
      </details>
    )}
  </div>;
}
