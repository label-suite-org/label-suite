# Repository source of truth

The canonical production source is [label-suite-org/label-suite](https://github.com/label-suite-org/label-suite). `origin` must point to this public repository. GitHub owns source changes, pull requests and CI. Dokploy owns deployment and runtime.

The private `label-suite-org/label-suite_neon_r2` repository retains historical issues and recovery evidence only. Forgejo is retired; no current workflow creates issues, reviews, merges or deployments there. Obsolete procedures are available in Git history, not as current delivery instructions.

## Delivery

1. Verify host, working directory and `git remote get-url origin`. Preserve any unrelated dirty work.
2. Fetch public `origin/main` and use a clean named `codex/` branch/worktree. Run `bash scripts/repository-flow-check.sh start`. Install the `main` guards once per clone with `bash scripts/install-repository-guards.sh`.
3. Make the smallest change and run focused verification for it. GitHub Verify is the full run; use `npm run ci:local -- --report` only when Actions is unavailable. Keep private business records, screenshots, credentials and logs out of this public repository. Use disposable test fixtures.
4. Commit and push the branch, run `bash scripts/repository-flow-check.sh pr`, and open a GitHub PR into public `main`. Pushing `codex/` branches and opening PRs needs no separate approval. Record acceptance criteria, exact verification commands and outcomes.
5. Merge only when Verify and review pass, with deployment authorization and green host admission (`ssh winona 'winona-batch-run true'` prints `state=green`). Verify tests the PR merged with `main` and runs again on the push to `main`, so integrate `origin/main` into the branch only to resolve conflicts. Dokploy's installed GitHub App observes the merge push to `main`; a merge can trigger deployment.
6. Follow the routine or full release path in [public-web-cutover.md](public-web-cutover.md). Verify the deployed SHA, health, and affected signed-in flows separately. Report tested, merged and deployed states honestly. Retain the worktree until production verification.

[AGENTS.md](../../AGENTS.md) and [PUBLIC_SOURCE.md](../../PUBLIC_SOURCE.md) define the current delivery and privacy boundaries. Native physical-device acceptance and provider activation remain separate gates.

## Local checkouts and Orca

Keep one main clone at `~/orca/projects/Label Suite` (Orca repo "Label Suite") and create every task checkout as an Orca worktree under `~/orca/workspaces/Label Suite/<name>`. Do not create clones or worktrees in `~/Documents`, `~/Developer`, `~/.codex/worktrees` or external volumes; remove a worktree once its PR is merged and production is verified.

Install dependencies with `npm run deps:ci`, not plain `npm ci`: it sets `SHARP_IGNORE_GLOBAL_LIBVIPS=1` so a Homebrew `vips` cannot make `sharp` build from source. Run the GitHub Verify workflow locally with `npm run ci:local` (see [release gate](./release-gate.md#ci-verification)).

The Codex operator MCP (`label_suite_operator`) runs from `~/.codex/mcp/label-suite-operator-runtime`, a detached worktree of the main clone. Do not remove it with old worktrees. To update it, run `git -C ~/.codex/mcp/label-suite-operator-runtime checkout --detach origin/main` after fetching in the main clone, then `npm run deps:ci` there.

The native iOS client lives in the private `label-suite-org/label-suite-ios` repository (Orca repo "Label Suite iOS"). It reads the role and capability map from `/api/native/session` and gates only on capabilities in `src/server/native-capabilities.ts`; its Native verification workflow checks those keys against public `main`. Land changes to native sign-in, sessions, roles or capabilities here first, then a linked `label-suite-ios` pull request.

Issues are disabled on the public repository, so the backlog remains in the private `label-suite_neon_r2` issues. Start work from an issue with `orca worktree create --name <task> --reference <issue URL>`; Orca links the workspace to the issue. Pull requests still target public `main`. Do not copy private issue content into public commits or PRs.
