package com.xuejiai.aaf.module.ai.chat.service;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.enums.chat.ConversationStatusEnum;
import com.xuejiai.aaf.common.enums.chat.ConversationTypeEnum;
import com.xuejiai.aaf.common.enums.chat.MessageSenderTypeEnum;
import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.credit.AiUsageRecordRepository;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.framework.security.authorization.RelationPermissionWriter;
import com.xuejiai.aaf.module.ai.chat.vo.ChatMessageVO;
import com.xuejiai.aaf.module.ai.chat.vo.ChatSessionCreateDTO;
import com.xuejiai.aaf.module.ai.chat.vo.ChatSessionVO;
import com.xuejiai.aaf.module.ai.chat.vo.ConversationCreditSummaryVO;
import com.xuejiai.aaf.module.chat.conversation.domain.Conversation;
import com.xuejiai.aaf.module.chat.conversation.repository.ConversationRepository;
import com.xuejiai.aaf.module.chat.message.domain.ConversationMessage;
import com.xuejiai.aaf.module.chat.message.repository.ConversationMessageRepository;
import com.xuejiai.aaf.module.system.ErrorCodeConstants;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 聊天服务，管理会话和消息。
 *
 * <p>底层存储已迁移至 module/chat 新实体（Conversation / ConversationMessage）， 对外保持原有方法签名不变。
 *
 * @author AaronZZH & Kiro
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ChatService {

    /**
     * m14：非人类发送者（AI / SYSTEM / BOT）的 senderId 占位值。
     *
     * <p>{@code sender_id} 列 NOT NULL 且为字符串，AI 消息本身没有用户主键。原代码在多处直接写死 {@code 0L}/{@code "0"} 表示"AI
     * 发的"，语义只能靠约定传递；这里收敛为具名常量， 真正的行动者维度由 {@code senderType}（{@link MessageSenderTypeEnum}）表达。
     */
    public static final String NON_HUMAN_SENDER_ID = "0";

    /** 与 {@code ProjectConversationService.MANAGEMENT_MODE} 一致的受控会话标识。 */
    private static final String PROJECT_SERVER_MANAGEMENT_MODE = "PROJECT_SERVER";

    private final ConversationRepository conversationRepository;
    private final ConversationMessageRepository messageRepository;
    private final RelationPermissionWriter relationPermissionWriter;
    private final com.xuejiai.aaf.framework.security.OperatorContext operatorContext;
    private final AiUsageRecordRepository usageRecords;

    /**
     * 创建会话
     *
     * @param userId 用户 ID
     * @param dto 创建会话请求
     * @return 会话信息
     */
    @Transactional
    public ChatSessionVO createSession(Long userId, ChatSessionCreateDTO dto) {
        var conv = new Conversation();
        conv.setTitle(dto.title());
        conv.setType(parseType(dto.type()));
        conv.setStatus(ConversationStatusEnum.ACTIVE);
        conv.setCreatorId(userId);
        conv.setThreadId(java.util.UUID.randomUUID().toString());
        conversationRepository.save(conv);
        relationPermissionWriter.grant(userId, "session", String.valueOf(conv.getId()), "OWNER");
        return toSessionVO(conv);
    }

    /**
     * 获取用户的会话列表
     *
     * @param userId 用户 ID
     * @return 会话列表
     */
    @Transactional(readOnly = true)
    public List<ChatSessionVO> listSessions(Long userId) {
        return conversationRepository.findByCreatorIdOrderByUpdateTimeDesc(userId).stream()
                .map(this::toSessionVO)
                .toList();
    }

    /**
     * 获取会话的消息历史（按时间正序）
     *
     * @param sessionId 会话 ID
     * @return 消息列表
     */
    @Transactional(readOnly = true)
    public List<ChatMessageVO> listMessages(Long sessionId) {
        // M18：先校验会话归属，避免任意登录用户按 sessionId 读他人消息
        requireOwnedConversation(sessionId);
        return messageRepository.findByConversationIdOrderByCreateTimeAsc(sessionId).stream()
                .map(this::toMessageVO)
                .toList();
    }

    /** 按 threadId 查消息（AG-UI 链路使用） */
    @Transactional(readOnly = true)
    public List<ChatMessageVO> listMessagesByThreadId(String threadId) {
        return conversationRepository
                .findByThreadId(threadId)
                .map(conv -> listMessages(conv.getId()))
                .orElse(List.of());
    }

    /**
     * 汇总当前轮次与对话累计的真实 AI 结算积分。
     *
     * <p>按用户轮次归集：本轮取最近一条用户消息的 run，覆盖该 run 的直接对话、由它升级出的持久任务（协调者、步骤与子智能体共享
     * taskId）及审批恢复后的执行。只统计已关联真实积分流水的 ai_usage_record，前端不得按 Token 估算。
     */
    @Transactional(readOnly = true)
    public ConversationCreditSummaryVO creditSummary(String threadId, String runId) {
        requireOwnedAiThread(threadId);
        if (runId == null || runId.isBlank()) {
            throw new IllegalArgumentException("runId 不能为空白");
        }
        var orgId = OrgContext.getCurrentOrgId();
        var ownerId = operatorContext.currentOwnerId().orElseThrow();
        if (orgId == null) {
            throw new IllegalStateException("对话积分汇总缺少组织上下文");
        }
        var conversation = conversationRepository.findByThreadId(threadId).orElseThrow();
        var messages =
                messageRepository.findByConversationIdOrderByCreateTimeAsc(conversation.getId());
        var runIds = new LinkedHashSet<String>();
        messages.stream()
                .map(ChatService::messageRunId)
                .filter(java.util.Objects::nonNull)
                .forEach(runIds::add);
        var currentRunId = runId.trim();
        runIds.add(currentRunId);
        // 本轮以最近一条用户消息的 run 为准：审批恢复等后续 run 没有用户输入，其消耗归入发起它的用户轮次
        var turnRunId =
                messages.stream()
                        .filter(message -> "user".equals(message.getRole()))
                        .map(ChatService::messageRunId)
                        .filter(java.util.Objects::nonNull)
                        .reduce((first, second) -> second)
                        .orElse(currentRunId);
        var tenantId = orgId.toString();
        var turnCredits =
                usageRecords.sumSettledCreditsByRunIds(tenantId, ownerId, Set.of(turnRunId));
        var conversationCredits = usageRecords.sumSettledCreditsByRunIds(tenantId, ownerId, runIds);
        return new ConversationCreditSummaryVO(turnCredits, conversationCredits);
    }

    private static String messageRunId(ConversationMessage message) {
        var payload = message.getPayload();
        if (payload == null || payload.isBlank()) {
            return null;
        }
        try {
            var value = JsonUtils.readTree(payload).get("runId");
            return value != null && value.isString() && !value.asString().isBlank()
                    ? value.asString()
                    : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /**
     * 校验当前用户拥有可作为 AG-UI 运行边界的 AI 会话 thread。
     *
     * <p>AG-UI 运行的 conversationId/sessionId 固定等于 threadId；因此必须在创建持久任务和 lease 前 拒绝其他用户的
     * thread，避免跨用户共享同一租约或任务队列。
     */
    @Transactional(readOnly = true)
    public void requireOwnedAiThread(String threadId) {
        if (threadId == null || threadId.isBlank()) {
            throw new BusinessException(ErrorCodeConstants.CHAT_SESSION_NOT_FOUND);
        }
        var conversation =
                conversationRepository
                        .findByThreadId(threadId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCodeConstants.CHAT_SESSION_NOT_FOUND));
        if (conversation.getType() != ConversationTypeEnum.AI) {
            throw new BusinessException(ErrorCodeConstants.CHAT_SESSION_NOT_FOUND);
        }
        requireOwnedConversation(conversation.getId());
    }

    /**
     * 记录对话起步角色（ADR-011）：对话里选角色不锁定，只写入会话当前角色，下一轮从该角色起步，协调者仍可自主切换。
     *
     * <p>调用方须已用 {@link #requireOwnedAiThread} 校验 threadId 归属；会话不存在或 roleKey 超过列长度时跳过。
     */
    @Transactional
    public void rememberStartingRole(String threadId, String roleKey) {
        if (threadId == null || threadId.isBlank() || roleKey == null || roleKey.isBlank()) {
            return;
        }
        var normalized = roleKey.trim();
        if (normalized.length() > 64) {
            log.warn("[会话角色] 起步角色超过列长度，跳过记录：threadId={}，roleKey={}", threadId, normalized);
            return;
        }
        conversationRepository
                .findByThreadId(threadId)
                .filter(conversation -> !normalized.equals(conversation.getAgentRole()))
                .ifPresent(
                        conversation -> {
                            conversation.setAgentRole(normalized);
                            conversationRepository.save(conversation);
                            log.info(
                                    "[会话角色] 已记录：conversationId={}，roleKey={}，来源=USER_SELECTED",
                                    threadId,
                                    normalized);
                        });
    }

    /**
     * 按 threadId 保存消息（AG-UI 执行链路专用）。
     *
     * <p>AG-UI 主对话链路（{@code AssistantAguiController}）运行时无 HTTP SecurityContext，不能走 {@code
     * saveUserMessage} 的当前用户归属校验；调用方已在 run 入口用 {@link #requireOwnedAiThread} 校验过 threadId 归属，这里只需按
     * threadId 解析出内部数值 sessionId 后落库。
     *
     * @param threadId AG-UI 线程 ID（对应 {@code Conversation.threadId}）
     * @param senderId 发送者 ID；AI 消息传 {@code null}，落库为 {@link #NON_HUMAN_SENDER_ID}
     * @param senderType 发送者类型（HUMAN / AI）
     * @param role 消息角色（user / assistant）
     * @param content 消息文本内容
     */
    @Transactional
    public void saveMessageByThreadId(
            String threadId, Long senderId, String senderType, String role, String content) {
        saveMessageByThreadId(threadId, senderId, senderType, role, content, null, null);
    }

    /**
     * 按 threadId 保存消息并记录外部（AG-UI）messageId 与根 runId（AAF-114 #11412）。
     *
     * <p>AG-UI 主对话链路（{@code AssistantAguiController}）运行时无 HTTP SecurityContext，不能走 {@code
     * saveUserMessage} 的当前用户归属校验；调用方已在 run 入口用 {@link #requireOwnedAiThread} 校验过 threadId 归属，这里只需按
     * threadId 解析出内部数值 sessionId 后落库。
     *
     * <p>{@code externalMessageId} 与 {@code runId} 写入 {@code
     * ConversationMessage.payload}，分别关联前端可见消息和 {@code ai_usage_record.task_id}。持久 Task 的所有子智能体共享根
     * taskId（等于调用方 runId），因此一次查询即可得到整轮实际积分。
     *
     * @param threadId AG-UI 线程 ID（对应 {@code Conversation.threadId}）
     * @param senderId 发送者 ID；AI 消息传 {@code null}，落库为 {@link #NON_HUMAN_SENDER_ID}
     * @param senderType 发送者类型（HUMAN / AI）
     * @param role 消息角色（user / assistant）
     * @param content 消息文本内容
     * @param externalMessageId 前端可见的 AG-UI messageId，可为空
     * @param runId 本轮 AG-UI 根 runId，可为空
     */
    @Transactional
    public void saveMessageByThreadId(
            String threadId,
            Long senderId,
            String senderType,
            String role,
            String content,
            String externalMessageId,
            String runId) {
        var conversation = conversationRepository.findByThreadId(threadId).orElse(null);
        if (conversation == null) {
            // 会话已被删除或未找到：不阻断执行流程，仅记录事实，与既有 catch 静默跳过保持一致的降级语义
            return;
        }
        var msg = buildMessage(senderId, senderType, conversation.getId(), role, content);
        if ((externalMessageId != null && !externalMessageId.isBlank())
                || (runId != null && !runId.isBlank())) {
            var payload = JsonUtils.createObjectNode();
            if (externalMessageId != null && !externalMessageId.isBlank()) {
                payload.put("aguiMessageId", externalMessageId);
            }
            if (runId != null && !runId.isBlank()) {
                payload.put("runId", runId);
            }
            msg.setPayload(payload.toString());
        }
        messageRepository.save(msg);
        titleFromFirstUserMessage(conversation, role, content);
    }

    /** 自动标题的最大字符数（按 Unicode 码点计，超出截断并加省略号）。 */
    private static final int AUTO_TITLE_MAX_LENGTH = 20;

    /**
     * 会话标题为空时，用第一条用户消息生成标题：合并空白、去首尾空格，超过 {@link #AUTO_TITLE_MAX_LENGTH} 个字截断。
     *
     * <p>只处理普通会话（项目会话标题由项目服务固定）；已有标题（含用户手动重命名）不覆盖。
     */
    private void titleFromFirstUserMessage(Conversation conversation, String role, String content) {
        if (!"user".equals(role)
                || PROJECT_SERVER_MANAGEMENT_MODE.equals(conversation.getManagementMode())
                || (conversation.getTitle() != null && !conversation.getTitle().isBlank())
                || content == null) {
            return;
        }
        var text = content.replaceAll("\\s+", " ").strip();
        if (text.isEmpty()) {
            return;
        }
        if (text.codePointCount(0, text.length()) > AUTO_TITLE_MAX_LENGTH) {
            text = text.substring(0, text.offsetByCodePoints(0, AUTO_TITLE_MAX_LENGTH)) + "…";
        }
        conversation.setTitle(text);
        conversationRepository.save(conversation);
    }

    /**
     * 分页获取会话消息（按时间倒序）
     *
     * @param sessionId 会话 ID
     * @param page 页码（从 0 开始）
     * @param size 每页大小
     * @return 分页消息
     */
    @Transactional(readOnly = true)
    public Page<ChatMessageVO> getMessagesPaged(Long sessionId, int page, int size) {
        // M18：分页读取同样需要归属校验
        requireOwnedConversation(sessionId);
        // ConversationMessageRepository 暂不提供分页方法，用 findAll + Specification 替代
        // TODO: ConversationMessageRepository 增加分页查询方法后移除此处的内存分页
        var all = messageRepository.findByConversationIdOrderByCreateTimeAsc(sessionId);
        var total = all.size();
        var from = Math.min(page * size, total);
        var to = Math.min(from + size, total);
        var slice = all.subList(from, to);
        var vos = slice.stream().map(this::toMessageVO).toList();
        return new org.springframework.data.domain.PageImpl<>(
                vos, PageRequest.of(page, size), total);
    }

    /**
     * 归档会话（设置状态为 ARCHIVED）
     *
     * @param sessionId 会话 ID
     */
    @Transactional
    public void archiveSession(Long sessionId) {
        // M18：归档属于会话管理操作，须校验归属
        var conv = requireUserManagedConversation(sessionId);
        conv.setStatus(ConversationStatusEnum.ARCHIVED);
        conversationRepository.save(conv);
    }

    /**
     * 保存消息
     *
     * @param senderId 发送者 ID（Long，内部转 String）
     * @param senderType 发送者类型（HUMAN / AI）
     * @param sessionId 会话 ID
     * @param role 消息角色（user / assistant / system）
     * @param content 消息内容
     * @return 消息信息
     */
    @Transactional
    public ChatMessageVO saveMessage(
            Long senderId, String senderType, Long sessionId, String role, String content) {
        requireConversation(sessionId);
        var msg = buildMessage(senderId, senderType, sessionId, role, content);
        messageRepository.save(msg);
        return toMessageVO(msg);
    }

    /**
     * 用户主动发消息（REST 入口专用）。
     *
     * <p>M18：与内部/AI 写入路径（{@code saveMessage} 各重载，由事件监听器和 AG-UI 链路调用，运行时无 SecurityContext）
     * 区分开——此方法要求 sessionId 归属当前身份，避免用户把消息写进他人会话。
     */
    @Transactional
    public ChatMessageVO saveUserMessage(Long senderId, Long sessionId, String content) {
        requireOwnedConversation(sessionId);
        var msg = buildMessage(senderId, "HUMAN", sessionId, "user", content);
        messageRepository.save(msg);
        return toMessageVO(msg);
    }

    /**
     * 保存消息（含 actorType 和用户感知上下文）
     *
     * @param senderId 发送者 ID
     * @param senderType 发送者类型（HUMAN / AI）
     * @param sessionId 会话 ID
     * @param role 消息角色
     * @param content 消息内容
     * @param actorType 行动者类型（human / ai / bot / system），暂存至 awarenessContext 前缀
     * @param awarenessContext 用户感知上下文（JSON）
     * @return 消息信息
     */
    @Transactional
    public ChatMessageVO saveMessage(
            Long senderId,
            String senderType,
            Long sessionId,
            String role,
            String content,
            String actorType,
            String awarenessContext) {
        requireConversation(sessionId);
        var msg = buildMessage(senderId, senderType, sessionId, role, content);
        msg.setAwarenessContext(awarenessContext);
        messageRepository.save(msg);
        return toMessageVO(msg);
    }

    /**
     * 保存消息（含 Token 计数和元数据）
     *
     * @param senderId 发送者 ID
     * @param senderType 发送者类型
     * @param sessionId 会话 ID
     * @param role 消息角色
     * @param content 消息内容
     * @param tokenCount Token 消耗数
     * @param metadata 元数据（JSON）
     * @return 消息信息
     */
    @Transactional
    public ChatMessageVO saveMessage(
            Long senderId,
            String senderType,
            Long sessionId,
            String role,
            String content,
            Integer tokenCount,
            String metadata) {
        requireConversation(sessionId);
        var msg = buildMessage(senderId, senderType, sessionId, role, content);
        msg.setTokenCount(tokenCount);
        msg.setMetadata(metadata);
        messageRepository.save(msg);
        return toMessageVO(msg);
    }

    /**
     * 删除会话（软删除）
     *
     * @param sessionId 会话 ID
     */
    @Transactional
    public void deleteSession(Long sessionId) {
        // M18：删除他人会话是最高危的 IDOR 面，须校验归属
        requireUserManagedConversation(sessionId);
        conversationRepository.deleteById(sessionId);
    }

    /**
     * 重命名会话
     *
     * @param sessionId 会话 ID
     * @param title 新标题
     * @return 更新后的会话信息
     */
    @Transactional
    public ChatSessionVO renameSession(Long sessionId, String title) {
        // M18：重命名属于会话管理操作，须校验归属
        var conv = requireUserManagedConversation(sessionId);
        conv.setTitle(title);
        conversationRepository.save(conv);
        return toSessionVO(conv);
    }

    /**
     * 取消归档会话（恢复为 ACTIVE）。
     *
     * <p>与 assistant-ui {@code RemoteThreadListAdapter}/{@code ExternalStoreThreadListAdapter}
     * 契约对齐： 该契约要求 archive 操作可逆，前端 {@code onUnarchive} 直接对应本方法。
     *
     * @param sessionId 会话 ID
     */
    @Transactional
    public void unarchiveSession(Long sessionId) {
        var conv = requireUserManagedConversation(sessionId);
        conv.setStatus(ConversationStatusEnum.ACTIVE);
        conversationRepository.save(conv);
    }

    /**
     * 按 threadId 重命名会话（assistant-ui ThreadListAdapter 契约专用，remoteId 即 threadId）。
     *
     * @param threadId AG-UI 线程 ID
     * @param title 新标题
     */
    @Transactional
    public void renameSessionByThreadId(String threadId, String title) {
        renameSession(requireConversationIdByThreadId(threadId), title);
    }

    /** 按 threadId 归档会话（assistant-ui ThreadListAdapter 契约专用）。 */
    @Transactional
    public void archiveSessionByThreadId(String threadId) {
        archiveSession(requireConversationIdByThreadId(threadId));
    }

    /** 按 threadId 取消归档会话（assistant-ui ThreadListAdapter 契约专用）。 */
    @Transactional
    public void unarchiveSessionByThreadId(String threadId) {
        unarchiveSession(requireConversationIdByThreadId(threadId));
    }

    /** 按 threadId 删除会话（assistant-ui ThreadListAdapter 契约专用）。 */
    @Transactional
    public void deleteSessionByThreadId(String threadId) {
        deleteSession(requireConversationIdByThreadId(threadId));
    }

    /** 按 threadId 解析出内部数值 ID，未找到或不归属当前用户时抛出。 */
    private Long requireConversationIdByThreadId(String threadId) {
        var conversation =
                conversationRepository
                        .findByThreadId(threadId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCodeConstants.CHAT_SESSION_NOT_FOUND));
        // requireOwnedConversation 在各 byId 方法内部再次校验，这里只需确保 threadId 能定位到会话
        return conversation.getId();
    }

    /**
     * 累加会话 Token 用量
     *
     * @param sessionId 会话 ID
     * @param tokens 本次消耗的 Token 数
     */
    @Transactional
    public void addSessionTokens(Long sessionId, long tokens) {
        var conv = requireConversation(sessionId);
        var current = conv.getTotalTokens() != null ? conv.getTotalTokens() : 0L;
        conv.setTotalTokens(current + tokens);
        conversationRepository.save(conv);
    }

    // ── 私有辅助 ──────────────────────────────────────────────────────────────

    private Conversation requireConversation(Long sessionId) {
        return conversationRepository
                .findById(sessionId)
                .orElseThrow(
                        () -> new BusinessException(ErrorCodeConstants.CHAT_SESSION_NOT_FOUND));
    }

    /**
     * M18：校验会话归属当前用户，防对象级越权（IDOR）。
     *
     * <p>sessionId/messageId 由客户端从路径传入，只有存在性校验时任何登录用户都能读/删/改他人会话。 这里统一比对 {@code
     * conversation.creatorId} 与当前身份；不属于自己时抛"会话不存在"而非 403， 避免通过错误码枚举出他人会话是否存在。
     */
    private Conversation requireOwnedConversation(Long sessionId) {
        var conv = requireConversation(sessionId);
        var currentUserId =
                operatorContext
                        .currentOwnerId()
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCodeConstants.CHAT_SESSION_NOT_FOUND));
        if (!java.util.Objects.equals(conv.getCreatorId(), currentUserId)) {
            throw new BusinessException(ErrorCodeConstants.CHAT_SESSION_NOT_FOUND);
        }
        return conv;
    }

    /** 项目受控会话的标题、状态与身份只能由项目服务管理，通用会话管理入口一律拒绝。 */
    private Conversation requireUserManagedConversation(Long sessionId) {
        var conv = requireOwnedConversation(sessionId);
        if (PROJECT_SERVER_MANAGEMENT_MODE.equals(conv.getManagementMode())) {
            throw new BusinessException(ErrorCodeConstants.CHAT_SESSION_NOT_FOUND);
        }
        return conv;
    }

    private ConversationMessage buildMessage(
            Long senderId, String senderType, Long sessionId, String role, String content) {
        var msg = new ConversationMessage();
        msg.setConversationId(sessionId);
        // m14：人类发送者存用户 ID；AI/系统等非人类发送者用具名占位值，行动者语义由 senderType 承载
        msg.setSenderId(senderId != null ? senderId.toString() : NON_HUMAN_SENDER_ID);
        msg.setSenderType(parseSenderType(senderType));
        msg.setRole(role);
        msg.setContent(content);
        return msg;
    }

    /** 将字符串 senderType 转换为枚举，未知值降级为 HUMAN */
    private MessageSenderTypeEnum parseSenderType(String senderType) {
        if (senderType == null) return MessageSenderTypeEnum.HUMAN;
        return switch (senderType.toUpperCase()) {
            case "AI", "ASSISTANT" -> MessageSenderTypeEnum.ASSISTANT;
            case "STAFF" -> MessageSenderTypeEnum.STAFF;
            case "BOT" -> MessageSenderTypeEnum.BOT;
            case "SYSTEM" -> MessageSenderTypeEnum.SYSTEM;
            default -> MessageSenderTypeEnum.HUMAN;
        };
    }

    /** 将字符串 type 转换为枚举，未知值降级为 AI */
    private ConversationTypeEnum parseType(String type) {
        if (type == null) return ConversationTypeEnum.AI;
        try {
            return ConversationTypeEnum.valueOf(type.toUpperCase());
        } catch (IllegalArgumentException e) {
            return ConversationTypeEnum.AI;
        }
    }

    private ChatSessionVO toSessionVO(Conversation conv) {
        return new ChatSessionVO(
                conv.getId(),
                conv.getTitle(),
                conv.getType() != null ? conv.getType().name() : null,
                conv.getStatus() != null ? conv.getStatus().name() : null,
                conv.getCreatorId(),
                conv.getThreadId(),
                conv.getAgentRole(),
                conv.getCreateTime(),
                conv.getUpdateTime());
    }

    private ChatMessageVO toMessageVO(ConversationMessage m) {
        // senderId 从 String 解析回 Long（兼容 ChatMessageVO 字段类型）
        Long senderIdLong = null;
        try {
            if (m.getSenderId() != null) senderIdLong = Long.parseLong(m.getSenderId());
        } catch (NumberFormatException ignored) {
        }
        return new ChatMessageVO(
                m.getId(),
                m.getConversationId(),
                senderIdLong,
                m.getSenderType() != null ? m.getSenderType().name() : null,
                m.getRole(),
                m.getContent(),
                m.getCreateTime());
    }
}
