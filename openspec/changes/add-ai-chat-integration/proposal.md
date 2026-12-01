# Proposal

## Why

guoxia-ai（AI 管家）已完成实现、本地联调通过，但咨询页仍是「即将上线」预告卡片，无真实聊天界面；中心侧新增政策文档类型后，管理端也没有维护入口。本 change 落地前端配套：开关控制的 AI 聊天界面（SSE 流式、会话历史、错误转人工）与管理端政策文档页签，并完成小程序 web-view 流式兼容走查，使 AI 问答对租客可用、对运营可维护。

## What Changes

- 咨询页聊天入口开关化：新增读取 `GET /api/config/ai-chat` 开关接口——开启时 SHALL 展示聊天面板，关闭或开关接口失败时 SHALL 保留现有「AI 管家」预告卡片（fail-safe，回滚即关开关）。
- AI 聊天面板：消息列表（用户/AI 气泡）+ 输入框 + 发送 + 新对话；发送后经 `POST /api/ai/chat` 以 fetch 流式（SSE）接收 `meta/status/token/done/error` 事件，token 逐字追加、`done` 渲染来源标注、`error` 展示错误与转人工引导（客服电话 0755-36527999）；发送中禁用输入、支持中断本次生成。
- 会话管理：`session_id` 存 localStorage；进入页面拉取历史 `GET /api/ai/chat/{session_id}/history`（404 视为全新会话）；「新对话」SHALL 清除会话（`DELETE /api/ai/chat/{session_id}`）并生成新会话。
- 管理端政策文档页签：咨询内容配置页增加「政策文档」页签——文档列表（标题、更新时间）、新建/编辑（标题+正文）、删除（确认弹窗），对接中心侧 `GET/PUT/DELETE /admin/api/kb/docs` 接口。
- 测试更新：`Consultation.test.ts` 预告卡断言改为「开关关闭态」用例；新增聊天流式渲染与文档页签单测。
- 小程序 web-view SSE 兼容走查（微信开发者工具/真机），异常时记录回退方案。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `consultation`: 咨询页新增 AI 聊天面板与会话行为（开关控制、流式渲染、历史与清除、错误转人工）；管理端咨询内容配置新增政策文档维护。

## Impact

- 前端代码：`Consultation.vue`（开关逻辑 + 聊天面板挂载）、新增 `AiChatPanel.vue` 与 SSE 解析工具、`api/index.ts`（开关/文档/历史接口）与流式 `sendChatMessage` 封装、`AdminContentConfig.vue`（文档页签）、`Consultation.test.ts` 与新增单测。
- 后端配套：guoxia_center 同名 change（开关接口、kb docs 接口、内部语料接口与变更通知）；guoxia-ai 已实现（`/api/ai/chat` 等接口契约固定）。
- 代理/部署：开发走 Vite proxy（`/api/ai` 规则已存在）；生产 nginx `/api/ai/` 反代另行批次，不在本 change。
- 小程序：web-view 内流式 fetch 走查验证；不兼容时回退方案（轮询式分段返回）需 guoxia-ai 新增接口，另行 change。
