# Classic quick links Implementation Plan (TOKI-150)

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the look Classic at 720 px and wider, draw the six quick links between the header of the conversation column and the list.

**Architecture:** A presentational `QuickLinks` block in `ui-web`, drawn only when the list is given the prop `quickLinks` and shown only by a Classic style rule. `ConversationListPane` builds the prop from the translations, the unfiltered list of the store, the filter it already keeps and the shell's toasts.

**Tech Stack:** React 19, TypeScript, Vitest with Testing Library, Playwright, pnpm workspace.

**Spec:** `docs/specs/2026-11-27-classic-quick-links-design.md` · Tier: L · Branch: `feat/toki-150-classic-quick-links`

## AC -> step -> test

Test files: **QL** = `packages/ui-web/tests/conversation-list/QuickLinks.test.tsx` (new), **CSS** = `packages/ui-web/tests/conversation-list/conversation-list.css.test.ts`, **PANE** = `apps/web/tests/conversation-list/quick-links.test.tsx` (new), **E2E** = `e2e/classic-quick-links.spec.ts` (new).

| AC | Task | Test |
| :-- | :-- | :-- |
| R1 block, order, row shape | 2, 6 | QL "R1: order and shape"; E2E "R1" |
| R2 prototype values | 3, 6 | CSS table rows; E2E "R2" |
| R3 no colour literal | 3 | CSS "no colour literal", "every var() names a token" |
| R4 texts and data through props | 2, 4, 5 | QL "R4"; `packages/i18n/tests/conversationList.test.ts`; PANE "the six labels" (en, vi) |
| R5 All unreads: filter, pressed, count | 2, 5, 6 | QL "R5"; PANE "the count", "the filter"; E2E "R5" |
| R6 five rows, no link, no count | 2, 6 | QL "R6"; E2E "R6, R7" |
| R7 dimmed, toast, hidden text, contrast exception | 2, 3, 5, 6 | QL "R7"; PANE "a press on a row that is not built"; `side-contrast.test.ts` "the exception"; E2E "R6, R7" |
| R8 keyboard and focus ring | 6 | E2E "R8" |
| R9 other looks and narrow | 3, 6 | CSS "the quick links leave the other looks alone"; E2E "R9" |
| R10 spec edits, set of controls | 5, 6, 7 | `ConversationListPane.test.tsx` R33; QL "without quickLinks"; E2E "R1" (accessibility tree) and "R9"; Task 7 diff and `spec-ready.sh` |
| D1 icons | 1 | `icons.test.tsx`; `e2e/component-preview.spec.ts` "R9: 46 icon cells" |
| D2 name and description | 2, 6 | QL "D2"; E2E "R5" |
| D3 place of the block | 2 | QL "R1: order and shape" |
| D5 narrowed selectors | 5, 6 | the existing tests, expected values unchanged |

## Global Constraints

