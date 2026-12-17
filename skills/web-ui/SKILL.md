---
name: web-ui
description: "Build, change or review web user interfaces in the framework the repository already uses (React, Vue, Svelte, Angular, web components or plain HTML): screens, forms, multi-step wizards, tables and lists, data fetching and view states, optimistic updates, design tokens and layout, motion, accessibility, performance, browser security and UI tests. Use whenever a task touches what a user sees or operates in a browser, including 'add a page', 'make this look better', 'the form loses my input', 'the list is slow' and reviewing existing UI, even if no framework is named. Not for diagrams, slide or poster design, native mobile UI, designing the API behind a screen, or designing a chart itself; a page that contains a chart is in scope."
---

# Web UI

The repository decides the framework, libraries, styling and test tools. This skill decides what has to be true of the screen when you finish.

## Size the work first

- **A wording, spacing or color tweak:** make it, look at it, run the repo's checks. No new state, tests, abstractions or audit. Mention other problems you notice in one line each.
- **A change to an existing screen:** the workflow below, scoped to what the change touches.
- **A new screen or flow, or a review:** the whole workflow.
- **Not this skill:** diagrams, slides, posters, native mobile UI, the design of the API behind the screen, or designing a chart itself. A page that contains a chart is in.

## Workflow

1. **Read the repo.** Its agent or contributor docs, package manifest and lockfile (the installed versions decide which APIs exist), router, data layer, form handling, styling and tokens, component library, test stack, lint and CI tasks.
2. **Trace one existing screen of the same kind**: route, data read, components, mutation, error path, test. Copy its patterns; a second way of doing the same thing is a defect even when it is nicer.
3. **Write down what can happen** before writing markup: who uses the screen, every view state below, what each action does when it succeeds, is refused, fails or never answers, and which actions cannot be undone.
4. **Open the references** for what the task touches (table below), plus the one for the framework. Check library APIs against the docs for the installed version; memory is not a source.
5. **Make the smallest change that does it.**
6. **Look at it running** and run the repo's lint, type, test and build tasks. Then report against "Done" below.

**When the repo lacks something** (no tokens, no data library, no error component, no tests): build inside the task with what is there, and list the gap. Adding a dependency, a design system, dark mode or a global store is its own decision, so ask first.

## Where state lives

| State | Home | Watch for |
|---|---|---|
| Server data | the data library's cache or the framework's route loader | a copy in a store or local state goes stale |
| What a reload, Back or a shared link should restore: filters, sort, page, tab, the selected item a link should open | the URL | parse and default bad values; personal data and secrets stay out |
| Form values and errors | the form library or the form itself | a background refetch overwriting what the user is typing |
| Open, hover, focus, transient multi-select (checked rows) | the nearest common parent | lifting it to a global store for convenience |
| Anything computable from the above | computed, never stored | two copies kept in step by an effect or watcher |

A global store is for state that distant parts of the app both write. Deep prop passing is usually fixed by composition (pass the rendered child) before context or a store.

Follow the repo's folders; if it has no convention, group by feature. Put validation, calculation and wire-to-view mapping in plain modules that run without a DOM, and map the wire shape once at the data boundary.

## View states

Every view that reads data renders each of these on purpose:

| State | Show |
|---|---|
| First load | a placeholder the size of the final content |
| Empty, nothing exists | what this is and the action that creates the first one |
| Empty, filters match nothing | that the filters caused it, and a way to clear them |
| Failed, nothing to show | what failed in the user's words, and retry |
| Refreshing or failed refresh with data | keep the data, mark it as updating or out of date |
| Not allowed, or not found | its own message, not a generic error |

A failed read never renders as empty, zero or sample data: `items ?? []` on an error tells the user they have no orders. Mock data appears only behind an explicit development or test switch.

A write whose answer never arrived is **unknown**, not failed: say so, and let the user check before sending it again.

## Words on screen

A button names what it does ("Delete 3 orders", not "OK"), and the same verb carries through to the dialog and the result message. An error says what happened and what to do next, not "invalid value". Match the product's terms and casing.

## Reviewing or improving existing UI

Run the screen if you can, then walk it: keyboard only, a narrow window, reduced motion, a failed read, a refused and a slow write, double click, reload and Back. Read the code for what the walk cannot show (stale responses, raw HTML, secrets). Report findings worst first as `severity, location, what the user experiences, smallest fix`, separate what you observed from what you inferred, and change nothing unless asked. Do not propose a rewrite or a library swap to fix local defects.

## Done

For what the change touches, report each line as checked (with how), not checked (with why) or not applicable:

- [ ] Each view state above was forced and seen.
- [ ] The flow was completed with the keyboard alone, and focus was visible and sensible after each step.
- [ ] Seen at a narrow (320 CSS px) and a wide viewport, with worst-case data, with nothing jumping on a slow cold load or after input.
- [ ] Refused, failed and repeated submits keep the user's input and do the action at most once.
- [ ] Browser console is clean of new errors and warnings.
- [ ] Repo lint, types, tests and build pass.

Without a browser, say that nothing visual or interactive was verified.

## References

| The task touches | Open |
|---|---|
| Fetching, caching, mutations, optimistic updates, paging | `references/data.md` |
| Inputs, validation, money and dates, confirmation, multi-step flows | `references/forms.md` |
| Tokens, layout, responsive behaviour, animation and transitions | `references/visual-and-motion.md` |
| Any interactive element, dialog, custom widget, async message or table | `references/accessibility.md` |
| Slowness, large lists, bundle size, images | `references/performance.md` |
| Writing or fixing UI tests, browser verification | `references/testing.md` |
| Keys and env variables, user content, personal data, auth, cross-origin calls | `references/security.md` |
| The framework in use | `references/react.md`, `references/vue.md`, `references/svelte.md`, `references/angular.md` |

For web components or plain HTML the topic references apply directly; check labels, id references and focus across shadow roots, and make a custom control form-associated (`ElementInternals`) if it must submit with a form.
