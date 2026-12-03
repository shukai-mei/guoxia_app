# Spec Delta

## Purpose

小二端 AI 评测控制台：展示评测报告的分层指标与案例明细，支持从失败案例钻取到对应 trace 的完整链路与多轮会话视图，全部数据经中心代理获取。

## ADDED Requirements

### Requirement: 评测报告列表与详情

小二端 SHALL 提供「AI 评测」入口展示评测报告列表（执行时间、模式、分层通过率、案例数）；点击报告 SHALL 进入详情页展示分层指标（L1 recall@k/MRR、L2 裁判分、L3 规则通过率）与案例列表（状态、分数、裁判原因、traceId 关联标记）。列表与详情数据 SHALL 经中心代理接口获取，前端不得直连 guoxia-ai。

#### Scenario: 查看报告列表

- **WHEN** 已登录小二打开 AI 评测页
- **THEN** 页面展示报告列表，含每次执行的通过率与案例数

#### Scenario: 查看报告详情

- **WHEN** 小二点击某份报告
- **THEN** 页面展示三层指标与案例明细，失败案例显示裁判原因

#### Scenario: 无报告数据

- **WHEN** 尚无任何评测报告或接口返回空列表
- **THEN** 页面展示空态提示，不报错

### Requirement: Trace 链路视图

小二端 SHALL 提供 trace 链路视图：按 traceId 展示节点时间线（guard/route/extract/loop 回合/synthesize/refuse）、每轮 LLM 调用明细（模型、token、耗时）与工具调用明细（检索查询与命中文档及 score、SQL 与结果行数）、汇总指标（loop 回合数、总 token、总耗时）。

#### Scenario: 查看单轮链路

- **WHEN** 小二打开某 traceId 的链路视图
- **THEN** 页面按执行顺序展示节点段、LLM 调用与工具调用明细及汇总指标

#### Scenario: 查看工具调用细节

- **WHEN** 链路上某轮存在检索或 SQL 工具调用
- **THEN** 页面可展开查看该次调用的查询文本、召回文档/score 或 SQL 与结果行数

### Requirement: 失败案例钻取与多轮会话

报告详情的失败案例 SHALL 提供「查看链路」入口，点击后以该案例的 traceId 打开链路视图；链路视图 SHALL 支持切换到同 session 的其他轮次（多轮会话视图），并标识当前查看的轮次。

#### Scenario: 失败案例跳转链路

- **WHEN** 小二在报告详情点击失败案例的「查看链路」
- **THEN** 页面以该案例 traceId 打开链路视图

#### Scenario: 同会话轮次切换

- **WHEN** 当前 trace 所属会话存在多轮
- **THEN** 页面提供轮次列表，可切换到同一会话的其他轮次查看其链路

#### Scenario: 无 traceId 的案例

- **WHEN** 某案例未关联 traceId（如 mock 执行）
- **THEN** 该案例不展示「查看链路」入口或入口置灰并提示无链路
