# Testing

Use the repo's runner and tools. Put each case at the cheapest level that can fail for the right reason.

| Level | Covers |
|---|---|
| Unit, no DOM | validation, calculation, mapping, URL parsing |
| Component | states, interaction, what is sent, focus and messages |
| Browser | a few whole journeys, routing, layout, real focus behaviour |

## Component tests

- Query as a user would: role with accessible name, then label, then visible text; a test id last. Needing a test id for a control often means it has no name.
- Drive with simulated user interaction (user-event), not single synthetic events.
- Wait for the thing that should appear (`findBy...` or the runner's retrying assertion); assert absence with `queryBy...`. No sleeps.
- Stub at the network boundary, not the data hook or service, so status handling and mapping run. Stubs drift: type or validate them against the API contract the repo has, and say when no run reached a real backend.
- A fresh query cache per test, with retries off.
- Cover the views and writes you add or whose data handling you change. View: the failed read, empty, and slow response. Write: success, field refusal, server failure, and a double click that sends once.
- A bug fix starts with a test that fails without it.

## Browser tests (Playwright or the repo's equivalent)

- Never against production, and never against a shared environment with real effects unless its owner approves. Point at a local or throwaway stack, or stub the network and abort any request to an unexpected host.
- Register routes before navigating. If stubbed requests still reach the server, a service worker is serving them: block service workers in the test config.
- Fail the test on `pageerror` and on console messages of type error.
- Use locators by role and label with retrying assertions, not fixed timeouts.
- Run the journey at a narrow and a wide viewport, and once by keyboard only.
- Screenshot comparisons differ across operating system, browser and hardware: create and compare baselines in the same environment, and mask changing content. Do not update a baseline without looking at the difference.
- Emulate reduced motion to check that path, and run date and time views under a second time zone (`timezoneId`).

## Looking at the result

Passing tests do not show that the screen looks right. Take screenshots of the states you changed and open them. If you could not, say so.

Watch a cold load on a slow network and then use the screen, at both widths: error text, changed labels and counters move things. The layout-shift metric (CLS) leaves out shifts within 500 ms of a click or key press, so a good score does not show those.

## Avoid

- Asserting component internals, state or CSS class names.
- Large DOM snapshots that get re-recorded on every change.
- Skipping or loosening a failing test to finish.

Docs: testing-library.com/docs/queries/about; testing-library.com/docs/user-event/intro; playwright.dev/docs/network; playwright.dev/docs/test-snapshots; playwright.dev/docs/accessibility-testing.
