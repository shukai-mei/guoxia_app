# Design

## Context

动机见 proposal.md。现状约束：Vue 3.5 + Vant 4.9 + TypeScript（无 Pinia，组件内 ref + localStorage 工具）；咨询页 `Consultation.vue` 现为预告卡片 + FAQ 折叠列表（卡片样式已按 UI 规范落地，作为关闭态保留）；`/api/ai` 的 Vite 代理已存在（feature/ai-vite-proxy 分支已提交）；axios 实例（`api/http.ts`）带 `X-Viewer-Identity`/admin token 拦截器与统一错误包装，但无流式能力；AI 服务事件协议已固定（meta/status/token/done/error，SSE 文本行）；小程序为 web-view 壳（H5 在 `https://www.qingtinkanfang.com/` 内运行），流式 fetch 兼容性未经验证。

## Goals / Non-Goals

**Goals:**
- 聊天 UI 开关化上线：开关关闭时与现状完全一致（预告卡片），开启即完整聊天体验，回滚零成本
- 流式协议消费稳健：按行状态机解析 SSE，容忍分片与空行；开发/生产同路径（相对路径 `/api/ai/...`）
- 管理端文档维护贴合现有「文本域整体编辑」页面形态，学习成本为零

**Non-Goals:**
- 不做非流式轮询兜底接口（若小程序走查发现流式不可用，回退方案需 guoxia-ai 新接口，另行 change）
- 不做聊天记录多端同步、消息已读状态、快捷问题菜单、Markdown 渲染（AI 输出按纯文本换行展示）
- 不做管理端开关 UI（中心侧 API-only，对齐 shelf-device-check 惯例）

## Decisions

### D1. 开关 fail-safe：默认预告卡片
`Consultation.vue` 加载时并行请求 `getFaq` + `getAiChatSwitch`；开关为 `true` 才挂载聊天面板，其余（false/接口失败/数据异常）一律渲染现有预告卡片。开关失败不单独报错（FAQ 错误态已覆盖页面错误）。预告卡片模板与样式原样保留，仅增加 `v-if/v-else` 分支，最小化回归面。
- 备选：默认聊天面板、开关只做紧急下架——与回滚预案（关开关即回退预告卡）冲突，否决。

### D2. 流式封装：原生 fetch + 行状态机，绕开 axios
新增 `api/aiChat.ts`：`sendChatMessage({ sessionId, message, signal, onMeta, onStatus, onToken, onDone, onError })`。用原生 `fetch('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal })` 读 `ReadableStream`，按 `\n` 切行维护缓冲（容忍跨 chunk 分片），解析 `event:` 与 `data:` 行分发回调；网络异常/非 2xx 归一为 `onError`。axios 拦截器不参与（流式响应无需统一 unwrap，且生产 nginx 同域同路径）。AI 服务不需要 `X-Viewer-Identity`（会话以 session_id 隔离），不携带该头。
- 备选：EventSource——POST 场景不适用；axios + responseType stream——拦截器侵入大，否决。

### D3. 会话标识：localStorage 单键 + 客户端 UUID
键 `ai-chat-session-id`，无则生成（复用 `identity.ts` 的伪 UUID 生成方式）。进入面板：有本地 id 先 `GET /api/ai/chat/{id}/history`（404 → 丢弃本地 id 视为新会话；其他错误 → 轻提示且仍可发消息、不携带旧 id）；「新对话」→ `DELETE /api/ai/chat/{id}`（失败仅提示，仍重置本地 id）+ 新 UUID + 清空列表。
- 备选：会话跟随 viewerIdentity 多会话列表——v1 无此需求，否决。

### D4. 消息渲染模型与中断
消息对象 `{ role: 'user' | 'assistant', content, sources?, error? }`。发送流程：push 用户气泡 + 空 AI 气泡 → `onToken` 追加 `content`（`ref` 数组内对象可变）→ `onDone(sources)` 标记来源 → `onError(message)` 若 AI 气泡无内容则转为错误气泡（文案为空时用固定转人工文案：提示稍后重试或致电客服 0755-36527999）。`onStatus` 在 AI 气泡旁渲染轻量状态行（如「正在查询房源…」），空则忽略。`onMeta` 回填服务端 session_id（服务端可能返回新会话）。发送中禁用输入与发送按钮；「停止」按钮触发 `AbortController.abort()`。滚动容器在消息增长时贴底。来源标注：FAQ 显示「参考：常见问题」，文档显示标题与章节，渲染于气泡下方小字。

### D5. 管理端文档页签：van-tabs + 弹层表单
`AdminContentConfig.vue` 增加 `van-tabs` 三页签（常见咨询问题 / 看房规则须知 / 政策文档）。文档页签：列表（标题 + 更新时间 + 编辑/删除入口）+「新建文档」按钮；编辑用 `van-popup` 弹层（标题 `van-field`、正文 `type="textarea"`，保存/删除按钮），前端校验标题非空 ≤100、正文非空 ≤20000 后提交；删除走 `showConfirmDialog`。docId 由前端生成（新建时 UUID），编辑沿用原 docId。页面现有 FAQ/须知保存流程不变。

### D6. 测试策略
- `Consultation.test.ts`：预告卡用例改为「开关关闭/开关接口失败」态（mock `getAiChatSwitch` 返回 false 或 reject）；新增「开关开启」渲染聊天面板用例（mock 历史 404）。
- `AiChatPanel` 单测：mock 全局 fetch 返回分段 `ReadableStream`（含跨 chunk 切行、error 事件、done+sources），断言逐字追加、来源渲染、错误转人工文案、中断行为。
- SSE 解析工具独立纯函数（`parseSseChunk` 状态机），单测覆盖分片/多事件一行/空行。

## Risks / Trade-offs

- [小程序 web-view（iOS WKWebView / Android X5）对 fetch 流式读取兼容性未验证] → 任务 4.2 走查前置验证；若不可用，回退方案为「AI 侧新增非流式分段接口 + 前端轮询」，需 guoxia-ai 另行 change，本 change 结构（onToken 回调）已兼容两种来源。
- [SSE 被中间层缓冲导致 token 事件迟滞] → 前端行状态机本身不依赖实时性；生产 nginx `proxy_buffering off` 属部署批次，开发 Vite 代理无缓冲问题。
- [AI 服务未部署时开关误开] → error 事件转人工文案兜底；开关开启属运维动作，中心侧 README/部署说明注明先确认 AI 服务就绪。
- [会话 id 丢失（清缓存）即丢历史] → 可接受（会话非资产，AI 侧 7 天清理）。
- [纯文本渲染不解析 Markdown] → v1 约定，AI 侧回答已按纯文本风格生成。

## Migration Plan

1. 前端部署：本 change 与中心侧同名 change 同批部署；`ai.chat.enabled` 默认关闭，部署后页面与现状一致（预告卡片）。
2. 灰度：中心侧开启开关（先 DAILY 走查，再 PRD 择机）→ 咨询页出现聊天面板。
3. 回滚：关闭开关即可恢复预告卡片；无需前端回滚。文档页签无开关（管理端功能，直接可用）。

## Open Questions

- AI 回答中的房源卡片跳转（点击回答跳转房源详情）v1 不做纯文本，观察使用数据后定。
- 小程序真机走查结论（任务 4.2）可能引出「轮询回退」新 change。
