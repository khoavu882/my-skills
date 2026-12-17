# React

Check the installed React version and whether the project uses a meta-framework (it may own routing and data) or the React Compiler.

## Mapping

| Core rule | React |
|---|---|
| Computed values | calculate during render; `useMemo` only for a measured cost |
| Reset state when the record changes | give the subtree a `key` |
| Server data | the repo's query library or route loader; a hand-written effect needs cancel or ignore-stale cleanup |
| URL state | the router's search params (`useSearchParams` in React Router) |
| Unsaved-edits guard | the router's blocker (React Router's `useBlocker` needs the data or framework mode) |
| Enter and leave motion | the repo's animation approach; else `<ViewTransition>` where the project's version has it (it animates updates made in a Transition); else keep the element mounted until its exit transition ends, or remove it at once when none runs |
| Failure boundary | an Error Boundary per route or region |
| Code splitting | `lazy` + `Suspense`, declared at module top level |
| Raw HTML sink | `dangerouslySetInnerHTML` |
| Component tests | React Testing Library |

## Traps

- Effects are for synchronizing with something outside React; a reaction to a click belongs in the event handler.
- Error Boundaries do not catch errors from event handlers or plain async callbacks; handle those where they happen.
- With the compiler on, do not hand-memoize new code by habit, and do not strip existing `memo` or `useMemo` without testing.

## Actions and concurrent APIs, where the project's version has them

- A function passed to `<form action>` resets uncontrolled fields when it returns without throwing, including when it returns a validation error. Return the submitted values and feed them back as `defaultValue`.
- `useActionState` gives result and pending state for a submit.
- Set `useOptimistic` state only inside an Action or `startTransition`; it falls back to the real value when the transition ends.
- A promise read with `use` must come from a cache or a framework, not be created during render.
- `useTransition` keeps the current UI responsive during a slow update; `useDeferredValue` lets typing stay ahead of a slow list.

## Avoid

- Components defined inside components.
- Array index as `key` for lists that reorder, insert or delete.
- Silencing the hooks dependency lint instead of fixing the dependency.

Docs: react.dev/learn/you-might-not-need-an-effect; react.dev/reference/react (useActionState, useOptimistic, use, lazy); react.dev/reference/react-dom/components/form; reactrouter.com.
