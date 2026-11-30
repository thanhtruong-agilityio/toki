# Classic column header Implementation Plan (TOKI-149)

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the look Classic at 720 px and wider, draw the prototype's header on top of the conversation column.

**Architecture:** A new presentational block in `ui-web`, drawn only when the list is given `classicHeader` and shown only by Classic style rules; `ConversationListPane` builds the prop. The filter menu reuses the list's `filters`.

**Tech Stack:** React 19, TypeScript, Vitest with Testing Library, Playwright, pnpm workspace.

**Spec:** `docs/specs/2026-11-27-classic-column-header-design.md`

## AC -> step -> test

| AC | Task | Test (new tests are in the named file) |
| :-- | :-- | :-- |
| R1 block and order | 4, 7 | `ClassicHeader.test.tsx` "R1"; `classic-header.spec.ts` "R1, R8" |
| R2 prototype values | 5, 7 | `conversation-list.css.test.ts` table rows; `classic-header.spec.ts` "R2" |
| R3 no colour literal | 5 | `conversation-list.css.test.ts` "no colour literal", "every var() names a token" |
| R4 workspace name | 4, 6 | `ClassicHeader.test.tsx` "R4"; `ConversationListPane.test.tsx` "the Classic header" |
| R5 labels | 3, 4 | `i18n/tests/conversationList.test.ts`; `ClassicHeader.test.tsx` "R5" |
| R6 no dead control | 4, 6 | `ClassicHeader.test.tsx` "R6"; pane test "without an opener" |
| R7 keyboard and names | 4, 7 | `ClassicHeader.test.tsx` "R13" (Enter); `classic-header.spec.ts` "R7" |
| R8 dropped and kept | 5, 7 | `classic-header.spec.ts` "R1, R8" |
| R9 other looks and narrow | 5, 7 | css test "R9"; `classic-header.spec.ts` "R9"; `conversation-list.spec.ts` unchanged measurements |
| R10 specs edited | 8 | the diff; verifier |
| R11 filter menu | 1, 4, 6, 7 | `Menu.test.tsx` "choices"; `ClassicHeader.test.tsx` "R11"; pane test "saves the choice"; `classic-header.spec.ts` "R11" |
| R12 compose | 4, 6, 7 | pane test "compose"; `classic-header.spec.ts` "R12" |
| R13 box | 4, 7 | `ClassicHeader.test.tsx` "R13"; `classic-header.spec.ts` "R13" |
| R14 dot | 4, 6, 7 | `ClassicHeader.test.tsx` "R14"; pane test "the dot follows"; `classic-header.spec.ts` "R14" |
| D1 menuitemradio | 1 | `Menu.test.tsx` "choices" |
| D2 filter icon | 2 | `icons.test.tsx`; `component-preview.spec.ts` "44 icon cells" |

## Global Constraints
- The list holds no text of its own and reads no store (TOKI-017 R2).
- No colour literal: only `var(--...)` or `transparent`.
- New selectors name `[data-look="classic"]` inside `@media (min-width: 720px)`; the one exception is `.ch.clhead, .srch.clsrch { display: none }` (D3).
- Calm, Focus and the layout under 720 px do not change.
- No new library, no network in tests, fake data only.
- Node 22: prefix commands with `export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"` and call `corepack pnpm`.
- Each test is run and seen to fail for the right reason before its code is written.
- Commits: Conventional Commits, lowercase subject, ending `(TOKI-149)`.

---

## Task 1: a menu item that is one choice of a set

**Files:** `packages/ui-web/src/components/Menu/{MenuItem.tsx,Menu.tsx,Menu.css}`, `packages/ui-web/tests/components/Menu/Menu.test.tsx`

**Produces:** `MenuItem` prop `checked?: boolean`.

- [ ] Add to `Menu.test.tsx` (and the row `[".menu button .mck", "margin-left:auto"]` after `.menu button.dng` in the CSS table):