- The list component holds no text and imports no `@toki/i18n`, `platform`, `shared` or `client-core` (TOKI-017 R2).
- New style rules: only `var(--…)` or `transparent`, no colour literal, no `!important`; every rule but `.qlinks { display: none }` names `[data-look="classic"]` inside `(min-width: 720px)`.
- Calm, Focus and the narrow layout look and behave as before.
- No new library, no network call.
- Commits: Conventional Commits, lowercase subject, ending `(TOKI-150)`. No attribution lines.
- Before every commit: `corepack pnpm exec prettier --write <the files of the task>` (the snippets below are not all in Prettier's shape), then run the task's tests once more.
- `docs/plans/TOKI-150.state.json`, the state file that `dev-state` writes, is committed on this branch with the plan, as earlier tickets do. It is part of the diff and is never edited by hand.
- Work in `/Users/thanhtruong/asnet-project/project/ai-project/toki-150`. Prefix commands with `export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"` and call `corepack pnpm`.

## Decisions confirmed for development (2026-11-30)

Made by Thanh Truong where the spec left room. The spec lines they refine are edited in this pull request.

| # | Topic | Decision |
| :-- | :---- | :---- |
| D1 | Icons `inbox`, `video` | Add them by R10 of the icon spec, with the prototype's drawings: 44 icons become 46, the left-out names 32 become 30. |
| D2 | Name of All unreads while the badge shows | The name stays "All unreads"; the count is its description. A row gets a `countLabel`. |
| D3 | Place of the block | Directly after the box "Find a conversation", before the old heading row and the notice. |
| D4 | Vietnamese texts | Tất cả chưa đọc, Luồng, Họp, Bản nháp, Đã lưu, Danh bạ, Liên kết nhanh, chưa dùng được, "Dự kiến ở giai đoạn sau: {label}". All are proposals (D-139) except "Họp" (prototype). |
| D5 | Existing tests that select `.cr` | Narrow the selectors to the rows of `.clist`; the expected values do not change. |
| D6 | The contrast exception of R7 | A test in `side-contrast.test.ts` records that the half-strength muted text is under 4.5:1, with the reason. |
| D7 | Look of the pressed row | No style of its own; `aria-pressed` only. |
| D8 | R4 "the router" | Not used: no row has a destination. |
| D9 | Row gap and icon cell | The prototype's lines 832 and 833 override lines 218 and 221: it draws a gap of 10 px and a 24 by 24 px icon cell, as the app's rows do. Use those and edit R2. |
| D10 | Dim and focus ring | The half strength goes on the icon and the label (`.cr.dim > :not(.sr)`), so the focus ring keeps its full colour. The hover ground is then not dimmed, unlike the prototype. |

## Changes during the build

Where the work differs from the tasks below, this section wins.

| # | Task | As written | As done, and why |
| :-- | :-- | :-- | :-- |
| C1 | 8 step 1; "What can break" 3 | Rebase on `github/main`. | `github/main` is merged into the branch. A rebase rewrites the claim commit that is already pushed and would need a force-push, which the repository denies. |
| C2 | 6 | Narrows four browser test files. | Also `e2e/rail-menu-settings.spec.ts`, which TOKI-147 brought: its query for the button "Save" also matched "Saved not available yet" in Classic, so it now says `exact: true`. The expected values are unchanged. |
| C3 | 1; D1 | 46 icons, 30 left-out names, 23 rows in Table B. | TOKI-147 merged first and added seven icons: 53 icons (46 in Table A, 7 in Table C), 28 left-out names, 21 rows in Table B. The icon spec, the component preview spec, `icons.test.tsx` and `component-preview.spec.ts` say so. The "Drawn by" cells of `inbox` and `video` also name `classicHead` and the other functions that draw them. |
| C4 | 5 step 7 | The R33 test counts the six buttons. | It requires the six role-and-name entries in the set of controls, and still counts none as creating a channel. |
| C5 | 6 | The browser test checks the Tab order at 1100 px. | It also checks it at 720 px, as R9 asks. |
| C6 | 7 | Edits four specs where listed. | The "Layout" block of the quick links spec also names `QuickLinks.tsx`, `is-count.ts` and the two icons. |

## Design

A small presentational component, `QuickLinks`, in its own file beside `ClassicHeader`, which it mirrors. Not chosen: markup inside `ConversationList.tsx` (it already holds rows and groups), and a generic "extra rows" prop (no second user).

The style sheet adds only what differs from the `.cr` and `.cnt` rules the column already has (row height, gap, padding, radius, icon cell, hover, text colour and badge come from them and from the side colours of `shell.css`). A hovered quick link changes its ground only, as a conversation row of the app does.

The pane always passes `quickLinks`, also before the first data, as it passes `classicHeader`. The count is the sum of `collapsedTotal` over the three groups of the unfiltered list. All unreads uses `choose({ filter })`, the path of a chip.

## What can break (riskiest first)

1. **A second `navigation` landmark.** `getByRole("navigation")` finds two elements: in jsdom always (no style sheet), in the browser in Classic. Task 5 and Task 6 narrow those queries to the name of the main one.
2. **Hidden rows in other looks.** The six buttons are in the markup of every look; any selector on `.cr` matches them. Tasks 5 and 6 narrow the selectors; the browser test checks Calm, Focus and 719 px.
3. **Parallel work.** TOKI-147 adds icons and edits the same icon tests and preview count. Before the pull request, rebase on `github/main`; if it merged first, keep both sets of icons and add the counts.
4. **Short windows.** The block takes about 198 px. The browser test records the height of `.clist` at 720 by 560 and asserts nothing about it.
5. **No counts in the running app** until the read pointer is built: the badge does not show there. The browser test sets counts through the page's own store module.

---

## Task 0: Set up the worktree

- [ ] **Step 1:** `corepack pnpm install --frozen-lockfile` → exits 0.
- [ ] **Step 2:** `corepack pnpm exec vitest run packages/ui-web packages/i18n packages/tokens apps/web` → all pass (the baseline).

## Task 1: Icons `inbox` and `video`

**Files:** Modify `packages/ui-web/src/icons/paths.ts`, `packages/ui-web/src/icons/icons.tsx`, `packages/ui-web/tests/icons/icons.test.tsx`, `e2e/component-preview.spec.ts`, `docs/specs/2026-11-16-icon-set-design.md`, `docs/specs/2026-11-16-component-preview-design.md`.

**Interfaces:** Produces `IconName` members `"inbox"` and `"video"`, components `InboxIcon`, `VideoIcon`.

- [ ] **Step 1: Failing test.** In `icons.test.tsx`: add `"inbox",` to `KEPT` between `"image"` and `"italic"`, `"video",` between `"users"` and `"wifi-off"`; remove `"inbox",` and `"video",` from `LEFT_OUT`; change the counts in the comments, titles and `toHaveLength` from 44 to 46 and from 32 to 30.
- [ ] **Step 2:** `corepack pnpm exec vitest run packages/ui-web/tests/icons` → FAIL: `iconNames` lacks `inbox` and `video`.
- [ ] **Step 3: Implement.** `paths.ts`, in alphabetical place:

```ts
  inbox:
    "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
  video:
    "M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
```

`icons.tsx`:

```ts
export const InboxIcon = createIcon("inbox");
export const VideoIcon = createIcon("video");
```

- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5:** In `e2e/component-preview.spec.ts` test "R9: 44 icon cells…" change every 44 to 46 (title, `toHaveCount`, `data-count`, the set size, the loop bound).
- [ ] **Step 6: Specs.** Icon spec: counts 44 → 46, left-out 32 → 30, Table B 25 → 23; Table A gets rows `inbox` (`InboxIcon`, `mailHtml`, after `image`) and `video` (`VideoIcon`, `meetHtml`, `navHtml`, after `users`) with the paths above, renumbered 1 to 46; remove the `inbox` and `video` rows of Table B; in the reasons, `mail` stays left out and the sentence about `video` says TOKI-150 added `inbox` and `video` for the quick links of Classic (R10). Component preview spec: the three places that say 44 icons say 46.
- [ ] **Step 7: Commit** `feat(ui): add the inbox and video icons (TOKI-150)`.

## Task 2: The `QuickLinks` component

**Files:** Create `packages/ui-web/src/conversation-list/QuickLinks.tsx`, `packages/ui-web/src/conversation-list/is-count.ts`, `packages/ui-web/tests/conversation-list/QuickLinks.test.tsx`. Modify `ConversationList.tsx`, `index.ts` in the same folder.

**Interfaces:**
- Consumes: `IconName` with `inbox`, `video` (Task 1).
- Produces: types `ConversationQuickLinkId`, `ConversationQuickLink`, `ConversationQuickLinks`; prop `quickLinks?: ConversationQuickLinks` of `ConversationList`.

- [ ] **Step 1: Failing test** `QuickLinks.test.tsx`:

```tsx
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  ConversationList,
  type ConversationListProps,
  type ConversationQuickLink,
  type ConversationQuickLinks,
} from "../../src/conversation-list";

afterEach(cleanup);

const OTHERS = ["threads", "meet", "drafts", "saved", "dirs"] as const;

function links(
  unreads: Partial<ConversationQuickLink> = {},
  extra: Partial<ConversationQuickLinks> = {},
): ConversationQuickLinks {
  return {
    label: "Shortcuts",
    notBuiltLabel: "not yet",
    rows: [
      { id: "unreads", label: "Unreads", icon: "inbox", ...unreads },
      { id: "threads", label: "Threads", icon: "reply" },
      { id: "meet", label: "Meet", icon: "video" },
      { id: "drafts", label: "Drafts", icon: "edit" },
      { id: "saved", label: "Saved", icon: "bookmark" },
      { id: "dirs", label: "People", icon: "users" },
    ],
    onToggleUnread: () => {},
    onNotBuilt: () => {},
    ...extra,
  };
}

function view(quickLinks?: ConversationQuickLinks, notice?: string) {
  const props: ConversationListProps = {
    title: "Conversations",
    classicHeader: { findLabel: "Find it" },
    notice: notice === undefined ? undefined : <p>{notice}</p>,
    search: {
      value: "",
      label: "Search",
      placeholder: "Search",
      onChange: () => {},
    },
    filters: {
      label: "Filter",
      value: "all",
      options: [{ id: "all", label: "All" }],
      onChange: () => {},
    },
    groups: [],
    quickLinks,
  };
  return <ConversationList {...props} />;
}

const nav = () => screen.getByRole("navigation", { name: "Shortcuts" });
const buttons = () => within(nav()).getAllByRole("button");
const unreads = () => buttons()[0]!;

describe("the quick links (TOKI-150)", () => {
  test("R1: order and shape: after the box, before the heading row and the notice", () => {
    const { container } = render(view(links(), "note"));
    expect(
      Array.from(container.children).map(
        (c) => c.getAttribute("class") ?? c.tagName,
      ),
    ).toEqual([
      "ch clhead",
      "srch clsrch",
      "qlinks",
      "ch",
      "P",
      "cfilter",
      "clist",
    ]);
    expect(nav().tagName).toBe("NAV");
    expect(
      buttons().map((b) => b.querySelector(".nm")!.textContent),
    ).toEqual(["Unreads", "Threads", "Meet", "Drafts", "Saved", "People"]);
    for (const button of buttons()) {
      expect(button).toHaveAttribute("type", "button");
      expect(button.classList.contains("cr")).toBe(true);
      expect(button.classList.contains("ql")).toBe(true);
      expect(button.querySelector(".gl svg")).not.toBeNull();
    }
  });

  test("without quickLinks nothing of the block is drawn", () => {
    const { container } = render(view());
    expect(container.querySelector(".qlinks, .ql")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  test("R4: the labels of the block and of the rows come from the props", () => {
    render(view(links({ label: "Chưa đọc cả" }, { notBuiltLabel: "sau" })));
    expect(unreads()).toHaveTextContent("Chưa đọc cả");
    expect(buttons()[1]!).toHaveAccessibleName("Threads sau");
  });

  test("R5: All unreads says whether it is pressed and calls onToggleUnread alone", async () => {
    const onToggleUnread = vi.fn();
    const onNotBuilt = vi.fn();
    const handlers = { onToggleUnread, onNotBuilt };
    const { rerender } = render(view(links({}, handlers)));
    expect(unreads()).toHaveAttribute("aria-pressed", "false");
    expect(unreads().classList.contains("dim")).toBe(false);
    await userEvent.click(unreads());
    expect(onToggleUnread).toHaveBeenCalledTimes(1);
    expect(onNotBuilt).not.toHaveBeenCalled();
    rerender(view(links({ pressed: true }, handlers)));
    expect(unreads()).toHaveAttribute("aria-pressed", "true");
  });

  test("R5: the badge follows the count and there is none at 0 or without a count", () => {
    const { rerender } = render(view(links()));
    expect(nav().querySelector(".cnt")).toBeNull();
    for (const count of [0, -1, Number.NaN]) {
      rerender(view(links({ count })));
      expect(nav().querySelector(".cnt")).toBeNull();
    }
    rerender(view(links({ count: 7, countLabel: "7 unread" })));
    expect(unreads().querySelector(".cnt [aria-hidden]")).toHaveTextContent(
      "7",
    );
  });

  test("D2: the name is the label alone and the count is the description", () => {
    const { rerender } = render(view(links()));
    expect(unreads()).toHaveAccessibleName("Unreads");
    expect(unreads()).not.toHaveAttribute("aria-describedby");
    rerender(view(links({ count: 7, countLabel: "7 unread" })));
    expect(unreads()).toHaveAccessibleName("Unreads");
    expect(unreads()).toHaveAccessibleDescription("7 unread");
  });

  test.each(OTHERS)(
    "R6, R7: %s is a dimmed button with the hidden text, no link and no count",
    async (id) => {
      const onNotBuilt = vi.fn();
      const onToggleUnread = vi.fn();
      const base = links({}, { onNotBuilt, onToggleUnread });
      base.rows = base.rows.map((r) => ({ ...r, count: 3 }));
      render(view(base));
      const index = base.rows.findIndex((r) => r.id === id);
      const button = buttons()[index]!;
      const label = base.rows[index]!.label;
      expect(button.classList.contains("dim")).toBe(true);
      expect(button).not.toHaveAttribute("aria-pressed");
      expect(button).not.toHaveAttribute("disabled");
      expect(button.querySelector(".sr")).toHaveTextContent("not yet");
      expect(button).toHaveAccessibleName(`${label} not yet`);
      expect(button.querySelector(".cnt, a")).toBeNull();
      await userEvent.click(button);
      expect(onNotBuilt).toHaveBeenCalledWith(id);
      expect(onToggleUnread).not.toHaveBeenCalled();
      expect(within(nav()).queryAllByRole("link")).toHaveLength(0);
    },
  );
});
```

- [ ] **Step 2:** `corepack pnpm exec vitest run packages/ui-web/tests/conversation-list/QuickLinks.test.tsx` → FAIL: no navigation "Shortcuts".
- [ ] **Step 3: Implement.** `is-count.ts` (moved, so the new file does not import the list that imports it):

```ts
// A count draws only when it is a finite number above 0 (R7).
export function isCount(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
```

`ConversationList.tsx`: delete the `isCount` function and its comment; add

```ts
import { isCount } from "./is-count";
import { QuickLinks, type ConversationQuickLinks } from "./QuickLinks";
export { isCount };
```

add to `ConversationListProps`, after `classicHeader`:

```ts
  // The quick links of the look Classic; missing, nothing of them is drawn.
  quickLinks?: ConversationQuickLinks;
```

destructure `quickLinks`, and render directly after the `classicHeader` block:

```tsx
      {quickLinks && <QuickLinks links={quickLinks} />}
```

`QuickLinks.tsx`:

```tsx
import { useId } from "react";
import { Badge } from "../components/Badge";
import { Icon, type IconName } from "../icons";
import { isCount } from "./is-count";

export type ConversationQuickLinkId =
  | "unreads"
  | "threads"
  | "meet"
  | "drafts"
  | "saved"
  | "dirs";

// One row of the block. Every text is already translated. `count`, `countLabel` and `pressed`
// are read for `unreads` alone: the other rows are not built and show none of them.
export type ConversationQuickLink = {
  id: ConversationQuickLinkId;
  label: string;
  icon: IconName;
  count?: number;
  countLabel?: string;
  pressed?: boolean;
};

export type ConversationQuickLinks = {
  label: string;
  rows: ConversationQuickLink[];
  // Said after the label of a row that is not built, to assistive technology alone.
  notBuiltLabel: string;
  onToggleUnread: () => void;
  onNotBuilt: (id: Exclude<ConversationQuickLinkId, "unreads">) => void;
};

// The style sheet shows this block in Classic from 720 px and hides it elsewhere.
export function QuickLinks({ links }: { links: ConversationQuickLinks }) {
  const baseId = useId();
  const { label, rows, notBuiltLabel, onToggleUnread, onNotBuilt } = links;
  return (
    <nav className="qlinks" aria-label={label}>
      {rows.map((row) => {
        const { id } = row;
        const glyph = (
          <span className="gl">
            <Icon name={row.icon} />
          </span>
        );
        if (id !== "unreads") {
          return (
            <button
              key={id}
              type="button"
              className="cr ql dim"
              onClick={() => onNotBuilt(id)}
            >
              {glyph}
              <span className="nm">{row.label}</span>{" "}
              <span className="sr">{notBuiltLabel}</span>
            </button>
          );
        }
        const nameId = `${baseId}-name`;
        const countId = `${baseId}-count`;
        const counted = isCount(row.count);
        return (
          <button
            key={id}
            type="button"
            className="cr ql"
            aria-pressed={row.pressed === true}
            aria-labelledby={nameId}
            aria-describedby={counted ? countId : undefined}
            onClick={onToggleUnread}
          >
            {glyph}
            <span className="nm" id={nameId}>
              {row.label}
            </span>
            {counted && (
              <Badge id={countId} label={row.countLabel}>
                {row.count}
              </Badge>
            )}
          </button>
        );
      })}
    </nav>
  );
}
```

`index.ts`:

```ts
export type {
  ConversationQuickLink,
  ConversationQuickLinkId,
  ConversationQuickLinks,
} from "./QuickLinks";
```

- [ ] **Step 4:** `corepack pnpm exec vitest run packages/ui-web` → PASS (the export lists of run-time names are unchanged).
- [ ] **Step 5: Commit** `feat(ui): add the quick links block to the conversation list (TOKI-150)`.

## Task 3: Style rules and the contrast exception

**Files:** Modify `packages/ui-web/src/conversation-list/conversation-list.css`, its test **CSS**, `packages/tokens/tests/side-contrast.test.ts`.

- [ ] **Step 1: Failing test.** In **CSS**, after the row `D('[data-look="classic"] .clsrch ~ .ch', "display:none"),` add:

```ts
  // The Classic quick links (TOKI-150 R2, R7, R9).
  C(".qlinks", "display:none"),
  D('[data-look="classic"] .qlinks', "display:block; padding:0 8px 6px"),
  D('[data-look="classic"] .qlinks .cr.dim > :not(.sr)', "opacity:.5"),
```

In "the '+' is never hidden (R13)": retitle the first test "only the Classic header and the quick links hide anything, and the '+' alone fades on a hovering pointer"; append `".qlinks",` to the expected hidden selectors; replace the `fade` expectation with

```ts
    expect(fade.map((r) => [r.media === HOVER, r.selector])).toEqual([
      [false, '[data-look="classic"] .qlinks .cr.dim > :not(.sr)'],
      [true, ".sech .sec-add"],
      [
        true,
        ".sech:hover .sec-add, .sech:focus-within .sec-add, .sech .sec-add:focus-visible",
      ],
    ]);
```

and add:

```ts
describe("the quick links leave the other looks alone (TOKI-150 R9)", () => {
  test("every rule of the block names Classic in the wide block, but for the one that hides it", () => {
    const [hide, ...shown] = rules.filter((r) => /qlinks/.test(r.selector));
    expect([hide!.media, hide!.selector]).toEqual([null, ".qlinks"]);
    expect(shown).toHaveLength(2);
    for (const r of shown) {
      expect(r.media?.replace(/\s/g, ""), r.selector).toBe(WIDE);
      expect(r.selector.startsWith('[data-look="classic"] '), r.selector).toBe(
        true,
      );
    }
  });
});
```

- [ ] **Step 2:** `corepack pnpm exec vitest run packages/ui-web/tests/conversation-list/conversation-list.css.test.ts` → FAIL: the rules are missing.
- [ ] **Step 3: Implement.** In the style sheet, before `@media (max-width: 719px)`:

```css
/* The Classic quick links (TOKI-150): the rows are `.cr` and take its sizes and the side colours.
   The first rule hides the block outside Classic and under 720 px. A row that is not built dims
   its content, not itself, so its focus ring keeps the full colour. */
.qlinks {
  display: none;
}

@media (min-width: 720px) {
  [data-look="classic"] .qlinks {
    display: block;
    padding: 0 8px 6px;
  }
  [data-look="classic"] .qlinks .cr.dim > :not(.sr) {
    opacity: 0.5;
  }
}
```

- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5: The exception (D6).** Append to `side-contrast.test.ts`:

```ts
// TOKI-150 R7: a quick link that is not built draws its icon and label at half strength. It is
// exempt from the limit, as the text of a control that cannot be used is under WCAG 1.4.3; a
// hidden text and a toast say what the dim shows.
function blend(front: string, back: string, alpha: number): string {
  const under = channels(back);
  const mixed = channels(front).map((v, i) =>
    Math.round(v * alpha + under[i]! * (1 - alpha)),
  );
  return `rgb(${mixed.join(", ")})`;
}

describe("the exception: a quick link that is not built (TOKI-150 R7)", () => {
  it.each(schemes)(
    "%s: --side-muted at half strength on --side-bg is under the limit",
    (scheme) => {
      const side = getSideColours(scheme);
      expect(
        ratio(blend(side.muted, side.sideBg, 0.5), side.sideBg),
      ).toBeLessThan(LIMIT);
    },
  );
});
```

This test records a fact and passes at once; prove it can fail by running it once with `1` in place of `0.5` (expected FAIL), then restore `0.5`.

- [ ] **Step 6:** `corepack pnpm exec vitest run packages/tokens/tests/side-contrast.test.ts` → PASS.
- [ ] **Step 7: Commit** `feat(ui): style the classic quick links (TOKI-150)`.

## Task 4: Translations

**Files:** Modify `packages/i18n/src/messages/en/conversationList.ts`, `…/vi/conversationList.ts`, `packages/i18n/tests/conversationList.test.ts`.

**Interfaces:** Produces `conversationList.quickLinks.{label,unreads,threads,meet,drafts,saved,dirs,notAvailable,notBuilt}`; `notBuilt` takes `{label}`.

- [ ] **Step 1: Failing test.** Add to `PLAIN`, before the `empty` rows:

```ts
  // The quick links of the look Classic (TOKI-150 R4).
  ["conversationList.quickLinks.label", "Quick links", "Liên kết nhanh"],
  ["conversationList.quickLinks.unreads", "All unreads", "Tất cả chưa đọc"],
  ["conversationList.quickLinks.threads", "Threads", "Luồng"],
  ["conversationList.quickLinks.meet", "Meet", "Họp"],
  ["conversationList.quickLinks.drafts", "Drafts", "Bản nháp"],
  ["conversationList.quickLinks.saved", "Saved", "Đã lưu"],
  ["conversationList.quickLinks.dirs", "Directories", "Danh bạ"],
  [
    "conversationList.quickLinks.notAvailable",
    "not available yet",
    "chưa dùng được",
  ],
```

and inside the `describe`:

```ts
  it("names the row in the message of a quick link that is not built", () => {
    const key = "conversationList.quickLinks.notBuilt" as MessageKey;
    expect(translate("en", key, { label: "Threads" })).toBe(
      "Proposed for a later phase: Threads",
    );
    expect(translate("vi", key, { label: "Luồng" })).toBe(
      "Dự kiến ở giai đoạn sau: Luồng",
    );
  });
```

- [ ] **Step 2:** `corepack pnpm exec vitest run packages/i18n` → FAIL on the new keys.
- [ ] **Step 3: Implement**, after `header` in each file. `en`:

```ts
  quickLinks: {
    label: "Quick links",
    unreads: "All unreads",
    threads: "Threads",
    meet: "Meet",
    drafts: "Drafts",
    saved: "Saved",
    dirs: "Directories",
    notAvailable: "not available yet",
    notBuilt: "Proposed for a later phase: {label}",
  },
```

`vi`:

```ts
  quickLinks: {
    label: "Liên kết nhanh",
    unreads: "Tất cả chưa đọc",
    threads: "Luồng",
    meet: "Họp",
    drafts: "Bản nháp",
    saved: "Đã lưu",
    dirs: "Danh bạ",
    notAvailable: "chưa dùng được",
    notBuilt: "Dự kiến ở giai đoạn sau: {label}",
  },
```

- [ ] **Step 4:** same command → PASS.
- [ ] **Step 5: Commit** `feat(i18n): add the quick link texts (TOKI-150)`.

## Task 5: Wire the pane

**Files:** Modify `apps/web/src/conversation-list/ConversationListPane.tsx`, `apps/web/tests/support/pane-harness.tsx`, `apps/web/tests/conversation-list/ConversationListPane.test.tsx`, `apps/web/tests/routes/app-layout-store.test.tsx`, `apps/web/tests/routes/app-layout.test.tsx`, `apps/web/tests/app-providers.test.tsx`. Create **PANE**.

**Interfaces:** Consumes the types of Task 2 and the keys of Task 4.

- [ ] **Step 1: Harness.** In `pane-harness.tsx` import `{ ToastProvider } from "@toki/ui-web"` and wrap `<ListActionsProvider>…</ListActionsProvider>` in `<ToastProvider>…</ToastProvider>`.
- [ ] **Step 2: Failing test** `quick-links.test.tsx`:

```tsx
// @vitest-environment jsdom
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  channel,
  dm,
  ME,
  person,
  useFakeStore,
  workspaceBody,
  type StoreHarness,
} from "../support/conversation-store";
import { fakeDevice, mountPane } from "../support/pane-harness";

vi.mock("../../src/client", async () =>
  (await import("../support/conversation-store")).clientModule(),
);

const world = () =>
  workspaceBody(
    [
      channel("gen", "general", { isGeneral: true }),
      channel("zeta", "zeta"),
      channel("quiet", "quiet", { isMuted: true }),
      channel("star", "launch", { isStarred: true }),
      dm("d1", "p1"),
    ],
    [person("p1", "Alex Phạm")],
  );

let h: StoreHarness;
let device: ReturnType<typeof fakeDevice>;
beforeEach(async () => {
  device = fakeDevice();
  h = useFakeStore(world());
  await h.loadNow();
});

const nav = (name = "Quick links") =>
  screen.getByRole("navigation", { name });
const row = (name: string) =>
  within(nav()).getByRole("button", { name });
const badge = () =>
  nav().querySelector(".cnt [aria-hidden]")?.textContent ?? null;
const chip = (name: string) =>
  within(document.querySelector<HTMLElement>(".cfilter")!).getByRole(
    "button",
    { name },
  );
const rowNames = () =>
  [...document.querySelectorAll(".clist a.cr .nm")].map((n) => n.textContent);
const unread = (id: string, count: number) =>
  act(() => h.store.setUnread(id, { count, mention: false }));

describe("the six labels (R4)", () => {
  test.each([
    [
      "en",
      "Quick links",
      ["All unreads", "Threads", "Meet", "Drafts", "Saved", "Directories"],
    ],
    [
      "vi",
      "Liên kết nhanh",
      ["Tất cả chưa đọc", "Luồng", "Họp", "Bản nháp", "Đã lưu", "Danh bạ"],
    ],
  ] as const)("in %s", async (language, label, labels) => {
    await mountPane({ language });
    expect(
      [...nav(label).querySelectorAll(".nm")].map((n) => n.textContent),
    ).toEqual(labels);
  });
});

describe("the count (R5)", () => {
  test("is the unread messages of the conversations that are not muted", async () => {
    await mountPane();
    expect(badge()).toBeNull();
    unread("gen", 3);
    unread("d1", 2);
    unread("quiet", 9);
    expect(badge()).toBe("5");
    expect(row("All unreads")).toHaveAccessibleDescription("5 unread");
    unread("star", 4); // a starred row is counted once
    expect(badge()).toBe("9");
    unread("star", 0);
    unread("gen", 0);
    expect(badge()).toBe("2");
    unread("d1", 0);
    expect(badge()).toBeNull();
  });

  test("stays the whole total under a filter and a search", async () => {
    await mountPane();
    unread("gen", 3);
    unread("d1", 2);
    await userEvent.click(chip("Mentions"));
    expect(badge()).toBe("5");
    await userEvent.type(screen.getByRole("searchbox"), "zzz");
    expect(badge()).toBe("5");
  });
});

describe("the filter (R5)", () => {
  test("a press sets Unread, a second press sets All; the chips agree and it is saved", async () => {
    await mountPane();
    unread("gen", 3);
    const saved = () => device.data.get("conversationList.filter");
    await userEvent.click(row("All unreads"));
    expect(row("All unreads")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Unread")).toHaveAttribute("aria-pressed", "true");
    expect(rowNames()).toEqual(["general"]);
    expect(JSON.parse(saved()!)).toEqual({ userId: ME, value: "unread" });
    await userEvent.click(row("All unreads"));
    expect(row("All unreads")).toHaveAttribute("aria-pressed", "false");
    expect(chip("All")).toHaveAttribute("aria-pressed", "true");
    expect(rowNames()).toContain("zeta");
    expect(JSON.parse(saved()!)).toEqual({ userId: ME, value: "all" });
  });

  test("a chip moves the row, and from Mentions a press sets Unread", async () => {
    await mountPane();
    await userEvent.click(chip("Unread"));
    expect(row("All unreads")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(chip("Mentions"));
    expect(row("All unreads")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(row("All unreads"));
    expect(chip("Unread")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("a press on a row that is not built (R7)", () => {
  test.each(["Threads", "Meet", "Drafts", "Saved", "Directories"])(
    "%s shows one toast with its label and changes nothing else",
    async (label) => {
      const { router } = await mountPane();
      await userEvent.click(row(`${label} not available yet`));
      expect(
        screen.getAllByText(`Proposed for a later phase: ${label}`),
      ).toHaveLength(1);
      expect(router.state.location.pathname).toBe("/");
      expect(chip("All")).toHaveAttribute("aria-pressed", "true");
    },
  );
});
```

- [ ] **Step 3:** `corepack pnpm exec vitest run apps/web/tests/conversation-list/quick-links.test.tsx` → FAIL: no navigation "Quick links".
- [ ] **Step 4: Implement** in `ConversationListPane.tsx`. Add `type ConversationQuickLinks` and `useToasts` to the `@toki/ui-web` import. Above `ConversationListPane`:

```ts
// The six quick links of the look Classic, in the order of the spec's Table A (TOKI-150 R1).
const quickLinkRows = [
  ["unreads", "inbox"],
  ["threads", "reply"],
  ["meet", "video"],
  ["drafts", "edit"],
  ["saved", "bookmark"],
  ["dirs", "users"],
] as const;
```

In the component, `const toasts = useToasts();` beside the other hooks, and before `return`:

```ts
  // TOKI-150 R5: the unread messages of every conversation that is not muted, whatever the
  // search and the filter keep.
  const unreadTotal = conversationGroupIds.reduce(
    (total, id) => total + collapsedTotal(everyRow[id]),
    0,
  );
  const quickLinks: ConversationQuickLinks = {
    label: t("conversationList.quickLinks.label"),
    notBuiltLabel: t("conversationList.quickLinks.notAvailable"),
    rows: quickLinkRows.map(([id, icon]) => ({
      id,
      icon,
      label: t(`conversationList.quickLinks.${id}`),
      ...(id === "unreads" && {
        pressed: filter === "unread",
        count: unreadTotal,
        countLabel: t("conversationList.row.unread", { count: unreadTotal }),
      }),
    })),
    onToggleUnread: () =>
      choose({ filter: filter === "unread" ? "all" : "unread" }),
    onNotBuilt: (id) =>
      void toasts.show({
        text: t("conversationList.quickLinks.notBuilt", {
          label: t(`conversationList.quickLinks.${id}`),
        }),
      }),
  };
```

and pass `quickLinks={quickLinks}` after `classicHeader`.

- [ ] **Step 5:** same command → PASS.
- [ ] **Step 6:** `corepack pnpm exec vitest run apps/web` → expected failures only in the R33 test, `app-layout-store.test.tsx`, `app-layout.test.tsx` and `app-providers.test.tsx`. Any other failure: stop and find the cause.
- [ ] **Step 7: Update them, expected values unchanged.**
  - R33 in `ConversationListPane.test.tsx`: add to `allowed`

```ts
      /^BUTTON:button:cr:All unreads$/, // the quick links of Classic (TOKI-150)
      /^BUTTON:button:cr:(Threads|Meet|Drafts|Saved|Directories) not available yet$/,
```

    and after the loop: `expect(member.filter((c) => /^BUTTON:button:cr:/.test(c) && !/Browse/.test(c))).toHaveLength(6);`
  - `app-layout-store.test.tsx`: `names()` selects `.clist .cr .nm`; both `.cr:not(.browse)` become `.clist .cr:not(.browse)`; `home()` uses `getByRole("navigation", { name: "Main" })`.
  - `app-layout.test.tsx` and `app-providers.test.tsx`: every `getByRole("navigation")` becomes `getByRole("navigation", { name: "Main" })`, and `{ name: "Điều hướng chính" }` in the Vietnamese tests.
- [ ] **Step 8:** `corepack pnpm exec vitest run apps/web` → PASS.
- [ ] **Step 9: Commit** `feat(web): wire the classic quick links (TOKI-150)`.

## Task 6: Browser tests

**Files:** Create **E2E**. Modify `e2e/classic-header.spec.ts`, `e2e/classic-frame.spec.ts`, `e2e/conversation-list.spec.ts`, `e2e/account-menu.spec.ts`.

If another session holds ports 3000 or 5173, run with a temporary untracked copy of `playwright.config.ts` on other ports (`vite --port`); never stop another process.

- [ ] **Step 1: Narrow the existing selectors, expected values unchanged.**
  - `classic-header.spec.ts` and `classic-frame.spec.ts`, in `open`: `page.locator(".cr").first()` → `page.locator(".clist .cr").first()`.
  - `classic-frame.spec.ts`: `.convs .cr:not([aria-current]):not(.un):not(.browse)` → `.convs .clist .cr:not([aria-current]):not(.un):not(.browse)`; `.convs .cr .cnt` → `.convs .clist .cr .cnt`; the three `.convs .cr:not(.browse)` → `.convs .clist .cr:not(.browse)`.
  - `conversation-list.spec.ts`: the first-row height `.locator(".cr").first()` → `.locator(".clist .cr").first()`; in the measurement `querySelectorAll(".cr")` → `querySelectorAll(".clist .cr")`.
  - `account-menu.spec.ts`, test "the rail's Preferences button…": `getByRole("navigation")` → `getByRole("navigation", { name: "Main" })`.
- [ ] **Step 2: New test** `e2e/classic-quick-links.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test";
import { stubBootstrap } from "./support/bootstrap";
import { twelve, uuid } from "./support/fixtures";
import { stubSignedIn } from "./support/session";
import { setLook, type Look, type Scheme } from "./support/sign-in";

// TOKI-150 R1, R2, R5 to R9: the quick links of the Classic conversation column in the real app in
// Chromium, the network answers stubbed with `page.route`.

const SIDE = {
  light: { muted: "#9AA8A3" },
  dark: { muted: "#96A29D" },
} as const;
const HOVER = "rgba(255, 255, 255, 0.07)";
// The default accent: a light scheme has Calm's, a dark scheme Focus's.
const ACCENT = {
  light: { accent: "#0F766E", on: "#FFFFFF" },
  dark: { accent: "#5EEAD4", on: "#04201C" },
} as const;

const LABELS = [
  "All unreads",
  "Threads",
  "Meet",
  "Drafts",
  "Saved",
  "Directories",
];
const NOT_BUILT = LABELS.slice(1);
const NAMES = [
  "All unreads",
  ...NOT_BUILT.map((l) => `${l} not available yet`),
];

const rgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function open(
  page: Page,
  look: Look,
  scheme: Scheme,
  width = 1100,
  height = 800,
) {
  await stubSignedIn(page);
  await stubBootstrap(page, twelve());
  await setLook(page, look, scheme);
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.getByTestId("shell").waitFor();
  await expect(page.locator(".clist .cr").first()).toBeVisible();
}

// Two channels get unread messages, through the module the page itself loaded.
async function withUnread(page: Page): Promise<void> {
  await page.evaluate(
    async ([url, a, b]) => {
      const mod = (await import(/* @vite-ignore */ url!)) as {
        conversations: {
          setUnread: (
            id: string,
            value: { count: number; mention: boolean },
          ) => void;
        };
      };
      mod.conversations.setUnread(a!, { count: 3, mention: false });
      mod.conversations.setUnread(b!, { count: 2, mention: false });
    },
    ["/src/client.ts", uuid(101), uuid(102)],
  );
  await expect(page.locator(".clist .cr.un").first()).toBeVisible();
}

const parts = (page: Page) => {
  const block = page.locator(".convs .qlinks");
  return {
    block,
    box: page.locator(".convs .clsrch"),
    rows: block.locator("button"),
    unreads: block.getByRole("button", { name: "All unreads", exact: true }),
    field: page.getByRole("searchbox", { name: "Search conversations" }),
    chip: (name: string) =>
      page.locator(".convs .cfilter").getByRole("button", {
        name,
        exact: true,
      }),
  };
};

for (const scheme of ["light", "dark"] as const) {
  const side = SIDE[scheme];
  const accent = rgb(ACCENT[scheme].accent);

  test.describe(`the Classic quick links, ${scheme}`, () => {
    for (const width of [1100, 720]) {
      test(`R1: six rows between the box and the groups, in the tree (${width} px)`, async ({
        page,
      }) => {
        await open(page, "classic", scheme, width);
        const { block, box, field } = parts(page);
        await expect(block.locator(".nm")).toHaveText(LABELS);
        const tops: number[] = [];
        for (const part of [box, block, field, page.locator(".clist")]) {
          await expect(part).toBeVisible();
          tops.push((await part.boundingBox())!.y);
        }
        expect([...tops].sort((a, b) => a - b)).toEqual(tops);
        const tree = page.getByRole("navigation", { name: "Quick links" });
        await expect(tree).toHaveCount(1);
        await expect(tree.getByRole("button")).toHaveCount(6);
        for (const name of NAMES) {
          await expect(
            tree.getByRole("button", { name, exact: true }),
          ).toHaveCount(1);
        }
      });
    }

    test("R2: the values of a row, the block and the badge", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      await withUnread(page);
      const { block, unreads } = parts(page);
      await expect(block).toHaveCSS("padding", "0px 8px 6px");
      await expect(unreads).toHaveCSS("min-height", "32px");
      await expect(unreads).toHaveCSS("column-gap", "10px");
      await expect(unreads).toHaveCSS("padding", "3px 10px");
      await expect(unreads).toHaveCSS("color", rgb(side.muted));
      const radius = await page
        .locator(".clist a.cr")
        .first()
        .evaluate((el) => getComputedStyle(el).borderRadius);
      await expect(unreads).toHaveCSS("border-radius", radius);
      await expect(unreads.locator(".gl")).toHaveCSS("width", "24px");
      await expect(unreads.locator(".gl")).toHaveCSS("height", "24px");
      await expect(unreads.locator(".gl")).toHaveCSS("color", rgb(side.muted));
      const badge = unreads.locator(".cnt");
      await expect(badge).toHaveCSS("font-size", "11px");
      await expect(badge).toHaveCSS("height", "18px");
      await expect(badge).toHaveCSS("border-radius", "99px");
      await expect(badge).toHaveCSS("background-color", accent);
      await expect(badge).toHaveCSS("color", rgb(ACCENT[scheme].on));
      await unreads.hover();
      await expect(unreads).toHaveCSS("background-color", HOVER);
    });

    test("R5: All unreads counts, filters the rows and filters them back", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { unreads, chip } = parts(page);
      await expect(unreads.locator(".cnt")).toHaveCount(0);
      const links = page.locator(".clist a.cr");
      const before = await links.count();
      await withUnread(page);
      await expect(unreads.locator(".cnt [aria-hidden]")).toHaveText("5");
      await expect(unreads).toHaveAccessibleDescription("5 unread");
      await unreads.click();
      await expect(unreads).toHaveAttribute("aria-pressed", "true");
      await expect(chip("Unread")).toHaveAttribute("aria-pressed", "true");
      await expect(links).toHaveCount(2);
      await unreads.click();
      await expect(unreads).toHaveAttribute("aria-pressed", "false");
      await expect(chip("All")).toHaveAttribute("aria-pressed", "true");
      await expect(links).toHaveCount(before);
    });

    test("R6, R7: five rows are dimmed and a press shows the message", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { rows, unreads } = parts(page);
      await expect(unreads.locator(".nm")).toHaveCSS("opacity", "1");
      for (let i = 1; i < 6; i++) {
        await expect(rows.nth(i)).toHaveCSS("opacity", "1");
        await expect(rows.nth(i).locator(".gl")).toHaveCSS("opacity", "0.5");
        await expect(rows.nth(i).locator(".nm")).toHaveCSS("opacity", "0.5");
      }
      await rows.nth(1).click();
      await expect(
        page.getByText("Proposed for a later phase: Threads"),
      ).toBeVisible();
    });

    test("R8: Tab goes box, six rows, search field; the ring is whole; Enter and Space work", async ({
      page,
    }) => {
      await open(page, "classic", scheme);
      const { box, rows, unreads, field } = parts(page);
      await box.focus();
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press("Tab");
        const row = rows.nth(i);
        await expect(row).toBeFocused();
        await expect(row).toHaveCSS("outline-style", "solid");
        await expect(row).toHaveCSS("outline-width", "2px");
        await expect(row).toHaveCSS("outline-color", accent);
        await expect(row).toHaveCSS("opacity", "1");
      }
      await page.keyboard.press("Tab");
      await expect(field).toBeFocused();
      await rows.nth(2).focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByText("Proposed for a later phase: Meet"),
      ).toBeVisible();
      await rows.nth(3).focus();
      await page.keyboard.press("Space");
      await expect(
        page.getByText("Proposed for a later phase: Drafts"),
      ).toBeVisible();
      await unreads.focus();
      await page.keyboard.press("Space");
      await expect(unreads).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Enter");
      await expect(unreads).toHaveAttribute("aria-pressed", "false");
    });
  });

  // R9: outside Classic at 720 px and wider the block is not shown, cannot be focused and is not
  // in the accessibility tree.
  for (const [look, width] of [
    ["calm", 1100],
    ["focus", 1100],
    ["classic", 719],
    ["calm", 719],
    ["focus", 719],
  ] as const) {
    test(`R9: no quick links in ${look} ${scheme} at ${width} px`, async ({
      page,
    }) => {
      await open(page, look, scheme, width);
      const { block, rows } = parts(page);
      await expect(block).toBeHidden();
      await expect(rows).toHaveCount(6);
      const focusable = await rows.evaluateAll((buttons) =>
        buttons.filter((b) => {
          (b as HTMLElement).focus();
          return document.activeElement === b;
        }),
      );
      expect(focusable).toHaveLength(0);
      await expect(
        page.getByRole("navigation", { name: "Quick links" }),
      ).toHaveCount(0);
    });
  }
}

// Recorded, not asserted: the room the list keeps on a short window.
test("the list height in Classic at 720 by 560 px", async ({ page }, info) => {
  await open(page, "classic", "light", 720, 560);
  const heights = await page.evaluate(() => ({
    qlinks: document.querySelector(".qlinks")!.getBoundingClientRect().height,
    clist: document.querySelector(".clist")!.getBoundingClientRect().height,
  }));
  const line = JSON.stringify(heights);
  console.log(`MEASURE quick-links ${line}`);
  await info.attach("measurement", {
    body: line,
    contentType: "application/json",
  });
});
```

- [ ] **Step 3: See it fail for the right reason.** The code is already committed, so remove the line `quickLinks={quickLinks}` from the pane, run `corepack pnpm exec playwright test e2e/classic-quick-links.spec.ts` → FAIL: no `.qlinks`; then restore it with `git checkout apps/web/src/conversation-list/ConversationListPane.tsx`.
- [ ] **Step 4:** run it again → PASS; note the two measured heights for the pull request.
- [ ] **Step 5:** `corepack pnpm test:e2e` → PASS. A failure from a selector the plan does not list: narrow it the same way and note it in the pull request; any other failure: find the cause.
- [ ] **Step 6: Commit** `test(web): cover the classic quick links in the browser (TOKI-150)`.

## Task 7: Specs say what the code does (R10)

**Files:** Modify the four specs below in `docs/specs/`.

- [ ] **Step 1: `2026-11-27-classic-quick-links-design.md`.**
  - R1: after "by one block `nav.qlinks` … (the same row shape…)", say that the old heading row `div.ch` (hidden in Classic), the notice when one is given, `div.cfilter` and `div.clist` follow the block.
  - R2: the gap is 10 px and the icon cell 24 by 24 px, as a conversation row of the app; say that lines 832 and 833 of the prototype override lines 218 and 221.
  - R4: the row fields are `id`, `label`, `icon`, `count`, `countLabel`, `pressed`; remove "and the router".
  - R7: the half strength is on the icon and the label, so the focus ring keeps its full colour (R8).
  - R10: the name of All unreads stays "All unreads" while the badge shows; the count is its accessible description.
- [ ] **Step 2: `2026-11-17-conversation-list-design.md`.**
  - R3: after the two parts of the Classic header insert "only when `quickLinks` is given, a `nav.qlinks` of six buttons (TOKI-150);".
  - R12, last sentence: the list hides three things with `display:none`: the Classic header outside Classic and under 720 px, in Classic the old `div.ch` when the header is there (TOKI-149), and the quick links outside Classic and under 720 px (TOKI-150).
  - R13: "(the two rules of the list that hide are those of the Classic header, R12)" → "(no rule that hides, R12, applies to it)".
  - R33: add to the set the six buttons of the quick links, named "All unreads", and "Threads", "Meet", "Drafts", "Saved" and "Directories" each followed by "not available yet".
  - Table A: three rows after `.clsrch ~ .ch`, with the selectors and declarations of Task 3, source "TOKI-150 R2, R7, R9; the prototype's `.qlinks` and `.dim`".
  - Table B: the nine keys of Task 4 with both languages; source "proposal" for all but `meet` ("prototype, both").
- [ ] **Step 3: `2026-11-27-classic-column-header-design.md`.** R1 and R8: add that under the box come the quick links (TOKI-150), before the name search field and the chips.
- [ ] **Step 4: `2026-11-27-classic-sidebar-frame-design.md`.** R5: add "A quick link that is not built is the exception: its icon and label are at half strength (TOKI-150 R7)." R6: "The chips All, Unread and Mentions stay in Classic, drawn as R3 says, beside the quick links (TOKI-150)." The line under "Open questions from the intent" about the filter: "…the chips stay, drawn dark, beside the quick links." Concern 3: keep its decision sentence and add "Changed on 2026-11-27 (TOKI-150): the quick links do not replace the chips."
- [ ] **Step 5:** for each edited spec `bash .github/scripts/spec-ready.sh docs/specs/<file>` → exit 0.
- [ ] **Step 6: Commit** `docs(spec): say what the classic quick links change (TOKI-150)`.

## Task 8: Full checks

- [ ] **Step 1:** `git fetch github` and rebase on `github/main`; resolve conflicts keeping both tickets' icons and counts.
- [ ] **Step 2:** run each, record the result: `corepack pnpm format:check`, `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test` (the database tests need `TEST_DATABASE_URL`; without it say so, CI proves them), `corepack pnpm build`, `corepack pnpm test:e2e`, `corepack pnpm test:e2e:parity` (needs Docker; if it cannot run, say so in the pull request).
- [ ] **Step 3:** the verifier checks the diff against this plan (`dev-state diff-file TOKI-150`).
