# Rail, account menu and Settings dialog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use cl-dev:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From 720 px, in the three looks, a signed-in person sees the full rail (unbuilt sections disabled), the plus and light/dark buttons, the account menu beside the rail and a Settings dialog with Profile & status and Advanced.

**Architecture:** `ui-web` gains three small things that hold no text: a disabled navigation section, a slot for buttons at the foot of the rail, and a "beside" placement of `Menu`. The app builds the rail rows, fills the slot, registers the menu entries and draws the dialog from existing components. The prototype gets the same drawing and the Calm and Focus reference images are made again from it.

**Tech Stack:** React 19, TanStack Router, CSS, Vitest, Playwright, the parity container (Docker, `linux/arm64`).

**Spec:** `docs/specs/2026-11-27-rail-menu-settings-design.md` (R1 to R17). Read it with this plan.

## AC -> step -> test

| AC | Step | Test |
| :---- | :---- | :---- |
| R1 Rail rows and order | Task 4, Task 8 | `sections.test.ts` "railSections"; `app-layout.test.tsx` "the rail's rows"; `rail-menu-settings.spec.ts` "the order of the rail" in 3 looks |
| R2 Disabled sections | Tasks 2, 4, 8 | `AppShell.test.tsx` "a disabled section"; `rail-menu-settings.spec.ts` "a disabled section changes nothing" (click and Enter, each) |
| R3 Admin button | Tasks 4, 8 | `sections.test.ts`; `app-layout.test.tsx` Member and Admin; `rail-menu-settings.spec.ts` "Admin" |
| R4 Plus and sun | Tasks 2, 5, 8 | `RailActions.test.tsx`; `rail-menu-settings.spec.ts` "the plus", "the sun" |
| R5 Presence dot | Task 4 | `app-layout.test.tsx` "the card's avatar says Active" |
| R6 Account menu | Tasks 3, 6, 8 | `account-entries.test.tsx`, `account-menu.test.tsx`, `menuPlace.test.ts`; `rail-menu-settings.spec.ts` "the menu beside the rail" (800 and 420 px high); `account-menu.spec.ts` |
| R7 Settings dialog | Tasks 7, 8 | `settings-dialog.test.tsx`; `rail-menu-settings.spec.ts` "Settings" |
| R8 Profile & status | Tasks 7, 8 | `settings-dialog.test.tsx` "the values"; `rail-menu-settings.spec.ts` "no request" |
| R9 Advanced | Task 7 | `signed-in-devices.test.tsx` runs on the page and on the dialog's part |
| R10 Preferences | Tasks 4, 6, 8 | `account-menu.test.tsx`; `rail-menu-settings.spec.ts` "/prefs still opens" |
| R11 Narrow windows | Tasks 2, 4, 8 | existing narrow tests of `app-shell.spec.ts` unchanged in numbers; `rail-menu-settings.spec.ts` "719 px adds nothing" |
| R12 Default look | none | the existing test of the call (`main-imports.test.ts`) passes unchanged; `main.tsx` not in the diff |
| R13 Texts | Task 1 | `pnpm i18n:check`; `rail-menu-settings.spec.ts` "Vietnamese labels fit" |
| R14 Icons | Task 1 | `icons.test.tsx` (names, markup, the prototype's paths) |
| R15 Prototype | Task 9 | `e2e/parity/prototype.spec.ts` "the rail, the menu and the dialog" |
| R16 Parity | Task 9 | `pnpm test:e2e:parity` with no missing reference; new hash in `prototype.sha256` |
| R17 Earlier specs | Task 10 | the search of Task 10, last step |

## Design

Approved by Thanh Truong on 2026-11-30, with the three choices below as written.

The accepted spec holds the product design. These are the technical choices on top of it.

- **Rail rows.** `railSections()` in `apps/web/src/layout/sections.ts` returns the nine rows in order. Home and Admin come from `visibleSections()`; DMs, Activity, Files, Later, Tasks, Calendar and More are fixed rows with `disabled: true`. The Preferences row stays in `sections`, so `/prefs` keeps `data-section="preferences"` and the narrow panes do not change; the rail just does not draw it. Rejected: removing the row, which changes the pane logic.
- **Disabled section.** `NavSection.disabled`. `NavItem` draws a `button.ni` with `aria-disabled="true"` and no handler, so it takes focus, Enter does nothing, and there is no address to follow.
- **Foot of the rail.** `AppShell` prop `navFooter`, drawn as `div.nav-foot` after `.nav-items`, not displayed under 720 px. `shell.css` styles the buttons inside it; a button with `data-filled` has the filled circle.
- **Scheme button.** `RailActions` reads `data-scheme` of the root with `useSyncExternalStore` and a `MutationObserver`, so the name follows the device while no choice is made. A press calls `applyAppearance` with the present look, accent and density, so only the scheme changes.
- **Menu beside the rail.** `Menu` gains `beside?: boolean`: left edge 12 px right of the anchor, foot on the anchor's foot, kept 8 px inside the window (it scrolls when taller). Rejected: a CSS margin on the menu, as the preview does; it leaves the window when the window is short. This touches `packages/ui-web/src/components/Menu/`, which the spec's Layout does not list.
- **Registry.** The id `preferences` becomes `settings`; the order is `setStatus`, `focus`, `pause`, `settings`, `signOut`. Focus items use the icon `timer`, Pause items `bell-off`.
- **Dialog.** `SettingsDialog` is a `Modal` with a title and a close button. Its body is mounted only while open, so it always opens on Profile & status. Advanced renders `SignedInDevices` unchanged.

### Choices the Dev confirmed

1. **Home icon under 720 px.** R14 gives Home the icon `house`; R11 says the bottom bar is as before. Choice: `house` on the rail, the old `home` drawing in the bottom bar.
2. **Sun icon.** R4 and R14 call it the sun button. Choice: the sun drawing in both schemes; only the name changes ("Switch to light" / "Switch to dark"). The preview and today's Classic prototype show a moon in light.
3. **More icon.** Three dots (`more`), as the preview; today's Classic prototype draws three lines.

## Global Constraints

- No server change; nothing newly stored or sent. Every item without a feature is disabled.
- The default look stays Calm in the scheme of the device; `apps/web/src/main.tsx` is not changed.
- Under 720 px nothing is added.
- `ui-web` holds no text and reads no store.
- Every colour in a style sheet is a variable.
- Reference images are made from the prototype, never from the app.
- Node 22: prefix commands with `export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"` and call `corepack pnpm`.
- Ports 3000 and 5173 are held by running processes of other checkouts. Do not stop them. Browser tests run with a temporary, untracked config on ports 3147 and 5247.
- Do not edit `../toki-preview` or `../toki-main`. Do not read `.env`.
- Conventional Commits, lowercase subject, `(TOKI-147)`.

## What can break

| Risk | Where it shows | What to do |
| :---- | :---- | :---- |
| Two controls are now named "New message" (rail plus, Direct messages "+") | strict locators in unit and browser tests | Scope the locator to `.nav-foot` or `aside.convs`; keep both names, the spec sets the rail's |
| `applyAppearance` resets accent and density when they are not passed | the sun changes colours | `RailActions.test.tsx` keeps `data-accent` and `data-density` |
| `setLook` of the browser tests writes the scheme back | the sun test never changes the page | The sun test uses `page.emulateMedia` and no `setLook` |
| A Vietnamese label is wider than the 52 px row | clipped text | browser test: each `.ni .lb` is not wider than its row; shorten the Vietnamese text, never the English |
| Nine rows and two buttons in a short window | the avatar leaves the window | `.nav-items` scrolls (as today); browser test at 1100 x 420 |
| A change of the prototype's rail changes a narrow image | parity Task 9 | Only `*-mid-*` and `*-wide-*` references of Calm and Focus may change; otherwise stop |
| TOKI-149 merges first (icons, `Menu`, `app-screens.ts`, `conversation-list.css`, specs) | conflicts before or after the PR | Merge `github/main` (no rebase of pushed commits), add up the icon counts, run the checks again |
| Other sessions load the machine; `server-db` tests need a database | `pnpm test` fails for reasons outside the diff | Compare with the baseline run on `d6254a8`; report, do not hide |

Riskiest step: Task 9. The images are binary and only the file list and the parity report show a mistake.

---

### Task 1: Icons and texts (R14, R13)

**Files:**
- Test: `packages/ui-web/tests/icons/icons.test.tsx`
- Modify: `packages/ui-web/src/icons/paths.ts`, `packages/ui-web/src/icons/icons.tsx`, `e2e/prototype/index.html` (the `ICONS` table only), `packages/i18n/src/messages/{en,vi}/{nav,account,index}.ts`
- Create: `packages/i18n/src/messages/{en,vi}/settings.ts`

**Produces:** icon names `calendar`, `chats`, `gear`, `house`, `sun`, `tasks`, `timer`; message keys below.

- [ ] **Step 1:** In `icons.test.tsx` add the seven names to `KEPT` in alphabetical place, remove `calendar` and `tasks` from `LEFT_OUT`, change the counts (50 and 30), and add a test that reads `e2e/prototype/index.html`, evaluates its `ICONS` literal and expects `ICONS[name] === iconPaths[name]` for the seven names.
- [ ] **Step 2:** Run `corepack pnpm vitest run packages/ui-web/tests/icons`. Expected: FAIL, `iconNames` lacks the names.
- [ ] **Step 3:** Add the paths. `calendar`, `sun` and `tasks` are copied from the prototype. `chats`, `gear`, `house` and `timer` are the preview's drawings, added to both `paths.ts` and the prototype's `ICONS`. Add the seven `createIcon` exports.
- [ ] **Step 4:** Add the texts (en / vi):

| Key | en | vi |
| :-- | :-- | :-- |
| `nav.dms` | DMs | Tin riêng |
| `nav.tasks` | Tasks | Công việc |
| `nav.calendar` | Calendar | Lịch |
| `nav.newMessage` | New message | Tin nhắn mới |
| `nav.toLight` / `nav.toDark` | Switch to light / Switch to dark | Chuyển sang sáng / Chuyển sang tối |
| `account.presenceActive` | Active | Đang hoạt động |
| `account.entry.settings` | Settings | Cài đặt |
| `account.focus.{heading,m25,m50,h1,h2,until}` | Focus time, 25 minutes, 50 minutes, 1 hour, 2 hours, Until… | Thời gian tập trung, 25 phút, 50 phút, 1 giờ, 2 giờ, Đến… |
| `account.pause.{heading,m30,h1,h2,tomorrow,custom}` | Pause notifications, 30 minutes, 1 hour, 2 hours, Until tomorrow, Custom… | Tạm dừng thông báo, 30 phút, 1 giờ, 2 giờ, Đến ngày mai, Tùy chỉnh… |
| `settings.title`, `settings.partsLabel` | Settings, Settings sections | Cài đặt, Các mục cài đặt |
| `settings.part.*` (13) | the names of R7 | Hồ sơ và trạng thái, Thông báo, Lịch rảnh, VIP, Thanh bên, Giao diện, Tin nhắn và phương tiện, Ngôn ngữ và khu vực, Trợ năng, Đánh dấu đã đọc, Tìm kiếm, Âm thanh và video, Nâng cao |
| `settings.profile.{title,upload,displayName,fullName,jobTitle,pronouns,phone,timeZone,save}` | Profile, Upload photo, Display name, Full name, Title, Pronouns, Phone, Time zone, Save | Hồ sơ, Tải ảnh lên, Tên hiển thị, Họ và tên, Chức danh, Đại từ nhân xưng, Điện thoại, Múi giờ, Lưu |

- [ ] **Step 5:** `corepack pnpm vitest run packages/ui-web/tests/icons packages/i18n` and `corepack pnpm i18n:check`: PASS. Commit `feat(ui-web): add the rail and settings icons and texts (TOKI-147)`.

### Task 2: Shell package (R2, R4, R11)

**Files:**
- Test: `packages/ui-web/tests/layout/AppShell.test.tsx`, `packages/ui-web/tests/layout/shell.css.test.ts`
- Modify: `packages/ui-web/src/layout/{NavSection.tsx,AppShell.tsx,shell.css}`

**Produces:** `NavSection.disabled?: boolean`; `AppShellProps.navFooter?: ReactNode` drawing `div.nav-foot`.

- [ ] **Step 1: Tests**

```tsx
test("a disabled section is a button that calls nothing (TOKI-147 R2)", async () => {
  const onNavigate = vi.fn();
  mount({ sections: [{ id: "files", icon: "folder", label: "Files", href: "", disabled: true }], onNavigate });
  const item = document.querySelector<HTMLElement>('.nav-items [data-id="files"]')!;
  expect(item.tagName).toBe("BUTTON");
  expect(item).toHaveAttribute("aria-disabled", "true");
  expect(item).not.toHaveAttribute("href");
  await userEvent.click(item);
  item.focus();
  await userEvent.keyboard("{Enter}");
  expect(onNavigate).not.toHaveBeenCalled();
});

test("navFooter is drawn after the rows, and nothing without it (TOKI-147 R4)", () => {
  const { unmount } = mount({ navFooter: <button type="button">x</button> });
  expect(document.querySelector(".nav-items + .nav-foot button")).not.toBeNull();
  unmount();
  mount({});
  expect(document.querySelector(".nav-foot")).toBeNull();
});
```

and the CSS rows in `shell.css.test.ts` for the rules of Step 3.

- [ ] **Step 2:** Run both files: FAIL.
- [ ] **Step 3: Code.** In `NavItem`, before the link:

```tsx
if (section.disabled) {
  return (
    <button type="button" className="ni" data-id={section.id} aria-disabled="true">
      <Icon name={section.icon} />
      <span className="lb">{section.label}</span>
    </button>
  );
}
```

In `Shell`, after `div.nav-items`: `{navFooter ? <div className="nav-foot">{navFooter}</div> : null}`.

CSS: `.ni[aria-disabled="true"]` (opacity .55, cursor default) and its `:hover` (transparent, `var(--ink-2)`); `.nav-foot{display:none}`; in the frame block `display:flex; flex:none; flex-direction:column; align-items:center; gap:8px; padding:6px 0 4px`, its `button` (36 x 36, radius 50%, grid, centred, `var(--muted)`), `button:hover` (`var(--hover)`), `button[data-filled]` (`var(--hover)`, `var(--ink)`), `button[aria-disabled="true"]` (opacity .45, cursor default). The Classic dark remap on `.nav` colours them; add a Classic rule for a disabled row's hover only if the test of Task 8 shows a light hover.

- [ ] **Step 4:** PASS. Commit `feat(ui-web): draw disabled sections and a rail footer (TOKI-147)`.

### Task 3: Menu beside the anchor (R6)

**Files:**
- Test: `packages/ui-web/tests/components/Menu/menuPlace.test.ts`, `Menu.test.tsx`
- Modify: `packages/ui-web/src/components/Menu/{menuPlace.ts,Menu.tsx}`

**Produces:** `computeMenuPosition({..., beside?: boolean})`; `<Menu beside>`.

- [ ] **Step 1: Tests**

```ts
const rail = { left: 10, top: 740, right: 58, bottom: 788 };
test("beside: right of the anchor, foot on its foot", () => {
  expect(computeMenuPosition({ anchor: rail, menu: { width: 220, height: 400 }, viewport: { width: 1100, height: 800 }, align: "start", beside: true }))
    .toEqual({ left: 70, top: 388 });
});
test("beside: a menu taller than the window starts 8 px from the top", () => {
  expect(computeMenuPosition({ anchor: { ...rail, top: 360, bottom: 408 }, menu: { width: 220, height: 404 }, viewport: { width: 1100, height: 420 }, align: "start", beside: true }))
    .toEqual({ left: 70, top: 8 });
});
test("beside: a foot below the window is pulled 8 px inside", () => {
  expect(computeMenuPosition({ anchor: { ...rail, top: 760, bottom: 808 }, menu: { width: 220, height: 400 }, viewport: { width: 1100, height: 800 }, align: "start", beside: true }).top)
    .toBe(392);
});
```

- [ ] **Step 2:** FAIL (`left` is 10).
- [ ] **Step 3:**

```ts
if (beside) {
  const left = Math.max(8, Math.min(anchor.right + 12, viewport.width - menu.width - 8));
  const top = Math.max(8, Math.min(anchor.bottom - menu.height, viewport.height - menu.height - 8));
  return { left, top };
}
```

`Menu` takes `beside`, holds it in `latest` and passes it to `computeMenuPosition`.

- [ ] **Step 4:** PASS. Commit `feat(ui-web): place a menu beside its anchor (TOKI-147)`.

### Task 4: Rail rows, Admin, presence (R1, R2, R3, R5, R10)

**Files:**
- Test: `apps/web/tests/layout/sections.test.ts`, `apps/web/tests/routes/app-layout.test.tsx`
- Modify: `apps/web/src/layout/sections.ts`, `apps/web/src/routes/app-layout.tsx`

**Produces:**

```ts
export type RailRow = {
  id: string; icon: IconName; labelKey: MessageKey; to: string;
  disabled?: boolean; tab?: boolean; more?: boolean;
};
export function railSections(visible: ReadonlyArray<SectionRow>, narrow: boolean): RailRow[];
```

- [ ] **Step 1: Test**

```ts
describe("railSections (TOKI-147 R1 to R3)", () => {
  const ids = (role: Role, narrow = false) => railSections(visibleSections(role), narrow).map((r) => r.id);
  test("a Member", () => {
    expect(ids("member")).toEqual(["home", "dms", "activity", "files", "later", "tasks", "calendar", "more"]);
  });
  test("an Admin", () => {
    expect(ids("admin")).toEqual(["home", "dms", "activity", "files", "later", "tasks", "calendar", "admin", "more"]);
  });
  test("only Home and Admin work", () => {
    const rows = railSections(visibleSections("admin"), false);
    expect(rows.filter((r) => !r.disabled).map((r) => r.id)).toEqual(["home", "admin"]);
  });
  test("Home is a house on the rail and keeps its drawing in the bottom bar", () => {
    expect(railSections(visibleSections("member"), false)[0]!.icon).toBe("house");
    expect(railSections(visibleSections("member"), true)[0]!.icon).toBe("home");
  });
});
```

- [ ] **Step 2:** FAIL, `railSections` is not exported.
- [ ] **Step 3:**

```ts
const later = (id: string, icon: IconName, labelKey: MessageKey): RailRow =>
  ({ id, icon, labelKey, to: "", disabled: true });

export function railSections(visible: ReadonlyArray<SectionRow>, narrow: boolean): RailRow[] {
  const built = (id: string): RailRow[] => visible.filter((row) => row.id === id);
  return [
    // R11: the bottom bar keeps the drawing it had; the rail draws a house (R14).
    ...built("home").map((row) => ({ ...row, icon: narrow ? row.icon : ("house" as const) })),
    later("dms", "chats", "nav.dms"),
    later("activity", "bell", "nav.activity"),
    later("files", "folder", "nav.files"),
    later("later", "bookmark", "nav.later"),
    later("tasks", "tasks", "nav.tasks"),
    later("calendar", "calendar", "nav.calendar"),
    ...built("admin"),
    later("more", "more", "nav.more"),
  ];
}
```

`app-layout.tsx`: `navSections` maps `railSections(visible, narrow)` to `{ id, icon, label: t(labelKey), href: to, disabled, tab, more }`; the account card gains `presence: "active"`, `presenceLabel: t("account.presenceActive")`. Rewrite the row assertions of `app-layout.test.tsx` for the new rail (links: Home, and Admin for an Admin; disabled buttons for the rest; no `[data-id="preferences"]`).

- [ ] **Step 4:** PASS (`apps/web/tests`). Commit `feat(web): draw the full rail with unbuilt sections disabled (TOKI-147)`.

### Task 5: The plus and the sun (R4)

**Files:**
- Create: `apps/web/src/layout/RailActions.tsx`, `apps/web/tests/layout/RailActions.test.tsx`
- Modify: `apps/web/src/routes/app-layout.tsx` (`navFooter={<RailActions />}`)

- [ ] **Step 1: Tests:** without a registered opener the plus is `aria-disabled` and a press calls nothing; with one, the press calls it with `returnFocusRef.current === plus`; with `data-scheme="light"` the second button is named "Switch to dark", a press sets `data-scheme="dark"` and keeps `data-look`, `data-accent="clay"`, `data-density="compact"`, and the name becomes "Switch to light"; a change of the attribute from outside renames the button.
- [ ] **Step 2:** FAIL, the module does not exist.
- [ ] **Step 3:**

```tsx
const root = () => document.documentElement;
function subscribeScheme(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(root(), { attributes: true, attributeFilter: ["data-scheme"] });
  return () => observer.disconnect();
}
const readScheme = () => root().getAttribute("data-scheme");

export function RailActions() {
  const { t } = useTranslation();
  const { startDirect } = useListActions();
  const plusRef = useRef<HTMLButtonElement>(null);
  const next = useSyncExternalStore(subscribeScheme, readScheme) === "dark" ? "light" : "dark";
  const toggle = () =>
    applyAppearance({
      look: root().getAttribute("data-look") as Look,
      scheme: next,
      accent: (root().getAttribute("data-accent") ?? undefined) as Accent | undefined,
      density: (root().getAttribute("data-density") ?? undefined) as Density | undefined,
    });
  return (
    <>
      <button ref={plusRef} type="button" data-filled="" aria-label={t("nav.newMessage")}
        aria-disabled={startDirect ? undefined : true}
        onClick={() => startDirect?.({ returnFocusRef: plusRef })}>
        <Icon name="plus" />
      </button>
      <button type="button" aria-label={t(next === "light" ? "nav.toLight" : "nav.toDark")} onClick={toggle}>
        <Icon name="sun" />
      </button>
    </>
  );
}
```

(`Look`, `Accent`, `Density` are exported from `@toki/ui-web`; export them if one is missing.)

- [ ] **Step 4:** PASS; fix `app-layout-store.test.tsx` to scope "New message" to `aside.convs`. Commit `feat(web): add the new message and light or dark rail buttons (TOKI-147)`.

### Task 6: Account menu (R6, R10)

**Files:**
- Test: `apps/web/tests/account/{account-entries.test.tsx,account-menu.test.tsx}`
- Modify: `apps/web/src/account/{account-entries.tsx,AccountHost.tsx,AccountMenu.tsx}`

- [ ] **Step 1: Tests:** `accountEntryIds` equals `["setStatus","focus","pause","settings","signOut"]`; the menu's items in order are the five Focus items, the five Pause items, "Settings", "Sign out"; the group headings are "Focus time" then "Pause notifications"; all ten have `aria-disabled="true"` and a press keeps the menu open and calls nothing; focus opens on "Settings"; no "Preferences"; Sign out works as before.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** In `AccountHost`, register `focus` and `pause` as groups of disabled items (`onSelect: () => {}`), and `settings` (`icon: "gear"`, opens the dialog: `setSettingsOpen(true)`) in place of `preferences`. `AccountMenu` passes `beside` to `Menu`.
- [ ] **Step 4:** PASS with Task 7. 

### Task 7: Settings dialog (R7, R8, R9)

**Files:**
- Create: `apps/web/src/account/{SettingsDialog.tsx,settings.css}`, `apps/web/tests/account/settings-dialog.test.tsx`
- Test: `apps/web/tests/account/signed-in-devices.test.tsx`

**Produces:** `SettingsDialog({ open, onClose, returnFocusRef })`.

- [ ] **Step 1: Tests:** dialog named "Settings" with a button "Close"; the 13 parts in order; only "Profile & status" and "Advanced" without `aria-disabled`; `aria-current="true"` on the open part; a press on a disabled part changes nothing; Escape and Close call `onClose`; closed and opened again it shows Profile & status; Display name holds "Sam Lê", Time zone holds `Intl.DateTimeFormat().resolvedOptions().timeZone`, the four other fields are empty; all six fields and both buttons are disabled; no `fetch` and no `sessions.list` on Profile & status. In `signed-in-devices.test.tsx`, run the whole file twice with `describe.each` over two mounts: `<SignedInDevices />` as on the page, and the open dialog after a press on "Advanced".
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** The component:

```tsx
const parts = ["profile", "notifications", "availability", "vips", "sidebar", "appearance", "media",
  "language", "accessibility", "markRead", "search", "audioVideo", "advanced"] as const;
type Part = (typeof parts)[number];
const built: readonly Part[] = ["profile", "advanced"];

export function SettingsDialog({ open, onClose, returnFocusRef }: Props) {
  const { t } = useTranslation();
  return (
    <Modal open={open} onRequestClose={onClose} returnFocusRef={returnFocusRef}
      title={t("settings.title")} closeLabel={t("common.close")} className="settings">
      <SettingsBody />
    </Modal>
  );
}
```

`SettingsBody` holds `useState<Part>("profile")`, draws `nav.set-nav` (named `settings.partsLabel`) with one button per part, and `div.set-pane` with `<SignedInDevices />` or `<Profile />`. `Profile` reads `useSession()`, draws the avatar (`personHue`), name, email, then `fieldset` with `legend` "Profile": avatar and a disabled `Button` "Upload photo", five disabled `Field`s, a disabled `Select` with one option (the device zone), and a disabled `Button` "Save". `settings.css`: panel `width:min(860px,100%)`, `height:min(700px,100%)`, two columns `200px minmax(0,1fr)`, each column scrolls; current part `var(--accent-soft)`; disabled part opacity .45.

- [ ] **Step 4:** PASS. Commit `feat(web): add the settings dialog and the new account menu (TOKI-147)`.

### Task 8: Browser tests (R1 to R12)

**Files:**
- Create: `e2e/rail-menu-settings.spec.ts`, temporary `playwright.toki147.tmp.config.ts` (untracked)
- Modify: `e2e/account-menu.spec.ts`, and any spec that fails only because this ticket replaces what it checks (`classic-frame.spec.ts` hover row; `parity/screens/app-screens.ts` if a step is ambiguous)

- [ ] **Step 1:** Write the spec with the stubbed session of `account-menu.spec.ts` plus `stubBootstrap`; cases as named in the AC table.
- [ ] **Step 2:** To see the tests fail for the right reason, run them against the baseline once (`git worktree` of `d6254a8` in the scratchpad, with the new spec file copied in). Expected: FAIL on the missing rows, buttons and dialog.
- [ ] **Step 3:** Run on the branch: `corepack pnpm exec playwright test -c playwright.toki147.tmp.config.ts`. Change `account-menu.spec.ts`: items are the twelve of R6, `/prefs` is reached by address, the rail-button test becomes the `/prefs` test.
- [ ] **Step 4:** Whole browser suite PASS. Commit `test(e2e): cover the rail, the account menu and settings (TOKI-147)`.

### Task 9: Prototype and parity (R15, R16)

**Files:** `e2e/prototype/index.html`, `e2e/parity/prototype.spec.ts`, `e2e/parity/prototype.sha256`, `e2e/parity/reference/*`, `e2e/parity/known-differences.ts`

- [ ] **Step 1:** In `prototype.spec.ts` replace the `prefs` row assertion of "calm draws the rail" and add, per look (`calm`, `focus`, `classic`): the rail's labels in order, seven `aria-disabled` rows, the two foot buttons, the menu's items with ten disabled, the dialog's 13 parts with 11 disabled, Profile & status and Advanced.
- [ ] **Step 2:** `corepack pnpm test:e2e:parity prototype.spec.ts`: FAIL.
- [ ] **Step 3:** In the prototype, draw the new rail for every look off the phone (the present `classicNavHtml`, renamed `railHtml`; the prototype's sample person is Owner and counts as an Admin, a guest has no Admin), move the `.clfoot` rules into the wide block for all looks, replace the `user` menu (disabled items carry `aria-disabled="true"` and no `data-action`), add the `settings` modal. The phone layout, tabs and More sheet stay.
- [ ] **Step 4:** PASS. Record `shasum -a 256 e2e/prototype/index.html`; `corepack pnpm ui:reference --all --update`; check `git status`: only Calm and Focus `mid` and `wide` images may change. Run `corepack pnpm test:e2e:parity`: no missing reference; update the reasons of `known-differences.ts` that speak of the sidebar.
- [ ] **Step 5:** Commit `test(parity): draw the new rail, menu and settings in the prototype (TOKI-147)`.

### Task 10: Earlier specs (R17)

**Files:** in `docs/specs/`: app shell, calm two column frame, account menu, icon set, look and scheme (model and in the app), preferences screen, pause and focus time; also overlays (the `beside` placement) and any other file the search finds.

- [ ] **Step 1:** Edit each line in place, as earlier tickets did ("was: ...; TOKI-147"). Records of past QA runs and intents are history and stay.
- [ ] **Step 2:** Search `docs/specs/` for `Preferences (button|entry|item|row)`, `account menu`, `shows only the sections`, `pause. focus`, `43 `, `25 minutes`, `until tomorrow` and read each hit.
- [ ] **Step 3:** Commit `docs(spec): record the full rail, the menu and settings (TOKI-147)`.

### Final checks

`corepack pnpm lint`, `format:check`, `typecheck`, `i18n:check`, `test` (with a throwaway Postgres container for the database tests), `build`, `size`, the browser suite, `test:e2e:parity`. Then `dev-state diff-file`, the verifier, drift, and the pull request.

## Reopen 1 (2026-11-30)

QA failed TM-39 (R17): R12 of the Preferences screen spec still lists the old Pause choices with no note (Repro report on #454; QA record in #518). Tier S: notes in two specs, no code.

Decided by Thanh Truong on 2026-11-30:

- The note also goes on R23 of the Pause and Focus time spec, which lists the menu texts of the old choices only. The notification decision engine spec (it calls "Until tomorrow 08:00" the longest Pause) is not changed.
- The cut rail label in Vietnamese on a low window (D1) is not fixed here: TOKI-154 changes the same rail. This replaces the first form of the OBS-1 decision.
- After the second verifier round failed on three further lines (Preferences screen spec R17 and R21, and the testing part of the Pause spec): one general note in each of the two specs covers them, in place of a note on every line.

| AC | Step | Test |
| :---- | :---- | :---- |
| R17, Preferences screen spec | Append a `Changed by TOKI-147` note to R12 | the line of R12 holds `TOKI-147` (it does not before the change) |
| R17, Pause and Focus time spec | Append a `Changed by TOKI-147` note to R23 | the line of R23 holds `TOKI-147` (it does not before the change) |
| R17, both specs as a whole | Add one `Changed by TOKI-147` note before `## Scope` that covers every mention of an old choice in the file | each of the two files holds the note before `## Scope` (neither does before the change) |
| Both specs keep their readiness | no other line changes | `spec-ready.sh` gives the same output and exit code before and after; each spec diff is one changed line and one added note |

What can break: `spec-ready.sh` reads the wording of a spec, so the notes use no open marker.

Files changed: `docs/specs/2026-11-26-preferences-screen-design.md` and `docs/specs/2026-11-25-pause-focus-time-design.md` (one changed line and one added note each), this plan, and the state file `docs/plans/TOKI-147.state.json` that `dev-state` writes for this reopen.
