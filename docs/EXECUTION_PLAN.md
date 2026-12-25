# Status

ADR-0001 to ADR-0011 are implemented, and ADR-0012 in part. The status of each requirement is kept in the record that sets it.

## Checked

- CI passes in Chromium, WebKit and Firefox, and deploys the site
- A plan made in the real version 1 build survives the upgrade, with a backup, and then works offline
- The first-use flow and the debt editor work with the keyboard alone
- Text at 200% was reviewed on the result, chart, plan and editor screens in Chromium

## Backlog to the completed state (ADR-0012)

In this order: first what can mislead someone, then what can lose their work, then reach and upkeep.

| #   | Work                                                                                   | Row | Status |
| --- | -------------------------------------------------------------------------------------- | --- | ------ |
| 1   | Random lives and a second calculation                                                  | Q1  | Done   |
| 2   | True sentences for random lives; fixed: a buffer that was "-€5,300 short"              | Q2  | Done   |
| 3   | Damaged files and links                                                                | Q3  | Done   |
| 4   | Random presses; a sign of loading instead of an empty screen                           | Q4  | Done   |
| 5   | Speed on a slow phone, checked on every push                                           | Q5  | Done   |
| 6   | Short and plain sentences, checked on every screen; two in the help were too long      | Q6  | Done   |
| 7   | A decision with the keyboard alone                                                     | Q7  | Done   |
| 8   | Defects put into the engine on purpose                                                 | Q9  | Done   |
| 9   | Compare, tests of bad luck and check-in for random lives                               | Q2  | Done   |
| 10  | Storage full or blocked, a part that cannot be loaded, an update while the app is open | Q10 | Done   |
| 11  | Tests for `store.ts`, `decisions.ts` and `migrate-v1.ts` up to 95%                     | Q8  | Done   |
| 12  | Snapshots of what a screen reader gets                                                 | Q11 | Done   |
| 13  | Split `life.ts`, `Chart.tsx` and `LifeSheets.tsx`                                      | Q13 | Done   |
| 14  | Readable text for search engines, starting with "Can I buy a home?"                    | Q12 | Done   |
| 15  | React 19, Tailwind 4 and Zustand 5, each as a separate change                          | Q13 | Open   |

## Open: needs real devices

- [ ] iPhone with Safari, in the browser and installed: first use, keyboard, editing, export and import,
      offline start, chart
- [ ] Android phone with Chrome: the same
- [ ] One pass with VoiceOver or TalkBack

## Postponed: needs real people

The owner decided on 2026-12-25 to do this later (ADR-0011).

- [ ] Five people without a finance background, by the criteria of W5 in ADR-0005 and W23 in ADR-0010

## Later

- A second person with own investments, a second home. Only after a reason from real use, with a new ADR

## Decided against

- Other languages (ADR-0011) and native apps (ADR-0004)
