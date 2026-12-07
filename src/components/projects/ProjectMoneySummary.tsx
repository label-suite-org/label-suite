import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ProjectRecord } from "./ProjectsEventsWorkspace";

export function formatRecordedProjectAmount(value: number | string | null | undefined, currency: unknown) {
  const amount = recordedAmount(value);
  if (amount == null) return "Not recorded";
  if (typeof currency !== "string" || !/^[a-z]{3}$/i.test(currency)) {
    return `${amount.toLocaleString("en")} (currency not recorded)`;
  }
  return new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: 0 }).format(amount);
}

export type GrantApplicationSummary = {
  id: string;
  grant_name: string | null;
  grant_currency: string | null;
  status: string | null;
  outcome: string | null;
  amount_requested: number | string | null;
  amount_awarded: number | string | null;
};

function recordedAmount(value: number | string | null | undefined) {
  const amount = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof amount === "number" && Number.isFinite(amount) ? amount : null;
}

export function getRecordedProjectAmounts(project: ProjectRecord) {
  const planned = recordedAmount(project.total_planned);
  const baseline = recordedAmount(project.baseline_funding);
  return {
    planned,
    baseline,
    gap: planned == null || baseline == null ? null : Math.max(0, planned - baseline),
  };
}

export function ProjectMoneySummary({ project, grantApplications }: { project: ProjectRecord; grantApplications?: GrantApplicationSummary[] }) {
  const { planned, baseline, gap } = getRecordedProjectAmounts(project);
  const query = encodeURIComponent(project.id);
  const linkClass = cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-8");

  return (
    <div className="space-y-6">
      <section className="space-y-3" aria-labelledby="project-money-heading">
        <h2 id="project-money-heading" className="text-lg font-semibold tracking-tight">Money</h2>
        <dl className="grid gap-px border border-border bg-border sm:grid-cols-3">
          <Metric label="Planned budget" value={formatRecordedProjectAmount(planned, project.currency)} />
          <Metric label="Baseline funding" value={formatRecordedProjectAmount(baseline, project.currency)} />
          <Metric label="Gap vs. baseline" value={gap == null ? "Cannot calculate" : formatRecordedProjectAmount(gap, project.currency)} />
        </dl>
        <p className="text-sm text-muted-foreground">
          {gap == null ? "A planned budget and a baseline funding amount are both needed to calculate this gap. " : "This compares the recorded project amounts only. "}
          Open Budget for current funding coverage.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href={`/budget?project=${query}`} className={linkClass}>Open Budget</a>
          <a href={`/grants?project=${query}`} className={linkClass}>Open Grants</a>
        </div>
      </section>
      <ProjectGrantApplications applications={grantApplications} title="Linked grant applications" />
    </div>
  );
}

export function ProjectGrantApplications({ applications, title }: { applications?: GrantApplicationSummary[]; title: string }) {
  if (!applications?.length) return null;

  return (
    <section className="space-y-2" aria-label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="divide-y divide-border border-y border-border text-sm">
        {applications.map((grant) => (
          <li key={grant.id} className="space-y-1 py-3">
            <p className="wrap-break-word font-medium">{grant.grant_name || "Grant application"}</p>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
              <span className="capitalize">{(grant.outcome === "unknown" ? grant.status || "No decision" : grant.outcome || grant.status || "Unknown").replaceAll("_", " ")}</span>
              <span>Requested: {formatRecordedProjectAmount(grant.amount_requested, grant.grant_currency)}</span>
              <span>Awarded: {formatRecordedProjectAmount(grant.amount_awarded, grant.grant_currency)}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 bg-background px-3 py-2 sm:block sm:p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word font-semibold tabular-nums sm:mt-1 sm:text-lg">{value}</dd>
    </div>
  );
}
