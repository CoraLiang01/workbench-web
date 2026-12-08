import { browserBackup } from "./chronology-backup";
import { beijingCalendar } from "../shared/calendar";
import {
  homeSections,
  projectStates,
  type HomeSnapshot,
  type Project,
  type TaskSummary,
  type ChronologyBackup,
} from "../shared/contracts";
import { HttpError } from "../shared/http-error";
import {
  optionalDate,
  positiveInteger,
  recordId,
  requiredText,
} from "../shared/validation";
import { withWorkspace, type Workspace } from "./browser-storage";

const pageSize = 30;

function meta({ revision, generation }: Workspace) {
  return { revision, generation };
}

function page<T>(state: Workspace, records: T[], cursor: string | null) {
  const match = cursor ? /^(\d+)\.(\d+)$/.exec(cursor) : undefined;
  if (cursor && (!match || !Number.isSafeInteger(Number(match[2]))))
    throw new HttpError(422, "INVALID_CURSOR");
  if (match && Number(match[1]) !== state.revision)
    throw new HttpError(409, "SNAPSHOT_CHANGED");
  const offset = match ? Number(match[2]) : 0;
  return {
    records: records.slice(offset, offset + pageSize),
    cursor:
      offset + pageSize < records.length
        ? `${state.revision}.${offset + pageSize}`
        : null,
    count: records.length,
  };
}

function projectsByUpdate(state: Workspace) {
  return [...state.projects].sort(
    (a, b) =>
      b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id),
  );
}

function tasksBySearch(
  state: Workspace,
  search: URLSearchParams,
  project = search.get("projectId"),
) {
  const query = (search.get("query") ?? "").trim().toLowerCase();
  const status = search.get("status");
  const records = state.tasks
    .filter(
      (task) =>
        task.title.toLowerCase().includes(query) &&
        (!project || project === task.projectId) &&
        (status === "completed"
          ? !!task.completedAt
          : status === "pending"
            ? !task.completedAt
            : true),
    )
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
  const found = page(state, records, search.get("cursor"));
  return { ...meta(state), tasks: found.records, cursor: found.cursor };
}

