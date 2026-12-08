import {
  calendarEvent,
  timelineRecord,
  type CalendarEvent,
  type EntryDraft,
  type TimelineRecord,
} from "../shared/chronology";
import { withWorkspace } from "./browser-storage";

export type EntryKind = "timeline" | "events";
export type ChronologyEntry = CalendarEvent | TimelineRecord;

export function readChronology(kind: EntryKind) {
  return withWorkspace(false, (state) => ({
    entries: state[kind],
    deadlines:
      kind === "events" ? state.tasks.filter((task) => task.dueOn) : [],
  }));
}

function saveEntry<T extends ChronologyEntry>(
  entries: T[],
  entry: T,
  original?: ChronologyEntry,
) {
  if (!original) {
    entries.push(entry);
    return;
  }
  const index = entries.findIndex((item) => item.id === original.id);
  if (
    index === -1 ||
    JSON.stringify(entries[index]) !== JSON.stringify(original)
  )
    throw new Error("记录已在其他页面修改。请刷新后重试。");
  entries[index] = entry;
}

export function saveChronology(
  kind: EntryKind,
  draft: EntryDraft,
  original?: ChronologyEntry,
) {
  const id = original?.id ?? crypto.randomUUID();
  return withWorkspace(true, (state) => {
    if (kind === "timeline")
      saveEntry(state.timeline, timelineRecord(id, draft), original);
    else saveEntry(state.events, calendarEvent(id, draft), original);
    state.revision++;
  });
}

export function removeChronology(kind: EntryKind, original: ChronologyEntry) {
  return withWorkspace(true, (state) => {
    const entries = state[kind];
    const index = entries.findIndex((entry) => entry.id === original.id);
    if (
      index === -1 ||
      JSON.stringify(entries[index]) !== JSON.stringify(original)
    )
      throw new Error("记录已在其他页面修改。请刷新后重试。");
    entries.splice(index, 1);
    state.revision++;
  });
}
