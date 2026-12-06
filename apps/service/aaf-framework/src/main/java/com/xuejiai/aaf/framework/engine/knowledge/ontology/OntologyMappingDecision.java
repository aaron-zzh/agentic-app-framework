package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.List;

/**
 * 本体候选同义判断的结构化输出（{@link OntologyNormalizationPrompt#OUTPUT_SCHEMA}）：每个输入 key 一条决策。
 *
 * @param decisions 判断结果；action 取 SAME / SUSPECT / NEW，targetKey 为本项 nearest 中的键，NEW 时为 null
 */
public record OntologyMappingDecision(List<Mapping> decisions) {

    public record Mapping(String key, String action, String targetKey) {}
}
