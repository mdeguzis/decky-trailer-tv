import { DialogButton, Focusable, TextField } from "@decky/ui";
import { useState, type ReactNode } from "react";
import { filterBySearch } from "../../lib/search";

// Shared internals for the Trailer Playlist and Trailer History tabs. Both are
// the same thing structurally -- a scrollable, focusable list of trailers with a
// header and an optional top-right action -- they just differ in what each row
// shows (ordered index + thumbnail for the upcoming playlist, a Store button for
// history) and where the data comes from. A search box above the list filters
// it by name (lib/search.ts); rows keep their original numbers.

export interface TrailerListItem {
  key: string;
  name: string;
  index?: number; // ordered position, rendered when present
  thumbnail?: string | null; // rendered (or a placeholder) when the field is set
  trailing?: ReactNode; // e.g. a Store button
}

const ROW: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "6px 4px",
  borderBottom: "1px solid rgba(255,255,255,0.06)",
};

const NAME: React.CSSProperties = {
  fontSize: 13,
  color: "#c8dcea",
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const DIM: React.CSSProperties = { fontSize: 12, color: "#888", padding: "8px 4px" };

export function TrailerListView({
  title,
  action,
  subheader,
  items,
  emptyText,
  loading,
}: {
  title: ReactNode;
  /** Controls rendered at the top-right of the header row. */
  action?: ReactNode;
  /** Full-width row rendered below the header, e.g. a source dropdown. */
  subheader?: ReactNode;
  items: TrailerListItem[];
  emptyText: string;
  loading?: boolean;
}) {
  const [query, setQuery] = useState("");
  const shown = filterBySearch(items, query);
  const searching = query.trim().length > 0;
  return (
    <Focusable style={{ display: "flex", flexDirection: "column", padding: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: subheader ? 6 : 10 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#e8f4ff" }}>{title}</div>
        {action}
      </div>
      {subheader && <div style={{ marginBottom: 10 }}>{subheader}</div>}
      {!loading && items.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          {/* Our own label, so the box and Clear sit on one centred row
              (TextField's label adds space that pushed Clear below the box). */}
          <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1, color: "#8b929a", marginBottom: 6 }}>SEARCH</div>
          <Focusable style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TextField value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <DialogButton
              style={{ width: 90, minWidth: 90, flexShrink: 0 }}
              disabled={!searching}
              onClick={() => setQuery("")}
            >
              Clear
            </DialogButton>
          </Focusable>
          {searching && (
            <div style={{ ...DIM, padding: "4px 4px 0" }}>
              Showing {shown.length} of {items.length}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div style={DIM}>Loading...</div>
      ) : items.length === 0 ? (
        <div style={DIM}>{emptyText}</div>
      ) : shown.length === 0 ? (
        <div style={DIM}>Nothing matches "{query.trim()}".</div>
      ) : (
        shown.map((it) => (
          <Focusable key={it.key} style={ROW}>
            {it.index != null && (
              <span style={{ fontSize: 12, color: "#6d8799", width: 28, flexShrink: 0, textAlign: "right" }}>
                {it.index}
              </span>
            )}
            {it.thumbnail !== undefined &&
              (it.thumbnail ? (
                <img
                  src={it.thumbnail}
                  alt=""
                  style={{ width: 64, height: 36, objectFit: "cover", borderRadius: 3, flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: 64, height: 36, background: "rgba(255,255,255,0.05)", borderRadius: 3, flexShrink: 0 }} />
              ))}
            <span style={NAME}>{it.name}</span>
            {it.trailing}
          </Focusable>
        ))
      )}

      {/* Focusable bottom spacer: the list only scrolls to focusable elements, so
          a plain spacer never gets revealed and the last row stays stuck under the
          Steam BPM footer. Giving gamepad nav a real target below the last row
          forces the scroll so the end of the list clears the footer. Matches the
          QAM panel's spacer. */}
      <Focusable style={{ height: 120, flexShrink: 0 }}>
        <div style={{ height: 120 }} />
      </Focusable>
    </Focusable>
  );
}
