package com.xuejiai.aaf.module.sdoc.job;

import java.util.List;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.graphql.data.method.annotation.SchemaMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;

import lombok.RequiredArgsConstructor;

/**
 * 智能文档异步任务 GraphQL 接口（schema：{@code resources/graphql/sdoc.graphqls}「异步任务与导入」）：查询、重试、取消。任务只属于提交人。
 *
 * <pre>{@code
 * query { sdocJobs(kinds: [IMPORT], active: true) { uid status progress step targetDoc { uid title } } }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocJobGraphQlController {

    private final SdocJobService jobService;
    private final SdocDocService docService;

    /** 本人的一个任务；不存在或不是本人的为 null。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocJobVO sdocJob(@Argument String uid) {
        return jobService.find(uid).map(SdocJobVO::of).orElse(null);
    }

    /** 本人最近的任务，新的在前。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public List<SdocJobVO> sdocJobs(
            @Argument List<String> kinds, @Argument Boolean active, @Argument Integer first) {
        return jobService.list(kinds, Boolean.TRUE.equals(active), first).stream()
                .map(SdocJobVO::of)
                .toList();
    }

    /** 重试失败或已取消的任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocJobVO retrySdocJob(@Argument String uid) {
        return SdocJobVO.of(jobService.retry(uid));
    }

    /** 取消排队或处理中的任务。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocJobVO cancelSdocJob(@Argument String uid) {
        return SdocJobVO.of(jobService.cancel(uid));
    }

    /** 结果或追加的文档；新建尚未成功或无权读取时为 null。 */
    @SchemaMapping(typeName = "SdocJob", field = "targetDoc")
    public SdocDocVO targetDoc(SdocJobVO job) {
        return job.targetDocUid() == null ? null : docService.find(job.targetDocUid()).orElse(null);
    }
}
