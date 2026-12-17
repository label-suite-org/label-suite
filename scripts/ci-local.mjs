#!/usr/bin/env node
// Runs .github/workflows/verify.yml on this machine. Each job gets a fresh detached
// worktree of HEAD (like a clean Actions checkout, so local .env files and build
// output never leak in) and runs its `run` steps in order with the workflow's env;
// job services start as disposable Docker containers. Action (`uses`) steps are
// skipped: the worktree is the checkout and the local Node install is the runtime.
// Unsupported workflow syntax fails loudly so the local run cannot silently drift
// from GitHub Actions.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const workflowPath = ".github/workflows/verify.yml";
// Steps that only provision the hosted Ubuntu runner; `prerequisites` covers them locally.
const runnerOnlySteps = new Set(["Install release-gate system tools"]);
const prerequisites = ["docker", "git", "curl", "openssl", "psql", "pg_isready", "createdb", "dropdb", "ffmpeg", "ffprobe"];

const args = process.argv.slice(2);
const listOnly = args.includes("--list");
// --report posts each job's result as a GitHub commit status, so a pull request shows this run like a hosted check.
// Only this machine starts runs; GitHub receives results and never triggers anything here.
const report = args.includes("--report");
const selectedJobs = args.flatMap((arg, index) => (args[index - 1] === "--job" ? [arg] : []));
const unknownArgs = args.filter((arg, index) => !["--list", "--report", "--job"].includes(arg) && args[index - 1] !== "--job");
if (unknownArgs.length > 0) fail(`Unknown arguments: ${unknownArgs.join(" ")}\nUsage: npm run ci:local -- [--list] [--report] [--job <id>]...`);

const workflow = parse(readFileSync(join(root, workflowPath), "utf8"));
const jobs = Object.entries(workflow.jobs).filter(([id]) => selectedJobs.length === 0 || selectedJobs.includes(id));
for (const id of selectedJobs) if (!workflow.jobs[id]) fail(`No job "${id}" in ${workflowPath}.`);
for (const name of runnerOnlySteps) {
  if (!Object.values(workflow.jobs).some((job) => job.steps.some((step) => step.name === name))) {
    fail(`Runner-only step "${name}" no longer exists in ${workflowPath}; update scripts/ci-local.mjs.`);
  }
}

const sha = git(["rev-parse", "--verify", "HEAD^{commit}"]);
const plans = jobs.map(([id, job]) => ({ id, job, steps: job.steps.map(planStep) }));

if (listOnly) {
  for (const { id, job, steps } of plans) {
    console.log(`${id}${job.services ? ` (services: ${Object.keys(job.services).join(", ")})` : ""}`);
    for (const step of steps) console.log(`  ${step.skip ? `skip (${step.skip})` : "run "}  ${step.name}`);
  }
  process.exit(0);
}

const missing = [...prerequisites, ...(report ? ["gh"] : [])].filter((command) => spawnSync("sh", ["-c", `command -v ${command}`]).status !== 0);
if (missing.length > 0) fail(`Missing local tools: ${missing.join(", ")}.`);
console.log(`Checking out ${sha.slice(0, 12)} for each job.`);
if (git(["status", "--porcelain"]) !== "") console.warn("warning: uncommitted changes are not part of this run; commit them first.");

const containers = [];
const worktrees = [];
const workDir = mkdtempSync(join(tmpdir(), "label-suite-ci-local-"));
const unreported = [];
const cleanup = () => {
  // A run stopped by a signal or a setup failure must not leave its checks pending on GitHub.
  for (const id of unreported.splice(0)) {
    const error = postStatus(id, "error", "Local run stopped before this job finished");
    if (error) console.error(`Could not mark ${id} as stopped on GitHub: ${error}`);
  }
  stopServices();
  for (const path of worktrees.splice(0)) spawnSync("git", ["worktree", "remove", "--force", path], { cwd: root, stdio: "ignore" });
  rmSync(workDir, { recursive: true, force: true });
};
process.on("exit", cleanup);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(130));

if (report) {
  for (const { id } of plans) {
    const error = postStatus(id, "pending", "Running locally");
    if (error) fail(`Could not post a status for ${sha.slice(0, 12)}; push the commit first. ${error}`);
    unreported.push(id);
  }
}

