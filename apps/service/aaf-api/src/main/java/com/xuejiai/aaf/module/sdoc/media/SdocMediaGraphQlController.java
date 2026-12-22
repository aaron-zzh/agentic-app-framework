package com.xuejiai.aaf.module.sdoc.media;

import java.util.List;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.job.SdocJobVO;
import com.xuejiai.aaf.module.sdoc.media.SdocCourseEstimateService.SdocCourseEstimateVO;

import lombok.RequiredArgsConstructor;

/**
 * 演示讲稿、配音、数字人 GraphQL 接口（AAF-144，schema：{@code resources/graphql/sdoc.graphqls}「异步任务与导入」）。
 *
 * <pre>{@code
 * mutation {
 *   submitSdocMedia(input: { kind: NARRATION, target: "...", pages: [0, 2], idempotencyKey: "..." }) { uid status }
 * }
 * query {
 *   estimateSdocCourse(target: "...", pages: [0, 2]) { pages narrationSeconds avatarSeconds credits }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocMediaGraphQlController {

    private final SdocMediaService mediaService;
    private final SdocCourseEstimateService estimateService;

    /** 提交讲稿、配音或数字人任务；同一幂等键重复提交返回同一任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_UPDATE)
    public SdocJobVO submitSdocMedia(@Argument SdocMediaInput input) {
        return SdocJobVO.of(mediaService.submit(input));
    }

    /** 扣费前预估（#14419）：与提交配音同样只认本人可修改的演示；reviewedOnly 默认 true，false 时不按审核筛选（AAF-145）。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_UPDATE)
    public SdocCourseEstimateVO estimateSdocCourse(
            @Argument String target,
            @Argument List<Integer> pages,
            @Argument Boolean reviewedOnly) {
        return estimateService.estimate(target, pages, reviewedOnly);
    }
}
