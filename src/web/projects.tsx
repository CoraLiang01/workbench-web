import { link, route, replaceRoute } from "./routing";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  projectStates,
  type Project,
  type TaskSummary,
} from "../shared/contracts";
import { ApiError, request, write } from "./api";
import { TaskMetadata } from "./tasks";

export function ProjectRows({ projects }: { projects: Project[] }) {
  return projects.length ? (
    <ul className="task-list">
      {projects.map((project) => (
        <li key={project.id}>
          <a href={link("/projects/" + project.id)}>{project.name}</a>
          <span className="project-state">{projectStates[project.state]}</span>
          {project.progressNote && (
            <p className="project-note">{project.progressNote}</p>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <p>暂无项目。</p>
  );
}

export function ProjectPage() {
  const id = route().pathname.split("/")[2];
  return id ? <ProjectEditor id={id} /> : <Projects />;
}

function Projects() {
  const [projects, setProjects] = useState<Project[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  async function load(next?: string) {
    setLoading(true);
    setError(false);
    try {
      const result = await request<{
        projects: Project[];
        cursor: string | null;
      }>("/projects" + (next ? "?cursor=" + encodeURIComponent(next) : ""));
      setProjects((previous) =>
        next ? [...(previous ?? []), ...result.projects] : result.projects,
      );
      setCursor(result.cursor);
    } catch (cause) {
      if (next && cause instanceof ApiError && cause.status === 409)
        await load();
      else setError(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="panel collection-page project-collection">
      <header className="page-heading">
        <h1>项目</h1>
        <a className="action-link primary-link" href={link("/projects/new")}>
          新建项目
        </a>
      </header>
      {error ? (
        <p role="alert">
          无法读取项目。 <button onClick={() => void load()}>重试读取</button>
        </p>
      ) : projects ? (
        <ProjectRows projects={projects} />
      ) : (
        <p aria-busy="true">正在加载项目…</p>
      )}
      {cursor && (
        <button disabled={loading} onClick={() => void load(cursor)}>
          加载更多项目
        </button>
      )}
    </section>
  );
}

type ProjectDraft = Pick<Project, "name" | "state" | "progressNote">;

function projectChanges(draft: ProjectDraft, project?: Project) {
  return {
    name:
      !project || draft.name !== project.name ? draft.name.trim() : undefined,
    state: !project || draft.state !== project.state ? draft.state : undefined,
    progressNote:
      !project || draft.progressNote !== project.progressNote
        ? draft.progressNote?.trim() || null
        : undefined,
  };
}

function ProjectEditor({ id }: { id: string }) {
  const [project, setProject] = useState<Project>();
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProjectDraft>({
    name: "",
    state: "not_started",
    progressNote: null,
  });
  const creationId = useRef(crypto.randomUUID());
  const [generation, setGeneration] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [readError, setReadError] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [conflict, setConflict] = useState(false);
  const isNew = id === "new" && !project;

  async function load(keepDraft = false) {
    setLoading(true);
    setReadError("");
    try {
      const fresh = await request<
        Project & { tasks: TaskSummary[]; cursor: string | null }
      >("/projects/" + (project?.id ?? id));
      setProject(fresh);
      setTasks(fresh.tasks);
      setCursor(fresh.cursor);
      const changes = projectChanges(draft, project);
      setDraft(
        keepDraft
          ? {
              name: changes.name ?? fresh.name,
              state: changes.state ?? fresh.state,
              progressNote:
                changes.progressNote === undefined
                  ? fresh.progressNote
                  : changes.progressNote,
            }
          : fresh,
      );
      setConflict(false);
      setError("");
    } catch (cause) {
      setReadError(
        cause instanceof ApiError && cause.status === 404
          ? "项目不存在。"
          : "无法读取项目。",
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

  function edit(fields: Partial<ProjectDraft>) {
    setDraft({ ...draft, ...fields });
    setSaved("");
    creationId.current = crypto.randomUUID();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || loading || conflict) return;
    setSaving(true);
    setError("");
    setSaved("");
    const changes = projectChanges(draft, project);
    const projectId = project?.id ?? creationId.current;
    function confirm(result: Project) {
      setProject(result);
      setDraft(result);
      if (isNew) replaceRoute("/projects/" + result.id);
      setSaved("已保存");
    }
    try {
      const result = await write<Project>(
        isNew ? "/projects" : "/projects/" + project?.id,
        isNew ? "POST" : "PATCH",
        {
          ...changes,
          id: projectId,
          version: project?.version,
          generation: project?.generation ?? generation,
        },
      );
      confirm(result);
    } catch (cause) {
      if (!(cause instanceof ApiError) || cause.status >= 500) {
        const fresh = await request<Project>("/projects/" + projectId).catch(
          () => undefined,
        );
        if (
          fresh &&
          (!project ||
            (fresh.generation === project.generation &&
              fresh.version === project.version + 1)) &&
          Object.entries(changes).every(
            ([key, value]) =>
              value === undefined || fresh[key as keyof ProjectDraft] === value,
          )
        ) {
          confirm(fresh);
          return;
        }
        setError("保存结果待确认。可用同一草稿重试。");
        return;
      }
      if (cause.status === 409 && isNew) {
        await loadGeneration();
        creationId.current = crypto.randomUUID();
        setError("项目编号或工作区已变化。草稿已保留，请核对后重试。");
        return;
      }
      const stale = cause instanceof ApiError && cause.status === 409 && !isNew;
      setConflict(stale);
      setError(
        stale
          ? "项目已更新。请读取最新版本，草稿会保留。"
          : "无法保存项目。请检查输入或重试。",
      );
    } finally {
      setSaving(false);
    }
  }

  async function loadMore() {
    setLoading(true);
    try {
      const page = await request<{
        tasks: TaskSummary[];
        cursor: string | null;
      }>(
        "/projects/" +
          project?.id +
          "?cursor=" +
          encodeURIComponent(cursor ?? ""),
      );
      setTasks([...tasks, ...page.tasks]);
      setCursor(page.cursor);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        await load(true);
        return;
      }
      setReadError("无法读取更多关联任务。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel">
      <a href={link("/projects")}>返回项目列表</a>
      <h1>{isNew ? "新建项目" : "项目详情"}</h1>
      {loading && <p aria-busy="true">正在加载项目…</p>}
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
      {(isNew || project) && (
        <form onSubmit={(event) => void save(event)}>
          <fieldset
            className="editor"
            disabled={loading || saving || (isNew && generation === undefined)}
          >
            <label>
              项目名称
              <input
                required
                value={draft.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            </label>
            <label>
              项目状态
              <select
                value={draft.state}
                onChange={(event) =>
                  edit({ state: event.target.value as Project["state"] })
                }
              >
                {Object.entries(projectStates).map(([state, label]) => (
                  <option key={state} value={state}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              当前进展
              <textarea
                value={draft.progressNote ?? ""}
                onChange={(event) =>
                  edit({ progressNote: event.target.value || null })
                }
              />
            </label>
            <button type="submit" disabled={conflict}>
              保存项目
            </button>
          </fieldset>
          <p role="status">{saving ? "保存中" : saved}</p>
          {error && <p role="alert">{error}</p>}
          {conflict && (
            <button type="button" onClick={() => void load(true)}>
              读取最新项目
            </button>
          )}
        </form>
      )}
      {project && (
        <section className="home-section">
          <h2>关联任务</h2>
          {tasks.length ? (
            <ul className="task-list">
              {tasks.map((task) => (
                <li key={task.id}>
                  <a
                    href={link(
                      "/tasks/" +
                        task.id +
                        "?from=" +
                        encodeURIComponent("/projects/" + project.id),
                    )}
                  >
                    {task.title}
                  </a>
                  <TaskMetadata task={task} />
                </li>
              ))}
            </ul>
          ) : (
            <p>暂无关联任务。</p>
          )}
          {cursor && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadMore()}
            >
              加载更多关联任务
            </button>
          )}
        </section>
      )}
    </section>
  );
}
