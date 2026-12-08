import { link, route, replaceRoute, filterRoute } from "./routing";
import { useEffect, useState, type FormEvent } from "react";
import type { TaskSummary } from "../shared/contracts";
import { ApiError, request, write } from "./api";
import { ProjectSelect } from "./project-select";

export type TaskDraft = Pick<
  TaskSummary,
  "title" | "plannedOn" | "dueOn" | "projectId"
>;
const emptyTask: TaskDraft = {
  title: "",
  plannedOn: null,
  dueOn: null,
  projectId: null,
};

export function TaskDates({
  draft,
  onChange,
  invalidField,
}: {
  draft: TaskDraft;
  onChange: (draft: TaskDraft) => void;
  invalidField?: string;
}) {
  return (
    <div className="fields">
      <label>
        计划处理日
        <input
          type="date"
          aria-invalid={invalidField === "plannedOn" || undefined}
          value={draft.plannedOn ?? ""}
          onChange={(event) =>
            onChange({ ...draft, plannedOn: event.target.value || null })
          }
        />
        {invalidField === "plannedOn" && (
          <span role="alert">请检查计划处理日。</span>
        )}
      </label>
      <label>
        截止日
        <input
          type="date"
          aria-invalid={invalidField === "dueOn" || undefined}
          value={draft.dueOn ?? ""}
          onChange={(event) =>
            onChange({ ...draft, dueOn: event.target.value || null })
          }
        />
        {invalidField === "dueOn" && <span role="alert">请检查截止日。</span>}
      </label>
    </div>
  );
}

export function TaskPage() {
  const id = route().pathname.split("/")[2];
  return id ? <TaskEditor id={id} /> : <TaskList />;
}

