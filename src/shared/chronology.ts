import { HttpError } from "./http-error";
import { optionalDate, requiredText } from "./validation";

interface EntryTime {
  id: string;
  date: string;
  tag: string;
  end: string | null;
}

export interface TimelineRecord extends EntryTime {
  activity: string;
  start: string;
}

export interface CalendarEvent extends EntryTime {
  title: string;
  start: string | null;
  notes: string;
}

export interface EntryDraft {
  date: string;
  content: string;
  start: string;
  end: string;
  tag: string;
  notes: string;
}

export function actualDate(value: unknown) {
  try {
    return optionalDate(value, "date") ?? null;
  } catch {
    return null;
  }
}

function time(value: unknown, field: string, required = false) {
  if (!required && value === "") return null;
  if (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))
    return value;
  throw new HttpError(422, "INVALID_ENTRY", field);
}

function entryTime(id: string, draft: EntryDraft, actual: boolean) {
  const date = actualDate(draft.date);
  if (!date) throw new HttpError(422, "INVALID_ENTRY", "date");
  const start = time(draft.start, "start", actual);
  const end = time(draft.end, "end");
  if (end && (!start || end <= start))
    throw new HttpError(422, "INVALID_ENTRY", "end");
  return { id, date, start, end, tag: draft.tag.trim() };
}

export function timelineRecord(id: string, draft: EntryDraft): TimelineRecord {
  const timing = entryTime(id, draft, true);
  return {
    ...timing,
    start: timing.start!,
    activity: requiredText(draft.content, "content").trim(),
  };
}

export function calendarEvent(id: string, draft: EntryDraft): CalendarEvent {
  return {
    ...entryTime(id, draft, false),
    title: requiredText(draft.content, "content").trim(),
    notes: draft.notes.trim(),
  };
}

export function compareEntryTime(
  a: TimelineRecord | CalendarEvent,
  b: TimelineRecord | CalendarEvent,
) {
  return (
    (a.start ?? "").localeCompare(b.start ?? "") ||
    (a.end ?? "").localeCompare(b.end ?? "") ||
    a.id.localeCompare(b.id)
  );
}

export function beijingTime(now: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}
