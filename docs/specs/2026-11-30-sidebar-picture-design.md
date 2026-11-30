# Sidebar picture design

Date: 2026-11-30 · Status: draft for review
Intent: docs/intents/sidebar-picture.md (Thanh Truong, lead)
Ticket: TOKI-154

## Goal
A person sees the sidebar of the owner's picture of 2026-11-30 in every look: a narrow, near black rail and a narrow dark column, with the picture's icons, rows and colours. Everything that works in the sidebar today keeps working.

## Scope
- In: the three looks on a window of 720 px or more: the sizes of the frame, the rail and its foot, the column's header, search box, quick links, group headings and rows, the colours of these, the new icons, the prototype, the reference images of the UI parity check, the tests, and the lines of earlier specs that say something else.
- Out (not now): the layout under 720 px; the chat area and the side panel, where each look keeps its colours, radii, cards and density; any server change and anything newly stored; building any section or link that has no feature today; a presence or away state.
- Order: this work starts after the quick links of the column (TOKI-150) are merged.

## Requirements
Each requirement is for the looks Calm, Focus and Classic on a window of 720 px or more, in the light and in the dark scheme.

- R1. The frame. The rail is 54 px wide and the conversation column 280 px, so on Home the main area starts at x 334; outside Home it starts at x 54. Check: a browser test of the positions at 720 and 1100 px in each look.
- R2. The rail rows. The rows are those of today, in the same order, with Admin for an Admin only. Each is 56 px high: the icon in a tile of 38 by 32 px with a radius of 9 px, and under the tile the label in 9.5 px bold. The current section has a filled tile (`#404543`) around its icon only, and a white icon. Check: a browser test measures a row, its tile and the current row, for a Member and an Admin.
- R3. The rail icons. Home draws a filled house, Tasks a checked list and Calendar a calendar with its days; the other rows keep their icons. Check: a unit test of the rows' icon names and a browser test of the Home drawing.
- R4. Sections with no screen. Their rows have the colour and the full strength of a working row. They do nothing on a press or Enter, show no hover tile, and are announced as disabled. Check: a browser test of the colour, the opacity, the attribute and a press.
- R5. The workspace tile. It is 36 px square with a radius of 9 px, a muted teal ground (`#354644`) and the first letter of the workspace in white. Check: a browser test of its computed values.
- R6. The foot of the rail. From the top: the plus in a 36 px circle with a filled ground (`#343837`), the light and dark button with no ground and a light icon, and the avatar as a 36 px rounded square with the person's initials. Check: a browser test of the three, their order and their places.
- R7. The presence dot. The avatar on the rail keeps its dot "Active", with a ring in the colour of the rail. Check: a browser test of the dot and its ring.
- R8. The grounds. The rail is `#111413` with no right line. The column is `#171b1a` with a right line of 1 px (`#292e2d`). The three looks and both schemes use the same values. Check: a browser test in the six states.
- R9. The header. The column starts with the workspace name in 16 px bold white, then the connection dot of 8 px, then at the right the filter button with an icon of sliders and the compose button with an icon of a pen in a square. Both buttons work as they do in Classic today. The heading "Conversations" and its Browse channels button are not displayed. Check: a component test of the icons and a browser test in each look.
- R10. The chevron. A chevron follows the workspace name. It is decoration: it has no name, takes no focus, and a press on the name or on it does nothing. Check: a component test.
- R11. The connection dot. It is amber (`#b0802d`) when the connection is up and hollow when it is down, and keeps its accessible name "Online" or "Offline". Check: a browser test of both states.
- R12. The box "Find a conversation". It is 33 px high on the ground `#202625` with a radius of 8 px, holds the text alone with no icon, and has no visible border. Check: a browser test of the measurements.
- R13. The name search field. It is displayed only after a press on the box, which puts the focus in it, and while it has the focus or holds text. The three filter chips are not displayed; the filter button's menu sets the filter. Check: a browser test of the states of the field, of the hidden chips, and of a filter chosen in the menu.
- R14. The quick links. Six rows of 28 px, each an icon and a label, in the order All unreads, Threads, Meet, Drafts, Saved, Directories, with the picture's icons (Threads a message with lines, Drafts a file with a pen). All six have the same colour and full strength. Check: a browser test of the order, the icons, the height and the opacity in each look.
- R15. The pencil of Drafts. The Drafts row has a pencil at its right end. It is decoration: it has no name and no action of its own. Check: a component test.
- R16. Rows that are not built. A press on Threads, Meet, Drafts, Saved or Directories shows the message it shows in Classic today, and assistive technology is told that the row is not available. All unreads works as it does today. Check: a browser test of one press of each kind and a component test of the hidden text.
- R17. Group headings. Starred, Channels and Direct messages are each a row of 28 px with an icon (a star, a hash, two speech bubbles) and the name as written, not in capital letters, with no chevron. A press folds and opens the group as today. Check: a browser test of the style and of folding each group.
- R18. The "+" of Direct messages. It stays on the heading of Direct messages, displayed at all times. Check: a browser test that it is visible without a pointer over the heading.
- R19. Conversation rows. A row is 28 px high with its icon in a cell of 15 px; a direct message shows an avatar of 18 px. Unread names, counts and mention marks are drawn as today. Check: a browser test of an unread row and a direct message row.
- R20. The open conversation. Its row has the name in bold white on a muted ground of the accent: teal `#376a63`, indigo `#4a508c`, clay `#85533c`, violet `#65508a`. Check: a browser test with each accent.
- R21. Browse channels. The row is 22 px high, bold, with no icon, between the channels and the direct messages in every look. Check: a browser test of its place and style.
- R22. Keyboard and pointer. Every control of the sidebar that does something shows a hover ground and a visible focus ring on the dark ground. Check: a browser test of the ring on a rail row, a header button, a quick link and a conversation row.
- R23. Contrast. Every text of the sidebar has a contrast of at least 4.5:1 against its ground, the initials of its avatars included: their grounds use a lightness of 32 percent. Check: a unit test computes the ratios from the values, for the four accents and every hue of an avatar.
- R24. The chat area and narrow windows. Outside the sidebar each look keeps its colours, radii, cards and density, and under 720 px every look looks and behaves as before. Check: the existing narrow browser tests pass without a change of a number.
- R25. Vietnamese. In Vietnamese every label of the rail and of the column is shown whole; a label that does not fit is shortened in the Vietnamese text. Check: a browser test that no label is cut off.
- R26. Icons. The icon set gains `home-filled`, `list-checks`, `calendar-days`, `sliders`, `square-pen`, `thread` and `file-pen`, each with the same path in the prototype's icon table. Check: the icon tests.
- R27. The prototype. `e2e/prototype/index.html` draws R1 to R23 in the three looks. Check: a browser test of the prototype in each look.
- R28. The parity check. The reference images that change are made again from the prototype, never from the app, and the new hash is recorded. Check: `pnpm test:e2e:parity` runs with no missing reference.
- R29. The earlier specs. The pull request that changes the code also changes, in place, each line that says something else about the sidebar of a look. Check: no line of `docs/specs/` states the old sidebar as current.

