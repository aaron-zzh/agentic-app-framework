package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.List;
import java.util.UUID;

/**
 * 片段登记结果。
 *
 * @param versionId 登记后的当前本体版本；全部复用时为登记前的当前版本
 * @param versionCreated 是否因新登记项生成了新版本
 * @param registeredCodes 本次新登记项的编码（实体类型在前，关系类型在后）
 */
public record OntologyRegistrationResult(
        UUID versionId, int versionNo, boolean versionCreated, List<String> registeredCodes) {

    public OntologyRegistrationResult {
        registeredCodes = registeredCodes == null ? List.of() : List.copyOf(registeredCodes);
    }
}
