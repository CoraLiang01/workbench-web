import {
  ClipboardList,
  Flag,
  FolderOpen,
  History,
  LoaderCircle,
  Plus,
  Square,
} from "lucide-react";
import { link, staticBuild } from "./routing";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  HomeSection,
  HomeSnapshot,
  TaskSummary,
} from "../shared/contracts";

import { ApiError, request, write } from "./api";

import { ProjectRows } from "./projects";
import { TaskDates, TaskMetadata, type TaskDraft } from "./tasks";
import { ProjectSelect } from "./project-select";

const longDate = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("zh-CN", {
  weekday: "long",
  timeZone: "UTC",
});

export function Home() {
  const [snapshot, setSnapshot] = useState<HomeSnapshot>();
  const [loading, setLoading] = useState(true);
  const [readFailed, setReadFailed] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [writeError, setWriteError] = useState("");
  const [invalidTitle, setInvalidTitle] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fields, setFields] = useState<Omit<TaskDraft, "title">>({
    plannedOn: null,
    dueOn: null,
    projectId: null,
  });
  const [planChanged, setPlanChanged] = useState(false);
  const [savedTask, setSavedTask] = useState<TaskSummary>();
  const submission = useRef<
    | (Partial<TaskDraft> & { id: string; title: string; generation: number })
    | undefined
  >(undefined);

  const refreshSequence = useRef(0);
  const [pendingTask, setPendingTask] = useState<string>();
  const taskWrite = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  async function refresh() {
    const sequence = ++refreshSequence.current;
    setLoading(true);
    setReadFailed(false);
    try {
      const home = await request<HomeSnapshot>("/home");
      if (sequence !== refreshSequence.current) return undefined;
      setSnapshot(home);
      return home;
    } catch {
      if (sequence === refreshSequence.current) setReadFailed(true);
      return undefined;
    } finally {
      if (sequence === refreshSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const millis = 86_400_000;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      timer = setTimeout(
        () => {
          update();
          schedule();
        },
        millis - ((Date.now() + 8 * 3_600_000) % millis),
      );
    }
    void refresh();
    schedule();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  async function complete(task: TaskSummary, control: HTMLButtonElement) {
    if (taskWrite.current) return;
    taskWrite.current = true;
    setPendingTask(task.id);
    setSaved("");
    setWriteError("");
    try {
      await write<TaskSummary>("/tasks/" + task.id, "PATCH", {
        completed: true,
        version: task.version,
        generation: task.generation,
      });
      if (document.activeElement === control) heading.current?.focus();
      await refresh();
      setSaved("已完成");
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.status === 409 ||
        error.status >= 500
      ) {
        const fresh = await request<TaskSummary>("/tasks/" + task.id).catch(
          () => undefined,
        );
        await refresh();
        if (fresh?.completedAt) {
          setSaved("已完成");
          return;
        }
      }
      setWriteError("无法确认任务完成。请重试。");
    } finally {
      setPendingTask(undefined);
      taskWrite.current = false;
    }
  }

  async function loadMore(section: HomeSection) {
    const active = snapshot;
    const cursor = active?.sections[section].cursor;
    if (!cursor || !active || loading) return;
    const sequence = ++refreshSequence.current;
    setLoading(true);
    setReadFailed(false);
    try {
      const params = new URLSearchParams({
        section,
        cursor,
        day: active.today,
      });
      const next = await request<HomeSnapshot>("/home?" + params);
      if (sequence === refreshSequence.current) {
        setSnapshot({
          ...active,
          [section]: [...active[section], ...next[section]],
          sections: { ...active.sections, [section]: next.sections[section] },
        });
      }
    } catch (error) {
      if (sequence !== refreshSequence.current) return;
      if (error instanceof ApiError && error.status === 409) await refresh();
      else setReadFailed(true);
    } finally {
      if (sequence === refreshSequence.current) setLoading(false);
    }
  }

  function more(section: HomeSection) {
    const pagination = snapshot?.sections[section];
    return (
      pagination?.cursor && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMore(section)}
        >
          加载更多（共 {pagination.count} 项）
        </button>
      )
    );
  }

  function taskList(tasks: TaskSummary[], empty: string) {
    return tasks.length ? (
      <ul className="task-list">
        {tasks.map((task) => (
          <li key={task.id} className="home-task">
            {!task.completedAt && (
              <button
                type="button"
                className="check-task"
                aria-label={"完成 " + task.title}
                aria-disabled={pendingTask !== undefined}
                onClick={(event) => void complete(task, event.currentTarget)}
              >
                {pendingTask === task.id ? (
                  <LoaderCircle
                    className="ui-icon pending-icon"
                    aria-hidden="true"
                  />
                ) : (
                  <Square className="ui-icon" aria-hidden="true" />
                )}
              </button>
            )}
            <div>
              <a href={link("/tasks/" + task.id + "?from=%2F")}>{task.title}</a>
              <TaskMetadata task={task} />
            </div>
          </li>
        ))}
      </ul>
    ) : (
      <p>{empty}</p>
    );
  }

  function finish(task: TaskSummary) {
    setSavedTask(task);
    setFields({ plannedOn: null, dueOn: null, projectId: null });
    setPlanChanged(false);
    submission.current = undefined;
    setTitle("");
    setSaved("已添加");
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || saving) return;
    setWriteError("");
    setInvalidTitle(false);
    setSaved("");
    if (!title.trim()) {
      setInvalidTitle(true);
      setWriteError("请输入任务标题。");
      return;
    }

    const input = submission.current ?? {
      id: crypto.randomUUID(),
      generation: snapshot?.generation ?? 1,
      title,
      ...(expanded
        ? {
            plannedOn: planChanged ? fields.plannedOn : undefined,
            dueOn: fields.dueOn,
            projectId: fields.projectId,
          }
        : {}),
    };
    submission.current = input;
    setSaving(true);
    try {
      const task = await request<TaskSummary>("/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(10_000),
      });
      finish(task);
      await refresh();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500) {
        const task = await request<TaskSummary>("/tasks/" + input.id).catch(
          () => undefined,
        );
        await refresh();
        if (task) {
          finish(task);
        } else {
          setWriteError("保存结果待确认。可用同一草稿重试。");
        }
      } else if (error.status === 422) {
        setInvalidTitle(true);
        setWriteError("请检查任务标题后重试。");
      } else if (error.status === 409) {
        submission.current = undefined;
        setWriteError("任务编号冲突。请重试。");
      } else {
        setWriteError("无法保存任务。请重试。");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {snapshot &&
        (staticBuild ? (
          <time
            className="calendar-day home-date-banner"
            dateTime={snapshot.today}
          >
            <strong>
              {longDate.format(new Date(snapshot.today + "T00:00:00Z"))}
            </strong>
            <span>
              {weekday.format(new Date(snapshot.today + "T00:00:00Z"))} ·
              北京时间
            </span>
          </time>
        ) : (
          <time className="calendar-day" dateTime={snapshot.today}>
            {snapshot.today} · 北京时间
          </time>
        ))}
      <div className="home-layout">
        <section className="panel home-main" aria-labelledby="today-heading">
          <h1
            className="icon-heading"
            id="today-heading"
            tabIndex={-1}
            ref={heading}
          >
            <ClipboardList className="heading-icon" aria-hidden="true" />
            今日待办
          </h1>
          <form className="quick-add" onSubmit={(event) => void add(event)}>
            <label>
              任务标题
              <input
                aria-describedby={writeError ? "write-error" : undefined}
                aria-invalid={invalidTitle || undefined}
                value={title}
                readOnly={saving}
                onChange={(event) => {
                  setTitle(event.target.value);
                  submission.current = undefined;
                  setSaved("");
                  setWriteError("");
                  setInvalidTitle(false);
                }}
              />
            </label>
            <button
              className="icon-label"
              disabled={saving || loading}
              type="submit"
            >
              <Plus className="ui-icon" aria-hidden="true" />
              添加任务
            </button>
            <details
              className="quick-fields"
              open={expanded}
              onToggle={(event) => {
                setExpanded(event.currentTarget.open);
                submission.current = undefined;
              }}
            >
              <summary>日期和项目</summary>
              {expanded && (
                <>
                  <TaskDates
                    draft={{
                      title,
                      ...fields,
                      plannedOn: planChanged
                        ? fields.plannedOn
                        : (snapshot?.today ?? null),
                    }}
                    onChange={(draft) => {
                      if (
                        draft.plannedOn !==
                        (planChanged
                          ? fields.plannedOn
                          : (snapshot?.today ?? null))
                      )
                        setPlanChanged(true);
                      setFields(draft);
                      submission.current = undefined;
                    }}
                  />
                  <ProjectSelect
                    value={fields.projectId ?? ""}
                    onChange={(projectId) => {
                      setFields({ ...fields, projectId: projectId || null });
                      submission.current = undefined;
                    }}
                  />
                </>
              )}
            </details>
          </form>
          <p role="status">{saving || pendingTask ? "保存中" : saved}</p>
          {savedTask &&
            saved === "已添加" &&
            savedTask.plannedOn !== snapshot?.today && (
              <a href={link("/tasks/" + savedTask.id + "?from=%2F")}>
                查看已添加任务
              </a>
            )}
          {writeError && (
            <p id="write-error" role="alert">
              {writeError}
            </p>
          )}
          {readFailed && (
            <>
              <p role="alert">无法读取今日待办。</p>
              <button
                type="button"
                disabled={saving}
                onClick={() => void refresh()}
              >
                重试读取
              </button>
            </>
          )}
          <div aria-busy={loading}>
            {loading && !snapshot && <p>正在加载今日待办…</p>}
            {snapshot && taskList(snapshot.todayTasks, "今天暂无待办。")}
            {more("todayTasks")}
          </div>
          {snapshot && (
            <>
              <section
                className="home-section"
                aria-labelledby="earlier-heading"
              >
                <h2 className="icon-heading" id="earlier-heading">
                  <History className="heading-icon" aria-hidden="true" />
                  此前未完成
                </h2>
                {taskList(snapshot.earlierTasks, "暂无此前未完成的待办。")}
                {more("earlierTasks")}
              </section>
              <details className="home-section">
                <summary>展开已完成</summary>
                {taskList(snapshot.completedTasks, "暂无已完成事项。")}
                {more("completedTasks")}
              </details>
            </>
          )}
        </section>
        {snapshot && (
          <aside className="home-side" aria-labelledby="deadlines-heading">
            <section className="panel deadline-panel">
              <h2 className="icon-heading" id="deadlines-heading">
                <Flag className="heading-icon" aria-hidden="true" />
                截止事项
              </h2>
              <h3>已过期</h3>
              {taskList(snapshot.overdueTasks, "暂无已过期事项。")}
              {more("overdueTasks")}
              <h3>本周</h3>
              {taskList(snapshot.weekTasks, "暂无本周截止事项。")}
              {more("weekTasks")}
            </section>
            <section
              className="panel project-overview"
              aria-labelledby="project-overview"
            >
              <h2 className="icon-heading" id="project-overview">
                <FolderOpen className="heading-icon" aria-hidden="true" />
                项目概况
              </h2>
              <ProjectRows projects={snapshot.projects} />
              {more("projects")}
            </section>
          </aside>
        )}
      </div>
    </>
  );
}