```tsx
describe("a set of choices (menuitemradio)", () => {
  function Choices({ value }: { value: string }) {
    const trigger = useMenuTrigger<HTMLButtonElement>();
    return (
      <>
        <button {...trigger.triggerProps} type="button">Open</button>
        <Menu {...trigger.menuProps} aria-label="Filter">
          <MenuItem checked={value === "all"}>All</MenuItem>
          <MenuItem checked={value === "unread"}>Unread</MenuItem>
        </Menu>
      </>
    );
  }
  const radio = (name: string) => screen.getByRole("menuitemradio", { name });

  test("checked gives menuitemradio and aria-checked; only the checked one draws the mark", async () => {
    render(<Choices value="unread" />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(radio("All")).toHaveAttribute("aria-checked", "false");
    expect(radio("Unread")).toHaveAttribute("aria-checked", "true");
    expect(radio("All").querySelector(".mck")).toBeNull();
    expect(radio("Unread").lastElementChild).toHaveClass("mck");
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  test("focus, arrows, the mouse-down guard and a choice work as for plain items", async () => {
    render(<Choices value="all" />);
    const open = screen.getByRole("button", { name: "Open" });
    await userEvent.click(open);
    expect(focused()).toBe(radio("All"));
    await userEvent.keyboard("{ArrowDown}");
    expect(focused()).toBe(radio("Unread"));
    expect(fireEvent.mouseDown(radio("Unread"))).toBe(true);
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(focused()).toBe(open);
  });
});
```

- [ ] Run `corepack pnpm exec vitest run packages/ui-web/tests/components/Menu` and see the new tests and the CSS table fail.
- [ ] `MenuItem.tsx`: add `"aria-checked"` to the `Omit`, add the prop, and:

```tsx
  // Makes the item one choice of a set: role menuitemradio, with the check mark when true.
  checked?: boolean;
```

```tsx
        role={checked === undefined ? "menuitem" : "menuitemradio"}
        aria-checked={checked}
```

```tsx
        <span>{children}</span>
        {checked === true ? <CheckIcon className="mck" /> : null}
```

with `import { CheckIcon, Icon, type IconName } from "../../icons";`.
- [ ] `Menu.tsx`: add `const ITEMS = '[role="menuitem"], [role="menuitemradio"]';`; use `ITEMS` in `itemsOf` and in `target.closest(ITEMS)`.
- [ ] `Menu.css`, after `.menu button.dng`: `.menu button .mck { margin-left: auto; }`.
- [ ] Run the Menu and overlays tests (`corepack pnpm exec vitest run packages/ui-web/tests/components`); all pass. Commit `feat(ui): mark the chosen item of a menu (TOKI-149)`.

## Task 2: the filter icon

**Files:** `packages/ui-web/src/icons/{paths.ts,icons.tsx}`, `packages/ui-web/tests/icons/icons.test.tsx`, `e2e/component-preview.spec.ts`

**Produces:** icon name `filter`, `FilterIcon`.

- [ ] `icons.test.tsx`: add `"filter",` to `KEPT` between `"file"` and `"folder"`; change 43 to 44 in the comment, the titles and `toHaveLength`.
- [ ] Run `corepack pnpm exec vitest run packages/ui-web/tests/icons`; it fails.
- [ ] `paths.ts`, between `file` and `folder`: `filter: "M4 6h16M7 12h10M10 18h4",`. `icons.tsx`: `export const FilterIcon = createIcon("filter");` after `FileIcon`.
- [ ] `component-preview.spec.ts` "R9": 43 becomes 44 in the title, `toHaveCount`, `data-count`, the set size and the loop.
- [ ] Tests pass. Commit `feat(ui): add the filter icon (TOKI-149)`.

## Task 3: the texts

**Files:** `packages/i18n/src/messages/{en,vi}/conversationList.ts`, `packages/i18n/tests/conversationList.test.ts`

- [ ] Add to `PLAIN`:

```ts
  ["conversationList.header.find", "Find a conversation", "Tìm một hội thoại"],
  ["conversationList.header.online", "Online", "Trực tuyến"],
  ["conversationList.header.offline", "Offline", "Ngoại tuyến"],
```

- [ ] Run `corepack pnpm exec vitest run packages/i18n`; it fails.
- [ ] Add after `direct` in each language file: `header: { find: ..., online: ..., offline: ... },` with the texts above.
- [ ] Tests pass and `corepack pnpm i18n:check` exits 0. Commit `feat(i18n): add the texts of the classic column header (TOKI-149)`.

## Task 4: the block in the list

**Files:** create `packages/ui-web/src/conversation-list/ClassicHeader.tsx` and `packages/ui-web/tests/conversation-list/ClassicHeader.test.tsx`; modify `ConversationList.tsx`, `index.ts`

**Consumes:** `MenuItem checked` (task 1), icon `filter` (task 2). **Produces:** type `ConversationClassicHeader`, prop `classicHeader`.

- [ ] Write `ClassicHeader.test.tsx`:

