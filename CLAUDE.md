# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Drift** — an Eisenhower-matrix todo app where a task's quadrant is a function of today's date, not a manual label. The product premise (tagline: *"tasks move as their time runs out"*) is that tasks drift left across the matrix as their `urgent` date passes and their `deadline` approaches. Do not add UI that lets the user pick a quadrant directly; date + importance are the only intended controls.

This repo is being ported from a single-file prototype (`reference/eisenhower.html`) into a Next.js App Router app. When reproducing behavior, treat the prototype's `progress()`, `quadrantOf()`, and `drawBoard()` as the spec.

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS for styling
- ESLint + Prettier

## Commands

```bash
npm run dev          # local dev server (http://localhost:3000)
npm run build        # production build
npm run start        # serve the production build
npm run lint         # eslint
npm run typecheck    # tsc --noEmit
npm test             # run test suite
npm test -- <pattern># run a single test file or name pattern
```

When making UI changes, run `npm run dev` and exercise the feature in a browser before reporting the task done — type-checks and tests verify code correctness, not feature correctness.

## Architecture

### Core model

A task is `{ id, title, urgent, deadline, imp (1–10), done, scatter (0–1) }`. Three functions encode the entire product logic and must stay consistent with each other:

- **`progress(t)`** → `0..1 | null`. How "out of time" a task is. `0.5` is the crossover where a task becomes urgent; `null` means undated. The list grouping and the matrix x-position both derive from this — change the formula and both views shift together.
- **`quadrantOf(t)`** → `"do" | "schedule" | "delegate" | "drop"`. Importance threshold is `imp >= 6`. Undated tasks are never urgent.
- **Matrix rendering** — x is `progress` (right = time to spare, left = out of time); y is importance with deterministic jitter from `scatter` so equal-importance dots don't overlap.

Keep this logic in a framework-agnostic module (e.g. `lib/drift.ts`) so it can be unit-tested without React.

### Server vs. client components

- The matrix view is interactive (tooltips, recalculation on date change) → client component.
- The composer (add-task form) and list view are interactive → client components.
- Date math depends on the user's local midnight; do all `progress()` evaluation on the client to avoid SSR/CSR hydration mismatches around date boundaries.

### Persistence

The prototype uses `window.storage.get/set` (Claude Artifacts API). In the Next.js port, persistence is undecided — pick deliberately and document the choice here when implemented. Until then, default to `localStorage` behind a small async wrapper that mirrors the prototype's `{ value }` shape, so the core logic can stay storage-agnostic.

Storage key is `drift:tasks:v1`. If the on-disk task shape changes, bump the suffix or extend the migration block (the prototype already migrates legacy `imp:"high"/"low"` strings and backfills `scatter`).

## Conventions

- Keep `lib/drift.ts` pure and dependency-free; render layers (list, matrix SVG) consume it.
- Tailwind tokens should mirror the prototype's CSS custom properties (`--do`, `--schedule`, `--delegate`, `--drop`, the warm-dark palette) — define them in `tailwind.config.ts` rather than inlining hex codes.
- The matrix is hand-rolled SVG, not a chart library. Don't reach for d3/recharts for this — the geometry is simple and the prototype's `spreadY()` collision avoidance is the reference.
