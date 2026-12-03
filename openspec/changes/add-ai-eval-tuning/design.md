# Design

## Context

Vue3 + Vant4 前端；管理端页面平铺于 `src/views/admin/`，路由在 `src/router/index.ts` 平铺注册 `/admin/*`；AdminHome.vue 以 `entries` 数组渲染菜单入口 cell；API 封装集中在 `src/api/index.ts`（http 工具统一鉴权与错误处理），admin 登录态由 `utils/adminAuth` 维护。动机见 proposal.md。

## Goals / Non-Goals

**Goals:**
- 复用既有 admin 页面风格（van-nav-bar + van-cell-group inset）与 api/http 封装，零新依赖
- 链路视图以「可折叠时间线」呈现大 payload，默认收起、按需展开

**Non-Goals:**
- 不在前端做评测触发（评测在 guoxia-ai 线下 CLI 执行）
- 不做实时刷新/推送（进入页面时拉取一次，手动刷新）

## Decisions

### D1 页面与路由：3 个新页面 + 1 个菜单入口

- `AdminAiEvalReports.vue`：报告列表（`/admin/ai-evals`）
- `AdminAiEvalReportDetail.vue`：分层指标 + 案例列表（`/admin/ai-evals/:reportId`）
- `AdminTraceView.vue`：链路视图（`/admin/traces/:traceId`，支持 `?sessionId=` 关联多轮）
- AdminHome.vue `entries` 增加「AI 评测」入口（title「AI 评测」，desc「评测报告与对话链路」）

### D2 数据获取：api/index.ts 新增 evalApi

封装 5 个调用（报告列表/报告详情/trace 列表/trace 详情/session 轮次列表），全部走 `/admin/api/ai/*`（开发 Vite proxy 与生产 nginx 既有 `/api` 规则覆盖）。502 友好文案「AI 服务暂不可用」由 error 工具统一呈现。

### D3 链路视图渲染：可折叠时间线

trace 数据结构三层嵌套（节点段 → loop 回合 → LLM/工具调用明细）。渲染为三段式时间线：节点段首层常显（名称+耗时），LLM 调用行显模型/token/耗时、点击展开 prompt/completion（默认收起），工具调用行显查询摘要、点击展开完整入参与结果（检索文档 score、SQL 行数）。汇总指标（loop 回合、总 token、总耗时）置于顶部。大文本用 `<details>` 式折叠 + 「复制」按钮，避免一次渲染全部。

### D4 多轮会话与钻取入口

- trace 视图若带 sessionId（或从 trace 详情回查），顶部渲染该 session 轮次 tabs（getSessionTraces），切换即加载对应轮次链路并高亮当前轮
- 报告详情案例行的「查看链路」：案例有 traceId 时可点跳 `/admin/traces/{traceId}?sessionId=...`；无 traceId 时置灰并提示（mock 执行无链路）

### D5 空态与错误

报告列表空态（「暂无评测报告」）；报告接口 502 显示友好错误可重试；traceId 不存在（404）显示「链路不存在或已过期」返回提示。

## Risks / Trade-offs

- [大 JSON 渲染性能] → 默认收起 + 按需展开 + 复制原文，不整树展开
- [上游未就绪（部署顺序未到）] → 502 友好提示兜底，页面不白屏
- [裁判原因/长文本排版] → 行内截断 + 展开查看

## Migration Plan

- 纯前端新增页面与路由，无既有页面改动风险；部署顺序 guoxia-ai → center → app
- 回滚：移除菜单入口与路由即可

## Open Questions

（无；视觉细节实施时沿用现有 admin 页面样式统一）
