---
level: Practice
layer: Model
purpose: AAF-146 工具统一中枢重构的技术任务
status: draft
version: 0.1.0
date: 2026-12-19
author: AaronZZH & Kiro
---

# 技术任务：工具统一中枢重构（AAF-146）

方案见 [工具引擎](../../../design/framework/engine/execution/tools.md)。除 #14601 外均为 🔴 高风险，开工前需 architect 出 `design.md` 并经人类审核，下列 #14602 起的拆分以设计结果为准。

## 任务列表

1. ✅ #14601 工具注册风险修复
   - `ToolRegistry.resolveForRole`：白名单为空返回空集（fail-closed）
   - `McpConnectionService`：按 Server 记录已注册工具名，断开时注销
   - `AgentScopeToolkitFactory`、`RegistryToolPortAdapter`：内置处理器按名惰性建索引
2. [ ] #14602 统一元数据契约
   - `ToolDescriptor`、`ToolProvider` / `ToolInvoker` SPI、版本化 `toolId` 与命名空间
   - `@AafTool` 注解替代各 Configuration 的 `registerMeta`
   - 目录覆盖层只能收紧；跨 Provider 重复 `toolId` fail-closed
3. [ ] #14603 唯一调用入口
   - `DefaultToolGateway` 拦截器化，迁移置信度、内容安全、积分
   - `ToolNode`、`ToolService` 改走网关，删除 `ToolCallDispatcher`、`ToolResolver`
4. [ ] #14604 扩展来源
   - MCP Provider：命名空间、健康检查、退避重连、`tools/list_changed`
   - 声明式 HTTP / OpenAPI Provider：凭证走 Vault，SSRF 与域名白名单
   - `ScriptExecutor` 并入 `SandboxPort`，容器沙箱后端
5. [ ] #14605 扩展能力
   - `LONG_RUNNING` 异步回传、`stream()` 进度事件
   - 工具集绑定与模式引用冻结展开、`tool_search` 按需加载
   - 只读结果缓存、OTel span

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->
