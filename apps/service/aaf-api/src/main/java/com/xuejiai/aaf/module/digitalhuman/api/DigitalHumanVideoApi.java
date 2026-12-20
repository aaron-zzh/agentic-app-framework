package com.xuejiai.aaf.module.digitalhuman.api;

import java.time.Instant;
import java.util.Optional;

/**
 * 数字人模块对其他业务模块暴露的口型视频能力（AAF-144 演示数字人）：读形象图、估算与扣除积分。
 *
 * <p>调用方只依赖本接口，不访问数字人的实体与 repository；形象图按数字人 id 由本模块读取，不信任调用方传入的地址。
 */
public interface DigitalHumanVideoApi {

    /**
     * 可用于生成口型视频的形象图：数字人须在当前组织与工作区可见、未归档、有形象图。
     *
     * @return 形象图与供应商可直接下载的公网地址（平台文件取临时预签名地址）
     * @throws com.xuejiai.aaf.common.exception.BusinessException 数字人不存在、无权使用、已归档、没有形象图，或形象图不是公网地址
     */
    AvatarImage requireAvatarImage(Long digitalHumanId);

    /**
     * 数字人关联助理的编码（{@code ai_assistant.code}，即助理框架的 {@code AssistantId}）；数字人须可用，未关联或助理已删除时为空。
     *
     * @throws com.xuejiai.aaf.common.exception.BusinessException 数字人不存在、无权使用或已归档
     */
    Optional<String> linkedAssistantCode(Long digitalHumanId);

    /** 一段视频按时长估算的积分：模型 qwen:wan2.2-s2v 按秒单价 × 秒数 × 积分倍率。 */
    int estimateVideoCredits(int seconds);

    /** 用户积分是否够用。 */
    boolean hasEnoughCredits(Long userId, int credits);

    /**
     * 按生成时长幂等结算（统一 AI 积分结算，写用量记录）；同一 bizId 重复调用返回原流水。
     *
     * @param bizId 业务 id（如任务 uid + 页 + 段），作幂等键
     * @param occurredAt 用量发生时间；同一 bizId 须传同一值（如任务创建时间）
     * @return 积分交易 id
     * @throws com.xuejiai.aaf.common.exception.BusinessException 余额不足等
     */
    Long chargeVideo(Long userId, int seconds, String bizId, Instant occurredAt);

    /**
     * 形象图。
     *
     * @param digitalHumanId 数字人 id
     * @param name 数字人名称
     * @param imageUrl 公网可下载地址（临时）
     */
    record AvatarImage(Long digitalHumanId, String name, String imageUrl) {}
}
