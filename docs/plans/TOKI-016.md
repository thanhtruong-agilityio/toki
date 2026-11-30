# TOKI-016 Component preview page: plan of the reopened ticket (2026-11-30)

> **For agentic workers:** use `cl-dev:executing-plans` and `cl-dev:test-driven-development`.

**Goal:** the preview page and the shell fixture draw with the self-hosted fonts, the checks that waited for the fonts run, and the screenshot test of R24 exists.

**Spec:** `docs/specs/2026-11-16-component-preview-design.md` (R3, R5, R10, R17, R20, R21, R22, R24) and R32 of `docs/specs/2026-11-16-app-shell-design.md`.
Ticket: TOKI-016 (issue 37). Branch: `fix/toki-016-preview-page-fonts`. Tier: M. Why reopened: QA rows T8, T19, T27, T43, T48, T53, T57, T61 of `docs/qa/TOKI-016.md`, and T32D of `docs/qa/TOKI-015.md`.

| AC | Step | Test (written first, seen to fail) |
| :-- | :-- | :-- |
| R3 fonts link | 1 | `apps/web/tests/preview/preview.test.ts`: "preview.html links the fonts sheet" (replaces the `test.todo`) |
| R5, R10 fonts section | 2 | `e2e/component-preview.spec.ts`: section order with `fonts`; "seven rows and seven loaded faces" |
| R17 reference line | 2 | `e2e/component-preview.spec.ts`: "the fonts section shows its line" |
| R20 seven `.woff2` | 2 | `e2e/component-preview.spec.ts`: "seven .woff2 responses" |
| TOKI-015 R32 fixture | 3 | `apps/web/tests/shell-fixture/main.test.ts`: "links the fonts sheet only"; `e2e/app-shell.spec.ts`: "measured with the self-hosted fonts" |
| R24 screenshots | 4, 6 | `e2e/component-preview-screenshots.spec.ts`: fails with no images; passes with them; fails after a token change |
| R21 by-eye record | 5, 6 | four tables (28 rows) in the pull request, filled and signed by the reviewer |
| R22 commands | 5 | `lint`, `format:check`, `typecheck`, `test`, `test:e2e`, web `build` exit 0 |

## Design

The spec is the design; nothing new is decided. `preview.html` and `shell-fixture.html` link `/assets/fonts/fonts.css`. A new `FontsSection` between tokens and icons draws one row for each face with the sample line of the fonts spec. The screenshot test lives in its own file and stays `fixme` until the by-eye check passes, so no image is committed before it (R24).

## Global constraints

- No file under `packages/` changes (R19).
- No `.ts` or `.tsx` under `apps/web/src` besides `main.tsx` imports `fonts.css`; `preview.test.ts` also refuses the text `fonts.css` in other non-test sources, comments included.
- `preview.css` selectors start with `.pv-`, or are `body` or `:root` (R18). English literals on the page.
- `maxDiffPixelRatio` 0.01 at most (R24).
- The QA records are not edited.
- Node 22 (`export PATH="$HOME/.nvm/versions/node/v22.23.5/bin:$PATH"`), `corepack pnpm`.
- Ports 3000 and 5173 may be in use by other sessions: browser tests run through an untracked `.tmp-e2e.config.ts` that imports `playwright.config.ts` and changes the two ports (3113, 5283) and `APP_ORIGIN`. It is never committed and no process of another session is stopped.

## Measured before the plan (2026-11-30, then reverted)

- Baseline of the two browser files: 271 passed, 4 skipped (the `fixme`).
- With the fonts link added to both pages: 271 passed, 4 skipped. No height of Table J of the shell moved.
- Full-page screenshots of the six views are about 0.5 MB each (page height 5,021 to 10,803 px).

## Steps

### 1. Preview page links the fonts (R3)

Files: `apps/web/tests/preview/preview.test.ts`, `apps/web/preview.html`.

- [ ] Replace the `test.todo` and the `PENDING_TOKI_010` constant:

