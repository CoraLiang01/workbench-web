import { link, staticBuild, useRoute } from "./routing";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { matchWorkspaceRoute, workspaceRoutes } from "../shared/routes";
import { DataPage } from "./data";
import { ProjectPage } from "./projects";
import { TaskPage } from "./tasks";
import { Home } from "./home";
import "./styles.css";

function App() {
  const current = useRoute();
  const page = matchWorkspaceRoute(current.pathname);
  const routeKey = current.pathname + current.search;
  const [navOpen, setNavOpen] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  useEffect(() => {
    const show = () => setNeedsSignIn(true);
    window.addEventListener("workbench-sign-in", show);
    return () => window.removeEventListener("workbench-sign-in", show);
  }, []);

  return (
    <>
      <header className="site-header">
        <div className="header-row workspace-width">
          <span className="brand">工作台</span>
          <button
            type="button"
            className="mobile-nav"
            aria-expanded={navOpen}
            aria-controls="workspace-nav"
            onClick={() => setNavOpen(!navOpen)}
          >
            菜单{page ? " · " + page.title : ""}
          </button>
          <nav id="workspace-nav" aria-label="工作台导航" data-open={navOpen}>
            {workspaceRoutes.map(({ path, title }) => (
              <a
                key={path}
                href={link(path)}
                aria-current={path === page?.path ? "page" : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
          {staticBuild ? (
            <a className="action-link account-menu" href={link("/data")}>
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
        ) : (
          <>
            <h1>找不到页面</h1>
            <a href={link("/")}>返回首页</a>
          </>
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
