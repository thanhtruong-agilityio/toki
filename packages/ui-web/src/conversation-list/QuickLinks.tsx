import { useId } from "react";
import { Badge } from "../components/Badge";
import { Icon, type IconName } from "../icons";
import { isCount } from "./is-count";

export type ConversationQuickLinkId =
  "unreads" | "threads" | "meet" | "drafts" | "saved" | "dirs";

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