```ts
  test("preview.html links the fonts sheet with rel=\"stylesheet\"", () => {
    const html = read(join(webDir, "preview.html"));
    const links = html.match(/<link\s[^>]*href="\/assets\/fonts\/fonts\.css"[^>]*>/g);
    expect(links).toHaveLength(1);
    expect(links![0]).toContain('rel="stylesheet"');
    expect(read(join(webDir, "assets/fonts/fonts.css"))).toContain("@font-face");
  });
```

- [ ] `corepack pnpm exec vitest run apps/web/tests/preview` fails: `toHaveLength(1)` on `null`.
- [ ] Add to the `head` of `preview.html`, after the `title`: `<link rel="stylesheet" href="/assets/fonts/fonts.css" />`.
- [ ] The test passes; `corepack pnpm --filter ./apps/web run check:fonts` after a build exits 0.
- [ ] Commit `fix(web): link the self-hosted fonts on the preview page (TOKI-016)`.

### 2. Fonts section (R5, R10, R17, R20)

Files: `e2e/component-preview.spec.ts`, create `apps/web/src/preview/FontsSection.tsx`, modify `PreviewPage.tsx`, `preview.css`.

- [ ] In the browser test remove `PENDING_TOKI_010`, its three `fixme` in this part, and the R24 placeholder (step 4 owns R24). Add near the top:

```ts
// The seven faces and the sample line of the self-hosted fonts spec (Table A, Testing R13).
const FACES = [
  "Be Vietnam Pro 400",
  "Be Vietnam Pro 500",
  "Be Vietnam Pro 600",
  "Be Vietnam Pro 700",
  "Bricolage Grotesque 600",
  "Bricolage Grotesque 700",
  "JetBrains Mono 500",
];
const SAMPLE_LINE =
  "Tiếng Việt: à ả ã á ạ ă ằ ẳ ẵ ắ ặ â ầ ẩ ẫ ấ ậ đ è ẻ ẽ é ẹ ê ề ể ễ ế ệ ì ỉ ĩ í ị ò ỏ õ ó ọ ô ồ ổ ỗ ố ộ ơ ờ ở ỡ ớ ợ ù ủ ũ ú ụ ư ừ ử ữ ứ ự ỳ ỷ ỹ ý ỵ ĐƯỜNG NGUYỄN HUỆ";
```

- [ ] In "R5: the sections come in order" expect `order.slice(0, 3)` to equal `["tokens", "fonts", "icons"]` and components from index 3; drop "(fonts are not drawn yet)" from the title. Add:

```ts
  test("R5, R10: the fonts section has seven rows and seven loaded faces", async ({
    page,
  }) => {
    await page.goto("/preview.html");
    const rows = page.locator('section[data-section="fonts"] [data-font]');
    await expect(rows).toHaveCount(7);
    expect(
      await rows.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-font")),
      ),
    ).toEqual(FACES);
    for (const row of await rows.all()) {
      await expect(row.locator(".pv-font-sample")).toHaveText(SAMPLE_LINE);
    }
    const faces = await page.evaluate(async () => {
      await document.fonts.ready;
      const all = [...document.fonts];
      await Promise.all(all.map((face) => face.load()));
      return all.map((face) => ({
        name: `${face.family.replaceAll('"', "")} ${face.weight}`,
        status: face.status,
      }));
    });
    expect(faces.map((face) => face.name).sort()).toEqual([...FACES].sort());
    expect(faces.map((face) => face.status)).toEqual(Array(7).fill("loaded"));
  });
```

- [ ] In "prototype references (R17)":

```ts
  test("the fonts section shows its line", async ({ page }) => {
    await page.goto("/preview.html");
    await expect(
      page.locator('section[data-section="fonts"] [data-prototype-ref]'),
    ).toHaveAttribute("data-prototype-ref", TABLE_D.fonts!);
  });
```

- [ ] In "console and requests (R20)":

