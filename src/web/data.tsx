import { Download, Upload } from "lucide-react";
import { link, staticBuild } from "./routing";
import { useState } from "react";
import type {
  ChronologyBackup,
  RestorePreview,
  WorkspaceBackup,
} from "../shared/contracts";
import { ApiError, request, write } from "./api";
import { cloudEnabled } from "./cloud-client";
import { readLocalBackup } from "./local-backup";

type Backup = WorkspaceBackup | ChronologyBackup;

export function DataPage() {
  const [candidate, setCandidate] = useState<{
    backup: Backup;
    preview: RestorePreview;
  }>();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function download() {
    setPending("正在导出…");
    setMessage("");
    setError("");
    try {
      const backup = await request<Backup>("/data/export");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "workbench-backup.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("已开始下载备份。");
    } catch {
      setError("无法导出数据。请重试。");
    } finally {
      setPending("");
    }
  }

  async function preview(file?: File) {
    setConfirmed(false);
    setCandidate(undefined);
    setMessage("");
    setError("");
    if (!file) return;
    setPending("正在校验文件…");
    try {
      if (!staticBuild && file.size > 1_000_000) throw new ApiError(413);
      const backup: Backup = JSON.parse(await file.text());
      const result = await write<RestorePreview>(
        "/data/restore/preview",
        "POST",
        { backup },
      );
      setCandidate({ backup, preview: result });
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 413
          ? "文件超过 1 MB。请选择较小的备份。"
          : cause instanceof SyntaxError ||
              (cause instanceof ApiError && cause.status === 422)
            ? staticBuild
              ? "备份文件无效。请选择从工作台导出的版本 1 或版本 2 文件。"
              : "备份文件无效。请选择从工作台导出的版本 1 文件。"
            : "无法校验文件。请重新选择后重试。",
      );
    } finally {
      setPending("");
    }
  }

  async function restore() {
    if (!candidate || !confirmed || pending) return;
    setPending("正在恢复数据…");
    setMessage("");
    setError("");
    try {
      const result = await write<RestorePreview>("/data/restore", "POST", {
        backup: candidate.backup,
        revision: candidate.preview.revision,
        confirmed,
      });
      const schedule =
        result.timelineCount || result.eventCount
          ? `另恢复 ${result.timelineCount ?? 0} 条时间记录和 ${result.eventCount ?? 0} 项日程。`
          : "";
      setMessage(
        `已恢复 ${result.taskCount} 条任务和 ${result.projectCount} 个项目。` +
          schedule,
      );
      setCandidate(undefined);
      setConfirmed(false);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? "预览后工作区已有变化。请重新选择文件并核对预览。"
          : "无法确认恢复结果。请查看当前工作区，再重新校验文件。",
      );
      setCandidate(undefined);
      setConfirmed(false);
    } finally {
      setPending("");
    }
  }

  return (
    <section className="panel">
      <h1>数据</h1>
      {staticBuild &&
        (cloudEnabled ? (
          <p>
            数据保存在当前账号的云端工作区。手机和电脑登录同一账号后，可读取同一份数据。
          </p>
        ) : (
          <p>数据保存在当前浏览器。换浏览器或设备前，请先下载备份。</p>
        ))}
      {cloudEnabled && (
        <section className="home-section">
          <h2>导入此浏览器原有数据</h2>
          <p>
            仅在这些本机记录属于你时导入。先预览并确认；导入会替换当前账号的云端工作区，不会清空本机原记录。
          </p>
          <button
            disabled={!!pending}
            onClick={async () => {
              try {
                const local = await readLocalBackup();
                await preview(
                  new File([JSON.stringify(local)], "local-workspace.json", {
                    type: "application/json",
                  }),
                );
              } catch {
                setError("无法读取本机原有数据，请重试。");
              }
            }}
          >
            预览本机数据
          </button>
        </section>
      )}
      <section>
        <h2>导出数据</h2>
        <button
          className="icon-label"
          disabled={!!pending}
          onClick={() => void download()}
        >
          <Download className="ui-icon" aria-hidden="true" />
          下载备份
        </button>
      </section>
      <section className="home-section">
        <h2>恢复数据</h2>
        <p>
          恢复会替换当前
          {cloudEnabled
            ? "账号的云端工作区全部数据"
            : staticBuild
              ? "工作区的全部数据"
              : "任务和项目"}
          。请先下载当前备份。
        </p>
        <label className="file-field">
          选择备份文件
          <input
            type="file"
            accept=".json,application/json"
            disabled={!!pending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              void preview(file);
            }}
          />
        </label>
        {!candidate && !pending && !message && <p>尚未选择备份文件。</p>}
        {candidate && (
          <div className="home-section">
            <p>
              备份版本 {candidate.preview.schemaVersion}，含{" "}
              {candidate.preview.taskCount} 条任务和{" "}
              {candidate.preview.projectCount} 个项目。
            </p>
            {staticBuild && (
              <p>
                {candidate.preview.schemaVersion === 1
                  ? "旧版备份没有时间记录和日程。恢复后这两个列表会清空。"
                  : `包含 ${candidate.preview.timelineCount ?? 0} 条时间记录和 ${candidate.preview.eventCount ?? 0} 项日程。`}
              </p>
            )}
            <label className="confirm-restore">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={!!pending}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              确认替换工作区中的全部任务和项目
              {staticBuild && "、时间记录和日程"}
            </label>
            <button
              className="icon-label"
              disabled={!confirmed || !!pending}
              onClick={() => void restore()}
            >
              <Upload className="ui-icon" aria-hidden="true" />
              恢复并替换
            </button>
          </div>
        )}
      </section>
      <p role="status">{pending || message}</p>
      {message.startsWith("已恢复") && <a href={link("/")}>返回首页</a>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
