import type { ReactNode } from "react";
import type { ClassCtx } from "./Classroom";
import { relDay } from "./format";

/** Where a list went: one class, when (null: copied, not handed out yet). */
export interface Use {
  groupId: number;
  startsAt: string | null;
}

/** "handed out to 9C (2 days ago), 9B (not yet)", each a link to the class. */
export default function HandedOut({ uses, ctx }: { uses: Use[]; ctx: ClassCtx }) {
  if (uses.length === 0) return <>not handed out yet</>;
  const parts: ReactNode[] = [];
  uses.forEach((u, i) => {
    const g = ctx.groups.find((x) => x.id === u.groupId);
    if (i > 0) parts.push(i === uses.length - 1 ? " and " : ", ");
    parts.push(
      <span key={u.groupId}>
        <button className="cls-link" onClick={() => ctx.go({ page: "group", groupId: u.groupId })}>
          {g?.name ?? "a class"}
        </button>{" "}
        ({u.startsAt ? relDay(u.startsAt) : "not yet"})
      </span>
    );
  });
  return <>handed out to {parts}</>;
}
