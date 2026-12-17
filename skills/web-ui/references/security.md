# Security and privacy in the browser

Anything shipped to the browser can be read and changed by the user and by any script on the page.

## Secrets and configuration

- No API keys, tokens or passwords in code, config or environment variables that reach the client. Build tools inline some variables into the bundle (in Vite, those with the client prefix, `VITE_` by default).
- CORS is a browser rule that relaxes the same-origin policy. It does not stop other clients and is not access control. An API built for browser use is called directly. A call that needs a secret, or to an API that does not accept browser calls from this origin, goes through the app's own backend. Do not widen a server's CORS policy just to make an error go away. A dev server's proxy does not exist in the built app.

## Untrusted content

- Data from users, APIs and the URL is text. Render it through the framework's escaping.
- Avoid raw-HTML sinks (`innerHTML` and the framework's equivalent). If rich text is required, sanitize at the point of rendering with a maintained sanitizer (ask before adding one; until then render it as text), and say so in the change.
- A URL from data can be `javascript:`. Allow only the schemes you expect before putting it in `href` or `src`.
- A "return to" or "next" parameter is validated as a same-origin path before redirecting.
- Never build templates or code from user input.
- Work within the app's Content Security Policy: do not add `'unsafe-inline'` or loosen a directive to make a change work. Where Trusted Types are enforced, HTML sinks reject plain strings.

## Authorization

Hiding a button or guarding a route is presentation. The server must refuse the action; if it does not, report it. Follow the app's existing session and CSRF mechanism, and do not move tokens into `localStorage`.

## Personal data

- Show the least needed: mask account, card, phone and identity numbers, with a deliberate reveal where the task requires it.
- Keep personal data and secrets out of URLs, console logs, analytics events, error reports and web storage.
- Test data and screenshots use invented people.

## Avoid

- Logging a whole request or form object.
- Putting API error bodies on screen as they arrive.
- Loading a new third-party script without saying what it can read, or a fixed third-party file without an `integrity` hash.

Docs: vite.dev/guide/env-and-mode; developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS; developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API.