```tsx
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  ConversationList,
  type ConversationClassicHeader,
  type ConversationListProps,
} from "../../src/conversation-list";

afterEach(cleanup);

const header: ConversationClassicHeader = {
  findLabel: "Find it",
  name: "Acme Studio",
  online: true,
  onlineLabel: "Up",
  offlineLabel: "Down",
  composeLabel: "Write",
  onCompose: () => {},
};

function view(
  classicHeader: ConversationClassicHeader | null = header,
  value = "all",
  onChange: (id: string) => void = () => {},
) {
  const props: ConversationListProps = {
    title: "Conversations",
    search: { value: "", label: "Search", placeholder: "Search", onChange: () => {} },
    filters: {
      label: "Filter",
      value,
      options: [
        { id: "all", label: "All" },
        { id: "unread", label: "Unread" },
      ],
      onChange,
    },
    groups: [],
    classicHeader: classicHeader ?? undefined,
  };
  return <ConversationList {...props} />;
}
const classes = (el: Element) => Array.from(el.children).map((c) => c.className);

describe("the Classic header", () => {
  test("R1: the row and the box come first, in this order", () => {
    const { container } = render(view());
    expect(classes(container)).toEqual(["ch clhead", "srch clsrch", "ch", "cfilter", "clist"]);
    expect(classes(container.querySelector(".clhead")!)).toEqual([
      "wsname", "okdot", "grow", "ib sm", "ib sm",
    ]);
    expect(container.querySelector(".clsrch svg")).not.toBeNull();
    expect(container.querySelector(".clsrch")).toHaveTextContent("Find it");
    expect(container.querySelector(".clsrch .t")).toBeNull();
  });

  test("without classicHeader nothing new is drawn", () => {
    const { container } = render(view(null));
    expect(classes(container)).toEqual(["ch", "cfilter", "clist"]);
  });

  test("R4: the name is a plain span; without it the dot and the buttons stay", () => {
    const { container, rerender } = render(view());
    const name = container.querySelector(".wsname")!;
    expect(name.tagName).toBe("SPAN");
    expect(name).toHaveTextContent("Acme Studio");
    expect(name.querySelector("svg, button, a")).toBeNull();
    rerender(view({ ...header, name: undefined }));
    expect(container.querySelector(".wsname")).toBeNull();
    expect(screen.getByRole("img", { name: "Up" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write" })).toBeTruthy();
  });

  test("R5: the labels come from the props", () => {
    render(view());
    for (const name of ["Filter", "Write", "Find it"])
      expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  test("R6: compose needs its action and its label; the filter and the box are always there", () => {
    const { rerender } = render(view({ findLabel: "Find it" }));
    expect(screen.queryByRole("button", { name: "Write" })).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find it" })).toBeTruthy();
    rerender(view({ ...header, onCompose: undefined }));
    expect(screen.queryByRole("button", { name: "Write" })).toBeNull();
  });

  test("R12: compose passes the press on", async () => {
    const onCompose = vi.fn();
    render(view({ ...header, onCompose }));
    await userEvent.click(screen.getByRole("button", { name: "Write" }));
    expect(onCompose).toHaveBeenCalledTimes(1);
  });

  test("R11: the menu marks the current choice, reports a choice and follows the value", async () => {
    const onChange = vi.fn();
    const { rerender } = render(view(header, "all", onChange));
    const button = screen.getByRole("button", { name: "Filter" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menu", { name: "Filter" })).toBeTruthy();
    expect(screen.getByRole("menuitemradio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Unread" }));
    expect(onChange).toHaveBeenCalledWith("unread");
    expect(screen.queryByRole("menu")).toBeNull();
    rerender(view(header, "unread", onChange));
    await userEvent.click(button);
    expect(screen.getByRole("menuitemradio", { name: "Unread" })).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  test("R13: a click, Enter and Space on the box put the focus in the name search field", async () => {
    render(view());
    const box = screen.getByRole("button", { name: "Find it" });
    const field = screen.getByRole("searchbox");
    await userEvent.click(box);
    expect(document.activeElement).toBe(field);
    for (const key of ["{Enter}", " "]) {
      box.focus();
      await userEvent.keyboard(key);
      expect(document.activeElement).toBe(field);
    }
  });

  test("R14: the dot is an image named by its state, hollow when offline", () => {
    const { rerender } = render(view());
    expect(screen.getByRole("img", { name: "Up" })).toHaveClass("okdot");
    expect(screen.getByRole("img", { name: "Up" })).not.toHaveClass("off");
    rerender(view({ ...header, online: false }));
    expect(screen.getByRole("img", { name: "Down" })).toHaveClass("okdot", "off");
  });
});
```

