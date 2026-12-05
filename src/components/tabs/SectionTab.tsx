// A Settings sidebar tab that holds one settings section. The spacer keeps the
// last row clear of Steam's bottom bar (decky-proton-pulse-patterns).

import type { ReactNode } from "react";
import { Focusable } from "@decky/ui";

export function SectionTab({ children }: { children: ReactNode }) {
  return (
    <Focusable style={{ display: "flex", flexDirection: "column" }}>
      {children}
      <div style={{ height: 80, flexShrink: 0 }} />
    </Focusable>
  );
}