```ts
  test("seven .woff2 responses come from the page's own address", async ({
    page,
    baseURL,
  }) => {
    const fonts: string[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith(".woff2")) {
        fonts.push(response.url());
      }
    });
    await page.goto("/preview.html");
    await page.evaluate(async () => {
      await Promise.all([...document.fonts].map((face) => face.load()));
    });
    await page.waitForLoadState("networkidle");
    expect(fonts).toHaveLength(7);
    expect(new Set(fonts).size).toBe(7);
    for (const url of fonts) expect(url.startsWith(`${baseURL}/`), url).toBe(true);
  });
```

- [ ] Run the browser test: the four checks fail because there is no fonts section (the R20 one may already pass once step 1 is in, because the page now declares the faces; if it does, remove the link by hand, see it fail, and put it back).
- [ ] Create `FontsSection.tsx`:

```tsx
import { ReferenceLine } from "./ReferenceLine";

// The sample line and the seven faces of the self-hosted fonts spec (R10).
const SAMPLE_LINE =
  "Tiếng Việt: à ả ã á ạ ă ằ ẳ ẵ ắ ặ â ầ ẩ ẫ ấ ậ đ è ẻ ẽ é ẹ ê ề ể ễ ế ệ ì ỉ ĩ í ị ò ỏ õ ó ọ ô ồ ổ ỗ ố ộ ơ ờ ở ỡ ớ ợ ù ủ ũ ú ụ ư ừ ử ữ ứ ự ỳ ỷ ỹ ý ỵ ĐƯỜNG NGUYỄN HUỆ";

const FACES = [
  ["Be Vietnam Pro", 400],
  ["Be Vietnam Pro", 500],
  ["Be Vietnam Pro", 600],
  ["Be Vietnam Pro", 700],
  ["Bricolage Grotesque", 600],
  ["Bricolage Grotesque", 700],
  ["JetBrains Mono", 500],
] as const;

export function FontsSection() {
  return (
    <section
      className="pv-section"
      data-section="fonts"
      data-count={FACES.length}
    >
      <h2 className="pv-heading">Fonts</h2>
      <ReferenceLine section="fonts" />
      <div className="pv-fonts">
        {FACES.map(([family, weight]) => (
          <div
            className="pv-font"
            key={`${family} ${weight}`}
            data-font={`${family} ${weight}`}
          >
            <span className="pv-font-name">
              {family} {weight}
            </span>
            <span
              className="pv-font-sample"
              style={{ fontFamily: `"${family}"`, fontWeight: weight }}
            >
              {SAMPLE_LINE}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
```

- [ ] In `PreviewPage.tsx` import it and render `<FontsSection />` between `<TokensSection />` and `<IconsSection />`.
- [ ] Add to `preview.css`:

```css
.pv-fonts {
  display: grid;
  gap: 8px;
}

.pv-font {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 16px;
  min-width: 0;
}

.pv-font-name {
  color: var(--muted);
  font-size: 11px;
}

.pv-font-sample {
  min-width: 0;
  overflow-wrap: anywhere;
}
```

- [ ] Browser test and `vitest run apps/web` pass (R16 covers no horizontal scroll at the six sizes).
- [ ] Commit `fix(web): draw the fonts section of the preview page (TOKI-016)`.

### 3. Shell fixture links the fonts (TOKI-015 R32)

Files: `apps/web/tests/shell-fixture/main.test.ts`, `apps/web/shell-fixture.html`, `e2e/app-shell.spec.ts`.

- [ ] Replace "the page loads the entry and links no style sheet" and the header comment about the missing link:

```ts
  test("the page loads the entry and links the fonts sheet only", () => {
    const html = readFileSync(resolve(dir, "../../shell-fixture.html"), "utf8");
    expect(html).toContain('src="/scripts/shell-fixture/main.tsx"');
    const sheets = html.match(/<link[^>]+rel="stylesheet"[^>]*>/g) ?? [];
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toContain('href="/assets/fonts/fonts.css"');
  });
```

- [ ] Add to `e2e/app-shell.spec.ts`:

```ts
test("R32: the fixture is measured with the self-hosted fonts", async ({
  page,
}) => {
  await open(page, "calm", 1100, 800);
  const loaded = await page.evaluate(
    () =>
      [...document.fonts].filter(
        (face) =>
          face.status === "loaded" && face.family.includes("Be Vietnam Pro"),
      ).length,
  );
  expect(loaded).toBeGreaterThan(0);
});
```

