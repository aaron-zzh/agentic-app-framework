package com.xuejiai.aaf.module.sdoc.media;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.job.SdocJobVO;

import lombok.RequiredArgsConstructor;

/**
 * 演示讲稿、配音、数字人 GraphQL 接口（AAF-144，schema：{@code resources/graphql/sdoc.graphqls}「异步任务与导入」）。
 *
 * <pre>{@code
 * mutation {
 *   submitSdocMedia(input: { kind: NARRATION, target: "...", pages: [0, 2], idempotencyKey: "..." }) { uid status }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocMediaGraphQlController {

    private final SdocMediaService mediaService;

    /** 提交讲稿、配音或数字人任务；同一幂等键重复提交返回同一任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_UPDATE)
    public SdocJobVO submitSdocMedia(@Argument SdocMediaInput input) {
        return SdocJobVO.of(mediaService.submit(input));
    }
}
