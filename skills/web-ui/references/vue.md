# Vue

Check the installed Vue version, API style (Composition or Options) and whether Nuxt owns routing and data. Match the style the repo uses.

## Mapping

| Core rule | Vue |
|---|---|
| Computed values | `computed`, with no side effects |
| Reusable stateful logic | composables that return refs |
| Server data | the repo's query library (such as `@tanstack/vue-query`) or the meta-framework's loader |
| URL state | the router's query |
| Unsaved-edits guard | `onBeforeRouteLeave`; `onBeforeRouteUpdate` when only params change |
| Enter and leave motion | `<Transition>`, `<TransitionGroup>` |
| Code splitting | route-level dynamic `import()`, `defineAsyncComponent` |
| Raw HTML sink | `v-html`, `innerHTML` |
| Component tests | `@vue/test-utils` or `@testing-library/vue`, whichever the repo has |

## Traps

- A watcher that fetches must cancel the previous request through its cleanup argument, or an older answer can win.
- Destructuring a `reactive` object loses reactivity; keep state in refs when it has to be passed around.
- In query keys pass the ref itself, not `.value`, or the query does not refetch when it changes.
- A component is reused when only route params change, so setup does not run again: react to the params.
- With server rendering, module-level `ref` or `reactive` state is shared by every request and can leak one user's data to another. Create state per request.

## Avoid

- Mutating a prop.
- `v-if` and `v-for` on the same element.

Docs: vuejs.org/guide (computed, watchers, composables, transition, security, SSR, testing); router.vuejs.org/guide/advanced/navigation-guards; tanstack.com/query/latest/docs/framework/vue/reactivity.
