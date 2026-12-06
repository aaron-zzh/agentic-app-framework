package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.util.List;
import java.util.Objects;

import com.xuejiai.aaf.framework.engine.knowledge.trusted.FocusExtractionContextAssembler.FocusContext;

/** 单个焦点块校验后的事实与候选；持久化写证据时需要 context 中的焦点块与上下文块。 */
public record ChunkFacts(
        FocusContext context,
        ExtractionOrigin origin,
        List<ExtractedTriple> facts,
        List<ExtractedCandidate> candidates) {

    public ChunkFacts {
        Objects.requireNonNull(context, "context");
        Objects.requireNonNull(origin, "origin");
        facts = List.copyOf(facts);
        candidates = List.copyOf(candidates);
        if (origin == ExtractionOrigin.DETERMINISTIC && !candidates.isEmpty()) {
            throw new IllegalArgumentException("确定性抽取不产生本体候选");
        }
    }
}
