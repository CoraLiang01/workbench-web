import {
  CalendarDays,
  Clock3,
  Database,
  FolderOpen,
  House,
  ListChecks,
  Menu,
  type LucideIcon,
} from "lucide-react";
import { link, staticBuild, useRoute } from "./routing";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { matchWorkspaceRoute, workspaceRoutes } from "../shared/routes";
import { ChronologyPage } from "./chronology";
import { DataPage } from "./data";
import { ProjectPage } from "./projects";
import { TaskPage } from "./tasks";
import { Home } from "./home";
import { ThemeMenu } from "./theme-menu";
import { AccountGate, AccountMenu } from "./account";
import "lxgw-wenkai-screen-web/lxgwwenkaigbscreen/result.css";
import "./styles.css";
import "./workbench-shell.css";

const navigationIcons: Record<string, LucideIcon> = {
  "/": House,
  "/tasks": ListChecks,
  "/projects": FolderOpen,
  "/timeline": Clock3,
  "/calendar": CalendarDays,
};

function App() {
  const current = useRoute();
  const extraRoutes = staticBuild
    ? [
        { path: "/timeline", title: "时间轴" },
        { path: "/calendar", title: "日历" },
      ]
    : [];
  const page =
    matchWorkspaceRoute(current.pathname) ??
    extraRoutes.find(({ path }) => path === current.pathname);
  const routeKey = current.pathname + current.search;
  const [navOpen, setNavOpen] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  useEffect(() => {
    const show = () => setNeedsSignIn(true);
    window.addEventListener("workbench-sign-in", show);
    return () => window.removeEventListener("workbench-sign-in", show);
  }, []);

  return (
    <div className={staticBuild ? "workbench-shell" : undefined}>
      <header className="site-header">
        <div className="header-row workspace-width">
          <span className="brand">工作台</span>
          <button
            type="button"
            className="mobile-nav icon-label"
            aria-label={page ? "菜单，当前页：" + page.title : "菜单"}
            aria-expanded={navOpen}
            aria-controls="workspace-nav"
            onClick={() => setNavOpen(!navOpen)}
          >
            <Menu className="ui-icon" aria-hidden="true" />
            菜单
          </button>
          <nav id="workspace-nav" aria-label="工作台导航" data-open={navOpen}>
            {[...workspaceRoutes, ...extraRoutes].map(({ path, title }) => {
              const Icon = navigationIcons[path];
              return (
                <a
                  key={path}
                  href={link(path)}
                  aria-current={path === page?.path ? "page" : undefined}
                >
                  {staticBuild && (
                    <span className="nav-icon">
                      <Icon className="ui-icon" aria-hidden="true" />
                    </span>
                  )}
                  {title}
                </a>
              );
            })}
          </nav>
          <div className="header-actions">
            <ThemeMenu />
            {staticBuild ? (
              <a
                className="action-link account-menu icon-label"
                href={link("/data")}
                aria-current={current.pathname === "/data" ? "page" : undefined}
              >
                <Database className="ui-icon header-icon" aria-hidden="true" />
                数据
              </a>
            ) : (
              <details className="account-menu">
                <summary>账号</summary>
                <a href={link("/data")}>导出与恢复</a>
                <a href={link("/logout")}>退出</a>
              </details>
            )}
          </div>
          {staticBuild && <AccountMenu />}
        </div>
      </header>
      <main className="workspace-width">
        {needsSignIn && (
          <p role="alert">
            登录已失效。{" "}
            <a href={location.pathname + location.search}>重新登录</a>
          </p>
        )}
        {page?.path === "/" ? (
          <Home key={routeKey} />
        ) : page?.path === "/tasks" ? (
          <TaskPage key={routeKey} />
        ) : page?.path === "/projects" ? (
          <ProjectPage key={routeKey} />
        ) : current.pathname === "/data" ? (
          <DataPage key={routeKey} />
        ) : staticBuild &&
          (page?.path === "/timeline" || page?.path === "/calendar") ? (
          <ChronologyPage
            key={routeKey}
            kind={page.path === "/timeline" ? "timeline" : "events"}
            initialDate={new URLSearchParams(current.search).get("date")}
          />
        ) : (
          <>
            <h1>找不到页面</h1>
            <a href={link("/")}>返回首页</a>
          </>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  staticBuild ? (
    <AccountGate>
      <App />
    </AccountGate>
  ) : (
    <App />
  ),
);
