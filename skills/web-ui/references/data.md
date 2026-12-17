# Data: reads, writes, caching

Use the data layer the repo has. A single read with no sharing or refetching can use the framework's route loader or one `fetch` with an abort signal. Once several views share data, or writes must refresh reads, a server-state library or the framework's equivalent beats a hand-rolled cache. If the repo has none, propose one and ask before adding it.

## Reads

- `fetch` resolves on 404 and 500. Check `response.ok` in one client function, or errors arrive downstream as data.
- The cache key holds everything that changes the answer: ids, filters, page, sort, locale, and the signed-in user or tenant.
- Inputs that change quickly (search, filters) can answer out of order. Cancel the superseded request with its signal, or ignore its result.
- Debounce the request, not the keystroke's rendering.
- Changing a filter or sort returns to the first page.
- Paging keeps the previous page on screen while the next loads, and ignores "next" until the new page is real, without disabling a focused button.
- Start reads that do not depend on each other together.

## Retries and errors

- Know the library's defaults before relying on them: some retry every failed query several times, which delays the error state and repeats a refusal that will never change.
- On reads, retry network failures, 5xx, 408 and 429 with backoff, waiting as long as `Retry-After` says. Do not retry other 4xx refusals.
- Never auto-retry a write unless the server makes it safe to repeat, such as with an idempotency key. Reuse that key for the user's retry of the same action.
- Handle an expired session in one place, and do not throw away what the user typed while doing it.

## Writes

- Block a second submit while the first is in flight. That covers double clicks only; the server has to refuse duplicates.
- Afterwards, invalidate or update every view that shows the changed data: detail, list, counts, menus. Decide whether to wait for the refetch before navigating; not waiting can show the old row.
- Clear the cache on sign-out and on account switch.

## Optimistic updates

Use one only when refusal is rare, the client can compute the result exactly, and undoing it on screen is harmless: a favourite toggle, a reorder. Show a pending state instead for money, permissions, deletion that cannot be restored, or anything the server decides.

Order of steps with a cache library:

1. Cancel in-flight reads of that key, so an older answer cannot overwrite the guess.
2. Snapshot, then apply the change.
3. On failure, restore and tell the user which action failed.
4. On settle, refetch.

With several writes pending on one list, restoring a whole-list snapshot also undoes the others. Roll back only the affected item, or refetch.

## Avoid

- Branching on the text of an error message instead of its status or code.
- Polling with no stop condition, or while the tab is hidden.
- Fetching once per row what one request can return for the page.

Docs: developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch; tanstack.com/query/latest (important defaults, cancellation, optimistic updates, paginated queries).