- [ ] Run it; it fails (no `classicHeader`).
- [ ] Create `ClassicHeader.tsx`:

```tsx
import type { MouseEvent } from "react";
import { IconButton } from "../components/IconButton";
import { Menu, MenuItem, useMenuTrigger } from "../components/Menu";
import { SearchIcon } from "../icons";
import { cx } from "../internal/cx";

// What the header of the look Classic shows. Every text is already translated.
export type ConversationClassicHeader = {
  findLabel: string;
  name?: string;
  online?: boolean;
  onlineLabel?: string;
  offlineLabel?: string;
  composeLabel?: string;
  onCompose?: (event: MouseEvent<HTMLButtonElement>) => void;
};

type Filters = {
  label: string;
  value: string;
  options: Array<{ id: string; label: string }>;
  onChange: (id: string) => void;
};

// The style sheet shows this block in Classic from 720 px and hides it elsewhere.
export function ClassicHeader({
  header,
  filters,
  onFind,
}: {
  header: ConversationClassicHeader;
  filters: Filters;
  onFind: () => void;
}) {
  const trigger = useMenuTrigger<HTMLButtonElement>();
  const { findLabel, name, online, composeLabel, onCompose } = header;
  const dotLabel = online ? header.onlineLabel : header.offlineLabel;
  const hasDot =
    online !== undefined &&
    header.onlineLabel !== undefined &&
    header.offlineLabel !== undefined;
  return (
    <>
      <div className="ch clhead">
        {name !== undefined && (
          <span className="wsname">
            <span>{name}</span>
          </span>
        )}
        {hasDot && (
          <span
            className={cx("okdot", !online && "off")}
            role="img"
            aria-label={dotLabel}
          />
        )}
        <span className="grow" />
        <IconButton
          {...trigger.triggerProps}
          icon="filter"
          size="sm"
          label={filters.label}
        />
        {composeLabel !== undefined && onCompose && (
          <IconButton
            icon="edit"
            size="sm"
            label={composeLabel}
            onClick={onCompose}
          />
        )}
      </div>
      <button type="button" className="srch clsrch" onClick={onFind}>
        <SearchIcon />
        <span>{findLabel}</span>
      </button>
      <Menu {...trigger.menuProps} aria-label={filters.label}>
        {filters.options.map((option) => (
          <MenuItem
            key={option.id}
            checked={option.id === filters.value}
            onClick={() => filters.onChange(option.id)}
          >
            {option.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
```

- [ ] `ConversationList.tsx`: import `ClassicHeader` and its type and `useRef`; add `classicHeader?: ConversationClassicHeader;` to the props (comment: "The header of the look Classic; missing, nothing of it is drawn."); destructure it; add `const searchRef = useRef<Element>(null);`; pass `ref={searchRef}` to the search `Field`; draw first in the fragment:

```tsx
      {classicHeader && (
        <ClassicHeader
          header={classicHeader}
          filters={filters}
          onFind={() => (searchRef.current as HTMLElement | null)?.focus()}
        />
      )}
```

- [ ] `index.ts`: `export type { ConversationClassicHeader } from "./ClassicHeader";`.
- [ ] `corepack pnpm exec vitest run packages/ui-web` and `corepack pnpm --filter @toki/ui-web typecheck` exit 0. Commit `feat(ui): add the classic header block to the conversation list (TOKI-149)`.

## Task 5: the style rules

**Files:** `packages/ui-web/src/conversation-list/conversation-list.css`, its test

- [ ] In the css test add these rows after `D('[data-look="classic"] .cgroup[data-group="direct"]', "order:2")`:

```ts
  // The Classic header (TOKI-149 R2, R8, R9, R14).
  C(".ch.clhead, .srch.clsrch", "display:none"),
  D('[data-look="classic"] .ch.clhead', "display:flex; padding:14px 12px 8px 16px"),
  D('[data-look="classic"] .clhead .wsname', "display:flex; align-items:center; gap:4px; min-width:0; font-weight:700; font-size:16px; color:var(--side-ink)"),
  D('[data-look="classic"] .wsname span', "overflow:hidden; text-overflow:ellipsis; white-space:nowrap"),
  D('[data-look="classic"] .clhead .okdot', "width:9px; height:9px; border-radius:50%; background:var(--accent); flex:none; box-sizing:border-box"),
  D('[data-look="classic"] .clhead .okdot.off', "background:var(--side-bg); border:2px solid var(--side-muted)"),
  D('[data-look="classic"] .clhead .grow', "flex:1; min-width:0"),
  D('[data-look="classic"] .clhead .ib', "color:var(--side-muted)"),
  D('[data-look="classic"] .clhead .ib:hover', "background:var(--side-hover); color:var(--side-ink)"),
  D('[data-look="classic"] .srch.clsrch', "display:flex; justify-content:flex-start; width:auto; height:34px; margin:0 12px 8px; padding:0 10px; background:var(--side-hover); border-color:var(--side-line); color:var(--side-muted)"),
  D('[data-look="classic"] .clsrch ~ .ch', "display:none"),
```

