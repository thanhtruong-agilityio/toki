# Keep the conversation list usable on a short window design

Date: 2026-11-30 · Status: draft for review
Intent: docs/intents/short-window-list.md (Thanh Truong, lead)
Ticket: TOKI-155

## Goal
People who use Toki in a window 720 px or wider and lower than 560 px (a zoomed page, a phone held sideways) need to see and open their conversations. With the new sidebar the list would be 193 px high at 450 px and 133 px at 390 px. With this change the quick links are hidden below 560 px, in Calm, Focus and Classic, so the list gets that room.

## Scope
- In: when the quick links block is shown, depending on the height of the window; the tests of that rule; the edits of the specs whose sentences it changes.
- Out (not now): every size and colour of the sidebar; the header, the search box, the name search field and the filter menu; the six rows and their actions; the layout under 720 px; the prototype; the pages the rows will lead to.
- Order: this work starts after the new sidebar (TOKI-154) is built and merged.

## Requirements
Each requirement holds in Calm, Focus and Classic, except where it names the narrow layout.

- R1. A window high enough. On a window 720 px or wider and 560 px or higher, the quick links block is shown with its six rows, as the sidebar spec describes it. Check: a browser test at 720 by 560 and 1280 by 800.
- R2. A short window. On a window 720 px or wider and lower than 560 px, the quick links block is not shown: no row is visible, none is reached by Tab and none is in the accessibility tree. Check: a browser test at 720 by 559, 720 by 450 and 844 by 390.
- R3. The room of the list. With the 12 conversations of the browser tests, no notice above the list and the name search field not displayed, the list is at least 290 px high at 720 by 560, 350 px at 720 by 450 and 290 px at 844 by 390. Check: a browser test that measures the list.
- R4. A change of height. When the height of the window crosses 560 px, by resizing or by zooming, the block is hidden or shown without a reload. Check: a browser test that resizes an open page in both directions.
- R5. The filter. Hiding the block changes no filter: when All unreads set the filter Unread and the block is then hidden, the list stays filtered, the filter menu marks Unread, and choosing All there shows every conversation. Check: a browser test.
- R6. The rest of the column. On a short window the header, the search box and the name search field are shown and work as on a higher window, and Tab reaches no row of the block between them and the list. Check: a browser test at 720 by 450.
- R7. The narrow layout. On a window narrower than 720 px the column is the same at every height as before this change. Check: the existing narrow browser tests pass without a change, and the style sheet test finds the height condition only on rules for 720 px and wider.
- R8. The specs say what the app does. The same pull request edits, in place, each sentence of `docs/specs/` that says the block is shown from 720 px whatever the height: in the sidebar spec, the quick links spec and the conversation list spec. Check: the diff of the pull request holds these edits.
- R9. The notes for later work. The same pull request adds to the sidebar spec that the prototype shows the block at every height, and that a ticket which builds the page of one of the five rows says how that page is reached on a window lower than 560 px. Check: the diff of the pull request holds both sentences.

## Design
### Screens
| Window 720 px or wider | The column, from the top |
|---|---|
| 560 px high or higher | header, search box, quick links, list |
| lower than 560 px | header, search box, list |

The name search field is displayed in both when the sidebar spec says so.

### The rule
The change is in the style sheet only. Each rule that shows the block gets a second condition, a window height of at least 560 px, next to the width of at least 720 px; where no rule shows it, the block stays hidden. The component and the web app do not change. A browser zoom lowers the height that the condition reads, so a zoomed window counts as short.

### Expected room
An estimate of 2026-11-30 from the prototype of the new sidebar, which draws it for Classic, without the prototype's own window bar. "Rows" are the conversation rows wholly in view. The app is not built yet; the figures of R3 are these, rounded down.

| Window height | With the block: list, rows | Without it: list, rows |
|---|---|---|
| 560 | 303 px, 8 | not used |
| 450 | 193 px, 4 | 362 px, 8 |
| 390 | 133 px, 2 | 302 px, 8 |
| 360 | 103 px, 1 | 272 px, 7 |

