# CLAUDE.md

Guidance for Claude Code (claude.ai/code) working in this repo.

## Project

**pointrix**: drag, drop, resize, sort and pinch. Framework-agnostic core with no runtime dependencies, and bindings for React, Vue, Svelte, Solid and barq.

## Commands

```bash
bun run build          # tsdown, one build for all entries
bun run test           # vitest, jsdom
bun run test:e2e       # Playwright: Chromium, Firefox, WebKit and two phones. Needs a build first.
bun run bench:browser  # Playwright benchmark against interact.js, SortableJS and dnd-kit
bun run size           # build, then the gzip budget of each import
bun run typecheck && bun run lint && bun run format:check
```

## Layout

- `src/nano.ts`: `Pointrix`, the pointer engine. Tracks pointers, decides which instance on an element gets them, batches moves into frames, and owns the lifecycle: start, move, end, cancel.
- `src/space.ts`: maps screen pixels to the local pixels of a transform, and follows scrolling.
- `src/drag.ts`, `resize.ts`, `gesture.ts`: subclasses that override `handleStart`, `handleMove` and `handleEnd`.
- `src/dropzone.ts`: zones and their manager. `drops.ts` connects it to `drag.ts` only once a zone exists.
- `src/sortable.ts`: lists and grids. Creates an item's `Draggable` on its first pointer down.
- `src/modifiers/`: position and size transforms that mutate a shared context.
- `src/binding.ts`: what all framework bindings share. `creators.ts` binds each class, `signals.ts` serves barq and Solid.

## Invariants

- A cancelled interaction never drops and never reorders. `finish()` in `nano.ts` is the only way out of an active interaction.
- Moves that arrived since the last frame are flushed before the end event.
- Hot paths allocate nothing per frame: events and contexts are one object per instance, mutated.
- Entries must stay in one tsdown build, or each gets its own copy of the shared registries.
- Tests in jsdom have no layout. Anything about geometry, scrolling, focus or touch needs a test in `e2e/`.
- Quote performance only from `bench:browser`. Timing the event handler alone hides the work deferred to a frame.