- [ ] Both tests fail (no stylesheet link; 0 loaded faces).
- [ ] Add the link to `shell-fixture.html` and delete the sentence of its comment that says there is none.
- [ ] In `open()` wait for the fonts before `settle`: `await page.evaluate(async () => { await document.fonts.ready; });`. Delete the two "fallback fonts" comments.
- [ ] Both files pass. A Table J number off by more than 1 px: stop and ask.
- [ ] Commit `fix(web): measure the shell fixture with the self-hosted fonts (TOKI-016)`.

### 4. Screenshot test (R24), waiting for the by-eye check

File: create `e2e/component-preview-screenshots.spec.ts`.

```ts
import { expect, test } from "@playwright/test";

// The screenshot test of the preview page (TOKI-016 R24): the page did not
// change since the last by-eye check of R21 (a). It does not say that the page
// matches the prototype. The images are made on Linux x64, the platform of the
// end-to-end job of CI; an image is added or replaced only after the by-eye
// check of its view has passed.
const PENDING_R21 = "waits for the by-eye check of R21 (a)";

const LOOKS = [
  { look: "calm", scheme: "light" },
  { look: "focus", scheme: "dark" },
] as const;
const SIZES = [
  { width: 360, height: 560 },
  { width: 720, height: 800 },
  { width: 1100, height: 800 },
] as const;

test.describe("screenshots of the six views (R24)", () => {
  test.skip(
    process.platform !== "linux" || process.arch !== "x64",
    "the reference images are made on Linux x64",
  );
  test.fixme(true, PENDING_R21);

  for (const { look, scheme } of LOOKS) {
    for (const { width, height } of SIZES) {
      test(`${look} at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/preview.html?look=${look}&scheme=${scheme}`);
        await page.evaluate(async () => {
          await Promise.all([...document.fonts].map((face) => face.load()));
          await document.fonts.ready;
        });
        await expect(page).toHaveScreenshot(`${look}-${width}.png`, {
          fullPage: true,
          animations: "disabled",
          maxDiffPixelRatio: 0.01,
          timeout: 20_000,
        });
      });
    }
  }
});
```

- [ ] See it fail with no images: run once with the `skip` and `fixme` lines commented out; six failures that say the snapshot does not exist. Delete the images that run wrote, restore the two lines.
- [ ] Commit `test(web): add the screenshot test of the preview page (TOKI-016)`.

### 5. Verify and open a draft pull request

- [ ] `corepack pnpm lint`, `format:check`, `typecheck`: exit 0.
- [ ] `corepack pnpm test` with `TEST_DATABASE_URL` pointing to a throwaway `postgres:17.12` container on 127.0.0.1:54399, given on the command line only; stop the container.
- [ ] Both browser files and then the whole `playwright test` through `.tmp-e2e.config.ts`; delete that file.
- [ ] `corepack pnpm --filter ./apps/web build`: exit 0 (`check:no-dev-pages`, `check:fonts`).
- [ ] Verifier, `/code-review`, then show the title and body of the pull request and wait for the yes.
- [ ] Pull request as a draft. Its body holds the four empty tables of R21: (a) 6 rows, (b) 10 rows, (c) 6 and 4 rows, (d) 2 rows; the Table B2 selectors that matched nothing; and the line "not compared: hover, active and focus-visible unless a row says so".

### 6. After the by-eye check (later, on the same branch)

- [ ] The reviewer, a GitHub account other than the author of the pull request, fills and signs the four tables and submits a review.
- [ ] For each view of (a) that passed, make its image on Linux x64 (`mcr.microsoft.com/playwright:v1.65.1-noble`, `--platform linux/amd64`; ask before downloading it), remove the `fixme`, and say in the pull request which views passed.
- [ ] The test passes against the images and fails after a change of one token value (tried, not committed).
- [ ] Mark the pull request ready.

## What can break (riskiest first)

