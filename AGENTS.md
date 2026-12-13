# AGENTS.md

Authoritative AI control contract for this repository.

## 1. Project Context

- **Name:** `apps/ngl-svelte`
- **Purpose:** serve the anonymous-message experience for the portfolio ecosystem
- **Architecture:** SvelteKit 2 application that submits public messages to Admin APIs with Turnstile protection
- **Execution Model:** runs independently from `apps/ngl-svelte`; stays API-only and delegates persistence to Admin
- **Critical Domains:** Turnstile validation, public-message flow, Admin API compatibility, dark-first shared design tokens

## 2. Technology Baseline

- **Framework:** SvelteKit 2.50.2 with Svelte 5.51.0
- **Runtime:** Bun and Vite
- **Language:** TypeScript
- **Styling:** Tailwind CSS 4 with shared dark-first design tokens from `@naufalrf/design-tokens`
- **Package Manager:** Bun via `bun.lock`
- **Version Policy:** use versions resolved from `package.json` and `bun.lock`; never guess from memory
- **State Management:** Svelte stores/components and app-local route state only
- **Database / ORM:** none directly; consume Admin public APIs only
- **Testing Stack:** `bun run check`, `bun run lint`, `bun run build`; no dedicated automated test runner currently exists

## 3. Architecture and Structure Rules

- Stay API-only; this app must not connect directly to the database.
- Preserve the Turnstile-backed public submission flow rather than bypassing CAPTCHA when issues occur.
- Keep anonymous messaging isolated from admin/business logic by delegating persistence to Admin APIs.
- Preserve the dark-first page shell already established in `src/routes/+page.svelte` using shared design tokens.

## 4. Operational Command Set

- **Install:** `bun install`
- **Dev:** `bun run dev`
- **Build:** `bun run build`
- **Test:** no dedicated automated test command is defined in `package.json`
- **Lint:** `bun run lint`

## 5. Git Workflow Rules

- **Branch Strategy:** not codified locally; default to the user's current branch unless instructed otherwise
- **Review Flow:** not codified locally; do not assume auto-PR work
- **Auto-Commit:** forbidden unless the user explicitly asks
- **Auto-Push:** forbidden unless the user explicitly asks
- **Push Identity:** use only the user's identity
- **Co-Authors:** forbidden unless the user explicitly asks otherwise
- **Ignored Local Agent Artifacts:** inherit the root policy when checked out in the monorepo; standalone checkout should ignore local `.agents/`, `.agent-workspace/`, `.agent-review/`, `.evals/`, `.reviews/`, and `.opencode/` artifacts.

## 6. Agent Behavior

- Read this file first. When checked out in the monorepo, also read `../../AGENTS.md`, `../../PROGRESS.md`, and relevant design/context files. In the standalone repo, use this file and `DEPLOYMENT.md`; parent-relative files are not present.
- Do not guess missing API, CAPTCHA, or design rules that are not evidenced in repo files.
- Keep changes scoped to this app unless an Admin contract or shared rule explicitly requires a cross-app update.
- Preserve existing behavior unless the user asks for a change or a documented contradiction must be repaired.
- Update shared `../../.context/` when present, and this file when a task reveals durable NGL-specific knowledge.
- Append a factual entry to `../../PROGRESS.md` when present; standalone milestones belong in the relevant repo documentation.
- Do not add co-author trailers, assistant attribution, or alternate authorship metadata on the user's behalf.
- Run `bun run check`, `bun run lint`, and `bun run build` after meaningful code changes.

## 7. Authority Order

1. this file
2. Root `AGENTS.md` when this app is checked out in the monorepo
3. Shared `.context/` when present
4. explicit user instruction that does not contradict verified project truth
5. repository code, manifests, env examples, and configs in this app

## 8. Self-Learn and Learned Rules

- Self-learn: add a short factual rule here when a task reveals a recurring NGL-specific quirk, submission caveat, or validation constraint.
- `src/lib/api.ts` posts to Admin `/api/v1/public/messages` and returns envelope-safe fallbacks.
- `src/routes/+page.svelte` assumes Turnstile may be unavailable and degrades by blocking submission, not by bypassing CAPTCHA.
- Turnstile-backed NGL delivery requires CSP allowances for `https://challenges.cloudflare.com`; blocking that origin breaks submission before the Admin API is reached.
- Use SvelteKit public env access (`$env/dynamic/public`) for public browser-exposed runtime config like Turnstile and GA in this app; `import.meta.env` is not reliable here for the current setup.
- NGL Turnstile stays visually hidden until the message field has content; when configured, avoid pre-typing helper copy and reveal the challenge only after user input starts.
- NGL first-party analytics now proxy through `src/routes/api/analytics/+server.ts`; keep pageview/submission telemetry same-origin and separate from GA snippets.
- Keep the Presence websocket endpoint in `PUBLIC_CURSOR_WS_URL` and derive its CSP `connect-src` origins from that same runtime public setting; do not hardcode the production hostname, because Pages previews can use another Presence endpoint.
- Index only the successful HTML landing page at `/`. Keep the layout robots metadata and the server hook’s `X-Robots-Tag` in sync. Native form actions can return HTML with status 200 or 422 and no `page.error`. Exclude both the confirmation and validation errors.
- `static/llms.txt` should follow the canonical section structure from `apps/public-astro/public/llms.txt`, but its content must stay specific to the anonymous-message surface rather than duplicating the full portfolio narrative.
- `svelte.config.js` selects Cloudflare only when `CF_PAGES=1`; normal builds use `@sveltejs/adapter-node` for the parent's VPS rollback service. `Dockerfile` builds this repo independently for the VPS fallback runtime.