- [ ] Replace the first test of "the '+' is never hidden (R13)" by one that keeps the guard and names the two hidden rows, and add the R9 check:

```ts
  test("only the Classic header hides anything, and the '+' is faded on a hovering pointer alone", () => {
    expect(
      rules.filter((r) => r.declarations.display === "none").map((r) => r.selector),
    ).toEqual([".ch.clhead, .srch.clsrch", '[data-look="classic"] .clsrch ~ .ch']);
    for (const r of rules)
      expect(r.declarations.visibility, r.selector).toBeUndefined();
    const fade = rules.filter((r) => r.declarations.opacity !== undefined);
    expect(fade.map((r) => r.media)).toEqual([HOVER, HOVER]);
  });
```

```ts
describe("the Classic header leaves the other looks alone (TOKI-149 R9)", () => {
  test("every rule of the header names Classic in the wide block, but for the one that hides it", () => {
    const header = rules.filter((r) => /clhead|clsrch|wsname|okdot/.test(r.selector));
    const [hide, ...shown] = header;
    expect([hide!.media, hide!.selector]).toEqual([null, ".ch.clhead, .srch.clsrch"]);
    expect(shown.length).toBeGreaterThan(0);
    for (const r of shown) {
      expect(r.media?.replace(/\s/g, ""), r.selector).toBe(WIDE);
      for (const part of r.selector.split(","))
        expect(part.trim().startsWith('[data-look="classic"] '), part).toBe(true);
    }
  });
});
```

(match the form `readCss` gives `media` and `selector`; the existing helpers of the file are the reference.)
- [ ] Run it; it fails.
- [ ] Add the same rules to `conversation-list.css` before the `@media (max-width: 719px)` block: the hide rule outside any media block, then one `@media (min-width: 720px)` block with the ten Classic rules, each declaration as in the table, with the comment `/* The Classic header (TOKI-149): drawn only in Classic from 720 px; the old heading row goes when it is there. */`.
- [ ] `corepack pnpm exec vitest run packages/ui-web` passes. Commit `feat(ui): style the classic column header (TOKI-149)`.

## Task 6: the wiring

**Files:** create `apps/web/src/patterns/useOnline.ts`; modify `apps/web/src/conversation-list/ConversationListPane.tsx`, `apps/web/tests/conversation-list/ConversationListPane.test.tsx`, `apps/web/tests/routes/app-layout-store.test.tsx`

**Consumes:** `classicHeader` (task 4), texts (task 3). **Produces:** `useOnline(): boolean`.

- [ ] Pane test: in "each control calls its opener" replace the `plus` lines by

```tsx
    const writers = screen.getAllByRole("button", { name: "New message" });
    expect(writers).toHaveLength(2); // the compose button of Classic and the '+'
    for (const button of writers) {
      await userEvent.click(button);
      expect(start.mock.lastCall![0].returnFocusRef.current).toBe(button);
    }
```

add to `allowed`: `/^BUTTON:button:ib:Filter conversations$/`, `/^BUTTON:button:srch:Find a conversation$/`; and add (import `act`, `setConnectionCheck`):

```tsx
describe("the Classic header (TOKI-149)", () => {
  test("the name of the workspace comes from the store", async () => {
    await mountPane();
    expect(document.querySelector(".wsname")?.textContent).toBe(world().workspace.name);
  });

  test("without an opener there is no compose button; the filter and the box stay", async () => {
    await mountPane();
    expect(document.querySelectorAll(".clhead button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Find a conversation" })).toBeTruthy();
  });

  test("a choice in the menu presses the chip and is saved on the device", async () => {
    await mountPane();
    await userEvent.click(screen.getByRole("button", { name: "Filter conversations" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Unread" }));
    expect(screen.getByRole("button", { name: "Unread" }).getAttribute("aria-pressed")).toBe("true");
    expect([...device.data.values()].join()).toContain('"unread"');
  });

  test("the dot follows the connection on the window's events", async () => {
    let up = true;
    setConnectionCheck(() => up);
    try {
      await mountPane();
      expect(screen.getByRole("img", { name: "Online" })).toBeTruthy();
      up = false;
      act(() => void window.dispatchEvent(new Event("offline")));
      expect(screen.getByRole("img", { name: "Offline" })).toBeTruthy();
      up = true;
      act(() => void window.dispatchEvent(new Event("online")));
      expect(screen.getByRole("img", { name: "Online" })).toBeTruthy();
    } finally {
      setConnectionCheck(null);
    }
  });

  test("before the first data the row has no name", async () => {
    h = useFakeStore(world());
    await mountPane();
    expect(document.querySelector(".wsname")).toBeNull();
  });
});
```

