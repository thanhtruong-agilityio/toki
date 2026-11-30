# Intent: Keep the conversation list usable on a short window
Author: Thanh Truong (lead).

## Problem
On a window of 720 px or more, the conversation column holds its header, search box and quick links above the list. Only the list scrolls and only the list gives up height, so on a short window little is left for the conversations. The column does not scroll, and no style rule of the app or of the prototype changes it by the height of the window.

Today the quick links are in the look Classic only (TOKI-150). Measured on 2026-11-30 in Chromium, in the app with the browser tests' fake data (12 conversations, no notice above the list), on commit `ebed6bd`, merged since in pull request 506: the list is 190 px high at a window height of 560 px, 80 px at 450 and 20 px at 390.

The new sidebar (`docs/specs/2026-11-30-sidebar-picture-design.md`, TOKI-154) is decided and not built yet. It draws the six quick links in Calm, Focus and Classic, makes their rows 28 px high and takes the filter chips away. The table is an estimate from its prototype, which draws it for Classic; the spec gives the sidebar the same sizes in all three looks. The prototype's own window bar is left out of the heights.

| Window height | List with the quick links: height, whole conversation rows | List if the quick links were not there: height, rows |
| :---- | :---- | :---- |
| 800 | 543 px, 12 | 712 px, 12 |
| 720 | 463 px, 12 | 632 px, 12 |
| 560 | 303 px, 8 | 472 px, 12 |
| 450 | 193 px, 4 | 362 px, 8 |
| 390 | 133 px, 2 | 302 px, 8 |
| 360 | 103 px, 1 | 272 px, 7 |

- 560 px is the smallest supported height (D-054, D-068), and D-068 also says that "the conversation list is always the main area of the sidebar". The new sidebar meets this at 560 px.
- Heights under 560 px still happen: 720 by 450 is what a window of 1440 by 900 gives at 200% zoom, and 844 by 390 is a phone held sideways, which is wider than 719 px and so gets the wide layout. There the quick links leave a few rows of conversations.
- Of the six rows, All unreads sets the unread filter, which the filter button of the header also sets, and the other five are not built: a press shows a message.

Source: the measurement and the estimate above; `docs/specs/2026-11-30-sidebar-picture-design.md` (R13, R14, R16); `docs/specs/2026-11-27-classic-quick-links-design.md` (R1, R5 to R7); `packages/ui-web/src/conversation-list/conversation-list.css`; `e2e/prototype/index.html`; decisions D-054 and D-068.

## Proposed outcome
- On a short window 720 px or wider, in Calm, Focus and Classic, the conversation list stays the main area of the column: a person can see several conversations, move through them and open one.
- Whatever the quick links give up to make that room, the owner has decided that it is not needed at that height, or a person can still reach it.
- On a window that is high enough, the column looks as the new sidebar describes it.

## Affected users and systems
- Users: people who use Toki in a browser window 720 px or wider that is short: a zoomed page, a phone held sideways, a very low window.
- Systems: `packages/ui-web` (the conversation list, its quick links and their styles), the browser tests, and the specs of the sidebar whose sentences the choice changes.

## Constraints
- The narrow layout (719 px and below) is not changed.
- The smallest supported size stays 360 by 560 px, and the conversation list is the main area of the sidebar (D-054, D-068).
- A control that is shown can be reached and used by keyboard, and its focus can be seen; a control that is not shown is not in the Tab order and is not read by a screen reader.
- The work builds on the new sidebar and changes no size or colour of it, with no colour literal. Neither the sidebar spec nor the prototype has a rule for a short window, so a height limit or a shorter form is a new choice of the owner.

Source: `docs/specs/2026-11-30-sidebar-picture-design.md`; decisions D-054 and D-068.

## Open questions
1. Which window heights must this cover: only the supported ones (560 px and above), or also the shorter ones that zoom and a sideways phone give?
2. How much room must the list keep?
3. What do the quick links do on a short window: are they hidden, shortened, scrolled away, or left as they are?
4. If the choice depends on a height limit, which height is it?
5. If rows are hidden, may all six go, now and when their pages are built?
6. May other parts of the column give up height too?
7. Is the prototype changed to show the chosen behaviour?
8. With the filter chips gone, how does a person see that the list is filtered when All unreads is hidden?
