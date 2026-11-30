import type { IconName } from "@toki/ui-web";
import type { MessageKey } from "@toki/i18n";

// The values of the session user's `role` (TOKI-004 R32).
export type Role = "member" | "admin";

// One row for each section that has a route. A ticket that builds a section adds
// its row here, in the order of the prototype's list, and its route under
// `appLayoutRoute` (R10, R30).
export type SectionRow = {
  id: string;
  icon: IconName;
  labelKey: MessageKey;
  to: string;
  match: (pathname: string) => boolean;
  // A row with no `roles` is for every role.
  roles?: Role[];
  tab?: boolean;
  more?: boolean;
};

export const sections: SectionRow[] = [
  {
    id: "home",
    icon: "home",
    labelKey: "nav.home",
    to: "/",
    // `/c/:id` and `/c/:id/t/:messageId` are Home (technical design, Frontend).
    match: (pathname) => pathname === "/" || pathname.startsWith("/c/"),
    tab: true,
  },
  // The order of the prototype's list is people, admin, preferences (TOKI-025 R2), so the row does
  // not depend on which ticket merges first: People (TOKI-079) goes before it and Preferences
  // (TOKI-099) after it.
  {
    id: "admin",
    icon: "shield",
    labelKey: "nav.admin",
    to: "/admin",
    match: (pathname) =>
      pathname === "/admin" || pathname.startsWith("/admin/"),
    roles: ["admin"],
    more: true,
  },
  // Preferences (TOKI-099 R21): the rail, the More sheet and the account menu reach it. Rows that
  // come later (people, admin) are inserted above this one: the prototype's order is home, people,
  // admin, preferences (line 1199).
  {
    id: "preferences",
    icon: "settings",
    labelKey: "nav.preferences",
    to: "/prefs",
    match: (pathname) => pathname.startsWith("/prefs"),
    more: true,
  },
];

// The rows a person sees. With no known role only the rows with no `roles` are
// drawn, so an Admin item is never drawn by default (R36).
// `rows` is the list to filter; the shell fixture (R32) passes its own.
export function visibleSections(
  role?: Role,
  rows: ReadonlyArray<SectionRow> = sections,
): SectionRow[] {
  return rows.filter(
    (row) => !row.roles || (role !== undefined && row.roles.includes(role)),
  );
}

// One row of the rail and of the bottom bar. A disabled row has no screen yet (TOKI-147 R2).
export type RailRow = {
  id: string;
  icon: IconName;
  labelKey: MessageKey;
  to: string;
  disabled?: boolean;
  tab?: boolean;
  more?: boolean;
};

const later = (id: string, icon: IconName, labelKey: MessageKey): RailRow => ({
  id,
  icon,
  labelKey,
  to: "",
  disabled: true,
});

// The rail in its order (TOKI-147 R1 to R3, R10): Home and Admin come from the rows the person sees,
// the others are fixed and disabled, and Preferences is not on it. A ticket that builds one of the
// disabled sections takes its fixed row away here and draws the row of `sections`.
export function railSections(
  visible: ReadonlyArray<SectionRow>,
  narrow: boolean,
): RailRow[] {
  const built = (id: string) => visible.filter((row) => row.id === id);
  return [
    // The rail draws Home as a house (R14); the bottom bar of a narrow window keeps its drawing
    // (R11).
    ...built("home").map((row): RailRow => ({
      ...row,
      icon: narrow ? row.icon : "house",
    })),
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

// The id of the first row whose `match` is true for the path (R30).
export function currentSectionId(
  rows: ReadonlyArray<Pick<SectionRow, "id" | "match">>,
  pathname: string,
): string | undefined {
  return rows.find((row) => row.match(pathname))?.id;
}