const results = [];
for (const plan of plans) {
  const result = { id: plan.id, ...(await runJob(plan)) };
  results.push(result);
  if (!report) continue;
  unreported.splice(unreported.indexOf(plan.id), 1);
  const description = result.ok ? `Passed locally in ${result.seconds}s` : `Failed locally at "${result.failedStep}" after ${result.seconds}s`;
  const error = postStatus(plan.id, result.ok ? "success" : "failure", description);
  if (error) {
    console.error(`Could not post the ${plan.id} status: ${error}`);
    result.reportFailed = true;
  }
}

console.log("\nLocal CI summary");
for (const { id, ok, seconds, failedStep, evidence } of results) {
  console.log(`  ${ok ? "pass" : "FAIL"}  ${id} (${seconds}s)${failedStep ? ` at "${failedStep}"` : ""}${evidence ? `; evidence: ${evidence}` : ""}`);
}
process.exitCode = results.every((result) => result.ok && !result.reportFailed) ? 0 : 1;

// Returns an error message, or null once GitHub has recorded the status.
function postStatus(jobId, state, description) {
  const posted = spawnSync("gh", ["api", "--method", "POST", `repos/{owner}/{repo}/statuses/${sha}`, "-f", `state=${state}`, "-f", `context=Verify (local) / ${jobId}`, "-f", `description=${description.slice(0, 140)}`], { cwd: root, encoding: "utf8" });
  return posted.status === 0 ? null : (posted.stderr || posted.stdout).trim();
}

function planStep(step) {
  const name = step.name ?? step.uses ?? "unnamed step";
  if (step.uses) return { name, skip: "action" };
  if (runnerOnlySteps.has(name)) return { name, skip: "hosted runner provisioning" };
  for (const key of Object.keys(step)) {
    if (!["name", "run", "env"].includes(key)) fail(`Step "${name}" uses "${key}", which scripts/ci-local.mjs does not support.`);
  }
  expandValues({ run: step.run, ...step.env }, name, {}); // validate expressions before anything starts
  return { name, run: step.run, env: step.env ?? {} };
}

async function runJob({ id, job, steps }) {
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  console.log(`\n=== job ${id}`);
  const requestedNode = job.steps.find((step) => step.uses?.startsWith("actions/setup-node"))?.with?.["node-version"];
  if (requestedNode && String(requestedNode).split(".")[0] !== process.versions.node.split(".")[0]) {
    console.warn(`warning: ${id} requests Node ${requestedNode}; running with local Node ${process.versions.node}.`);
  }

  const workspace = join(workDir, id);
  git(["worktree", "add", "--detach", "--quiet", workspace, sha]);
  worktrees.push(workspace);
  const expressions = { "github.sha": sha, "github.workspace": workspace };

  const jobEnv = expandValues(job.env ?? {}, id, expressions);
  const workflowPort = jobEnv.PORT;
  if (workflowPort && !(await portIsFree(Number(workflowPort)))) {
    const port = await freePort();
    console.warn(`notice: port ${workflowPort} is in use; serving the ${id} app on ${port} instead.`);
    for (const [key, value] of Object.entries(jobEnv)) jobEnv[key] = value.replaceAll(`:${workflowPort}`, `:${port}`);
    jobEnv.PORT = String(port);
  }
  for (const port of servicePorts(job)) {
    if (!(await portIsFree(Number(port)))) fail(`Port ${port} is in use; the ${id} service needs it on 127.0.0.1.`);
  }
  for (const [name, service] of Object.entries(job.services ?? {})) startService(id, name, service);

  const githubEnvFile = join(workDir, `${id}.env`);
  const scriptFile = join(workDir, `${id}.sh`);
  const exported = {};
  let failedStep;
  for (const step of steps) {
    if (step.skip) continue;
    console.log(`\n--- ${id} / ${step.name}`);
    writeFileSync(githubEnvFile, "");
    writeFileSync(scriptFile, expand(step.run, step.name, expressions));
    const env = { ...process.env, ...jobEnv, ...exported, ...expandValues(step.env, step.name, expressions), GITHUB_ENV: githubEnvFile, GITHUB_WORKSPACE: workspace };
    const code = await runFiltered("bash", ["--noprofile", "--norc", "-eo", "pipefail", scriptFile], env, workspace);
    Object.assign(exported, parseGithubEnv(readFileSync(githubEnvFile, "utf8"), step.name));
    if (code !== 0) {
      failedStep = step.name;
      break;
    }
  }
  stopServices();

  // The workflow preserves browser evidence on every run (`if: always()`), so keep it before the worktree goes.
  let evidence;
  if (existsSync(join(workspace, "test-results"))) {
    evidence = join(tmpdir(), `label-suite-ci-local-evidence-${sha.slice(0, 12)}-${id}`);
    rmSync(evidence, { recursive: true, force: true });
    cpSync(join(workspace, "test-results"), evidence, { recursive: true });
  }
  return { ok: !failedStep, seconds: seconds(), failedStep, evidence };
}

