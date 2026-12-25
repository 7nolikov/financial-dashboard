# Status

ADR-0001 to ADR-0011 are implemented. The status of each requirement is kept in the record that sets it.

## Checked

- CI passes in Chromium, WebKit and Firefox, and deploys the site
- A plan made in the real version 1 build survives the upgrade, with a backup, and then works offline
- The first-use flow and the debt editor work with the keyboard alone
- Text at 200% was reviewed on the result, chart, plan and editor screens in Chromium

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
- React 19, Tailwind 4 and Zustand 5, each as a separate change

## Decided against

- Other languages (ADR-0011) and native apps (ADR-0004)