1. **Screenshot images.** An image made under emulation may differ from the CI runner by more than 1 percent. Then CI fails: take the images from the CI run itself instead (needs a yes to download its artifact).
2. **The reviewer.** QA row T53 needs a review by someone other than the author, and the pull request is opened under the owner's account, so the other collaborator has to review. Without that the ticket cannot pass QA.
3. **Merging too early.** R24 is not met while the test is `fixme`; the pull request stays a draft until step 6.
4. **Conflicts.** Open work on the app shell may change `e2e/app-shell.spec.ts` and `shell-fixture.html`; merge the base branch before the pull request and rerun both files.
5. **Repository size.** Six images, about 3 MB, and again at each deliberate change of the page.

## Changes approved after verifier round 1 (2026-11-30)

Approved by Thanh Truong in chat. Where a step above says otherwise, this section holds.

1. `docs/plans/TOKI-016.state.json` is part of the diff: `dev-state` writes it at every stage, and it is committed with the work.
2. The screenshot test uses `maxDiffPixelRatio: 0.001`, not `0.01`. Measured on macOS: a change of the teal accent moved about 11,000 pixels and passed all six views at `0.01`; at `0.001` the three Calm views fail. Step 6 measures it again on Linux x64.
3. The screenshot test waits until the last section, `live-toasts`, is visible before it loads the fonts and takes the picture.
4. `open()` in `e2e/app-shell.spec.ts` loads every declared face before a measurement, and the R32 browser test requires all seven faces to be loaded.
5. The test titles are those that `docs/qa/TOKI-016.checks.sh` selects: "R5, R10: the fonts section comes between tokens and icons, with seven rows and seven loaded faces" (it now checks that order too), "R20: seven .woff2 responses come from the page's own address", and the describe "R24: the screenshots of the six views match the committed images". Row T61 still needs a script change, because the screenshot test is in its own file.

While the work was built, the base branch gained a 44th icon (R9 of the spec). It is merged in and changes no step.

---

# First delivery (2026-11-18)

# TOKI-016 Component preview page: plan