function startService(jobId, name, service) {
  const container = `label-suite-ci-${process.pid}-${jobId}-${name}`;
  const dockerArgs = ["run", "-d", "--rm", "--name", container];
  for (const [key, value] of Object.entries(service.env ?? {})) dockerArgs.push("-e", `${key}=${value}`);
  for (const mapping of service.ports ?? []) dockerArgs.push("-p", `127.0.0.1:${mapping}`);
  dockerArgs.push(...(service.options?.match(/"[^"]*"|\S+/g) ?? []).map((token) => token.replace(/^"|"$/g, "")), service.image);
  const started = spawnSync("docker", dockerArgs, { encoding: "utf8" });
  if (started.status !== 0) fail(`Could not start service ${name}: ${started.stderr.trim()}`);
  containers.push(container);
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const health = spawnSync("docker", ["inspect", "--format", "{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}", container], { encoding: "utf8" }).stdout.trim();
    if (health === "healthy" || health === "none") return;
    spawnSync("sleep", ["2"]);
  }
  fail(`Service ${name} did not become healthy.`);
}

function stopServices() {
  for (const name of containers.splice(0)) spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
}

function servicePorts(job) {
  return Object.values(job.services ?? {}).flatMap((service) => (service.ports ?? []).map((mapping) => String(mapping).split(":")[0]));
}

function portIsFree(port) {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.once("error", () => resolvePort(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolvePort(true)));
  });
}

function freePort() {
  return new Promise((resolvePort) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

// Streams stdout without GitHub `::add-mask::` commands so masked values stay off the terminal.
function runFiltered(command, commandArgs, env, cwd) {
  return new Promise((resolveRun) => {
    const child = spawn(command, commandArgs, { cwd, env, stdio: ["inherit", "pipe", "inherit"] });
    let pending = "";
    child.stdout.on("data", (chunk) => {
      const lines = (pending + chunk).split("\n");
      pending = lines.pop();
      for (const line of lines) if (!line.startsWith("::add-mask::")) process.stdout.write(`${line}\n`);
    });
    child.on("close", (code, signal) => {
      if (pending && !pending.startsWith("::add-mask::")) process.stdout.write(pending);
      resolveRun(signal ? 1 : code);
    });
  });
}

function parseGithubEnv(contents, stepName) {
  const values = {};
  for (const line of contents.split("\n").filter(Boolean)) {
    const separator = line.indexOf("=");
    if (separator < 1 || line.includes("<<")) fail(`Step "${stepName}" wrote unsupported GITHUB_ENV syntax.`);
    values[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return values;
}

// Only `github.sha` and `github.workspace` are supported; an empty map validates without substituting.
function expand(text, context, expressions) {
  return String(text).replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (match, expression) => {
    if (!["github.sha", "github.workspace"].includes(expression)) fail(`"${context}" uses \${{ ${expression} }}, which scripts/ci-local.mjs does not support.`);
    return expressions[expression] ?? match;
  });
}

function expandValues(values, context, expressions) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, expand(value, context, expressions)]));
}

function git(gitArgs) {
  const result = spawnSync("git", gitArgs, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${gitArgs.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