## Design
### Screens
1. The rail (R1 to R8).
2. The column on Home: header, search box, quick links, groups and rows (R9 to R21).

### The prototype
The pull request of this spec brings the sidebar of the look Classic in `e2e/prototype/index.html`, with its test and the new hash. The pull request that changes the code extends it to Calm and Focus, adds what the requirements say beyond that drawing (the field shown by the box and the open row of each accent), and makes the reference images again (R27, R28). Where a requirement and the drawing differ, the requirement wins.

### Colours
The sidebar's colours are properties of the design tokens, declared by all six blocks of a look and a scheme with the same values, except the ground of the open row, which follows the accent. The six sidebar properties that Classic has today take the picture's values, and the open row, the current tile, the workspace tile, the plus and the dot get properties of their own. The prototype declares the same values, so the test that compares the tokens with the prototype keeps holding. No style sheet holds a colour literal.

### Components
The shell and the list get no text of their own and read no store. The header and the quick links, which only Classic draws today, are drawn for every look. The sidebar's sizes are fixed and do not follow the density of a look. The filled house is the one icon drawn with a fill.

### Layout
```
packages/tokens/
packages/ui-web/src/icons/
packages/ui-web/src/layout/shell.css
packages/ui-web/src/conversation-list/
apps/web/src/{layout,conversation-list}/
e2e/prototype/index.html, e2e/parity/, e2e/*.spec.ts
docs/specs/ (the files of R29)
```

