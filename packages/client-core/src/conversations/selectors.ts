import type { BootstrapConversation } from "@toki/shared";
import { compareByName } from "./names";
import { matches } from "./search";
import type {
  ConversationList,
  ConversationState,
  ListFilter,
  ListRow,
  Unread,
} from "./types";

type Item = { row: ListRow; entry: BootstrapConversation };

// The time the server gave; the store never computes it (TOKI-037 R21).
const lastOf = (entry: BootstrapConversation) =>
  entry.kind === "channel" ? null : entry.lastMessageAt;

// Direct messages and groups (F09): the one with the newest message first, one
// with no message after those that have one, and by name when the times are
// equal. The times are ISO 8601 UTC of one shape, so they compare as text.
export function compareDirect(a: Item, b: Item): number {
  const x = lastOf(a.entry);
  const y = lastOf(b.entry);
  if (x === y) return compareByName(a.row, b.row);
  if (x === null) return 1;
  if (y === null) return -1;
  return x < y ? 1 : -1;
}

const NO_UNREAD: Unread = { count: 0, mention: false };

// The list the sidebar draws (R21): the three groups, already filtered and
// ordered. `nameOf` is the name of a conversation (R17), computed once per
// state by the store. A group is an empty array when nothing is in it; hiding
// it is the screen's.
export function buildList(
  state: ConversationState,
  nameOf: (id: string) => string,
  query: string,
  filter: ListFilter,
): ConversationList {
  const rows: Item[] = [];
  const userId = state.user?.id;
  for (const entry of Object.values(state.conversations)) {
    const name = nameOf(entry.id);
    if (!matches(name, query)) continue;
    const slot = state.unread[entry.id] ?? NO_UNREAD;
    if (filter === "unread" && !(slot.count > 0)) continue;
    if (filter === "mentions" && !slot.mention) continue;
    rows.push({
      entry,
      row: {
        id: entry.id,
        kind: entry.kind,
        name,
        isPrivate: entry.isPrivate,
        isGeneral: entry.isGeneral,
        isStarred: entry.isStarred,
        isMuted: entry.isMuted,
        notificationLevel: entry.notificationLevel,
        unreadCount: slot.count,
        hasMention: slot.mention,
        otherPersonId:
          entry.kind === "dm"
            ? (entry.memberIds.find((memberId) => memberId !== userId) ?? null)
            : null,
      },
    });
  }
  const pick = (keep: (entry: BootstrapConversation) => boolean) =>
    rows.filter((r) => keep(r.entry));
  const rowsOf = (items: Item[]) => items.map((item) => item.row);
  const starred = rowsOf(pick((e) => e.isStarred)).sort(compareByName);
  const channels = rowsOf(
    pick((e) => !e.isStarred && e.kind === "channel"),
  ).sort(compareByName);
  const direct = rowsOf(
    pick((e) => !e.isStarred && e.kind !== "channel").sort(compareDirect),
  );
  return {
    starred,
    channels,
    direct,
    isEmpty: starred.length + channels.length + direct.length === 0,
  };
}
