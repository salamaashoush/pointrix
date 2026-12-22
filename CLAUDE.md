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
bun run site           # the website, see below
bun run typecheck && bun run lint && bun run format:check
```

## Website

- `docs/*.md` is the reference, read on GitHub and turned into pages by `site/build/docs.ts`. `<!-- demo: name -->` puts a demo from `site/src/demos.ts` there.
- `bun run site` serves it, `bun run site:build && bun run site:test` checks every page, link and demo. `pages.yml` publishes `main`.
- `site/src/examples/*.ts` are apps of one file each, tested in `site/tests/examples.spec.ts`. Pictures of them are in `site/public/examples/`.
- The site imports the library from `src`, so it always shows the code beside it.
- A new option goes into the table of its page in `docs/`. Sizes and benchmark figures stand in `README.md`, `docs/performance.md` and `site/index.html`.
- Do not say in the docs, the website or the README that a version is not released yet.

## Layout

- `src/nano.ts`: `Pointrix`, the pointer engine. Tracks pointers, decides which instance on an element gets them, batches moves into frames, and owns the lifecycle: start, move, end, cancel.
- `src/space.ts`: maps screen pixels to the local pixels of a transform, and follows scrolling.
- `src/drag.ts`, `resize.ts`, `gesture.ts`: subclasses that override `_onStart`, `_onMove`, `_onEnd` and `_wants`.
- `src/dropzone.ts`: zones and their manager. `drops.ts` connects it to `drag.ts` only once a zone exists.
- `src/sortable-core.ts` is the sortable. `sortable.ts` adds auto-scroll, and `lists.ts` lets draggables in.
- `src/rotate.ts`, `select.ts`, `viewport.ts`, `canvas.ts`: tools for editors, each an entry. `canvas.ts` is a `Draggable` whose place comes from an object, through a camera.
- `src/scene.ts`: things that are drawn, for `select.ts`, `group.ts`, `canvas.ts` and the `guides` modifier in place of elements.
- `src/group.ts`: the frame around what is chosen, which moves, resizes and turns it as one box. `arrange.ts` lines things up and is only arithmetic.
- `src/virtual.ts`, `native.ts`, `gamepad.ts`: long lists, files and other windows, game controllers.
- `src/overlay.ts`: the copy in the top layer. Only apps that import it ship it, so the classes know it by its type alone.
- `src/visible.ts`: the part of an element that scrollers and iframes leave visible.
- Sorting: lists and grids. One `Pointrix` on the container serves every item, and everything about a running sort lives in `_sort`.
- `src/modifiers/`: position and size transforms that mutate a shared context.
- `src/binding.ts`: what all framework bindings share. `creators.ts` binds each class, `signals.ts` serves barq and Solid.

## Invariants

- A cancelled interaction never drops and never reorders. `_finish()` in `nano.ts` is the only way out of an active interaction.
- Moves that arrived since the last frame are flushed before the end event.
- An instance cannot be grabbed from inside its own callbacks (`_busy`), as the interaction they belong to is not over.
- Hot paths allocate nothing per frame: events and contexts are one object per instance, mutated.
- Callbacks may throw, cancel, destroy or remove elements at any moment. Run them through `safely()` when work follows, and check `_active` or `_destroyed` after. `e2e/lifecycle-fuzz.spec.ts` tries this at random.
- Never move an element to measure it: that scrolls or widens the page. `Space` reads the matrices from styles.
- Internal members start with `_`. The build shortens those names and removes them from the declarations. `#private` breaks instances kept in Vue's `ref()`.
- Entries must stay in one tsdown build, or each gets its own copy of the shared registries.
- Tests in jsdom have no layout. Anything about geometry, scrolling, focus or touch needs a test in `e2e/`.
- Quote performance only from `bench:browser`. Timing the event handler alone hides the work deferred to a frame.
