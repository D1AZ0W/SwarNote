# SwarNote Workspace Agent Customizations (`.agents/`)

This directory holds project-local agent customizations discovered automatically by Antigravity and compatible `agentskills.io` / `skills.sh` tooling.

## Structure

- `skills/<skill-name>/SKILL.md` — Project-local skills (on-demand workflows, framework guides, and domain playbooks).
- `rules/*.md` — Optional contextual rules scoped to specific tasks or directories.
  - Note: Root [`AGENTS.md`](../AGENTS.md) remains the always-on engineering rulebook, and [`SPEC.md`](../SPEC.md) remains the source of truth for the API, database schema, and role rules.

## Installing Skills

This environment uses `pnpm` (`npx` is not installed). Install community or vendor skills from [skills.sh](https://skills.sh/) into this workspace with:

```bash
pnpm dlx skills add <package>
```
