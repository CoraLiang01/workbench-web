import type { CalendarEvent, TimelineRecord } from "../shared/chronology";
import type { Project, TaskSummary } from "../shared/contracts";

export interface Workspace {
  revision: number;
  generation: number;
  projects: Project[];
  tasks: TaskSummary[];
  timeline: TimelineRecord[];
  events: CalendarEvent[];
  creates: Record<string, string>;
}

let opening: Promise<IDBDatabase> | undefined;

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(
      "personal-workbench:" +
        location.pathname.replace(/(?:index\.html)?\/?$/, "/"),
      1,
    );
    request.onupgradeneeded = () =>
      request.result.createObjectStore("workspace");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

export async function withLocalWorkspace<T>(
  write: boolean,
  run: (state: Workspace) => T,
) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(
      "workspace",
      write ? "readwrite" : "readonly",
    );
    const store = transaction.objectStore("workspace");
    const request = store.get("current");
    let result: T;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const state: Workspace = {
          timeline: [],
          events: [],
          revision: 0,
          generation: 1,
          projects: [],
          tasks: [],
          creates: {},
          ...request.result,
        };
        result = run(state);
        if (write) store.put(state, "current");
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () =>
      reject(
        failure ??
          transaction.error ??
          new Error("Workspace transaction aborted"),
      );
  });
}

export async function withWorkspace<T>(
  write: boolean,
  run: (state: Workspace) => T,
): Promise<T> {
  const { cloudEnabled, cloudWorkspace } = await import("./cloud-client");
  return cloudEnabled
    ? cloudWorkspace(write, run)
    : withLocalWorkspace(write, run);
}
