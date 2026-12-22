package com.xuejiai.aaf.module.sdoc.video;

import java.util.List;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.video.SdocVideoService.SdocDocSeriesVO;
import com.xuejiai.aaf.module.sdoc.video.SdocVideoService.SdocDocVideoVO;

import lombok.RequiredArgsConstructor;

/**
 * 视频视图 GraphQL 接口（AAF-148 #14801，schema：{@code resources/graphql/sdoc.graphqls}「视频视图」）。
 *
 * <pre>{@code
 * query {
 *   sdocDocVideos(target: "...") { source unitId fileId url title durationMs versionNo current pages { index startMs } }
 *   sdocDocSeries(target: "...") { container { uid title typeName } items { uid title typeName hasVideo current } }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocVideoGraphQlController {

    private final SdocVideoService videoService;

    /** 文档的视频，按播放顺序；本人可读即可。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public List<SdocDocVideoVO> sdocDocVideos(@Argument String target) {
        return videoService.videos(target);
    }

    /** 文档所在系列；只含本人可读的文档。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocDocSeriesVO sdocDocSeries(@Argument String target) {
        return videoService.series(target);
    }
}