Ticket: TOKI-016 (issue 37). Branch: `feat/toki-016-component-preview-page`. Tier: M.
Spec (the source of truth, decisions of 2026-11-18 in #139 and #143): `docs/specs/2026-11-16-component-preview-design.md`.
Requirements are named `R1` to `R24`, tables `A` to `E`, as in the spec; this plan does not copy the tables, the tests type them in from the spec.

## Design

The spec is the design. This plan adds only what the repository and the order of work change.

Shape: a second Vite entry `apps/web/preview.html` with `src/preview/` (controls, sections, figure with error boundary, `references.ts`, `preview.css`), served by the dev server only; `scripts/check-no-dev-pages.mjs` keeps it out of the build; the two Playwright files and two Vitest files of the spec check it. No file under `packages/` changes (R19).

Build order (concern 9, stop after any step if needed):
1. entry, build exclusion, controls (R1 to R4);
2. component sections and Table B1 (R5 to R8);
3. icons, fonts, tokens, live toasts (R9 to R12);
4. overlays (R13, R23);
5. colour, accent, density, layout checks (R14 to R16);
6. references, by-eye record, screenshots (R17, R21, R24).

### Decisions taken in this plan (differences from the spec)

1. **TOKI-010 (fonts) and TOKI-014 (overlays) are not on `main`** (checked 2026-11-18). TOKI-010 has no branch yet; TOKI-014 is on `feat/toki-014-overlays`. TOKI-013 is on `main`, so Toast, Avatar and the others of group 2 are in `componentExamples`.
   - Not buildable until TOKI-010 merges: the `fonts.css` link of R3, the `check:fonts` clause of R3 (the script does not exist yet), the `fonts` section (R10), the seven `.woff2` request count of R20. Until then `preview.html` has no font link and the `fonts` section is not rendered.
   - Not buildable until TOKI-014 merges: the Menu, Modal and Sheet entries, R13, R23, Table A2, and the three required entries of R8.
   - Only the missing part is deferred, never a whole test: R8 still checks the 12 entries that exist, and R20 still checks the console and the requests. Deferred checks are `test.fixme` with one shared reason constant (`PENDING_TOKI_010`, `PENDING_TOKI_014`) in the test file, so a later regression is not hidden by "entry missing". The pull request lists them.
   - The ticket is not done until the `fixme` checks run: follow-up commits on this branch after those tickets merge (concern 9 decided one ticket, built in order; no follow-up ticket).
   - R21 (a) and R24 wait for TOKI-010: images made with the wrong fonts would be redone.
2. **Where the shared script lives.** TOKI-015 is not on `main`, so `apps/web/scripts/check-no-dev-pages.mjs` is created here with the page name and marker of this page; TOKI-015 adds its own (R2).
3. **Versions.** `jsdom` `31.0.1`, `@testing-library/react` `16.3.3`, `@testing-library/dom` `10.4.2` are pinned exactly as in `packages/ui-web` (R7). Vitest is picked up by the root `vitest.config.ts`; the builder confirms the glob over `apps/*` on the pinned Vitest.
4. **Screenshot images (R24)** are made last, after the by-eye check of R21 (a); the test is written first and seen to fail with no images.
5. **Screenshots are the riskiest step.** CI runs Playwright on `ubuntu-latest` (`.github/workflows/ci.yml`); images made on macOS are saved as `-darwin` and CI finds none. R24's images are made on Linux (the Playwright Docker image, or CI's `--update-snapshots` run committed back), and the test names the platform it was made on.
6. **Test server.** `playwright.config.ts` starts `pnpm --filter @toki/web exec vite --host 127.0.0.1` on 5173 and the API server too; this does the same as `pnpm --filter ./apps/web dev`. If the API server fails to start, every preview test fails: that is TOKI-008's, not changed here.
7. **Vitest.** The root `vitest.config.ts` lists `apps/*`, which makes `apps/web` a project that loads `apps/web/vite.config.ts` (it reads the root `.env`). This ticket adds `apps/web/vitest.config.ts` (node, `include: src/**/*.test.{ts,tsx}`) so the project does not depend on the dev config. No `*.spec.*` file goes in `apps/web`.
8. **`preview.html` copies the favicon line** `<link rel="icon" href="data:,">` from `index.html`, or the browser asks `/favicon.ico` and R20 fails on the console error.
9. **Build script.** `build` is `vite build && pnpm run check:no-dev-pages` for now; `check:fonts` is added before it by TOKI-010. The check script reads `build.rolldownOptions.input`, `rollupOptions.input` and `build.lib`, but `dist` is the real proof, since the config is a function.
10. **`pnpm lint:boundaries` does not exist** (TOKI-002 dropped it); R22 is read without it.
11. **Setup.** Run `corepack pnpm install` first; the `jsdom`, `@testing-library/react` and `@testing-library/dom` pins go in the same commit as the lockfile.

## AC to step to test

