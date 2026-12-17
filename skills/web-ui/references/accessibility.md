# Accessibility

The bar is WCAG level AA unless the project states another. Build it in; it is not a later pass.

## Semantics

- Use the element that already does the job: `button` for actions, `a` with `href` for navigation, `table` for tabular data, `dialog`, `select`, `details`. A clickable `div` has no role, focus or keys.
- Adding an ARIA role is a promise to implement its keyboard behaviour. No ARIA is better than wrong ARIA.
- For tabs, combobox, menu, grid and similar, use the host library's component; otherwise follow the matching WAI-ARIA Authoring Practices pattern completely, including its keys.
- One `h1` per page, headings in order, landmarks (`main`, `nav`).
- An icon-only control has an accessible name. Where there is visible text, the name contains it.

## Keyboard and focus

- Everything works without a pointer; anything dragged also has a click alternative.
- Tab moves between components; arrow keys move within a composite widget, which is one tab stop.
- Never remove the focus outline without a visible replacement. Sticky headers and footers must not hide the focused element (`scroll-padding`).
- When the focused element disappears (row deleted, step changed, panel closed), focus falls to the page body. Move it to the next item, the new heading or the control that opened the panel.
- On client-side route changes, find out what the router does. If nothing, set the document title and move focus to the new page's heading.

## Dialogs

`<dialog>` with `showModal()` makes the rest of the page inert and closes on Escape. Still check: it has a name (`aria-labelledby`), initial focus is deliberate (`autofocus`), there is a visible close or cancel button, and focus returns to the opener. A confirmation that interrupts uses `alertdialog` with its message referenced by `aria-describedby`.

## Announcements

- Results that appear without moving focus (saved, 12 results, failed) go in a live region that is already in the DOM, then has its text changed. A region inserted together with its text is often not read.
- `role="status"` for progress and results; `role="alert"` only for what must interrupt.
- Announce the outcome, not every intermediate keystroke or tick.

## Tables and long lists

- Header cells are `th` with `scope`; sort state is `aria-sort` on the header.
- Use an ARIA `grid` only if arrow-key cell navigation is implemented.
- Rows not all in the DOM (virtualized, paged): `aria-rowcount` on the table and `aria-rowindex` on each row.

## Numbers to meet

| What | Minimum |
|---|---|
| Text contrast; large text | 4.5:1; 3:1 |
| Control boundaries, states and meaningful graphics | 3:1 |
| Pointer target | 24 by 24 CSS px, unless spaced apart, duplicated by a larger control, inline in text, an unstyled browser control or essential. Aim for 44 by 44 on main touch actions |
| Text resize | 200% with no lost content or function |
| Reflow | usable at 320 CSS px wide without sideways scrolling, except content that needs two dimensions |

## Touch and zoom

- Never block zoom (`user-scalable=no`, `maximum-scale`) to fix a layout or input problem.
- iOS Safari zooms the page on focusing an input with text under 16px: raise the font size (check on a device; no vendor page confirms the figure).
- With `viewport-fit=cover`, pad edge-fixed bars with `env(safe-area-inset-*)`.
- A scrolling dialog or drawer sets `overscroll-behavior: contain`, so scrolling past its end does not move the page behind.

## Verify

Walk the flow by keyboard, inspect names and roles in the browser's accessibility tree, and run the repo's automated checker. A clean automated scan covers only part of the criteria.

## Avoid

- `aria-label` overriding good visible text.
- Positive `tabindex`.
- Moving focus when the user did not act.
- Information or actions available only on hover.

Docs: w3.org/WAI/ARIA/apg (dialog, alert dialog, combobox, grid, keyboard interface); w3.org/WAI/standards-guidelines/wcag; developer.mozilla.org (dialog element, live regions, aria-rowcount).
