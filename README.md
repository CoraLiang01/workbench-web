# 个人工作台

可在浏览器中管理任务、截止和项目进展。每位访客的记录保存在当前浏览器的 IndexedDB。通过「数据」导出 JSON 备份，可在另一浏览器手动导入。

本地开发

```sh
npm ci
npm run dev
```

`npm run build` 生成 `dist/static`。公开站点由 GitHub Pages 发布仓库的 `docs/` 目录。更新网页时，将重新构建的文件同步到该目录，保留 `.nojekyll` 及第三方许可证。

应用源码采用 [MIT 许可证](LICENSE)。
