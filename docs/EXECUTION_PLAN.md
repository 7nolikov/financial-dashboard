# Status

Version 2.0.0 implements ADR-0001 to ADR-0004. Requirement status is kept in ADR-0001 and ADR-0004.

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

## Later

- Shortfalls lose value with inflation because no interest is added (ADR-0003, step 7). The total is
  therefore understated in today's euros, and the cautious line can end above the expected one
- Plans for two people. This changes the stored format and needs a new ADR
- React 19, Tailwind 4 and Zustand 5, each as a separate change
