# Architecture Decision Records

Binding decisions for the Financial Life Tracker. Where another document in `docs/`, a code comment or
UI copy contradicts an accepted record, the record wins and the other text is a defect.

| ADR                                            | Decision                                         | Status   |
| ---------------------------------------------- | ------------------------------------------------ | -------- |
| [0001](0001-platform-characteristics-goals.md) | Platform goals and strict characteristics        | Accepted |
| [0002](0002-technology-stack.md)               | Technology stack                                 | Accepted |
| [0003](0003-financial-calculation-model.md)    | Financial calculation model for ordinary people  | Accepted |
| [0004](0004-mobile-first-web-app.md)           | Mobile-first web app, no native apps             | Accepted |
| [0005](0005-from-answer-to-decision.md)        | From an answer to a decision: what-if, next step | Accepted |
| [0006](0006-advice-beyond-the-typical-case.md) | Advice for people beyond the typical case        | Accepted |
| [0007](0007-decisions-and-enough.md)           | Decisions, enough, and a range                   | Accepted |
| [0008](0008-clearer-result-and-chart.md)       | A result and a chart that say what they mean     | Accepted |
| [0009](0009-honest-first-answer.md)            | A first answer that is close to the full one     | Accepted |
| [0010](0010-whole-life-and-big-decisions.md)   | A whole life and its big decisions               | Accepted |
| [0011](0011-decisions-that-can-be-paid-for.md) | Decisions that can be paid for                   | Accepted |
| [0012](0012-completed-state.md)                | The completed state                              | Accepted |

## Rules

1. One decision per file, named `NNNN-short-title.md`. Numbers are never reused.
2. Status is `Proposed`, `Accepted` or `Superseded by NNNN`.
3. The decision in an accepted record is not rewritten. To change it, add a new record and mark the old
   one superseded. Compliance tables may be updated as the code changes.
4. Sections: Context, Decision, Alternatives, Consequences.
5. "MUST" is a release blocker. "SHOULD" needs a written reason to skip.
6. Every MUST names how it is verified. A requirement nobody can check does not belong here.
