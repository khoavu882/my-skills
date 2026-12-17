# Visual system, layout and motion

## Tokens

Reuse the host's tokens, theme and components. With a component library, restyle through its theming API, not by overriding its internal class names.

If there is nothing, add only what the task needs as CSS custom properties with semantic names (`--color-text-muted`, not `--gray-500` at the use site): color, a spacing scale, radius, a type scale, shadow, focus ring. Once a token exists, components carry no raw value for it. Support dark mode only if the host does.

## Layout

- Grid for two dimensions, flex for one, `gap` for spacing between children.
- A component that appears in different widths responds to its container: `container-type: inline-size` on an ancestor, then `@container`. That ancestor's width must come from its context, not its content; where content sets it (shrink-to-fit), it collapses. The page layout responds to the viewport.
- A flex or grid child will not shrink below its content by default, so long text overflows instead of truncating. Set `min-width: 0` on it.
- Try the worst data, not the sample: diacritics, CJK and right-to-left text, emoji, a long string with no spaces, translated strings, zero, one and a page plus one items, very large and negative numbers, a broken image.
- `.length` counts UTF-16 code units, so a limit or cut by `.length` or `slice` can split an emoji; count what the user sees with `Intl.Segmenter`.
- Give text of unknown direction `dir="auto"`. Where the product has right-to-left languages, use logical properties (`margin-inline-start`), not left and right.
- Wide tables scroll inside their own container; the page does not scroll sideways.
- Align columns of figures with `font-variant-numeric: tabular-nums`.

## Stability and hierarchy

- Nothing moves after it appears: images have `width` and `height` or `aspect-ratio`, late content has reserved space, a pending button keeps its size. Appearing error text and scrollbars shift things too (`scrollbar-gutter: stable` for the latter).
- One primary action per view. Destructive actions are set apart from it.

## Motion

Animate only to explain a change: something appeared, left, moved or is working. Frequent actions get little or none.

- Animate `transform` and `opacity`. Animating `width`, `height`, `top` or `left` recomputes layout every frame.
- Use the host's duration and easing tokens. Without any: about 100 to 300 ms, ease-out entering, ease-in leaving.
- A removed element cannot animate out by itself: use the mechanism in the framework reference, or remove it after its exit transition ends (at once when none runs).
- Input is never blocked and data is never delayed to let an animation finish. A second click mid-animation must work.
- Add `will-change` only for a measured jank problem.
- Under `prefers-reduced-motion: reduce`, remove movement, scaling and parallax; a fade or color change may stay. CSS media queries do not reach script-driven animation, so check the preference there too. Handle it per animation: a global `animation: none` also drops the fades, and code waiting for `animationend` or `transitionend` never runs.

The View Transitions API animates between two DOM states. Feature-detect `document.startViewTransition` and fall back to applying the update directly, check support in the project's target browsers, and use the router's or framework's integration where it has one, because the DOM must be updated inside the transition's callback.

Add an animation library (ask first) only for what CSS and the framework cannot do well, such as gestures, physics or interruptible shared-element sequences.

## Avoid

- Animation on first load of content the user is waiting to read.
- A skeleton shaped unlike what replaces it.
- Status shown by color alone.

Docs: developer.mozilla.org (container queries, min-width, View Transition API, prefers-reduced-motion); web.dev/articles/animations-guide; web.dev/articles/optimize-cls.
