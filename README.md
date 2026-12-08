# 个人工作台

可在浏览器中管理待办、项目、每日时间轴和日历。每个浏览器配置拥有独立的 IndexedDB 工作区。分享网址只分享应用。任务、项目、时间记录与日程存储在本机浏览器中。通过「数据」可以导出 JSON 备份，也可以在另一浏览器手动导入。

本地开发

```sh
npm ci
npm run dev
```

`npm run build` 生成 `dist/static`。公开站点由 GitHub Pages 发布仓库的 `docs/` 目录。更新网页时，将重新构建的文件同步到该目录，保留 `.nojekyll` 及第三方许可证。

应用源码采用 [MIT 许可证](LICENSE)。
