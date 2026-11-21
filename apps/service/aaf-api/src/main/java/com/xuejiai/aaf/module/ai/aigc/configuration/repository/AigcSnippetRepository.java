package com.xuejiai.aaf.module.ai.aigc.configuration.repository;

import java.util.Optional;

import com.xuejiai.aaf.framework.crud.CrudEntityRepository;
import com.xuejiai.aaf.module.ai.aigc.configuration.domain.AigcSnippet;

/** 创作片段仓储。 */
public interface AigcSnippetRepository extends CrudEntityRepository<AigcSnippet> {

    boolean existsByOrgIdAndBuiltinCodeAndDeletedFalse(Long orgId, String builtinCode);

    Optional<AigcSnippet> findFirstByOrgIdAndBuiltinCodeAndDeletedFalse(
            Long orgId, String builtinCode);
}
