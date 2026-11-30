// @vitest-environment jsdom
import { markSignedIn, markSignedOut } from "@toki/client-core";
import { I18nProvider } from "@toki/i18n/react";
import type { Language } from "@toki/i18n";
import { ToastProvider } from "@toki/ui-web";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SettingsDialog } from "../../src/account/SettingsDialog";
import { sessions } from "../../src/client";

// TOKI-147 R7 and R8: the Settings dialog and its part Profile & status.
const SAM = {
  id: "00000000-0000-4000-8000-0000000000aa",
  email: "sam@example.com",
  displayName: "Sam Lê",
  role: "member" as const,
  language: "en" as const,
};
const PARTS = [
  "Profile & status",
  "Notifications",
  "Availability",
  "VIPs",
  "Sidebar",
  "Appearance",
  "Messages & media",
  "Language & region",
  "Accessibility",
  "Mark as read",
  "Search",
  "Audio & video",
  "Advanced",
];

beforeEach(() => markSignedIn(SAM));
afterEach(() => {
  markSignedOut();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const closed = vi.fn();
function Host() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        reopen
      </button>
      <SettingsDialog
        open={open}
        onClose={() => {
          closed();
          setOpen(false);
        }}
      />
    </>
  );
}
async function mount(language: Language = "en") {
  closed.mockClear();
  await act(async () => {
    render(
      <I18nProvider language={language}>
        <ToastProvider>
          <Host />
        </ToastProvider>
      </I18nProvider>,
    );
  });
}
const dialog = () => screen.getByRole("dialog", { name: "Settings" });
const parts = () =>
  within(screen.getByRole("navigation", { name: "Settings sections" }));
const part = (name: string) => parts().getByRole("button", { name });
const current = () =>
  parts()
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-current") === "true")
    .map((b) => b.textContent);

describe("the dialog (R7)", () => {
  test("is a modal dialog titled Settings with a close button", async () => {
    await mount();
    expect(dialog()).toHaveAttribute("aria-modal", "true");
    expect(dialog()).toHaveClass("settings");
    expect(
      within(dialog()).getByRole("button", { name: "Close" }),
    ).toBeTruthy();
  });

  test("lists the thirteen parts in order; only two can be opened", async () => {
    await mount();
    const buttons = parts().getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(PARTS);
    expect(
      buttons
        .filter((b) => b.getAttribute("aria-disabled") !== "true")
        .map((b) => b.textContent),
    ).toEqual(["Profile & status", "Advanced"]);
  });

  test("opens on Profile & status and marks the open part", async () => {
    vi.spyOn(sessions, "list").mockResolvedValue([]);
    await mount();
    expect(current()).toEqual(["Profile & status"]);
    await userEvent.click(part("Advanced"));
    expect(current()).toEqual(["Advanced"]);
    expect(
      screen.getByRole("heading", { name: "Signed-in devices" }),
    ).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Profile" })).toBeNull();
  });

  test("a press or Enter on a disabled part changes nothing", async () => {
    await mount();
    for (const name of PARTS.slice(1, -1)) {
      await userEvent.click(part(name));
      part(name).focus();
      await userEvent.keyboard("{Enter}");
      expect(current(), name).toEqual(["Profile & status"]);
      expect(screen.getByRole("group", { name: "Profile" })).toBeTruthy();
    }
  });

  test.each([
    ["Escape", () => userEvent.keyboard("{Escape}")],
    [
      "the close button",
      () => userEvent.click(screen.getByRole("button", { name: "Close" })),
    ],
  ])("%s closes it", async (_name, close) => {
    await mount();
    await close();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("opened again, it is on Profile & status again", async () => {
    vi.spyOn(sessions, "list").mockResolvedValue([]);
    await mount();
    await userEvent.click(part("Advanced"));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "reopen" }));
    expect(current()).toEqual(["Profile & status"]);
  });

  test("in Vietnamese the title and the parts are Vietnamese", async () => {
    await mount("vi");
    const vi_ = screen.getByRole("dialog", { name: "Cài đặt" });
    expect(
      within(vi_).getByRole("button", { name: "Hồ sơ và trạng thái" }),
    ).toBeTruthy();
    expect(within(vi_).getByRole("button", { name: "Đóng" })).toBeTruthy();
  });
});

describe("Profile & status (R8)", () => {
  const group = () => screen.getByRole("group", { name: "Profile" });
  const field = (name: string) =>
    within(group()).getByRole<HTMLInputElement>("textbox", { name });

  test("shows the avatar, the display name and the email", async () => {
    await mount();
    const who = dialog().querySelector<HTMLElement>(".set-who")!;
    expect(who.querySelector(".av")).toHaveTextContent("SL");
    expect(who).toHaveTextContent("Sam Lê");
    expect(who).toHaveTextContent("sam@example.com");
    // The presence dot is on the card of the rail alone (R5).
    expect(dialog().querySelector(".pd")).toBeNull();
  });

  test("Display name holds the name, Time zone the device's, the others are empty", async () => {
    await mount();
    expect(field("Display name").value).toBe("Sam Lê");
    for (const name of ["Full name", "Title", "Pronouns", "Phone"])
      expect(field(name).value, name).toBe("");
    const zone = within(group()).getByRole<HTMLSelectElement>("combobox", {
      name: "Time zone",
    });
    expect(zone.value).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  test("every field and both buttons are disabled", async () => {
    await mount();
    const controls = [
      ...group().querySelectorAll<HTMLInputElement>("input, select, button"),
    ];
    expect(controls).toHaveLength(8);
    for (const control of controls) expect(control).toBeDisabled();
    for (const name of ["Upload photo", "Save"])
      expect(within(group()).getByRole("button", { name })).toBeDisabled();
  });

  test("holds the photo", async () => {
    await mount();
    expect(group().querySelector(".set-photo .av")).toHaveTextContent("SL");
  });

  test("sends no request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const list = vi.spyOn(sessions, "list");
    await mount();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });
});
