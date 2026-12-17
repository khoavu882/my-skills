# Svelte

Check the installed Svelte version (runes or legacy reactive syntax; do not mix styles in one component) and whether SvelteKit owns routing and data.

## Mapping

| Core rule | Svelte and SvelteKit |
|---|---|
| Computed values | `$derived` (`$derived.by` for longer logic); `$:` in legacy components |
| Shared state | a `.svelte.js` module with `$state`, or stores where the repo uses them |
| Server data | `load` functions; the repo's query library where present |
| URL state | `page.url.searchParams`, updated with links, forms or `goto` |
| Writes | form actions with `use:enhance` where the app uses them |
| Unsaved-edits guard | `beforeNavigate` |
| Enter and leave motion | `transition:`, `in:`, `out:`, `animate:` |
| Reduced motion in script | `prefersReducedMotion` from `svelte/motion`, where the version has it |
| Raw HTML sink | `{@html}` |
| Component tests | `@testing-library/svelte` |

## Traps

- `$effect` is an escape hatch; do not use it to keep one state in step with another.
- Key `{#each}` blocks that reorder, insert or delete.
- SvelteKit reuses a component when navigating between pages that share it: state persists and `onMount` does not run again.
- On the server, module-level variables are shared by all users. Keep per-request data in what `load` returns.
- SvelteKit already announces navigation from `<title>` and resets focus: give every page a title, and do not add a second announcer.
- `use:enhance` resets the form after a successful submit; for an edit form call `update({ reset: false })` in a custom callback. After `fail()`, return the values needed to refill the fields, never passwords.

## Avoid

- Writing to a global store from `load`.
- Suppressing a compiler accessibility warning instead of fixing the element.

Docs: svelte.dev/docs/svelte ($derived, $effect, each, @html, testing); svelte.dev/docs/kit (state-management, form-actions, accessibility).
