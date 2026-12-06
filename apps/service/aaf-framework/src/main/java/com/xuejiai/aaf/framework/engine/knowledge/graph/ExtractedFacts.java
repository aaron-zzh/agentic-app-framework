package com.xuejiai.aaf.framework.engine.knowledge.graph;

import java.util.List;

/** 事实抽取结构化输出：JSON Schema 顶层须为对象，事实与本体候选分别放在 {@code facts}、{@code candidates} 字段。 */
public record ExtractedFacts(List<ExtractedTriple> facts, List<ExtractedCandidate> candidates) {

    public ExtractedFacts {
        facts = facts == null ? List.of() : List.copyOf(facts);
        candidates = candidates == null ? List.of() : List.copyOf(candidates);
    }
}
