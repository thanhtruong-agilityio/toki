import { expect, test } from "@playwright/test";

// The screenshot test of the preview page (TOKI-016 R24): the page did not
// change since the last by-eye check of R21 (a). It does not say that the page
// matches the prototype. The images are made on Linux x64, the platform of the
// end-to-end job of CI; an image is added or replaced only after the by-eye
// check of its view has passed.
const LOOKS = [
  { look: "calm", scheme: "light" },
  { look: "focus", scheme: "dark" },
] as const;
const SIZES = [
  { width: 360, height: 560 },
  { width: 720, height: 800 },
  { width: 1100, height: 800 },
] as const;

test.describe("R24: the screenshots of the six views match the committed images", () => {
  test.skip(
    process.platform !== "linux" || process.arch !== "x64",
    "the reference images are made on Linux x64",
  );

  for (const { look, scheme } of LOOKS) {
    for (const { width, height } of SIZES) {
      test(`${look} at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(`/preview.html?look=${look}&scheme=${scheme}`);
        // The last section: the page has drawn.
        await expect(
          page.locator('section[data-section="live-toasts"]'),
        ).toBeVisible();
        await page.evaluate(async () => {
          await Promise.all([...document.fonts].map((face) => face.load()));
          await document.fonts.ready;
        });
        await expect(page).toHaveScreenshot(`${look}-${width}.png`, {
          fullPage: true,
          animations: "disabled",
          // Tighter than the 0.01 that R24 allows: on a page this tall, 0.01
          // lets a change of the accent colour pass.
          maxDiffPixelRatio: 0.001,
          // A pixel counts from half of Playwright's default colour distance: at
          // 0.2, teal turned into indigo counts as the same pixel.
          threshold: 0.1,
          timeout: 20_000,
        });
      });
    }
  }
});
