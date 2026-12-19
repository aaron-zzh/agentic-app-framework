package com.xuejiai.aaf.module.sdoc.imports;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.job.SdocJobVO;

import lombok.RequiredArgsConstructor;

/**
 * 导入 GraphQL 接口：提交导入任务（schema：{@code resources/graphql/sdoc.graphqls}「异步任务与导入」）。
 *
 * <pre>{@code
 * mutation {
 *   submitSdocImport(input: { typeName: "演示", fileIds: ["12", "13"], idempotencyKey: "..." }) { uid status }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocImportGraphQlController {

    private final SdocImportService importService;

    /** 提交导入任务；同一幂等键重复提交返回同一任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_CREATE)
    public SdocJobVO submitSdocImport(@Argument SdocImportInput input) {
        return SdocJobVO.of(importService.submit(input));
    }
}
