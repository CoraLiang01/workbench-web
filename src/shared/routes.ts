export const workspaceRoutes = [
  { path: "/", title: "首页" },
  { path: "/tasks", title: "任务" },
  { path: "/projects", title: "项目" },
] as const;

export function matchWorkspaceRoute(pathname: string) {
  return workspaceRoutes.find(
    ({ path }) =>
      path === pathname ||
      (path !== "/" &&
        pathname.startsWith(path + "/") &&
        /^[^/]+$/.test(pathname.slice(path.length + 1))),
  );
}
