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
    expect(buttons().map((b) => b.querySelector(".nm")!.textContent)).toEqual([
      "Unreads",
      "Threads",
      "Meet",
      "Drafts",
      "Saved",
      "People",
    ]);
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
