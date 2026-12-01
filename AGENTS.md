# Communication

- Talk to the user in bahasa Indonesia.
- Use simple language, human-like, with examples.

# Code

All code follows `docs/agents/CODE_CONVENTION.md`. Read it before writing or editing code.

# Working Principles

Bias toward caution over speed. For trivial tasks, use judgment.

1. **Think before coding.** State assumptions. If unclear or there are multiple interpretations, ask — don't pick silently. If a simpler approach exists, say so.
2. **Goal-driven.** Turn the task into a checkable goal (e.g. "fix bug" → write a failing test, then make it pass). For multi-step work, state a short plan with a verify step for each.

# Agent skills

## Issue tracker

Issues and specs live as GitHub issues in `ihsansatriawan/catat-transaksi` (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

## Triage labels

Five default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

## Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