(the stored form of the filter is checked against `device-memory.ts` when the test is written.)
- [ ] Layout test line 175: `await user.click(screen.getAllByRole("button", { name: "New message" }).at(-1)!);`.
- [ ] Run `corepack pnpm exec vitest run apps/web`; the new tests fail.
- [ ] Create `useOnline.ts`:

```ts
import { useSyncExternalStore } from "react";
import { isOnline } from "./online";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

// `isOnline()`, read again when the window says the connection changed.
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline);
}
```

If `lint` refuses `window` here (platform boundary), stop and report it; do not disable the rule.
- [ ] Pane: move `press` to module level:

```ts
const press =
  (open: ListAction) => (event: { currentTarget: HTMLElement }) =>
    open({ returnFocusRef: { current: event.currentTarget } });
```

add `const online = useOnline();` and `const workspaceName = useConversationSelector((s) => s.getWorkspace()?.name);`, and pass:

```tsx
      classicHeader={{
        name:
          status === "idle" || status === "loading" ? undefined : workspaceName,
        online,
        onlineLabel: t("conversationList.header.online"),
        offlineLabel: t("conversationList.header.offline"),
        findLabel: t("conversationList.header.find"),
        ...(startDirect && {
          composeLabel: t("conversationList.direct.add"),
          onCompose: press(startDirect),
        }),
      }}
```

- [ ] `corepack pnpm exec vitest run apps/web`, `corepack pnpm typecheck`, `corepack pnpm lint` pass. Commit `feat(web): wire the classic column header (TOKI-149)`.

## Task 7: the browser tests

**Files:** create `e2e/classic-header.spec.ts`; modify `e2e/conversation-list.spec.ts` (lines 165, 179: `".ch:not(.clhead)"`), `e2e/classic-frame.spec.ts` (line 182: `.convs .wsname` with `rgb(side.ink)`), `e2e/parity/screens/app-screens.ts` (line 57: `'.sech button[aria-label="New message"]'`)

- [ ] Write `e2e/classic-header.spec.ts` with the `open` helper and the `SIDE` values of `classic-frame.spec.ts` (`stubSignedIn`, `stubBootstrap(page, twelve())`, `setLook`), and one test per row below, run for `light` and `dark` unless said:

| Title | Steps and assertions |
| :-- | :-- |
| R1, R8 | at 1100 and 720: `.clhead`, `.clsrch`, `.cfilter` visible with increasing `boundingBox().y`; `.convs .ch h2` and the header Browse button hidden; `.cr.browse`, the searchbox and 3 chips visible |
| R2 | computed: `.clhead` padding `14px 12px 8px 16px`; `.wsname` 16px, 700, side ink; `.okdot` 9px by 9px, accent; `.clhead .ib` 28 by 28, side muted, and on hover side ink on `rgba(255, 255, 255, 0.07)`; `.clsrch` height 34px, margin `0px 12px 8px`, padding `0px 10px`, hover background, 1px side-line border, side muted text, `justify-content: flex-start`; its text visible |
| R2 long name | the bootstrap with a workspace name of 120 characters: `.wsname span` has `scrollWidth > clientWidth`, the compose button's right edge stays inside `.convs` |
| R7 | focus the filter button, Tab to compose, Tab to the box; the box's `outline-color` is the accent and `outline-width` 2px |
| R11 | open the filter menu, `menuitemradio` All checked, choose Unread: the chip Unread is pressed; reopen: Unread checked; Escape closes and the filter button has focus |
| R12 | click compose: dialog "New message"; Escape: dialog gone, compose focused |
| R13 | click the box: the searchbox is focused |
| R14 | the dot is named "Online" and accent; `context.setOffline(true)`: named "Offline", background side bg, border colour side muted; `setOffline(false)`: "Online" |
| R9 | Classic at 719, and Calm and Focus at 1100 and 720: `.clhead` and `.clsrch` hidden, `.convs .ch h2` visible |

