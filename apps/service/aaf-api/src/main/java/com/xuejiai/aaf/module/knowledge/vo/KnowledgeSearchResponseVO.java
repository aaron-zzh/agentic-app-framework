package com.xuejiai.aaf.module.knowledge.vo;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 授权多库搜索响应。
 *
 * @param communities 社区上下文（LOCAL 命中分块所属社区、DRIFT 匹配社区）
 * @param communityStatuses 各知识库本次社区能力状态：NOT_APPLICABLE / DISABLED / NOT_READY /
 *     SKIPPED_SOURCE_FILTER / APPLIED
 */
public record KnowledgeSearchResponseVO(
        List<SearchResultItemVO> results,
        Set<UUID> searchedKnowledgeBaseIds,
        Set<String> degradedChannels,
        List<CommunityVO> communities,
        Map<UUID, String> communityStatuses) {

    public record SearchResultItemVO(
            String candidateKey,
            String content,
            double score,
            Set<String> matchedChannels,
            SourceVO source) {}

    public record SourceVO(
            UUID knowledgeBaseId,
            String knowledgeBaseName,
            String visibility,
            UUID documentId,
            String sourceType,
            String sourceKey,
            String sourceUri,
            UUID runId,
            UUID focusChunkId,
            Set<UUID> factIds,
            Set<UUID> evidenceIds) {}

    /** 社区摘要；knowledgeBaseId 为知识库 stable_id。 */
    public record CommunityVO(
            UUID knowledgeBaseId,
            Long communityId,
            int level,
            String title,
            String summary,
            List<String> keyEntities,
            double score) {}
}
