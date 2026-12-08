import { backupFrom } from "../shared/backup-validation";
import { calendarEvent, timelineRecord } from "../shared/chronology";
import type { ChronologyBackup } from "../shared/contracts";
import { HttpError } from "../shared/http-error";
import { recordId } from "../shared/validation";

function invalid(field: string): never {
  throw new HttpError(422, "INVALID_BACKUP", field);
}

function rows(value: unknown, field: string) {
  if (!Array.isArray(value)) invalid(field);
  const ids = new Set<string>();
  return value.map((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      invalid(field);
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || !recordId.test(row.id) || ids.has(row.id))
      invalid(field + ".id");
    ids.add(row.id);
    return { row, id: row.id };
  });
}

function text(value: unknown, field: string) {
  if (typeof value !== "string") invalid(field);
  return value;
}

function draft(row: Record<string, unknown>, key: "title" | "activity") {
  return {
    date: text(row.date, "date"),
    start: row.start === null ? "" : text(row.start, "start"),
    end: row.end === null ? "" : text(row.end, "end"),
    tag: text(row.tag, "tag"),
    content: text(row[key], key),
    notes: key === "title" ? text(row.notes, "notes") : "",
  };
}

export function browserBackup(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid("backup");
  const backup = value as Record<string, unknown>;
  if (backup.schemaVersion === 1)
    return { ...backupFrom(value), timeline: [], events: [] };
  if (backup.schemaVersion !== 2) invalid("schemaVersion");
  const base = backupFrom({ ...backup, schemaVersion: 1 });
  return {
    ...base,
    schemaVersion: 2,
    timeline: rows(backup.timeline, "timeline").map(({ row, id }) =>
      timelineRecord(id, draft(row, "activity")),
    ),
    events: rows(backup.events, "events").map(({ row, id }) =>
      calendarEvent(id, draft(row, "title")),
    ),
  } satisfies ChronologyBackup;
}
