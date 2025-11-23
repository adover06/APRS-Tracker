## Repo snapshot

- Tech: React + TypeScript + Vite. Entry: `src/main.tsx` mounts into `<div id="root">` in `index.html`.
- Build system: Vite (dev server `npm run dev`), build runs `tsc -b && vite build` (see `package.json`).
- Styling: Tailwind via `@tailwindcss/vite` plugin and local `src/style.css`.
- Map integration: `mapbox-gl` is initialized in `src/App.tsx` (token currently hard-coded).

## What I should know to be productive

- Start dev server: `npm run dev` (uses Vite). Use that for HMR and local iteration.
- Full build: `npm run build` — it runs `tsc -b` first (project references) then `vite build`.
- Linting: `npm run lint` runs ESLint over the repo.

- Files to inspect when changing behavior:
  - `package.json` — scripts and dependencies.
  - `vite.config.ts` — plugins (React + Tailwind) and general build config.
  - `tsconfig.app.json` / `tsconfig.node.json` — TypeScript project references.
  - `src/main.tsx` — app bootstrap and mount point.
  - `src/App.tsx` — mapbox usage and the app’s main UI container.
  - `index.html` — root element and injected script.

## Patterns & conventions in this codebase

- Keep components in `src/` with .tsx extension; the project expects TypeScript-first files.
- When editing UI, prefer changing `src/style.css` or Tailwind classes rather than `index.html`.
- Mapbox usage: `src/App.tsx` creates a MapboxGL Map with a ref-backed container. Example pattern to follow:
  - Keep a ref for the container (`mapContainerRef`) and for the map instance (`mapRef`).
  - Initialize Mapbox in a React `useEffect` and clean up with `mapRef.current.remove()` on unmount.

## External integrations & secrets

- Mapbox token is currently hard-coded in `src/App.tsx`. Treat it as a secret — prefer moving to an environment variable (e.g., `VITE_MAPBOX_TOKEN`) for new work. Vite exposes env vars prefixed with `VITE_`.
- Common external dependencies: `mapbox-gl`, `@tanstack/react-query` (present but not used in the minimal sample), Tailwind plugins.

## Quick guidance for common tasks

- Add a new page/component: create `src/components/MyComponent.tsx`, use .tsx typing and export default. Import from `src/App.tsx` or routed entry.
- Add runtime config (secrets): add to `.env` or `.env.local` as `VITE_MAPBOX_TOKEN=...` and reference via `import.meta.env.VITE_MAPBOX_TOKEN`.
- When changing types: run `npm run build` locally (it runs `tsc -b`) to catch type/reference errors.

## Debugging hints

- Dev server logs: run `npm run dev` and watch terminal + browser console for HMR/type errors.
- Type errors often surface during `tsc -b`. Use the TypeScript output to locate failing file and tsconfig reference.

## Safety & code review notes

- Avoid committing API keys. This repo currently contains a mapbox token in `src/App.tsx` — consider rotating it and moving to env vars.
- Keep changes limited and run `npm run lint` before opening PRs.

## Where to look next

- If you need to change build behavior, check `vite.config.ts` and `package.json` scripts.
- For runtime layout/styling, inspect `src/style.css`, `src/index.css`, and Tailwind setup in `vite.config.ts` / package.json.

If anything here is unclear or you want me to expand a section (examples for moving the Mapbox token to env, or a short PR checklist), tell me which part and I'll iterate.
