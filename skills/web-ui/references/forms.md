# Forms and multi-step flows

Use the repo's form library. A short form needs none: the native `<form>` and its submit event are enough.

## Structure

- A real `<form>` with a submit button, so Enter and password managers work.
- A button inside a form submits by default. Every other button says `type="button"`.
- A custom Enter handler returns early while an input method is composing (`event.isComposing || event.keyCode === 229`), or typing Chinese, Japanese or Korean submits half a word.
- Every control has a visible label. A placeholder is not one.
- Set `autocomplete` and `inputmode`; never block paste.
- `type="number"` is for quantities a user steps up and down. Codes, card and account numbers and money are text inputs with `inputmode="numeric"` or `"decimal"`.

## Validation

- Check on submit (or on leaving a step). Do not show an error while someone is still typing a value for the first time; once an error shows, re-check as they type so it clears.
- Keep submit enabled for invalid input, so pressing it explains what is missing. While the request runs, do not set `disabled` on the focused button, which drops focus to the page: ignore repeat submits in the handler and mark the button `aria-disabled="true"` (that alone blocks nothing). Keep its label next to the progress indicator.
- On failure: a summary at the top that takes focus and links to each field, plus an inline message at each field with the same words. Mark the field `aria-invalid` and point `aria-describedby` at the message only while it shows: referenced text is read even when hidden.
- Client rules are a convenience copy of the server's. Map server refusals to fields by error code or field path; anything unmapped goes to the summary, never dropped.
- Every refusal and failure keeps what was typed.

## Money, numbers and dates

- Keep money in the API's representation (integer minor units or a decimal string) with its currency. No float arithmetic; the server computes totals that are charged.
- Format with `Intl.NumberFormat` and the user's locale. `Intl` does not parse: decide which separators the field accepts, show the parsed value back, and format on blur so the caret does not jump.
- A date without a time is not an instant. `new Date("YYYY-MM-DD")` is read as UTC and shows as the previous day west of Greenwich. Say which time zone a date and time is in when it matters.

## Actions that cannot be undone

Prefer undo for anything reversible. Confirm only what is costly or permanent:

- The dialog states the action with its object and amount.
- Initial focus goes to the safe choice.
- It stays open with a pending state until the answer arrives, and shows a refusal inside itself.

## Multi-step flows

Use steps only when the input does not fit one screen or later questions depend on earlier answers.

- One draft shared by all steps. "Next" validates the current step; "Back" neither validates nor discards.
- Each step is a URL or history entry, so browser Back goes one step. Opening a later step without its data redirects to the first incomplete one.
- A review page lists every answer with a "Change" link that returns to the review afterwards.
- Do not ask twice for something already given; prefill it.
- Submit once, from the review. After success, replace the history entry so Back cannot resubmit.
- Say where the draft lives (memory, session storage, server) and what a reload does to it. Sensitive fields are not persisted in the browser.
- While there are unsaved edits, guard in-app navigation with the router's mechanism and closing the tab with `beforeunload`, added only while dirty. It does not fire reliably on mobile, so it is a warning, not a way to save.

## Avoid

- A reset button beside submit.
- Splitting one value, such as a phone or card number, into several inputs.
- Silently trimming, rounding or truncating what the user entered; show what will be sent.

Docs: developer.mozilla.org (`<button>`, `<input type="number">`, keydown event, Date, beforeunload event); w3.org/WAI (error suggestion, error prevention, redundant entry).