## Testing
- Written first, each seen to fail for the right reason: the unit tests of the icons, the tokens, the rows and the contrast (R3, R23, R26), the component tests (R9, R10, R15, R16), the style-sheet tests, then the browser tests in the three looks and both schemes at 720 and 1100 px, with a pass at 719 px.
- Existing tests that check the old sidebar of a look are changed where this spec replaces what they check.
- Fake data only: the shell fixture, the faked session of the browser tests and the sample data of the prototype.
- Before the pull request: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` and `pnpm test:e2e:parity` run, and their results are in the pull request.

## Data safety
- Nothing new is stored or sent.

## How each constraint in the intent is met
| Constraint | Met by |
| :---- | :---- |
| A button, row or section with no working feature behind it stays unable to do that feature; how it looks may change. This work adds no new feature to the server and stores nothing new | R4, R10, R15, R16; Data safety |
| Every interface text exists in English and in Vietnamese | R25; this work adds no new text |
| The components of the shell and of the list carry no text of their own and read no store | Design, Components |
| Reference images of the UI parity check are made from the prototype, never from the app | R28 |

## Open questions from the intent
- Does only Classic change, or do Calm and Focus take some of this too? All three looks take the whole sidebar of the picture, its colours included (R1 to R23). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Do the sections with no screen look the same as the working ones, and how does a person tell that they do nothing? They look the same; they show no hover tile and are announced as disabled (R4). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Is the "Active" dot taken off the avatar in Classic? No, it stays (R7). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Do the rail and the column become narrower, and do the Vietnamese labels have to fit? Yes, 54 px and 280 px; a Vietnamese label that does not fit is shortened (R1, R25). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Are the name search field and the filter chips gone, and how does a person then search and filter? The chips go and the filter button filters; the field appears when the box is pressed (R13). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Are all six quick links bright, with the picture's icons and the pencil on Drafts? Yes (R14, R15). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Is the quick links ticket changed now, or finished as decided and changed afterwards? It is finished as decided; this work changes it afterwards (Scope). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Does an Admin keep the Admin button on the rail? Yes (R2). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- How is the Starred group drawn, and where is the "+" of Direct messages? Starred is a heading like the others with a star; the "+" stays visible on Direct messages (R17, R18). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- What does the amber dot beside the workspace name say? It is the connection: amber when up, hollow when down (R11). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- Do the picture's colours replace the sidebar colours in both schemes, and must the text keep a contrast of 4.5:1? Yes to both; the avatar grounds are darker than the picture's (R8, R23). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.
- How are unread counts, mention marks, the open row, hover and keyboard focus drawn? Counts and marks as today, a hover ground and a focus ring; the open row follows the accent (R19, R20, R22). Decided by Thanh Truong (lead, as product owner) on 2026-11-30.

## Areas of concern
1. Which looks change. Decided: all three take the whole sidebar of the picture, so they differ only outside it; this replaces the light sidebar of Calm and Focus (R1 to R23). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
2. A section with no screen that looks like a working one invites a press that does nothing. Decided: the picture's form, with no hover tile and the disabled state read by assistive technology (R4); this replaces the dimmed form of 2026-11-27. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
3. The picture has no presence dot. Decided: the dot stays on the avatar, as decided on 2026-11-27 (R7). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
4. A rail of 54 px is narrow for words such as "Hoạt động" and "Công việc". Decided: 54 px and 280 px; a Vietnamese text that does not fit is shortened (R1, R25). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
5. The picture shows neither the name search field nor the chips. Decided: the chips go, and the field appears when the box is pressed and stays while it holds text (R13). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
6. The quick links were to be dimmed when not built. Decided: all six bright, with the picture's icons and the pencil; the press and the hidden text stay (R14 to R16). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
7. The quick links ticket is in development and changes the same files. Decided: it is finished and merged as written, and this work builds on it. Accepted: part of its look is built twice. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
8. The picture has no Admin button. Decided: an Admin keeps it (R2). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
9. The picture shows no Starred group and no "+" on Direct messages. Decided: Starred is a heading with a star, and the "+" stays visible (R17, R18). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
10. The meaning of the amber dot. Decided: the connection, amber when up and hollow when down (R11). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. A risk for the review: amber can be read as a warning while the connection is fine. Owner: Thanh Truong.
11. White initials on avatar grounds of the picture's strength reach as little as 3.2:1 for some hues. Decided: grounds at a lightness of 32 percent, which reaches 4.7:1 or more for every hue (R23). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
12. The picture shows no unread count, no mention mark, no hover and no focus ring. Decided: counts and marks as today, with a hover ground and a focus ring (R19, R22). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
13. The picture draws a chevron after the workspace name, where nothing can be opened. Decided: it is drawn and does nothing (R10). Accepted: a person may try to press it. Decided by Thanh Truong (lead, as product owner) on 2026-11-30. Owner: Thanh Truong.
14. The picture shows one accent, and Toki has four. Decided: the open row follows the accent, with the picture's teal for teal (R20). Decided by Thanh Truong (lead, as product owner) on 2026-11-30. The three other values are this spec's proposal and reach at least 6.3:1 with white. Owner: Thanh Truong.
