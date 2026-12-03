# Proposal

## Why

AI 调优目前只能看 CLI 报告数字，失败案例无法直观钻取链路细节。本 change 在小二端新增 AI 评测控制台：报告列表 → 失败案例 → 按 traceId 打开链路图（节点/工具调用/token/多轮会话），使运营/开发可自助定位问题环节，形成「跑评测 → 看失败 → 钻链路 → 调参重跑」的调优闭环。

## What Changes

- 小二端新增「AI 评测」菜单页：评测报告列表（时间、层级、通过率、案例数），点击进入报告详情；复用 admin-auth 登录态与现有管理端布局。
- 报告详情：分层指标（L1 recall@k/MRR、L2 裁判分、L3 规则通过率）+ 案例列表（状态/分数/裁判原因），失败案例提供「查看链路」入口跳 trace。
- Trace 链路视图：按 traceId 展示节点时间线（guard/route/extract/loop 回合/synthesize/refuse）、每轮 LLM 调用明细（token/耗时）、工具调用明细（检索文档与 score、SQL 与行数）；支持从单条 trace 切换到同 session 的其他轮次（多轮会话视图）。
- 全部取数走 guoxia_center 代理接口（`/admin/api/ai/*`），前端不直连 guoxia-ai。

## Capabilities

### New Capabilities

- `ai-eval-console`: 小二端 AI 评测控制台——报告列表与详情、分层指标展示、失败案例钻取、trace 链路与多轮会话视图。

### Modified Capabilities

（无）

## Impact

- 前端代码：新增 `views/admin` 下评测控制台页面（报告列表/报告详情/trace 链路视图组件）、路由与菜单注册、api 封装（`/admin/api/ai/*`）、配套单测。
- 后端配套：guoxia_center 同名 change（查询代理接口）；guoxia-ai 同名 change（trace 采集与评测引擎，接口契约以该 change 为准）。
- 代理/部署：开发走 Vite proxy（`/api` 规则已存在）；生产 nginx 无反代变更（走既有 `/api` 通道）。
- 权限：管理端页面仅登录小二可见，接口鉴权由中心侧 admin-auth 保证。
