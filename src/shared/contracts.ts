import type { CalendarEvent, TimelineRecord } from "./chronology";

export interface TaskSummary {
  id: string;
  title: string;
  plannedOn: string | null;
  dueOn: string | null;
  projectId: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  generation: number;
}

export const homeSections = [
  "todayTasks",
  "earlierTasks",
  "overdueTasks",
  "weekTasks",
  "completedTasks",
  "projects",
] as const;
export type HomeSection = (typeof homeSections)[number];

export interface HomeSnapshot {
  today: string;
  weekStart: string;
  weekEnd: string;
  revision: number;
  generation: number;
  todayTasks: TaskSummary[];
  earlierTasks: TaskSummary[];
  overdueTasks: TaskSummary[];
  weekTasks: TaskSummary[];
  completedTasks: TaskSummary[];
  projects: Project[];
  sections: Record<HomeSection, { count: number; cursor: string | null }>;
}

export const projectStates = {
  not_started: "未开始",
  in_progress: "进行中",
  waiting: "等待中",
  paused: "已暂停",
  done: "已完成",
} as const;

export interface Project {
  id: string;
  name: string;
  state: keyof typeof projectStates;
  progressNote: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  generation: number;
}

export type BackupTask = Omit<TaskSummary, "version" | "generation">;
export type BackupProject = Omit<Project, "version" | "generation">;

export interface WorkspaceBackup {
  schemaVersion: 1;
  exportedAt: string;
  tasks: BackupTask[];
  projects: BackupProject[];
}

export interface ChronologyBackup extends Omit<
  WorkspaceBackup,
  "schemaVersion"
> {
  schemaVersion: 2;
  timeline: TimelineRecord[];
  events: CalendarEvent[];
}

export interface RestorePreview {
  schemaVersion: 1 | 2;
  timelineCount?: number;
  eventCount?: number;
  taskCount: number;
  projectCount: number;
  revision: number;
}
