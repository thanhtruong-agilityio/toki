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

const nav = (name = "Quick links") => screen.getByRole("navigation", { name });
const row = (name: string) => within(nav()).getByRole("button", { name });
const badge = () =>
  nav().querySelector(".cnt [aria-hidden]")?.textContent ?? null;
const chip = (name: string) =>
  within(document.querySelector<HTMLElement>(".cfilter")!).getByRole("button", {
    name,
  });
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
