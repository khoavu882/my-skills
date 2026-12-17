# Performance

Measure before changing anything, on a production build, and keep the before and after numbers.

Targets for real users, at the 75th percentile: Largest Contentful Paint at most 2.5 s, Interaction to Next Paint at most 200 ms, Cumulative Layout Shift at most 0.1. A lab run finds causes; only field data says whether users meet them.

## Find which kind of slow

| Symptom | Look at | Usual fix |
|---|---|---|
| Late first content | request waterfall, server time, render-blocking files | start data at route level and in parallel; render above-the-fold content first |
| Large download | bundle analyzer, newest dependency | split by route; load heavy, rarely used parts on demand |
| Typing or clicking lags | a performance profile of that interaction | paint the response first, defer the rest; break up long tasks |
| Scrolling a list janks | DOM node count, per-row work | page, then virtualize |
| Content jumps | the elements that shifted | reserve space (`visual-and-motion.md`) |

## Rendering

- Profile to find what re-renders and what it costs. Moving state down to where it is used usually beats memoization.
- Add memoization for a measured cost only; follow the framework reference for what the compiler or runtime already does.
- Do not read layout right after writing styles in a loop; it forces a synchronous layout each time.

## Large lists

Prefer server paging, filtering and sorting. Virtualize when a measurement shows the list is the problem; there is no universal row count. As a signal to measure, Lighthouse warns at around 800 DOM nodes in the body and flags an error around 1,400.

Virtualizing has costs: browser find and select-all see only rendered rows, row heights must be managed, and table semantics need indexes (`accessibility.md`). `content-visibility: auto` can be enough for long static content, and keeps it searchable and focusable.

## Loading

- Do not lazy-load images visible on first paint, least of all the largest one. Lazy-load the rest.
- Every lazy part has a loading and a failure state; a chunk can fail to load after a new deploy.
- Before adding a dependency, check its size and whether the platform already does the job.

## Avoid

- Judging speed from the development server.
- Splitting so finely that one click needs a chain of requests.
- A global loading screen where one region is waiting.

Docs: web.dev/articles/vitals; web.dev/articles/optimize-inp; web.dev/articles/browser-level-image-lazy-loading; developer.chrome.com/docs/lighthouse/performance/dom-size.