### Layout
```
packages/ui-web/src/conversation-list/conversation-list.css
packages/ui-web/tests/conversation-list/conversation-list.css.test.ts
e2e/ (the browser tests of the quick links)
docs/specs/ (the files of R8 and R9)
```

## Testing
- First the style sheet test, seen to fail: it expects the height condition on the rules that show the block.
- Then the browser tests of R1 to R6 in the three looks, seen to fail.
- The UI parity check uses windows 800 and 844 px high, which are above the limit, so its reference images should not change.
- Fake data only. Before the pull request: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` and `pnpm test:e2e:parity`.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| The narrow layout (719 px and below) is not changed. | R7 |
| The smallest supported size stays 360 by 560 px, and the conversation list is the main area of the sidebar (D-054, D-068). | No supported size changes. At 560 px the list is higher than the block (R1, R3). |
| A control that is shown can be reached and used by keyboard, and its focus can be seen; a control that is not shown is not in the Tab order and is not read by a screen reader. | R1, R2, R6; the focus on a row that gets hidden is settled in concern 8. |
| The work builds on the new sidebar and changes no size or colour of it, with no colour literal. Neither the sidebar spec nor the prototype has a rule for a short window, so a height limit or a shorter form is a new choice of the owner. | Scope; the owner chose the limit of 560 px (concern 4). |

## Open questions from the intent
- Which window heights must this cover? Answered in concern 1: every height, on a window 720 px or wider.
- How much room must the list keep? Answered in concern 2: the figures of R3.
- What do the quick links do on a short window? Answered in concern 3: the whole block is hidden.
- Which height is the limit? Answered in concern 4: 560 px.
- If rows are hidden, may all six go? Answered in concern 5: yes, and the later page tickets say how their pages are reached.
- May other parts of the column give up height too? Answered in concern 6: no.
- Is the prototype changed to show the chosen behaviour? Answered in concern 7: no.
- How does a person see that the list is filtered when All unreads is hidden? Answered in concern 9: only in the filter menu.

## Areas of concern
1. Which window heights are covered. Zoom and a phone held sideways give heights under the smallest supported one. Decided: every height on a window 720 px or wider, and the tests include 450 and 390 px (R2, R3). Accepted: this adds no new supported size, and with the limit of concern 4 the rule acts only below the smallest supported height. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
2. How much room the list must keep. Decided: at least 290 px at 560, 350 px at 450 and 290 px at 390 (R3), taken from the estimate and rounded down. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
3. What the block does on a short window. Decided: the whole block is hidden (R2). The choice not taken was to show All unreads alone, which was not measured on the new sidebar. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
4. The height limit. Decided: 560 px (R1, R2). The other choices offered were 700 px, and no rule at all. A notice above the list or the name search field takes more room; neither was measured, and this was not asked of the owner. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
5. Whether all six rows may be hidden. Decided: yes. The filter button of the header does what All unreads does, and the other five rows only show a message; the total number of unread messages is then not shown, and each conversation keeps its own number. Accepted: a ticket that builds the page of one of the five rows says how that page is reached on a short window (R9). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
6. Whether other parts give up height. Decided: none; the header and the search box stay (R6). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
7. Whether the prototype changes. Decided: it does not; the app alone differs from it below 560 px, and the sidebar spec says so (R9). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
8. The focus on a row that gets hidden. In a trial on the earlier sidebar, the focus went to the page when the focused row was hidden. Decided: nothing more is done. Accepted: it happens only when a person resizes or zooms with the focus inside the block. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
9. Seeing that the list is filtered. The new sidebar has no filter chips and its filter button looks the same with a filter on, so below 560 px a filtered list shows with nothing on the screen that says so. Decided: accepted as it is; the filter menu marks the choice and sets All again (R5). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
