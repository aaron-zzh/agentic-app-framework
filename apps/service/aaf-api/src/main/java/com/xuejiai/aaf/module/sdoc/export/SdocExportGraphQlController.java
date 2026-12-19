package com.xuejiai.aaf.module.sdoc.export;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.job.SdocJobVO;

import lombok.RequiredArgsConstructor;

/**
 * 导出讲解视频 GraphQL 接口（AAF-144 #14407，schema：{@code resources/graphql/sdoc.graphqls}「异步任务与导入」）。
 *
 * <pre>{@code
 * mutation {
 *   submitSdocExport(input: { target: "...", burnSubtitles: true, avatar: true, resolution: "1080p", idempotencyKey: "..." }) { uid status }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocExportGraphQlController {

    private final SdocExportService exportService;

    /** 提交导出任务；同一幂等键重复提交返回同一任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocJobVO submitSdocExport(@Argument SdocExportInput input) {
        return SdocJobVO.of(exportService.submit(input));
    }
}
