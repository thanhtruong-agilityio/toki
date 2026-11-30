import type { MouseEvent } from "react";
import { IconButton } from "../components/IconButton";
import { Menu, MenuItem, useMenuTrigger } from "../components/Menu";
import { SearchIcon } from "../icons";
import { cx } from "../internal/cx";

// What the header of the look Classic shows. Every text is already translated. The dot is
// drawn only with `online` and both of its labels, the compose button only with its label
// and its action.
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
  const {
    findLabel,
    name,
    online,
    onlineLabel,
    offlineLabel,
    composeLabel,
    onCompose,
  } = header;
  const hasDot =
    online !== undefined &&
    onlineLabel !== undefined &&
    offlineLabel !== undefined;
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
            aria-label={online ? onlineLabel : offlineLabel}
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
