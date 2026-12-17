# System Design Studio

**Live demo:** https://system-design-studio-five.vercel.app/

Interactive system design learning: guided lessons with animated
architecture simulations, practice quizzes, a visual Design Lab,
cheatsheets, case studies and a capacity calculator.

Learn visually. Experiment. Design better systems.

## Run it

```bash
pnpm install
pnpm dev        # http://localhost:3000
```

Other commands:

```bash
pnpm build      # production build
pnpm start      # serve the production build
pnpm lint       # ESLint
pnpm test       # Vitest unit tests
pnpm typecheck  # tsc --noEmit
```

Requires Node 20+ and pnpm.

## What is in this build

- **Learn** — 9 chapters, 40 lessons, all fully written with working
  simulations (guided steps, diagrams, formulas where they fit).
- **Practice** — quiz runner with hints, explanations and scoring.
- **Design Lab** — drag-and-drop architecture canvas (React Flow),
  save/load in the browser. (PNG/SVG export is not implemented —
  React Flow renders nodes as HTML, so an export would miss them.)
- **Cheatsheets** — searchable reference library.
- **Case Studies** — full URL shortener walkthrough.
- **Calculator** — capacity planning with formulas shown.
- **Search** — client-side search across lessons, cheatsheets and
  case studies.
- **Themes** — light (cream editorial) and dark. Progress is saved
  in the browser; no account needed.

## Local-first mode (Supabase later)

There is no backend in this build and no account system. Curriculum
content lives in typed data files under `data/`; progress, bookmarks
and Design Lab projects live in localStorage
(`sds-progress-v1`, `sds-lab-projects`, `sds-theme-mode`).

To plug in Supabase later, replace the imports in `lib/content.ts`
with Supabase queries returning the same shapes, and add:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

Required tables (see `SPEC.md` for the full ER diagram): profiles,
chapters, lessons, lesson_progress, bookmarks, practice_questions,
practice_attempts, cheatsheets, case_studies, design_projects,
user_preferences. Never commit real keys — use `.env.local`, which
is gitignored.

## Project layout

See `SPEC.md` for architecture, the ER diagram, component hierarchy
and the simulation-engine design. Routes live in `app/`, shared UI in
`components/`, curriculum content in `data/`, and browser state in
`store/`.

## Deployment

The live site is https://system-design-studio-five.vercel.app/
(Vercel project `system-design-studio`, auto-deploys from `main`).
A deploy is a separate, deliberate step: never push or deploy as a
side effect of finishing a build phase.

### Before deploying

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
node scripts/verify-8-worker.mjs   # full regression + journey + a11y, on a prod build
```

All four must be green, and the verify script must report zero
failures, before anything goes live.

### Cache-free redeploy (the procedure that matters)

Vercel reuses the previous build cache by default. On 2026-11-29 a
cached redeploy served new HTML/JS with the OLD stylesheet (missing
the `--diagram-fill-*` variables), so simulation nodes rendered as
solid black rectangles on the live site. The fix was a redeploy
with the cache off — so every deploy after a stylesheet or token
change must use it:

1. Vercel dashboard → the `system-design-studio` project →
   Deployments.
2. Open the latest deployment → ⋯ menu → **Redeploy**.
3. **Uncheck "Use existing Build Cache"**, then Redeploy.
4. Wait for the deployment to reach Ready.

A plain git push also triggers a deploy, but when the change touches
`app/globals.css` (tokens, diagram palette) or any lesson/diagram
rendering, use the cache-free redeploy above instead of trusting the
push-triggered build.

### Served-stylesheet check (after every deploy)

After the deployment is Ready, confirm the live site serves the
current stylesheet — not a stale cached one. The dark-first tokens
are `--bg: #14171c` and the `--diagram-fill-*` variables:

```bash
SITE=https://system-design-studio-five.vercel.app
CSS=$(curl -s $SITE/ | grep -o '/_next/static/[^"]*\.css' | head -1)
curl -s "$SITE$CSS" | grep -o -- '--bg:#[0-9a-f]*' | head -1
# must print: --bg:#14171c
curl -s "$SITE$CSS" | grep -o -- '--diagram-fill-[a-z-]*' | sort -u | wc -l
# must print a count above 0 (17 fills as of the 2.0 upgrade)
```

If `--bg` is anything else, or the `--diagram-fill-*` count is 0,
the live site is serving a stale stylesheet: run the cache-free
redeploy above and check again. Do not tell anyone the deploy is
done until this check passes.

### 404 behaviour

Unknown ids on `/learn`, `/cheatsheets`, `/case-studies`, `/labs`
and `/interview-arena` return HTTP 404 with the branded not-found
page. Note: the very first request to an unknown id right after a
fresh build can return 200 while the not-found page is prerendered;
repeat requests are 404 — always check twice.

## Notes

- All lesson numbers, metrics and estimates are illustrative unless
  a source is stated. The calculator labels its outputs as estimates.
- Case studies are original educational designs, not the real
  architectures of commercial companies.
