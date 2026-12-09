# 个人工作台

管理待办、项目、每日时间轴和日历。配置 Supabase 后，以邮箱密码登录，工作区按账号隔离存储在云端；手机和电脑登录同一账号，刷新后读取最新数据。旧浏览器数据保留，可在「数据」中预览并确认迁移。

当前免费项目使用默认邮件服务，仅支持 Supabase 项目团队邮箱接收验证/找回邮件；向任意邮箱开放注册需要配置自有 SMTP。注册仍需验证邮箱。

## 本地开发

```sh
npm ci
npm run dev
```

复制 `.env.cloud.example` 为 `.env.local`，配置项目 URL 和公开 publishable key。不要写入 service_role、secret key、数据库密码或 SMTP 凭据。未配置时为仅本机 IndexedDB 模式。数据库迁移见 `supabase/migrations/`。

`npm run build` 生成 `dist/static`。GitHub Pages 发布 `docs/`，保留 `.nojekyll` 和许可证。

应用源码采用 [MIT 许可证](LICENSE)。
