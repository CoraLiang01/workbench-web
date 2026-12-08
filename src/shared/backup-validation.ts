import {
  projectStates,
  type BackupProject,
  type BackupTask,
  type WorkspaceBackup,
} from "./contracts";
import { HttpError } from "./http-error";
import { optionalDate, recordId } from "./validation";

function invalid(field: string): never {
  throw new HttpError(422, "INVALID_BACKUP", field);
}

function object(value: unknown, field: string) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid(field);
  return value as Record<string, unknown>;
}

function timestamp(value: unknown, field: string) {
  if (typeof value !== "string") invalid(field);
  const date = new Date(value);
  if (!Number.isFinite(+date) || date.toISOString() !== value) invalid(field);
  return value;
}

function records(value: unknown, field: string) {
  if (!Array.isArray(value)) invalid(field);
  const ids = new Set<string>();
  return value.map((value, index) => {
    const path = `${field}.${index}`;
    const record = object(value, path);
    if (
      typeof record.id !== "string" ||
      !recordId.test(record.id) ||
      ids.has(record.id)
    )
      invalid(path + ".id");
    ids.add(record.id);
    const identity = {
      id: record.id,
      createdAt: timestamp(record.createdAt, path + ".createdAt"),
      updatedAt: timestamp(record.updatedAt, path + ".updatedAt"),
    };
    return { path, record, identity };
  });
}

export function backupFrom(value: unknown): WorkspaceBackup {
  const backup = object(value, "backup");
  if (backup.schemaVersion !== 1) invalid("schemaVersion");
  const exportedAt = timestamp(backup.exportedAt, "exportedAt");
  const projects = records(backup.projects, "projects").map(
    ({ path, record, identity }): BackupProject => {
      const { name, state, progressNote } = record;
      if (typeof name !== "string" || !name.trim()) invalid(path + ".name");
      if (typeof state !== "string" || !Object.hasOwn(projectStates, state))
        invalid(path + ".state");
      if (progressNote !== null && typeof progressNote !== "string")
        invalid(path + ".progressNote");
      return {
        ...identity,
        name,
        state: state as BackupProject["state"],
        progressNote,
      };
    },
  );
  const projectIds = new Set(projects.map(({ id }) => id));
  const tasks = records(backup.tasks, "tasks").map(
    ({ path, record, identity }): BackupTask => {
      const { title, projectId } = record;
      if (typeof title !== "string" || !title.trim()) invalid(path + ".title");
      if (
        projectId !== null &&
        (typeof projectId !== "string" || !projectIds.has(projectId))
      )
        invalid(path + ".projectId");
      if (record.plannedOn === undefined || record.dueOn === undefined)
        invalid(path);
      return {
        ...identity,
        title,
        projectId,
        plannedOn: optionalDate(record.plannedOn, path + ".plannedOn") ?? null,
        dueOn: optionalDate(record.dueOn, path + ".dueOn") ?? null,
        completedAt:
          record.completedAt === null
            ? null
            : timestamp(record.completedAt, path + ".completedAt"),
      };
    },
  );
  return { schemaVersion: 1, exportedAt, tasks, projects };
}
