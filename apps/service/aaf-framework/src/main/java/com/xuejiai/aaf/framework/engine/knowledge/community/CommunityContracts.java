package com.xuejiai.aaf.framework.engine.knowledge.community;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/** 社区分层对外契约。 */
public final class CommunityContracts {

    private CommunityContracts() {}

    /** 检索时如何使用社区；由知识库服务端配置决定，调用方不能指定。 */
    public enum CommunitySearchMode {
        NONE,
        LOCAL,
        DRIFT
    }

    /** 单个知识库在本次检索中社区能力的实际状态。 */
    public enum CommunityStatus {
        /** 模式为 NONE */
        NOT_APPLICABLE,
        /** 配置了模式但 community_enabled=false */
        DISABLED,
        /** 没有已发布代际 */
        NOT_READY,
        /** 请求带来源过滤，不使用社区 */
        SKIPPED_SOURCE_FILTER,
        APPLIED
    }

    /**
     * 返回给调用方的社区上下文；knowledgeBaseId 为 stable_id，必须属于最终授权范围。
     *
     * <p>score：DRIFT 为摘要向量与查询的相似度，LOCAL 为所含命中分块的最高融合分数。
     */
    public record CommunityContext(
            UUID knowledgeBaseId,
            Long communityId,
            int level,
            String title,
            String summary,
            List<String> keyEntities,
            double score) {
        public CommunityContext {
            Objects.requireNonNull(knowledgeBaseId, "knowledgeBaseId 不能为空");
            Objects.requireNonNull(communityId, "communityId 不能为空");
            keyEntities = keyEntities == null ? List.of() : List.copyOf(keyEntities);
        }
    }

    /** 一次社区计算的结果；knowledgeBaseId 为知识库内部 id。 */
    public record CommunityRunResult(
            Long knowledgeBaseId,
            Long generationId,
            Outcome outcome,
            int levelCount,
            int communityCount,
            int summarized,
            int reused,
            String error) {

        public enum Outcome {
            PUBLISHED,
            SKIPPED_DISABLED,
            SKIPPED_TOO_SMALL,
            SKIPPED_NO_PAYER,
            SKIPPED_PROJECTION_NOT_READY,
            SKIPPED_LEASE_HELD,
            /** 连续失败后的退避期内，不重试 */
            SKIPPED_BACKOFF,
            FAILED
        }

        static CommunityRunResult skipped(Long knowledgeBaseId, Outcome outcome) {
            return new CommunityRunResult(knowledgeBaseId, null, outcome, 0, 0, 0, 0, null);
        }
    }
}
