import type { ChronologyBackup } from "../shared/contracts";
import { withLocalWorkspace } from "./browser-storage";

export function readLocalBackup(): Promise<ChronologyBackup> {
  return withLocalWorkspace(false, (state) => {
    function portable<T extends { version: number; generation: number }>(
      record: T,
    ) {
      const fields: Partial<T> = { ...record };
      delete fields.version;
      delete fields.generation;
      return fields as Omit<T, "version" | "generation">;
    }
    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      projects: state.projects.map(portable),
      tasks: state.tasks.map(portable),
      timeline: state.timeline,
      events: state.events,
    };
  });
}
