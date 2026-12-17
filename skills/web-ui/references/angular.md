# Angular

Check the installed Angular version and which style the repo uses: standalone components or modules, signals or RxJS, reactive or signal forms. Several newer APIs were experimental or preview in earlier versions, so check their status for this one.

## Mapping

| Core rule | Angular |
|---|---|
| Computed values | `computed`; `linkedSignal` for writable state that follows a source |
| Server data | the repo's services with `HttpClient`, `resource` or `httpResource`, or its query library |
| URL state | router query params (component input binding where enabled) |
| Unsaved-edits guard | a `CanDeactivate` guard |
| Forms | the forms approach the repo already uses |
| Enter and leave motion | `animate.enter` / `animate.leave` where available, otherwise what the repo uses |
| Code splitting | lazy routes; `@defer` with placeholder, loading and error blocks |
| Raw HTML sink | `innerHTML` (sanitized by Angular) and `bypassSecurityTrust*` (not sanitized) |
| Component tests | `TestBed`, component harnesses or Testing Library, as the repo does |

## Traps

- `bypassSecurityTrust*` switches sanitization off. Do not use it to make a warning go away, and never on user data.
- `@for` needs a `track` expression tied to identity, such as the item's id.
- Subscriptions made by hand must end with the component; prefer the `async` pipe, signal interop or the repo's teardown helper.
- `TestBed` disables animations by default, so animation behaviour needs a browser test.

## Avoid

- Methods in templates that do real work on every change detection; use `computed`.
- Querying and editing the DOM by hand where a binding does it.

Docs: angular.dev/guide (signals, signals/resource, routing/route-guards, templates/defer, animations, testing); angular.dev/best-practices/security; angular.dev/roadmap.
