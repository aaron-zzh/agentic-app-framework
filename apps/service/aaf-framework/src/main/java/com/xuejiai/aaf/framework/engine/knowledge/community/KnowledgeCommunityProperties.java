package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 社区计算配置。
 *
 * <ul>
 *   <li>{@code minEntities}：当前已归类图中的实体数低于该值时跳过计算，默认 50
 *   <li>{@code failureBackoffBase}：首次失败后的重试间隔，之后每次失败翻倍，默认 10 分钟
 *   <li>{@code failureBackoffMax}：重试间隔上限，默认 6 小时
 *   <li>{@code summaryTokenBudget}：单个社区摘要输入的 token 预算（按字符数保守估算），默认 3000
 *   <li>{@code maxSummariesPerRun}：每轮最多新生成的摘要数，超出时本轮代际 FAILED，默认 200
 *   <li>{@code debounce}：距最近一次图变更满该时长才重算，默认 10 分钟
 *   <li>{@code leaseTtl}：{@code knowledge-community:{kbId}} 租约有效期，每 1/3 有效期续租一次，默认 5 分钟，最少 3 秒
 *   <li>{@code driftTopK}：DRIFT 每个知识库匹配的社区数，默认 3
 *   <li>{@code driftBoost}：DRIFT 精排后对匹配社区成员分块的加权，默认 0.1
 * </ul>
 */
@ConfigurationProperties(prefix = "aaf.knowledge.community")
public record KnowledgeCommunityProperties(
        int minEntities,
        Duration failureBackoffBase,
        Duration failureBackoffMax,
        int summaryTokenBudget,
        int maxSummariesPerRun,
        Duration debounce,
        Duration leaseTtl,
        int driftTopK,
        double driftBoost) {
    public KnowledgeCommunityProperties {
        if (minEntities <= 0) minEntities = 50;
        if (failureBackoffBase == null || failureBackoffBase.isNegative()) {
            failureBackoffBase = Duration.ofMinutes(10);
        }
        if (failureBackoffMax == null) failureBackoffMax = Duration.ofHours(6);
        if (failureBackoffMax.compareTo(failureBackoffBase) < 0) {
            failureBackoffMax = failureBackoffBase;
        }
        if (summaryTokenBudget <= 0) summaryTokenBudget = 3_000;
        if (maxSummariesPerRun <= 0) maxSummariesPerRun = 200;
        if (debounce == null || debounce.isNegative()) debounce = Duration.ofMinutes(10);
        if (leaseTtl == null) leaseTtl = Duration.ofMinutes(5);
        if (leaseTtl.compareTo(Duration.ofSeconds(3)) < 0) {
            throw new IllegalArgumentException("社区计算租约至少为 3 秒");
        }
        if (driftTopK <= 0) driftTopK = 3;
        if (driftBoost < 0 || !Double.isFinite(driftBoost)) {
            throw new IllegalArgumentException("DRIFT 加权必须为有限非负数");
        }
        if (driftBoost == 0) driftBoost = 0.1;
    }
}
