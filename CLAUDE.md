## Agent skills

## Code safety

Never run destructive git commands (git checkout -- ., git reset --hard, git clean, git stash drop) without asking first. Commit work in progress before risky operations.

### Issue tracker

Issues are tracked in GitHub Issues (DamKujo/test-task) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
