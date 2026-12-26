# 活动当天运行说明

当前线上形态：

- 观众页与主持人后台：GitHub Pages（`https://lin-xiaoyu-commits.github.io/gala-score/`）。
- 评分后端：活动电脑上的 Node 服务（`data/live.db`），不对公网直接开放，通过公网隧道给 GitHub Pages 前端调用。
- 观众只看到一个二维码：`/`（选部门 → 同一页给 7 个节目打分 → 一次提交）。
- 主持人后台：`/host`，密码在 `.env` 的 `ADMIN_PASSWORD`。
- 观众端不显示任何汇总或最终结果；后台数据只由主持人接口返回。

## 一键启动

双击项目根目录的 `start-gala.cmd`。它会打开一个控制台窗口并一直运行；关掉窗口会停止本机后端和公网隧道。

也可以由 Windows 登录任务自动启动：本机已注册名为 `GalaScoreEventGateway` 的计划任务（登录当前用户时自动运行同一份脚本）。如果该任务已在运行，再双击 `start-gala.cmd` 会提示已经启动，不会重复启动。

脚本日志：`logs/event-gateway.log`。后端和隧道日志同在 `logs/` 下。

## 这个步骤会做什么

`scripts/event-gateway.ps1` 是一个守护脚本：

1. 检查 `.env` 是否存在。
2. 在 `127.0.0.1:8789` 启动后端（`NODE_ENV=production`、`DATABASE_PATH=./data/live.db`、`CORS_ORIGIN=https://lin-xiaoyu-commits.github.io`、`PUBLIC_URL=https://lin-xiaoyu-commits.github.io/gala-score`）。
3. 启动公网隧道。优先 Tunnelmole；失败时依次尝试 localhost.run、Serveo。拿到公网 HTTPS 地址后写入 `gh-pages` 分支的 `api-config.json`。
4. 持续巡检：
   - 本地后端不通：重新启动 Node 进程（数据继续使用 `data/live.db`）。
   - 隧道进程退出或公网健康检查连续失败：重新建立隧道，取得新地址后再次自动更新 `api-config.json`。
   - 因此 GitHub Pages 和二维码地址不用变；只有部署在 `gh-pages` 分支里的隐藏后端地址会更新。
5. 查看日志：`Get-Content logs\event-gateway.log -Tail 30`。

到 GitHub Pages 读取新地址有约 30–60 秒传播时间；活动时如果刚发生隧道重连，请刷新页面。

## 必需的运行条件

- 活动电脑保持开机、登录当前 Windows 用户并联网；休眠/关机会让后端和隧道一起停止。
- `.env` 必须存在并设置 `ADMIN_PASSWORD`。当前后台密码见本机 `.env`，不要提交到仓库。
- 更新 `api-config.json` 需要一个有仓库写权限的 GitHub 凭据。脚本优先用环境变量 `GALA_GITHUB_TOKEN`；否则读取 Windows 凭据管理器里的 `GitHub - https://api.github.com/LIN-xiaoyu-commits`。如果换了电脑或凭据失效，先设置 `GALA_GITHUB_TOKEN`。
- 本机要能访问 npm 已安装的 `tunnelmole`（`npm install` 已写入依赖）；隧道服务本身还需要网络可达。免费隧道没有可用性保证，遇到服务限流时脚本会持续重试。
- 计划任务按当前用户配置；如果换电脑，可在项目根目录重新注册：

  ```powershell
  $project = (Get-Location).Path
  $script = Join-Path $project 'scripts\event-gateway.ps1'
  $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $script + '"')
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable
  Register-ScheduledTask -TaskName 'GalaScoreEventGateway' -Action $action -Trigger $trigger -Settings $settings -Force
  ```

## 已知限制

- GitHub Pages 只托管前端。后端必须由活动电脑上的守护脚本提供；电脑关闭、断网或隧道全部不可用时，二维码能打开前端但提交会失败。
- 免费隧道（Tunnelmole / localhost.run / Serveo）会自动重连，但它们不承诺稳定性；当前网络下曾出现限流、连接超时和地址轮换。重要活动建议把后端迁到有公网域名的云主机，或使用自己的稳定隧道/域名。
- 公网隧道地址变化后自动更新 `gh-pages` 里的配置；GitHub Pages 的 CDN 需要几十秒才能提供新配置，已经打开且未刷新的观众页面也会继续用旧地址，需要刷新。
- 数据在活动电脑的 `data/live.db`；重启后端不丢，换电脑前请先导出备份。