- [ ] The code exists by now, so prove the new spec can fail: remove the Classic header block from `conversation-list.css` in the working tree, run the spec, see "R1, R8" and "R2" fail, then restore the file with `git restore packages/ui-web/src/conversation-list/conversation-list.css`.
- [ ] `corepack pnpm test:e2e` passes (if ports 3000 or 5173 are taken by another session, use a temporary config with other ports; never stop their processes). Commit `test(e2e): check the classic column header (TOKI-149)`.

## Task 8: the specs

- [ ] `docs/specs/2026-11-17-conversation-list-design.md`: R3 gains "when `classicHeader` is given, first a `div.ch.clhead` and a `button.srch.clsrch` (TOKI-149)"; R12 and Table A get the eleven new rows and the two `display:none` rules; R13 says the two rules that hide are the header's, and the '+' is still never hidden; R14 says the Classic header is not drawn under 720 px; the three "no pencil" lines (31, 120, 257) say "except the compose button of the Classic header (TOKI-149)".
- [ ] `2026-11-16-overlays-design.md`: the scope line drops "or radio items"; R18 describes `checked`; R20, R21 name both roles; Table C gets `.menu button .mck`.
- [ ] `2026-11-16-icon-set-design.md`: 43 becomes 44 (lines 12, 28, 29, 30, 50, 53, 149, 151, 175-177, 196), Table A gets `filter` between `file` and `folder` (renumbered), with source `classicHead`.
- [ ] `2026-11-16-component-preview-design.md`: 43 becomes 44 (lines 9, 41, 87).
- [ ] This ticket's spec: R9 states the one exception; R2 says lines 870 to 877 and 775.
- [ ] Commit `docs(spec): record what the classic column header changes (TOKI-149)`.

## Final checks (cl-dev:verification-before-completion)
`corepack pnpm lint`, `typecheck`, `format:check`, `i18n:check`, `test`, `build`, `test:e2e`, `test:e2e:parity` (needs Docker). Report each result; database tests need `TEST_DATABASE_URL` (a throwaway `postgres:17.12` container).