function home(
  state: Workspace,
  search: URLSearchParams,
  now: Date,
): HomeSnapshot {
  const calendar = beijingCalendar(now);
  const { today, weekStart, weekEnd } = calendar;
  const cursor = search.get("cursor");
  if (cursor && search.get("day") !== today)
    throw new HttpError(409, "SNAPSHOT_CHANGED");
  const pending = state.tasks.filter((task) => !task.completedAt);
  const byCreation = (a: TaskSummary, b: TaskSummary) =>
    a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  const byPlanned = (a: TaskSummary, b: TaskSummary) =>
    (a.plannedOn ?? "").localeCompare(b.plannedOn ?? "") || byCreation(a, b);
  const byDue = (a: TaskSummary, b: TaskSummary) =>
    (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || byCreation(a, b);
  const sections = {} as HomeSnapshot["sections"];
  function select<T>(section: (typeof homeSections)[number], records: T[]) {
    const result = page(
      state,
      records,
      search.get("section") === section ? cursor : null,
    );
    sections[section] = { count: result.count, cursor: result.cursor };
    return result.records;
  }
  return {
    ...calendar,
    ...meta(state),
    sections,
    todayTasks: select(
      "todayTasks",
      pending.filter((task) => task.plannedOn === today).sort(byCreation),
    ),
    earlierTasks: select(
      "earlierTasks",
      pending
        .filter((task) => task.plannedOn && task.plannedOn < today)
        .sort(byPlanned),
    ),
    overdueTasks: select(
      "overdueTasks",
      pending.filter((task) => task.dueOn && task.dueOn < today).sort(byDue),
    ),
    weekTasks: select(
      "weekTasks",
      pending
        .filter(
          (task) => task.dueOn && task.dueOn >= today && task.dueOn <= weekEnd,
        )
        .sort(byDue),
    ),
    completedTasks: select(
      "completedTasks",
      state.tasks
        .filter(
          (task) =>
            task.completedAt &&
            (task.plannedOn === today ||
              (task.dueOn && task.dueOn >= weekStart && task.dueOn <= weekEnd)),
        )
        .sort(
          (a, b) =>
            (b.completedAt ?? "").localeCompare(a.completedAt ?? "") ||
            a.id.localeCompare(b.id),
        ),
    ),
    projects: select("projects", projectsByUpdate(state)),
  };
}

function checkVersion(
  state: Workspace,
  record: { version: number; generation: number },
  body: Record<string, unknown>,
) {
  if (
    positiveInteger(body.version, "version") !== record.version ||
    positiveInteger(body.generation, "generation") !== state.generation
  )
    throw new HttpError(409, "VERSION_CONFLICT");
}

function create<T extends Project | TaskSummary>(
  state: Workspace,
  records: T[],
  key: string,
  body: Record<string, unknown>,
  record: T,
) {
  if (!recordId.test(record.id)) throw new HttpError(422, "INVALID_ID", "id");
  if (body.generation !== state.generation)
    throw new HttpError(409, "VERSION_CONFLICT");
  const signature = JSON.stringify(body);
  const existing = records.find(({ id }) => id === record.id);
  if (existing) {
    if (state.creates[key] !== signature)
      throw new HttpError(409, "ID_CONFLICT");
    return existing;
  }
  records.push(record);
  state.creates[key] = signature;
  state.revision++;
  return record;
}

function records(
  state: Workspace,
  resource: string,
  id: string | undefined,
  search: URLSearchParams,
  method: string,
  body: Record<string, unknown>,
  now: Date,
) {
  const nowIso = now.toISOString();
  const metadata = {
    createdAt: nowIso,
    updatedAt: nowIso,
    generation: state.generation,
    version: 1,
  };
  const creating = method === "POST" && !id;
  if (resource === "tasks") {
    if (method === "GET" && !id) return tasksBySearch(state, search);
    const existing = state.tasks.find((task) => task.id === id);
    if (method === "GET" && existing) return existing;
    if (!creating && !existing) throw new HttpError(404, "NOT_FOUND");
    if (existing) checkVersion(state, existing, body);
    const plannedOn = optionalDate(body.plannedOn, "plannedOn");
    const dueOn = optionalDate(body.dueOn, "dueOn");
    const projectId = body.projectId;
    if (
      projectId !== undefined &&
      projectId !== null &&
      (typeof projectId !== "string" ||
        !state.projects.some((project) => project.id === projectId))
    )
      throw new HttpError(422, "INVALID_TASK", "projectId");
    const title =
      body.title === undefined && existing
        ? existing.title
        : requiredText(body.title, "title").trim();
    if (existing) {
      if (body.completed !== undefined && typeof body.completed !== "boolean")
        throw new HttpError(422, "INVALID_TASK", "completed");
      Object.assign(existing, {
        title,
        plannedOn: plannedOn === undefined ? existing.plannedOn : plannedOn,
        dueOn: dueOn === undefined ? existing.dueOn : dueOn,
        projectId: projectId === undefined ? existing.projectId : projectId,
        completedAt:
          body.completed === undefined
            ? existing.completedAt
            : body.completed
              ? nowIso
              : null,
        version: existing.version + 1,
        updatedAt: nowIso,
      });
      state.revision++;
      return existing;
    }
    return create(state, state.tasks, "task:" + body.id, body, {
      ...metadata,
      id: String(body.id),
      title,
      plannedOn:
        plannedOn === undefined ? beijingCalendar(now).today : plannedOn,
      dueOn: dueOn ?? null,
      projectId: projectId ?? null,
      completedAt: null,
    });
  }
  if (method === "GET" && !id) {
    const result = page(state, projectsByUpdate(state), search.get("cursor"));
    return { ...meta(state), projects: result.records, cursor: result.cursor };
  }
  const existing = state.projects.find((project) => project.id === id);
  if (method === "GET" && existing)
    return { ...existing, ...tasksBySearch(state, search, existing.id) };
  if (!creating && !existing) throw new HttpError(404, "NOT_FOUND");
  if (existing) checkVersion(state, existing, body);
  const name =
    body.name === undefined && existing
      ? existing.name
      : requiredText(body.name, "name").trim();
  const status = body.state ?? existing?.state ?? "not_started";
  if (typeof status !== "string" || !Object.hasOwn(projectStates, status))
    throw new HttpError(422, "INVALID_PROJECT", "state");
  const progress =
    body.progressNote === undefined
      ? (existing?.progressNote ?? null)
      : body.progressNote;
  if (progress !== null && typeof progress !== "string")
    throw new HttpError(422, "INVALID_PROJECT", "progressNote");
  const fields = {
    name,
    state: status as Project["state"],
    progressNote: progress?.trim() || null,
  };
  if (existing) {
    Object.assign(existing, {
      ...fields,
      version: existing.version + 1,
      updatedAt: nowIso,
    });
    state.revision++;
    return existing;
  }
  return create(state, state.projects, "project:" + body.id, body, {
    ...metadata,
    ...fields,
    id: String(body.id),
  });
}

export async function browserRequest(
  path: string,
  method = "GET",
  body: Record<string, unknown> = {},
) {
  const url = new URL(path, "https://workbench.invalid");
  const now = new Date();
  return withWorkspace(
    method !== "GET" && url.pathname !== "/data/restore/preview",
    (state) => {
      if (url.pathname === "/workspace") return meta(state);
      if (url.pathname === "/home") return home(state, url.searchParams, now);
      if (url.pathname === "/data/export") {
        const portable = <T extends { version: number; generation: number }>(
          record: T,
        ) => {
          const fields: Partial<T> = { ...record };
          delete fields.version;
          delete fields.generation;
          return fields as Omit<T, "version" | "generation">;
        };
        return {
          schemaVersion: 2,
          exportedAt: now.toISOString(),
          tasks: state.tasks.map(portable),
          projects: state.projects.map(portable),
          timeline: state.timeline,
          events: state.events,
        } satisfies ChronologyBackup;
      }
      if (
        url.pathname === "/data/restore/preview" ||
        url.pathname === "/data/restore"
      ) {
        const backup = browserBackup(body.backup);
        const counts = {
          schemaVersion: backup.schemaVersion,
          taskCount: backup.tasks.length,
          projectCount: backup.projects.length,
          timelineCount: backup.timeline.length,
          eventCount: backup.events.length,
        };
        if (url.pathname.endsWith("/preview"))
          return { ...counts, ...meta(state) };
        if (body.confirmed !== true)
          throw new HttpError(422, "RESTORE_CONFIRMATION_REQUIRED");
        if (body.revision !== state.revision)
          throw new HttpError(409, "RESTORE_PREVIEW_STALE");
        state.generation++;
        state.revision++;
        const identity = { generation: state.generation, version: 1 };
        state.tasks = backup.tasks.map((task) => ({ ...task, ...identity }));
        state.projects = backup.projects.map((project) => ({
          ...project,
          ...identity,
        }));
        state.timeline = backup.timeline;
        state.events = backup.events;
        state.creates = {};
        return { ...counts, ...meta(state) };
      }
      const match = /^\/(tasks|projects)(?:\/([^/]+))?$/.exec(url.pathname);
      if (!match) throw new HttpError(404, "NOT_FOUND");
      return records(
        state,
        match[1],
        match[2],
        url.searchParams,
        method,
        body,
        now,
      );
    },
  );
}
