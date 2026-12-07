# Drawing mistakes and the review checklist

Check every diagram against this list before handing it over. Each row: the mistake, why it hurts, the fix, and the source. Where the "why" is this skill's own reading, it says (guidance).

| # | Mistake | Why it hurts | Fix | Source |
|---|---|---|---|---|
| 1 | Mixed abstraction levels (a database table next to a whole system, a class in a context diagram) | The reader cannot tell what each box is; the hierarchy breaks | One level per diagram; label what kind of element each box is; keep the same level across a diagram set | c4model.com introduction and FAQ |
| 2 | One giant diagram | Cognitive load is too high and the layout clutters | Split by business area, bounded context, use case or feature; context first, then container, then a focused component or sequence | c4model.com FAQ; cloud design-diagram guide |
| 3 | One diagram where arrows mean several things (dependency, control, data) | Arrows read as any of them | One meaning per set of arrows, stated in the legend; pick the viewpoint that matches the question | Kruchten 1995 (OLD, concept) |
| 4 | Vague arrow labels ("Uses", "Input") | Intent and direction unclear | Label with the intent; on container lines add the protocol or technology | c4model.com notation and checklist |
| 5 | Lines without arrowheads, or double-headed arrows | Initiator and direction unclear; two-way arrows are hard to label | Single-ended arrow from initiator to dependency, unless the legend declares another direction (topic map: into a topic is a publish; context map: upstream to downstream); draw request and response as two flows | cloud guide; c4model.com notation |
| 6 | Sync and async not distinguished | The reader cannot see blocking, coupling or failure paths (guidance) | Where arrows are calls or messages, one convention, stated in the legend: structure diagrams use a solid line for sync and a dashed line for async; sequence diagrams use a filled arrowhead for sync and an open arrowhead for async; the label names the command or event | cloud guide; UML sequence notation |
| 7 | No legend, or unexplained colour, shape, border, icon or acronym | Viewers guess | A key for every encoding; never rely on colour alone, pair it with a pattern | c4model.com checklist; cloud guide |
| 8 | No title, scope, type, date or author | The reader cannot tell what it shows, whether it is current, or whom to ask | A title that names the type and scope; description, last-updated date, owner and version where the medium allows | Brown 2020 (OLD) and IcePanel 2023 posts |
| 9 | Deployment detail in a structure diagram | Environment detail goes stale and clutters | A separate deployment diagram per environment | c4model.com container page |
| 10 | Stale or inaccurate diagrams | They mislead implementers | Update or retire; keep the source in the repository; republish when scenarios change | cloud guide; engineering playbook |
| 11 | Simplifying until it is wrong | Readers act on a false structure | Omit detail instead of misdrawing it | cloud guide |
| 12 | Vendor logos for generic elements; unlabelled icons | Hides what the element is | Generic shapes for generic roles; name icons on the object or in the key | cloud guide; IcePanel post |
| 13 | The same element repeated across many small diagrams with no plan | The diagrams drift apart | Model once and generate the views, or agree how copies stay in sync | Brown 2021 (OLD) |
| 14 | Too many scenarios in the runtime view | Noise | A representative selection judged by architectural relevance | arc42 section 6 |
| 15 | Meaning carried only by a tooltip, hover text or link | Images, print and PDF exports keep none of it (guidance) | Put every fact on the diagram or in the caption; links may add detail, never the only copy of a fact | Guidance |

## Review checklist (guidance, built from the rows above; run on the rendered output)

1. One purpose and one abstraction level; the title says the type and scope.
2. A legend explains every shape, line style, colour and icon; no unexplained abbreviations.
3. Every arrow is single-ended and labelled with what flows. The legend says what that diagram's arrows mean; where they are calls or messages they follow the sync/async convention. Arrows run from initiator to dependency unless the legend says otherwise.
4. Elements at the same level; nothing from another level or from another environment.
5. Sequence and message-flow diagrams show one scenario, the initiator, the end condition and the common failures; 5 to 9 messages for a domain message flow.
6. Text, boxes and labels are readable at the size the reader will see; no overlapping lines hide a relationship.
7. The source is in version control next to what it describes.
8. If it fails rule 1 or crams several questions in, split it by level or question first. If one question still has too many elements, cut in the order below. Do not shrink the font.
9. Where it helps, merge elements of the same kind that always appear together, or drop a duplicate arrow, only when no meaning is lost; name what was done under "Left out:".

## Cutting order before a split (guidance)

Use this when one question, at one level, still has too many elements (past the size guide in `SKILL.md`). A diagram that mixes levels or answers several questions is split first, and the cutting happens inside each part that is still too big. Cut in this order and stop as soon as it reads well. The author does the cutting, never silently: name what was cut under "Left out:", and cut nothing whose removal changes a meaning.

1. Identical instances become one element marked "x 3" (or the real count).
2. A group of leaf elements becomes the group.
3. Side outputs (monitoring, archive, audit copies) that no shown path depends on go.
4. Infrastructure that sits off the paths shown (identity, logging) goes unless it is the subject. A gateway or load balancer on a shown path stays.
5. Still too big: split by level, bounded context, use case or scenario.

## Sources
- https://c4model.com/introduction, undated.
- https://c4model.com/faq, undated.
- https://c4model.com/diagrams/notation, undated.
- https://c4model.com/diagrams/checklist, undated.
- https://c4model.com/diagrams/container, undated.
- https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams, ms.date 2025-08-13, updated 2025-12-09.
- https://arxiv.org/pdf/2006.04975, Kruchten, IEEE Software 12(6), Nov 1995, OLD (concept only).
- https://dev.to/simonbrown/how-to-review-a-software-architecture-diagram-6p0, 2020-07-27, OLD (concept only).
- https://dev.to/icepanel/common-software-diagramming-mistakes-4585, 2023-01-03.
- https://dev.to/simonbrown/diagramming-distributed-architectures-with-the-c4-model-51cm, 2021-05-19, OLD (concept only).
- https://docs.arc42.org/section-6/, undated.
- https://microsoft.github.io/code-with-engineering-playbook/design/diagram-types/, last update 2024-08-26.
- https://en.wikipedia.org/wiki/Sequence_diagram, page last edited 2026-08-18.
