#!/usr/bin/env node
// Runs .github/workflows/verify.yml on this machine. Each job's `run` steps execute
// in order with the workflow's env; job services start as disposable Docker
// containers. Action (`uses`) steps are skipped: this checkout is the workspace and
// the local Node install is the runtime. Unsupported workflow syntax fails loudly
// so the local run cannot silently drift from GitHub Actions.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const workflowPath = ".github/workflows/verify.yml";
// Steps that only provision the hosted Ubuntu runner; `prerequisites` covers them locally.
const runnerOnlySteps = new Set(["Install release-gate system tools"]);
const prerequisites = ["docker", "git", "curl", "openssl", "psql", "pg_isready", "createdb", "dropdb"];

const args = process.argv.slice(2);
const listOnly = args.includes("--list");
const selectedJobs = args.flatMap((arg, index) => (args[index - 1] === "--job" ? [arg] : []));
const unknownArgs = args.filter((arg, index) => arg !== "--list" && arg !== "--job" && args[index - 1] !== "--job");
if (unknownArgs.length > 0) fail(`Unknown arguments: ${unknownArgs.join(" ")}\nUsage: npm run ci:local -- [--list] [--job <id>]...`);

const workflow = parse(readFileSync(join(root, workflowPath), "utf8"));
const jobs = Object.entries(workflow.jobs).filter(([id]) => selectedJobs.length === 0 || selectedJobs.includes(id));
for (const id of selectedJobs) if (!workflow.jobs[id]) fail(`No job "${id}" in ${workflowPath}.`);
for (const name of runnerOnlySteps) {
  if (!Object.values(workflow.jobs).some((job) => job.steps.some((step) => step.name === name))) {
    fail(`Runner-only step "${name}" no longer exists in ${workflowPath}; update scripts/ci-local.mjs.`);
  }
}

const sha = git(["rev-parse", "--verify", "HEAD^{commit}"]);
const expressions = { "github.sha": sha, "github.workspace": root };
const plans = jobs.map(([id, job]) => ({ id, job, steps: job.steps.map(planStep) }));

if (listOnly) {
  for (const { id, job, steps } of plans) {
    console.log(`${id}${job.services ? ` (services: ${Object.keys(job.services).join(", ")})` : ""}`);
    for (const step of steps) console.log(`  ${step.skip ? `skip (${step.skip})` : "run "}  ${step.name}`);
  }
  process.exit(0);
}

const envFiles = readdirSync(root).filter((name) => /^\.env(\..+)?$/.test(name) && name !== ".env.example");
if (envFiles.length > 0) {
  fail(`Refusing to run with ${envFiles.join(", ")} present: Astro, Vite and dotenv would load it and could reach real services.\nRun in a checkout without local environment files, such as an Orca workspace.`);
}
const missing = prerequisites.filter((command) => spawnSync("sh", ["-c", `command -v ${command}`]).status !== 0);
if (missing.length > 0) fail(`Missing local tools: ${missing.join(", ")}.`);
if (git(["status", "--porcelain"]) !== "") {
  console.warn(`warning: uncommitted changes are included in the run but reported as revision ${sha.slice(0, 12)}.`);
}

const containers = [];
const workDir = mkdtempSync(join(tmpdir(), "label-suite-ci-local-"));
const cleanup = () => {
  for (const name of containers.splice(0)) spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
  rmSync(workDir, { recursive: true, force: true });
};
process.on("exit", cleanup);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(130));

const results = [];
for (const plan of plans) results.push({ id: plan.id, ...(await runJob(plan)) });

console.log("\nLocal CI summary");
for (const { id, ok, seconds, failedStep } of results) {
  console.log(`  ${ok ? "pass" : "FAIL"}  ${id} (${seconds}s)${failedStep ? ` at "${failedStep}"` : ""}`);
}
process.exitCode = results.every((result) => result.ok) ? 0 : 1;

function planStep(step) {
  const name = step.name ?? step.uses ?? "unnamed step";
  if (step.uses) return { name, skip: "action" };
  if (runnerOnlySteps.has(name)) return { name, skip: "hosted runner provisioning" };
  for (const key of Object.keys(step)) {
    if (!["name", "run", "env"].includes(key)) fail(`Step "${name}" uses "${key}", which scripts/ci-local.mjs does not support.`);
  }
  return { name, run: expand(step.run, name), env: expandValues(step.env ?? {}, name) };
}

async function runJob({ id, job, steps }) {
  const started = Date.now();
  const seconds = () => Math.round((Date.now() - started) / 1000);
  console.log(`\n=== job ${id}`);
  const requestedNode = job.steps.find((step) => step.uses?.startsWith("actions/setup-node"))?.with?.["node-version"];
  if (requestedNode && String(requestedNode).split(".")[0] !== process.versions.node.split(".")[0]) {
    console.warn(`warning: ${id} requests Node ${requestedNode}; running with local Node ${process.versions.node}.`);
  }
  const jobEnv = expandValues(job.env ?? {}, id);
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
  const exported = {};
  for (const step of steps) {
    if (step.skip) continue;
    console.log(`\n--- ${id} / ${step.name}`);
    writeFileSync(githubEnvFile, "");
    const scriptFile = join(workDir, "step.sh");
    writeFileSync(scriptFile, step.run);
    const env = { ...process.env, ...jobEnv, ...exported, ...step.env, GITHUB_ENV: githubEnvFile, GITHUB_WORKSPACE: root };
    const code = await runFiltered("bash", ["--noprofile", "--norc", "-eo", "pipefail", scriptFile], env);
    Object.assign(exported, parseGithubEnv(readFileSync(githubEnvFile, "utf8"), step.name));
    if (code !== 0) {
      stopServices();
      return { ok: false, seconds: seconds(), failedStep: step.name };
    }
  }
  stopServices();
  return { ok: true, seconds: seconds() };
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
function runFiltered(command, commandArgs, env) {
  return new Promise((resolveRun) => {
    const child = spawn(command, commandArgs, { cwd: root, env, stdio: ["inherit", "pipe", "inherit"] });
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

function expand(text, context) {
  return String(text).replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_, expression) => {
    if (!(expression in expressions)) fail(`"${context}" uses \${{ ${expression} }}, which scripts/ci-local.mjs does not support.`);
    return expressions[expression];
  });
}

function expandValues(values, context) {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, expand(value, context)]));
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
