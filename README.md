# Woodshop — Offline-First Woodworking PWA

A zero-build, offline-first Progressive Web App for sorting woodworking cut lists, interactive 2D plywood sheet cut-layout diagrams, shopping lists with receipt/cost tracking, and phase-by-phase build instructions.

## Repo-Driven "Push" Workflow
- Every woodworking project lives as a structured JSON file under `projects/` (registered in `projects/index.json`).
- Whenever a new Gemini build plan or edit is committed and pushed to GitHub Pages, simply **reload the PWA or tap Sync** in the top bar.
- The Service Worker (`sw.js`) serves `/projects/*.json` **network-first** (falling back to cache when offline in the shop), while all your checkoffs, actual prices paid, tool staging, and shop notes stay safely persisted in `localStorage` keyed by stable item IDs.

## Features
- **Cut List**: Group by Material, Subassembly, or Kreg ACS Cut Order (Slices); multi-piece quantity steppers; slide-tolerance warnings; one-tap jump to the 2D sheet map.
- **2D Plywood Sheet Visualizer**: Exact to-scale SVG layout with **Final Kreg ACS Breakdown** and **Rough Transport Cuts (1" Margin)** views, slice step-through, 1/8" kerf lines, grain-match indicators, click-to-mark-cut syncing, and a built-in guillotine auto-packer fallback for future projects.
- **Shopping List & Budget Tracker**: Category grouping, estimated vs. actual spent tracking (tap any price pill to log receipts), and local lumber yard sourcing notes.
- **Step-by-Step Build Instructions**: Bench tool staging pills, collapsible phases, key measurement & shop warning badges, and per-step shop notes.
- **Offline & Device Backup**: Warm Shop Light & Dark Walnut themes + JSON Export/Import backup to move progress between phone and iPad.

## Install on Phone / iPad
1. Open the GitHub Pages URL (`https://ralpthan.github.io/woodshop/`).
2. **iOS / iPadOS (Safari):** Tap **Share → Add to Home Screen**.
3. **Android (Chrome):** Tap **⋮ → Add to Home screen → Install**.