| Requirement | Step | Test (written first, seen to fail) |
| :-- | :-- | :-- |
| R1 page, viewport meta | 1 | `e2e/component-preview.spec.ts`: both `/preview.html` and `/` open |
| R2 not in the build | 1 | `check-no-dev-pages.mjs` run on a build; by hand: add `preview.html` to the input, it exits non-zero |
| R3 style order | 1 | `src/preview/preview.test.ts` reads `preview.html` and `main.tsx` (fonts link part skipped, TOKI-010) |
| R4 controls | 1 | `preview.test.ts` `readControls`; browser test of the three attributes and the address |
| R5, R6 sections, figures | 2 | browser test: order, `data-count` per entry |
| R7 error boundary | 2 | `src/preview/ExampleFigure.test.tsx` (jsdom) with a throwing element |
| R8 Table B1, B2, A2 | 2, 4 | browser test; A2 and the Menu, Modal and Sheet entries run since TOKI-014 merged |
| R9 icons | 3 | browser test: 43 cells |
| R10 fonts | 3 | browser test (skipped, TOKI-010) |
| R11 tokens | 3 | browser test: 32 rows, three `--accent` values |
| R12 live toasts | 3 | browser test with real timers |
| R13, R23 overlays | 4 | browser test (runs since TOKI-014 merged) |
| R14 Table C | 5 | browser test, `toHaveCSS`, 13 rows, both looks |
| R15 accent, density | 5 | browser test |
| R16 layouts | 5 | browser test at the six sizes |
| R17 references | 6 | browser test of `data-prototype-ref` against Table D |
| R18, R19 | 1 to 6 | `preview.test.ts` reads imports and selectors; `git diff --stat` shows nothing under `packages/` |
| R20 console, requests | 3 to 6 | browser test |
| R21 by-eye record | 6 | the four tables in the pull request description |
| R2 initial JS limit | 1 | `pnpm size` exits 0 after the build |
| R4 no storage | 1 | browser test: `localStorage`, `sessionStorage`, cookies empty after changing controls |
| R6 panel background | 2 | browser test: figure panel computes `var(--surface)` |
| R16 40 px at 719 | 5 | browser test names the selectors of R16 |
| R17 missing reference | 6 | `preview.test.ts`: an entry with no key reads `No prototype reference recorded` |
| R22 commands | all | `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm format:check`, `pnpm --filter ./apps/web build` exit 0 (`lint:boundaries` no longer exists, decision 10) |
| R24 screenshots | 6 | `e2e/component-preview-screenshots.spec.ts` fails with no images, passes with them, fails after one token change |

## Steps

1. **Entry, exclusion, controls.** `apps/web/preview.html`, `src/preview/{main.tsx,controls.ts,preview.css}`, `scripts/check-no-dev-pages.mjs`, the `check:no-dev-pages` script run last by `build`. Tests first: `readControls`, the style-order read, the build check.
2. **Sections and figures.** `ExampleFigure` with its boundary, one section per `componentExamples` entry, `data-count`, Table B1 in the browser test.
3. **Icons, tokens, toasts** (fonts when TOKI-010 merges).
4. **Overlays** (when TOKI-014 merges).
5. **Look checks.** Table C, accent, density, widths.
6. **References and records.** `references.ts` and Table D check, then the by-eye record in the pull request, then the screenshots.
7. **Verify.** Run the commands of R22.

## What can break (riskiest step)

Riskiest step: 6, the screenshots (decision 5): platform-specific images and font dependence on TOKI-010. Next: the deferred checks hiding a failure (decision 1, answered with `test.fixme` and a shared reason, only on the missing part); the Vitest project for `apps/web` loading the dev config (decision 7); the favicon console error (decision 8). Grilled once (tier M) by an Opus review on 2026-11-18; each finding is in decisions 1 and 5 to 11 or the table above.

## Changes made during the build (recorded after verifier round 1)

- The root `test` script also runs `apps/web/scripts/check-no-dev-pages.test.mjs` (six cases for the script of R2); the file and the change to root `package.json` were not named in the steps.
- In `preview.test.ts` the deferred R3 fonts-link check is a `test.todo` (Vitest has no `fixme`); the deferred browser checks are `test.fixme` with `PENDING_TOKI_010` and `PENDING_TOKI_014`. R13, R23, the R20 `.woff2` count and R24 each have a placeholder in `e2e/component-preview.spec.ts`. R21 is by hand and has none.
- The look's own density is the value `own` in the address (`density=own`); the spec is silent. Component sections carry `data-section="component"` and `data-component`. Table B1 selectors match inside any figure, as the spec reads.
- `docs/plans/TOKI-016.state.json` is committed with the work.
- The Table C, R15 and R16 browser tests were written after the page and checked by changing expected values; they did not fail first.
- The branch is behind `main` and is merged with it before the pull request.
- TOKI-014 merged into `main` during the build, so step 4 is built (R13, R23, Table A2 in R8, the overlay lines of R17); only `PENDING_TOKI_010` placeholders remain (fonts section, its R17 line, the R20 `.woff2` count, R24, and the R3 fonts-link `test.todo`). The browser test lists the 15 components in the order of `componentExamples` and does not import from `packages/`.
