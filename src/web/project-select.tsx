import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import type { Project } from "../shared/contracts";
import { request } from "./api";

export function ProjectSelect({
  value,
  onChange,
  filter = false,
}: {
  value: string;
  onChange?: (value: string) => void;
  filter?: boolean;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState(false);
  async function load() {
    setError(false);
    try {
      const rows: Project[] = [];
      let params = "";
      do {
        const page: { projects: Project[]; cursor: string | null } =
          await request("/projects" + params);
        rows.push(...page.projects);
        params = page.cursor
          ? "?cursor=" + encodeURIComponent(page.cursor)
          : "";
      } while (params);
      setProjects(rows);
    } catch {
      setError(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <label className="project-select">
      项目
      <span className="project-select-control">
        <select
          name="projectId"
          value={onChange ? value : undefined}
          defaultValue={onChange ? undefined : value}
          onChange={(event) => onChange?.(event.target.value)}
        >
          <option value="">{filter ? "所有项目" : "不关联项目"}</option>
          {value && !projects.some((project) => project.id === value) && (
            <option value={value}>当前项目</option>
          )}
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <ChevronDown className="project-select-chevron" aria-hidden="true" />
      </span>
      {error && (
        <span role="alert">
          无法读取项目。{" "}
          <button type="button" onClick={() => void load()}>
            重试读取
          </button>
        </span>
      )}
    </label>
  );
}
