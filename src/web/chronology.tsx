import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  PencilLine,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { beijingCalendar } from "../shared/calendar";
import {
  actualDate,
  beijingTime,
  compareEntryTime,
  type EntryDraft,
} from "../shared/chronology";
import { HttpError } from "../shared/http-error";
import {
  readChronology,
  removeChronology,
  saveChronology,
  type ChronologyEntry,
  type EntryKind,
} from "./chronology-storage";
import { link, replaceRoute } from "./routing";

function newDraft(date: string, actual: boolean): EntryDraft {
  return {
    date,
    start: actual ? beijingTime(new Date()) : "",
    end: "",
    content: "",
    tag: "",
    notes: "",
  };
}

function content(entry: ChronologyEntry) {
  return "activity" in entry ? entry.activity : entry.title;
}

function dateLink(kind: EntryKind, date: string) {
  return (kind === "timeline" ? "/timeline" : "/calendar") + "?date=" + date;
}

export function ChronologyPage({
  kind,
  initialDate,
}: {
  kind: EntryKind;
  initialDate: string | null;
}) {
  const actual = kind === "timeline";
  const today = beijingCalendar(new Date()).today;
  const [date, setDate] = useState(actualDate(initialDate) ?? today);
  const [snapshot, setSnapshot] =
    useState<Awaited<ReturnType<typeof readChronology>>>();
  const [readFailed, setReadFailed] = useState(false);
  const [draft, setDraft] = useState(() => newDraft(date, actual));
  const [editing, setEditing] = useState<ChronologyEntry>();
  const [formOpen, setFormOpen] = useState(actual);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const submitLock = useRef(false);
  const readVersion = useRef(0);

  async function load() {
    const version = ++readVersion.current;
    try {
      const value = await readChronology(kind);
      if (version === readVersion.current) {
        setSnapshot(value);
        setReadFailed(false);
      }
    } catch {
      if (version === readVersion.current) setReadFailed(true);
    }
  }

  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      ++readVersion.current;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [kind]);

  function selectDate(value: string) {
    if (!actualDate(value) || submitLock.current) return;
    setDate(value);
    replaceRoute(dateLink(kind, value));
    setDraft((previous) =>
      editing ? newDraft(value, actual) : { ...previous, date: value },
    );
    if (editing) setFormOpen(actual);
    setEditing(undefined);
    setError("");
    setStatus("");
  }

  function openForm(entry?: ChronologyEntry) {
    setEditing(entry);
    setDraft(
      entry
        ? {
            date: entry.date,
            content: content(entry),
            start: entry.start ?? "",
            end: entry.end ?? "",
            tag: entry.tag,
            notes: "notes" in entry ? entry.notes : "",
          }
        : newDraft(date, actual),
    );
    setFormOpen(true);
    setError("");
    setStatus("");
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>("[name=content]")?.focus(),
    );
  }

  function dismiss() {
    setEditing(undefined);
    setDraft(newDraft(date, actual));
    setFormOpen(actual);
    setError("");
  }

  async function runWrite(action: () => Promise<void>, success: string) {
    if (submitLock.current) return;
    submitLock.current = true;
    setPending(true);
    setError("");
    setStatus("");
    try {
      await action();
      setStatus(success);
      await load();
    } catch (cause) {
      if (cause instanceof HttpError) {
        const errors: Record<string, string> = {
          date: "请选择有效的日期。",
          start: "请输入有效的开始时间。",
          end: "结束时间必须晚于开始时间。",
          content: "请填写事项内容。",
        };
        setError(errors[cause.field ?? ""] ?? "请核对输入后重试。");
      } else {
        setError(
          cause instanceof Error && cause.message.startsWith("记录已")
            ? cause.message
            : "无法保存变更。请重试。",
        );
      }
    } finally {
      submitLock.current = false;
      setPending(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runWrite(
      async () => {
        await saveChronology(kind, draft, editing);
        setDate(draft.date);
        replaceRoute(dateLink(kind, draft.date));
        setDraft(newDraft(draft.date, actual));
        setEditing(undefined);
        setFormOpen(actual);
      },
      actual ? "记录已保存。" : "日程已保存。",
    );
  }

  async function remove(entry: ChronologyEntry) {
    if (!window.confirm(`删除「${content(entry)}」？`)) return;
    await runWrite(
      async () => {
        await removeChronology(kind, entry);
        if (editing?.id === entry.id) dismiss();
      },
      actual ? "记录已删除。" : "日程已删除。",
    );
  }

  function change(field: keyof EntryDraft, value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError("");
  }

  const entries =
    snapshot?.entries
      .filter((entry) => entry.date === date)
      .sort(compareEntryTime) ?? [];
  const deadlines =
    snapshot?.deadlines.filter((task) => task.dueOn === date) ?? [];
  const editor = formOpen && (
    <form
      ref={form}
      className="chronology-editor"
      onSubmit={(event) => void save(event)}
    >
      <fieldset className="editor" disabled={pending}>
        <label>
          {actual ? "做了什么" : "事项标题"}
          <input
            name="content"
            required
            value={draft.content}
            onChange={(event) => change("content", event.target.value)}
          />
        </label>
        <div className="fields">
          {(!actual || editing) && (
            <label>
              {actual ? "所属日期" : "日程日期"}
              <input
                type="date"
                required
                value={draft.date}
                onChange={(event) => change("date", event.target.value)}
              />
            </label>
          )}
          <label>
            开始时间
            <input
              type="time"
              required={actual}
              value={draft.start}
              onChange={(event) => change("start", event.target.value)}
            />
          </label>
          <label>
            结束时间
            <input
              type="time"
              value={draft.end}
              onChange={(event) => change("end", event.target.value)}
            />
          </label>
          <label>
            分类标签
            <input
              value={draft.tag}
              onChange={(event) => change("tag", event.target.value)}
            />
          </label>
        </div>
        {!actual && (
          <label>
            备注
            <textarea
              value={draft.notes}
              rows={3}
              onChange={(event) => change("notes", event.target.value)}
            />
          </label>
        )}
        <div className="fields">
          <button className="icon-label" type="submit">
            {actual && !editing ? (
              <Plus className="ui-icon" aria-hidden="true" />
            ) : (
              <Save className="ui-icon" aria-hidden="true" />
            )}
            {actual ? (editing ? "保存记录" : "添加记录") : "保存日程"}
          </button>
          {(editing || !actual) && (
            <button type="button" className="quiet-button" onClick={dismiss}>
              取消
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );

  return (
    <section className="chronology-page">
      <header className="chronology-heading">
        <h1 className="icon-heading">
          {actual ? (
            <Clock3 className="heading-icon" aria-hidden="true" />
          ) : (
            <CalendarDays className="heading-icon" aria-hidden="true" />
          )}
          {actual ? "每日时间轴" : "日历"}
        </h1>
        {actual && (
          <div className="fields">
            <label>
              记录日期
              <input
                type="date"
                value={date}
                disabled={pending}
                onChange={(event) => selectDate(event.target.value)}
              />
            </label>
            <button
              className="quiet-button"
              type="button"
              disabled={pending}
              onClick={() => selectDate(today)}
            >
              今天
            </button>
          </div>
        )}
      </header>
      <div className={actual ? "timeline-sheet" : "calendar-layout"}>
        {!actual && (
          <MonthGrid
            date={date}
            today={today}
            snapshot={snapshot}
            onSelect={selectDate}
            pending={pending}
          />
        )}
        <section className={actual ? "timeline-body" : "calendar-agenda"}>
          {!actual && (
            <div className="agenda-heading">
              <h2>
                <time dateTime={date}>{monthDay(date)}</time>的日程
              </h2>
              {!formOpen && (
                <button
                  className="icon-label"
                  type="button"
                  onClick={() => openForm()}
                >
                  <CalendarPlus className="ui-icon" aria-hidden="true" />
                  添加日程
                </button>
              )}
            </div>
          )}
          {editor}
          <p role="status">{pending ? "正在保存…" : status}</p>
          {error && <p role="alert">{error}</p>}
          {readFailed ? (
            <p role="alert">
              无法读取记录。{" "}
              <button type="button" onClick={() => void load()}>
                重试
              </button>
            </p>
          ) : !snapshot ? (
            <p aria-busy="true">正在读取…</p>
          ) : (
            !entries.length && (
              <p className="chronology-empty">
                {actual ? "这天还没有时间记录。" : "这天还没有日程。"}
              </p>
            )
          )}
          {entries.length > 0 && (
            <ol
              className={actual ? "timeline-list" : "agenda-list"}
              aria-label={actual ? "时间记录" : "当日日程"}
            >
              {entries.map((entry) => (
                <li key={entry.id}>
                  <div className="entry-time">
                    {entry.start ? <time>{entry.start}</time> : "全天"}
                    {entry.end && (
                      <span className="entry-end">
                        至 <time>{entry.end}</time>
                      </span>
                    )}
                  </div>
                  <div className="entry-content">
                    <strong>{content(entry)}</strong>
                    {entry.tag && (
                      <span className="entry-tag">{entry.tag}</span>
                    )}
                    {"notes" in entry && entry.notes && <p>{entry.notes}</p>}
                  </div>
                  <div className="entry-actions">
                    <button
                      type="button"
                      className="quiet-button icon-label"
                      disabled={pending}
                      onClick={() => openForm(entry)}
                    >
                      <PencilLine className="ui-icon" aria-hidden="true" />
                      编辑
                    </button>
                    <button
                      type="button"
                      className="quiet-button icon-label"
                      disabled={pending}
                      onClick={() => void remove(entry)}
                    >
                      <Trash2
                        className="ui-icon danger-icon"
                        aria-hidden="true"
                      />
                      删除
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {deadlines.length > 0 && (
            <section className="deadline-list">
              <h3>任务截止</h3>
              <ul className="task-list">
                {deadlines.map((task) => (
                  <li key={task.id}>
                    <a href={link("/tasks/" + task.id)}>{task.title}</a>
                    {task.completedAt && (
                      <span className="task-meta">已完成</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!actual && (
            <a
              className="action-link icon-label"
              href={link(dateLink("timeline", date))}
            >
              <Clock3 className="ui-icon" aria-hidden="true" />
              查看当日时间轴
            </a>
          )}
        </section>
      </div>
    </section>
  );
}

function monthDay(value: string) {
  return Number(value.slice(5, 7)) + " 月 " + Number(value.slice(8)) + " 日";
}

function moveMonth(date: string, step: number) {
  const first = new Date(date.slice(0, 7) + "-01T00:00:00Z");
  first.setUTCMonth(first.getUTCMonth() + step);
  if (first.getUTCFullYear() < 1 || first.getUTCFullYear() > 9999) return;
  return first.toISOString().slice(0, 10);
}

function MonthGrid({
  date,
  today,
  snapshot,
  onSelect,
  pending,
}: {
  date: string;
  today: string;
  snapshot?: Awaited<ReturnType<typeof readChronology>>;
  onSelect: (date: string) => void;
  pending: boolean;
}) {
  const month = date.slice(0, 7);
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const length = last.getUTCDate();
  const cells = Math.ceil((offset + length) / 7) * 7;
  const counts = new Map<string, number>();
  for (const value of [
    ...(snapshot?.entries ?? []).map((entry) => entry.date),
    ...(snapshot?.deadlines ?? []).map((task) => task.dueOn!),
  ]) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const previous = moveMonth(date, -1);
  const next = moveMonth(date, 1);

  return (
    <section className="month-sheet" aria-labelledby="month-heading">
      <div className="month-toolbar">
        <h2 id="month-heading">
          {Number(month.slice(0, 4))} 年 {Number(month.slice(5))} 月
        </h2>
        <div className="fields">
          <button
            type="button"
            className="quiet-button icon-label"
            disabled={!previous || pending}
            onClick={() => previous && onSelect(previous)}
          >
            <ChevronLeft className="ui-icon" aria-hidden="true" />
            上月
          </button>
          <button
            type="button"
            className="quiet-button"
            disabled={pending}
            onClick={() => onSelect(today)}
          >
            今天
          </button>
          <button
            type="button"
            className="quiet-button icon-label"
            disabled={!next || pending}
            onClick={() => next && onSelect(next)}
          >
            下月
            <ChevronRight className="ui-icon" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="month-grid">
        {["一", "二", "三", "四", "五", "六", "日"].map((day) => (
          <span className="weekday" key={day}>
            周{day}
          </span>
        ))}
        {Array.from({ length: cells }, (_, index) => {
          const day = index - offset + 1;
          if (day < 1 || day > length)
            return <span className="blank-day" key={index} />;
          const value = month + "-" + String(day).padStart(2, "0");
          const count = counts.get(value);
          return (
            <button
              type="button"
              className="month-day"
              key={index}
              aria-label={value}
              aria-current={value === today ? "date" : undefined}
              aria-pressed={value === date}
              disabled={pending}
              onClick={() => onSelect(value)}
            >
              <time dateTime={value}>{day}</time>
              {count && (
                <span className="day-count" aria-label={count + " 项"}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
