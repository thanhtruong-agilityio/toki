# Intent: Make the sidebar match the owner's new picture
Author: Thanh Truong (lead).

## Problem
The owner has a new picture of the sidebar, drawn in the manner of the look Classic. The app does not match it in any look. Calm and Focus draw the rail and the column in the colours of the page, with no workspace header and no quick links. In Classic, which comes closest, the rail is 68 px wide and its conversation column 288 px, both narrower in the picture. The sections of the rail with no screen are dimmed, the tile of the current section covers the icon and the label, Home, Tasks and Calendar are drawn with other icons, and the avatar carries a presence dot. The column has other colours and icons in its header, a name search field and three filter chips under the box "Find a conversation", and group headings in capital letters with a chevron. The six quick links are not in the app yet, and the decision that describes them dims five of them. A person does not see the sidebar the owner wants.
Source: the owner's picture (2026-11-30), described under Proposed outcome; `packages/ui-web/src/layout/shell.css`; `packages/ui-web/src/conversation-list/conversation-list.css`; `docs/specs/2026-11-27-rail-menu-settings-design.md` (R2, R5, R14); `docs/specs/2026-11-27-classic-quick-links-design.md` (R6, R7).

## Proposed outcome
On a wide window the sidebar looks as the picture shows it, in the look Classic and, as decided while the spec was written, in Calm and Focus too:
- A narrow, near black rail: the workspace letter on a muted tile; then Home, DMs, Activity, Files, Later, Tasks, Calendar and More, each an icon over a small bold label, all equally bright; the current section (Home) has a filled icon on a rounded tile, with the label under the tile; Tasks is a checked list and Calendar shows its days.
- At the foot of the rail: a plus in a filled circle, a sun, and the person's avatar as a rounded square with their initials and no dot.
- A narrow, dark column. Its top holds the workspace name with a chevron, an amber dot, a filter button with sliders and a compose button with a pen in a square; under them the box "Find a conversation", with no icon.
- Six quick links, all equally bright, each an icon and a label: All unreads, Threads, Meet, Drafts, Saved, Directories. The Drafts row has a pencil at its right end.
- Then the heading "Channels" as a row with a hash icon, the channels (the open one on a muted teal ground in bold white), "Browse channels" in small bold letters with no icon, and the heading "Direct messages" as a row with a chat icon. Headings are not in capital letters.
- No name search field and no filter chips are seen.
The picture shows one workspace with one channel, nothing unread and no direct message. It does not show the light scheme as such, an Admin button, a Starred group, a count of unread messages, a hover or a focus ring.
Source: the owner's picture of 2026-11-30; the prototype as changed with this intent (`e2e/prototype/index.html`, look `classic`; Calm and Focus are not drawn in this form there yet).

## Affected users and systems
- Users: every person who uses the web app on a window of 720 px or wider.
- Systems: the web app's shell (the rail and the sizes of the frame), the conversation list (header, search, quick links, groups), the icon set, the colours of the design tokens, the prototype, the UI parity check, the browser tests, and the decisions about the Classic frame, the column header, the quick links, the rail and the conversation list.
- Work in progress: the ticket of the quick links (TOKI-150) is being built from a decision that this picture differs from.
Source: `docs/specs/2026-11-27-classic-sidebar-frame-design.md`; `docs/specs/2026-11-27-classic-column-header-design.md`; `docs/specs/2026-11-27-classic-quick-links-design.md`; `docs/specs/2026-11-27-rail-menu-settings-design.md`; issue 469.

## Constraints
- A button, row or section with no working feature behind it stays unable to do that feature; how it looks may change. This work adds no new feature to the server and stores nothing new.
- Every interface text exists in English and in Vietnamese.
- The components of the shell and of the list carry no text of their own and read no store.
- Reference images of the UI parity check are made from the prototype, never from the app.
Source: `docs/intents/rail-menu-settings.md`; `docs/specs/2026-11-16-i18n-package-design.md`; `docs/specs/2026-11-17-conversation-list-design.md` (R2); `e2e/parity/README.md`.

## Open questions
- Does only Classic change, or do Calm and Focus take some of this too (for example the rail's icons)? The prototype changed with this intent changes Classic only.
- Do the sections with no screen look the same as the working ones, as in the picture, in place of the dimmed form decided on 2026-11-27? If so, how does a person tell that they do nothing?
- Is the "Active" dot taken off the avatar in Classic, which replaces the decision of 2026-11-27 to draw it?
- Do the rail and the column become narrower in Classic (about 54 px and 280 px in the picture, against 68 px and 288 px), and do the Vietnamese labels have to fit a rail that narrow?
- Are the name search field and the three filter chips gone from Classic? If so, how does a person search the list by name, and is the filter button of the header the only way to filter?
- Are all six quick links bright, with the picture's icons and the pencil on Drafts, although five of them are not built and are decided to be dimmed?
- Is the quick links ticket (TOKI-150) changed now to follow the picture, or finished as decided and changed by this work afterwards?
- Does an Admin keep the Admin button on the rail, which the picture does not show?
- How is the Starred group drawn, which the picture does not show, and where is the "+" of Direct messages?
- What does the amber dot beside the workspace name say, and is it amber when the connection is up?
- Do the picture's colours replace the Classic sidebar colours in both schemes, and must the text keep a contrast of 4.5:1?
- How are unread counts, mention marks, the open row, hover and keyboard focus drawn, which the picture shows in part or not at all?