## What can break / riskiest step
- Grilling, one round (2026-11-30): the tests that look up `.srch` (the shell's browser and unit tests) draw the shell fixture or an empty list, so the new box does not reach them. The round found two defects in the planned component test, now corrected, and no open decision.
- Riskiest: the cascade between `shell.css` and the new rules (task 5). Only the browser test proves it.
- Parity (task 7): Calm and Focus must show no new difference; if one appears, stop and report it, do not raise a limit or add a known difference.
- TOKI-147 and TOKI-150 edit the same counts and files: re-check `main` before the PR (`dev-state drift`).

## Changes made during the build (to approve)
These differ from the tasks above and replace them where they disagree.
- `docs/plans/TOKI-149.state.json` is committed with the plan: it is the record `dev-state` keeps.
- Task 5: the rule `[data-look="classic"] .clhead .ib` also has `flex:none`. The browser test showed that a long workspace name shrank the two buttons from 28 px to 18 px. The style test and Table A of the list spec hold the same declaration. The style test counts 10 Classic rules.
- Task 6: one more pane test, "the texts of the header follow the language"; the name test compares with "Acme".
- Task 7: the browser test also runs R9 for Classic at 360 px. The left alignment of R2 is measured from the icon's position, because this Chromium computes `justify-content: flex-start` as `flow-start` even on a plain element.
- Task 4: the ref of the search field is `useRef<HTMLInputElement>`, focused directly (the type the field asks for).
- Task 8: line 50 of the icon set spec keeps "After Table B, 43 remain", which is the result of the count of the prototype, and gains a sentence saying `filter` was added as the 44th. Lines 8 and 156 of that spec also say 44.

## Design

### Decisions confirmed by the Dev (2026-11-30)
- D1. The filter menu marks the current choice with a new `MenuItem` state: `menuitemradio`.
- D2. The app gets the `filter` icon (the prototype's path), added by the icon set's rule for a new icon.
- D3. One style rule outside the Classic media block hides the new markup elsewhere. It is the stated exception to R9.
- D4. In Classic the whole old `div.ch` is hidden, not only its heading and button.

- D5 (design approved 2026-11-30). The compose button draws the pencil (`edit` icon), as the prototype draws it. The list spec says the pencil is not drawn (decision D-155: starting a direct message is the "+" of Direct messages). This narrows that: the "+" stays, and the Classic header adds the pencil, which opens the same picker (concern 2 of the spec).

### Menu (`packages/ui-web/src/components/Menu`)
- `MenuItem` takes an optional `checked: boolean`. Without it, nothing changes. With it, the button has `role="menuitemradio"` and `aria-checked`, and a checked item draws `CheckIcon` after its label.
- `Menu.tsx` finds items and handles presses by both roles. Opening focus stays on the first item (overlays spec R20).
- `Menu.css` gets one rule that puts the check mark at the end of the row.
- No new example on the component preview page.

### Icon
- `filter: "M4 6h16M7 12h10M10 18h4"` in `paths.ts` and `FilterIcon`; the icon count goes from 43 to 44 in its test, the preview browser test, the icon set spec and the component preview spec. The records under `docs/qa/` are not edited.

### The list (`ConversationList.tsx`)
- One optional prop, as the spec's Design words it:
  `classicHeader?: { findLabel: string; name?: string; online?: boolean; onlineLabel?: string; offlineLabel?: string; composeLabel?: string; onCompose?: (event) => void }`.
  The dot is drawn only with `online` and both of its labels; the compose button only with `composeLabel` and `onCompose`.
- The filter button and the menu take their name from `filters.label` ("Filter conversations"), which is already a prop.
- Without `classicHeader` nothing new is drawn.
- DOM order, all siblings: `div.ch.clhead` (name `span.wsname` holding one `span`, dot `span.okdot` with `role="img"`, `span.grow`, filter, compose), `button.srch.clsrch` (search icon and a plain `span`, not `.t`), then the old `div.ch`, the notice, `div.cfilter`, `div.clist`. The `Menu` is portaled to `body`.
- The menu draws `filters.options`; a choice calls `filters.onChange`, so the chips and the menu share one value.
- The box focuses the input inside `div.cfilter` through a ref.

### Style (`conversation-list.css`)
- Outside any media block: `.ch.clhead, .srch.clsrch { display: none }` (D3). The selector beats `.srch { display: flex }` of `shell.css` whatever the file order.
- In `(min-width: 720px)`, every selector starts with `[data-look="classic"]`:
  the row and the box shown with the values of Table A of the spec; `.clsrch ~ .ch` hidden (D4: the old row goes only when the new block is there).
- The box overrides what `shell.css` does to `.srch` in the three looks: height 34 px, `justify-content: flex-start`, padding, margin, background, border, colour, `width: auto`.
- `.wsname` keeps the values of Table A; a long workspace name is cut with an ellipsis by a rule on its inner `span`.
- The box keeps its `var(--side-line)` border on hover, as in the prototype: the Classic rule is more specific than `.srch:hover`.
- Offline dot: fill `var(--side-bg)`, 2 px border `var(--side-muted)`.

### Wiring (`apps/web`)
- `ConversationListPane` builds `classicHeader`: the name from `getWorkspace()` (none while the store is idle or loading), the connection from `isOnline()` re-read on the window's `online` and `offline` events, `onCompose` and its label (`conversationList.direct.add`) only when `startDirect` is registered.
- New texts in `en` and `vi`: `conversationList.header.find`, `.online`, `.offline`.

### What can break
- A second button named "New message" (hidden by style only; jsdom applies no style): `ConversationListPane.test.tsx`, `app-layout-store.test.tsx` and the parity step `new-message` find it twice or first. They name the "+" of Direct messages.
- The pane test's list of allowed controls gets the filter button and the box.
- `e2e/conversation-list.spec.ts` measures the first `.ch`, now hidden in every look: it names the old row.
- `e2e/classic-frame.spec.ts` reads the colour of the heading that Classic now hides: it reads the workspace name.
- The style test of the list forbids `display: none` (its R13 check is about the "+"): the check is narrowed to the "+" and the table gets the new rows.
- The style tables of `Menu.css` (exact rules; no `display: none`, `visibility` or `opacity: 0`) get the check-mark row.
- `filter` goes between `file` and `folder` in `paths.ts` and in the icon test, which pin the order.
- TOKI-147 and TOKI-150 edit the same icon counts and the same list files.

### Specs edited in this pull request
List spec (R3, R12 and Table A, R13, R14, and the three lines that say no pencil is drawn: D5), overlays spec (scope line, R18, R20, R21, Table C), icon set spec, component preview spec, and this ticket's spec (R9: the exception of D3; the prototype line numbers of R2). Not edited: the shell spec (the workspace name does not move), the QA specs and records, and the parity reason about the pencil (parity compares Calm and Focus, where it is still true).

### Out
Quick links, the rail's buttons and workspace tile, the Look cards, the command palette, a second workspace, parity reference images for Classic.
