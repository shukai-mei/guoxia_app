# Tasks

## 1. 路由菜单与 API 封装

- [ ] 1.1 路由注册 3 条（`/admin/ai-evals`、`/admin/ai-evals/:reportId`、`/admin/traces/:traceId`）并在 AdminHome.vue `entries` 增加「AI 评测」入口；验证 admin 登录后菜单可见、三个页面可跳转
- [ ] 1.2 api/index.ts 新增 evalApi 封装（报告列表/报告详情/trace 列表/trace 详情/session 轮次列表），单测覆盖请求路径与 502/404 错误映射

## 2. 报告列表与详情

- [ ] 2.1 实现 `AdminAiEvalReports.vue`：报告列表（时间/模式/通过率/案例数）、空态「暂无评测报告」、502 友好错误可重试；单测覆盖列表渲染、空态与错误态
- [ ] 2.2 实现 `AdminAiEvalReportDetail.vue`：分层指标卡片（L1 recall@k/MRR、L2 裁判分、L3 规则通过率）+ 案例列表（状态/分数/裁判原因截断展开）；单测覆盖指标与案例渲染、裁判原因展开

## 3. Trace 链路视图

- [ ] 3.1 实现 `AdminTraceView.vue`：汇总指标（loop 回合/总 token/总耗时）+ 节点时间线 + LLM 调用明细（模型/token/耗时，prompt/completion 折叠展开与复制）+ 工具调用明细（检索 query/文档 score、SQL 行数）；单测以 mock trace 数据覆盖三层结构渲染与折叠展开
- [ ] 3.2 会话轮次切换：trace 视图顶部 session 轮次 tabs（来自 session 轮次列表接口）、切换加载对应轮次并高亮当前轮；单测覆盖多轮切换
- [ ] 3.3 失败案例钻取：报告详情案例行「查看链路」按 traceId 跳转（无 traceId 置灰并提示）；单测覆盖入口状态

## 4. 集成走查

- [ ] 4.1 浏览器走查（联调或 mock 数据）：报告列表 → 详情 → 失败案例跳链路 → 多轮切换 → 空态/404/502 错误态逐项验证，与设计稿/规格逐条对照
