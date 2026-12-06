package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import com.xuejiai.aaf.framework.engine.meta.runtime.NonRetryableTaskException;

/** 系统本体片段登记端口：结构化导入器在 run 冻结前声明所需的实体类型与关系类型。 */
public interface OntologyRegistrationPort {

    /**
     * 确保片段中的项在知识库生效。全部已存在时不产生新版本。
     *
     * @throws NonRetryableTaskException 同编码项非生效、关系约束冲突、超出容量、片段本身非法
     */
    OntologyRegistrationResult ensure(Long knowledgeBaseId, OntologyFragment fragment);
}