function TaskList() {
  const params = new URLSearchParams(route().search);
  const [tasks, setTasks] = useState<TaskSummary[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const source = encodeURIComponent("/tasks" + route().search);

  async function load(next?: string) {
    setPending(true);
    setError("");
    try {
      const search = new URLSearchParams(params);
      if (next) search.set("cursor", next);
      const page = await request<{
        tasks: TaskSummary[];
        cursor: string | null;
      }>("/tasks?" + search);
      setTasks((previous) =>
        next ? [...(previous ?? []), ...page.tasks] : page.tasks,
      );
      setCursor(page.cursor);
    } catch (cause) {
      if (next && cause instanceof ApiError && cause.status === 409) {
        await load();
        return;
      }
      setError("无法读取任务。");
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function reopen(task: TaskSummary) {
    setPending(true);
    setMessage("");
    setError("");
    try {
      await write("/tasks/" + task.id, "PATCH", {
        completed: false,
        version: task.version,
        generation: task.generation,
      });
      await load();
      setMessage("已撤销完成");
    } catch (cause) {
      const fresh = await request<TaskSummary>("/tasks/" + task.id).catch(
        () => undefined,
      );
      if (fresh && !fresh.completedAt) {
        await load();
        setMessage("已撤销完成");
      } else {
        if (cause instanceof ApiError && cause.status === 409) await load();
        setError("无法撤销完成。请重试。");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel collection-page task-collection">
      <header className="page-heading">
        <h1>任务</h1>
        <a
          className="action-link primary-link"
          href={link("/tasks/new?from=" + source)}
        >
          新建任务
        </a>
      </header>
      <form
        action="/tasks"
        onSubmit={filterRoute}
        className="fields task-filters"
      >
        <label>
          搜索标题
          <input
            type="search"
            name="query"
            defaultValue={params.get("query") ?? ""}
          />
        </label>
        <ProjectSelect filter value={params.get("projectId") ?? ""} />
        <label>
          完成状态
          <select name="status" defaultValue={params.get("status") ?? "all"}>
            <option value="all">全部</option>
            <option value="pending">未完成</option>
            <option value="completed">已完成</option>
          </select>
        </label>
        <button type="submit">筛选</button>
        {route().search && (
          <a className="action-link" href={link("/tasks")}>
            清除筛选
          </a>
        )}
      </form>
      <p role="status">{pending && tasks ? "处理中" : message}</p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button disabled={pending} onClick={() => void load()}>
            重试读取
          </button>
        </p>
      )}
      {!tasks && !error && <p aria-busy="true">正在加载任务…</p>}
      {tasks &&
        (tasks.length ? (
          <ul className="task-list">
            {tasks.map((task) => (
              <li key={task.id}>
                <a href={link("/tasks/" + task.id + "?from=" + source)}>
                  {task.title}
                </a>
                <TaskMetadata task={task} />
                {task.completedAt && (
                  <button disabled={pending} onClick={() => void reopen(task)}>
                    撤销完成
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>{route().search ? "没有符合条件的任务。" : "暂无任务。"}</p>
        ))}
      {cursor && (
        <button disabled={pending} onClick={() => void load(cursor)}>
          加载更多任务
        </button>
      )}
    </section>
  );
}

export function TaskMetadata({ task }: { task: TaskSummary }) {
  return (
    <span className="task-meta">
      {task.plannedOn && (
        <span>
          计划 <time dateTime={task.plannedOn}>{task.plannedOn}</time>
        </span>
      )}
      {task.dueOn && (
        <span>
          截止 <time dateTime={task.dueOn}>{task.dueOn}</time>
        </span>
      )}
      {task.completedAt && <span>已完成</span>}
    </span>
  );
}

function taskChanges(draft: TaskDraft, record?: TaskSummary) {
  return {
    projectId:
      !record || record.projectId !== draft.projectId
        ? draft.projectId
        : undefined,
    title:
      !record || record.title !== draft.title ? draft.title.trim() : undefined,
    plannedOn:
      !record || record.plannedOn !== draft.plannedOn
        ? draft.plannedOn
        : undefined,
    dueOn: !record || record.dueOn !== draft.dueOn ? draft.dueOn : undefined,
  };
}

function TaskEditor({ id }: { id: string }) {
  const [record, setRecord] = useState<TaskSummary>();
  const [draft, setDraft] = useState<TaskDraft>(emptyTask);
  const [creationId, setCreationId] = useState(() => crypto.randomUUID());
  const [generation, setGeneration] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [message, setMessage] = useState("");
  const [writeError, setWriteError] = useState("");
  const [saving, setSaving] = useState(false);
  const [invalidField, setInvalidField] = useState("");
  const [conflict, setConflict] = useState(false);
  const isNew = id === "new" && !record;

  async function load(keepDraft = false) {
    setLoading(true);
    setReadError("");
    try {
      const task = await request<TaskSummary>("/tasks/" + (record?.id ?? id));
      setRecord(task);
      const changes = taskChanges(draft, record);
      setDraft(
        keepDraft
          ? {
              title: changes.title ?? task.title,
              projectId:
                changes.projectId === undefined
                  ? task.projectId
                  : changes.projectId,
              plannedOn:
                changes.plannedOn === undefined
                  ? task.plannedOn
                  : changes.plannedOn,
              dueOn: changes.dueOn === undefined ? task.dueOn : changes.dueOn,
            }
          : task,
      );
      setConflict(false);
      setWriteError("");
    } catch (error) {
      setReadError(
        error instanceof ApiError && error.status === 404
          ? "任务不存在。"
          : "无法读取任务。",
      );
    } finally {
      setLoading(false);
    }
  }

  async function loadGeneration() {
    setLoading(true);
    setReadError("");
    try {
      const meta = await request<{ generation: number }>("/workspace");
      setGeneration(meta.generation);
    } catch {
      setReadError("无法读取工作区。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (id !== "new") void load();
    else void loadGeneration();
  }, [id]);

  function edit(fields: TaskDraft) {
    setDraft(fields);
    setInvalidField("");
    setMessage("");
    setCreationId(crypto.randomUUID());
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading || conflict) return;
    setWriteError("");
    setMessage("");
    if (!draft.title.trim()) {
      setInvalidField("title");
      return;
    }
    setInvalidField("");
    setSaving(true);
    const taskId = record?.id ?? creationId;
    const changes = taskChanges(draft, record);
    function confirm(task: TaskSummary) {
      setRecord(task);
      setDraft(task);
      if (isNew) replaceRoute("/tasks/" + task.id + route().search);
      setMessage("已保存");
    }
    try {
      const task = await write<TaskSummary>(
        isNew ? "/tasks" : "/tasks/" + taskId,
        isNew ? "POST" : "PATCH",
        {
          ...changes,
          id: taskId,
          version: record?.version,
          generation: record?.generation ?? generation,
        },
      );
      confirm(task);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500) {
        const fresh = await request<TaskSummary>("/tasks/" + taskId).catch(
          () => undefined,
        );
        if (
          fresh &&
          (!record ||
            (fresh.generation === record.generation &&
              fresh.version === record.version + 1)) &&
          Object.entries(changes).every(
            ([key, value]) =>
              value === undefined || fresh[key as keyof TaskDraft] === value,
          )
        ) {
          confirm(fresh);
          return;
        }
        setWriteError("保存结果待确认。可用同一草稿重试。");
        return;
      }
      if (error.status === 422 && error.field) {
        setInvalidField(error.field);
        return;
      }
      if (error.status === 409 && isNew) {
        await loadGeneration();
        setCreationId(crypto.randomUUID());
        setWriteError("任务编号或工作区已变化。草稿已保留，请核对后重试。");
        return;
      }
      const stale = error instanceof ApiError && error.status === 409 && !isNew;
      setConflict(stale);
      setWriteError(
        stale
          ? "任务已更新。请读取最新版本，草稿会保留。"
          : "无法保存任务。请检查输入或重试。",
      );
    } finally {
      setSaving(false);
    }
  }

  const source = new URLSearchParams(route().search).get("from");
  const back =
    source?.startsWith("/tasks?") ||
    source === "/" ||
    /^\/projects\/[a-f0-9-]+$/i.test(source ?? "")
      ? source!
      : "/tasks";
  return (
    <section className="panel">
      <a href={link(back)}>
        返回
        {back === "/"
          ? "首页"
          : back.startsWith("/projects/")
            ? "项目"
            : "任务列表"}
      </a>
      <h1>{isNew ? "新建任务" : "任务详情"}</h1>
      {readError && (
        <p role="alert">
          {readError}{" "}
          <button
            onClick={() => void (isNew ? loadGeneration() : load(conflict))}
          >
            重试读取
          </button>
        </p>
      )}
      {loading && <p aria-busy="true">正在加载任务…</p>}
      {(isNew || record) && (
        <form onSubmit={(event) => void save(event)}>
          <fieldset
            className="editor"
            disabled={saving || loading || (isNew && generation === undefined)}
          >
            <label>
              任务标题
              <input
                aria-invalid={invalidField === "title" || undefined}
                value={draft.title}
                onChange={(event) =>
                  edit({ ...draft, title: event.target.value })
                }
                required
              />
              {invalidField === "title" && (
                <span role="alert">请输入任务标题。</span>
              )}
            </label>
            <TaskDates
              draft={draft}
              onChange={edit}
              invalidField={invalidField}
            />
            <ProjectSelect
              value={draft.projectId ?? ""}
              onChange={(projectId) =>
                edit({ ...draft, projectId: projectId || null })
              }
            />
            {draft.projectId && (
              <a href={link("/projects/" + draft.projectId)}>查看关联项目</a>
            )}
            {invalidField === "projectId" && (
              <p role="alert">关联项目已不存在。请选择其他项目或清除关联。</p>
            )}
            <button type="submit" disabled={conflict}>
              保存任务
            </button>
          </fieldset>
          <p role="status">{saving ? "保存中" : message}</p>
          {writeError && <p role="alert">{writeError}</p>}
          {conflict && (
            <button type="button" onClick={() => void load(true)}>
              读取最新任务
            </button>
          )}
        </form>
      )}
    </section>
  );
}
