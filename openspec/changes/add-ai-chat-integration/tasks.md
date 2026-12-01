# Tasks

> 任务按依赖排序；配套后端改动在 guoxia_center 仓库同名 change，nginx 反代与 AI 服务部署另行批次。

## 1. API 层与流式基础

- [x] 1.1 `api/types.ts` 增加 `AiChatSwitch`、`KbDoc`、`ChatHistory`、`ChatMessage` 类型；`api/index.ts` 增加 `getAiChatSwitch`（GET /api/config/ai-chat）、`getChatHistory`（GET /api/ai/chat/{id}/history）、`clearChatSession`（DELETE /api/ai/chat/{id}）、`adminGetKbDocs` / `adminSaveKbDoc` / `adminDeleteKbDoc`，验证：单测（axios-mock-adapter）各接口路径与方法
- [x] 1.2 SSE 行状态机工具 `utils/sse.ts`：`parseSseChunk` 按行切分缓冲（容忍跨 chunk 分片、空行、`event:`/`data:` 行），验证：单测覆盖分片合并、多事件、异常行
- [x] 1.3 `api/aiChat.ts` 流式封装 `sendChatMessage`（原生 fetch POST /api/ai/chat，ReadableStream 驱动状态机，回调 onMeta/onStatus/onToken/onDone/onError，AbortSignal 支持，非 2xx 归一为 onError），验证：单测以 mock ReadableStream 覆盖全事件序列、中断与网络异常
- [x] 1.4 会话 id 工具（localStorage 读写/生成，复用 identity.ts 的 UUID 生成方式），验证：单测

## 2. 咨询页聊天面板

- [x] 2.1 `Consultation.vue` 开关分支：并行加载 FAQ 与开关，开启挂载聊天面板、关闭或开关接口失败渲染现有预告卡片（模板样式原样保留），验证：更新 `Consultation.test.ts`（关闭态预告卡、开关失败按关闭、开启态渲染面板）
- [x] 2.2 新增 `AiChatPanel.vue`：消息列表（用户/AI 气泡、来源标注、错误气泡）、输入框与发送（空消息不发送、发送中禁用）、停止按钮（AbortController）、空态欢迎语与「新对话」按钮、消息增长滚动贴底
- [x] 2.3 历史接线：进入面板拉取 `getChatHistory`（404 → 新会话；其他失败 → 轻提示且可发消息），本地会话 id 管理按 design D3，验证：单测恢复历史/404 新会话/失败不阻塞
- [x] 2.4 流式渲染接线：token 逐字追加、onStatus 状态行、onDone 渲染 sources、onError 错误气泡（空文案回退固定转人工文案含客服电话 0755-36527999）、onMeta 回填 session_id，验证：单测（mock fetch 流）覆盖完整回答/来源/错误转人工/中断
- [x] 2.5 「新对话」：DELETE 旧会话（失败仅提示）+ 新 UUID + 清空列表，验证：单测

## 3. 管理端政策文档页签

- [x] 3.1 `AdminContentConfig.vue` 改为 `van-tabs` 三页签（常见咨询问题/看房规则须知/政策文档），现有两页签内容与保存流程不变；文档页签：列表（标题+更新时间+编辑/删除）+「新建文档」按钮
- [x] 3.2 文档编辑弹层（`van-popup`：标题 `van-field` + 正文 textarea，新建生成 UUID docId、编辑沿用），前端校验标题非空 ≤100、正文非空 ≤20000，校验失败拦截提示且不提交
- [x] 3.3 文档保存/删除接线（保存成功 toast + 刷新列表；删除 `showConfirmDialog` 确认后调接口刷新；失败保留弹层内容），验证：单测列表回显/校验拦截/删除确认/失败保留

## 4. 走查与回归

- [x] 4.1 本地三步联调走查（中心 DAILY → guoxia-ai → vite）：开关开启聊天问答流式全事件、中心保存 FAQ 后 AI 即时可答、开关关闭恢复预告卡、管理端文档 CRUD 后 AI 检索到新文档（走查后已还原 DAILY 状态：测试 FAQ/文档删除、开关恢复关闭）
- [x] 4.2 小程序 web-view 走查：按用户决定暂缓（先只验证 H5；小程序壳指向生产 H5，功能未上生产，真机走查随生产部署批次补做）；流式不兼容回退方案已记录——轮询式需 guoxia-ai 新接口，另行 change
- [x] 4.3 全量回归：`npm run test`（368/368）与 `npm run build`（vue-tsc + vite）通过

## Workflow follow-up

- guoxia_center 同名 change（开关接口、kb docs 接口、内部语料接口）：apply 时协同执行。
- nginx `/api/ai/` 反代 + proxy_buffering off：生产部署批次。
- AI 服务生产部署（systemd、deploy 脚本、灰度）：另行排期。
- 本 change 归档：两侧生产验证通过后执行归档，将 delta 同步为主 spec。
