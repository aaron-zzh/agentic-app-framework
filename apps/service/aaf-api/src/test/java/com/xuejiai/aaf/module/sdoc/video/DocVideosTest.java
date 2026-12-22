package com.xuejiai.aaf.module.sdoc.video;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;
import com.xuejiai.aaf.module.sdoc.job.SdocJobKind;
import com.xuejiai.aaf.module.sdoc.job.SdocJobRow;
import com.xuejiai.aaf.module.sdoc.video.DocVideos.ContentVideo;
import com.xuejiai.aaf.module.sdoc.video.DocVideos.PageStart;

/** 视频视图纯逻辑（视频单元提取、页起点、系列容器与条目、成片映射）单元测试。 */
class DocVideosTest {

    @Test
    @DisplayName("Given 内容含视频、图片、配音与数字人单元 When 提取视频 Then 按内容顺序只取视频单元，跳过配音与数字人")
    void should_extract_video_units_in_content_order() {
        // 准备参数：root → [s1 → [v2, img], v1, voice, avatar]；v2 在 v1 之前出现
        var units =
                Map.of(
                        "root", unit("section", Map.of(), List.of("s1", "v1", "voice", "avatar")),
                        "s1", unit("section", Map.of("title", "第一章"), List.of("v2", "img")),
                        "v2",
                                unit(
                                        "video",
                                        Map.of(
                                                "title",
                                                "开场",
                                                "asset",
                                                asset("sys.file", "42", "video", null, 3_000)),
                                        null),
                        "img",
                                unit(
                                        "image",
                                        Map.of(
                                                "asset",
                                                asset(
                                                        "url",
                                                        "https://a/b.png",
                                                        "image",
                                                        null,
                                                        null)),
                                        null),
                        "v1",
                                unit(
                                        "video",
                                        Map.of(
                                                "asset",
                                                asset(
                                                        "url",
                                                        "https://cdn/x.mp4",
                                                        null,
                                                        "video/mp4",
                                                        null)),
                                        null),
                        "voice",
                                unit(
                                        "narration",
                                        Map.of(
                                                "asset",
                                                asset("sys.file", "7", "video", null, null)),
                                        null),
                        "avatar",
                                unit(
                                        "avatar",
                                        Map.of(
                                                "asset",
                                                asset("sys.file", "8", "video", null, null)),
                                        null));
        var snapshot = Map.of("content", Map.of("root", "root", "units", units));

        // 调用
        var videos = DocVideos.contentVideos(snapshot);

        // 断言
        assertThat(videos)
                .containsExactly(
                        new ContentVideo("v2", "开场", "42", "/api/system/files/42/content", 3_000L),
                        new ContentVideo("v1", "视频 2", null, "https://cdn/x.mp4", null));
        assertThat(DocVideos.hasContentVideo(snapshot)).isTrue();
    }

    @Test
    @DisplayName("Given 只有浏览器本地素材或没有内容 When 提取视频 Then 为空")
    void should_skip_local_assets_and_empty_snapshot() {
        var units =
                Map.of(
                        "root",
                        unit(
                                "video",
                                Map.of("asset", asset("local", "blob:1", "video", null, null)),
                                null));

        assertThat(
                        DocVideos.contentVideos(
                                Map.of("content", Map.of("root", "root", "units", units))))
                .isEmpty();
        assertThat(DocVideos.contentVideos(Map.of())).isEmpty();
        assertThat(DocVideos.hasContentVideo(null)).isFalse();
    }

    @Test
    @DisplayName("Given 导出结果的 pages When 读取 Then 跳过格式不对的项；没有 pages 时为空")
    void should_read_page_starts() {
        var pages =
                List.of(
                        Map.of("index", 0, "startMs", 0),
                        Map.of("index", 1),
                        "bad",
                        Map.of("index", 2, "startMs", 2_033L));

        assertThat(DocVideos.pagesOf(pages))
                .containsExactly(new PageStart(0, 0), new PageStart(2, 2_033));
        assertThat(DocVideos.pagesOf(null)).isEmpty();
    }

    @Test
    @DisplayName("Given 多个包含本文档的文档 When 选容器 Then 课程优先，其次文件夹、空间，否则取第一个")
    void should_choose_container_by_type() {
        var nav = doc("nav", "module", "导航");
        var space = doc("space", "space", "工作区");
        var folder = doc("folder", "document", "文件夹");
        var course = doc("course", "document", "课程");

        assertThat(DocVideos.chooseContainer(List.of(nav, folder, course))).contains(course);
        assertThat(DocVideos.chooseContainer(List.of(nav, space, folder))).contains(folder);
        assertThat(DocVideos.chooseContainer(List.of(nav, space))).contains(space);
        assertThat(DocVideos.chooseContainer(List.of(nav))).contains(nav);
        assertThat(DocVideos.chooseContainer(List.of())).isEmpty();
    }

    @Test
    @DisplayName("Given 容器的子文档 When 生成系列条目 Then 保持包含顺序并标出本文档与有视频的文档")
    void should_keep_containment_order_in_series() {
        var a = doc("a", "document", "演示");
        var b = doc("b", "document", "文档");
        var c = doc("c", "document", "演示");

        var items = DocVideos.seriesItems(List.of(c, a, b), b.uid(), Set.of(c.uid(), b.uid()));

        assertThat(items)
                .extracting(
                        e -> e.doc().title(),
                        DocVideos.SeriesEntry::hasVideo,
                        DocVideos.SeriesEntry::current)
                .containsExactly(
                        tuple("c", true, false), tuple("a", false, false), tuple("b", true, true));
    }

    @Test
    @DisplayName("Given 成功的导出任务 When 映射为视频 Then 版本号等于当前版本时为 current，并带每页起点")
    void should_map_export_job_to_video() {
        var result =
                Map.<String, Object>of(
                        "fileId", 99,
                        "durationMs", 5_000,
                        "versionNo", 3,
                        "pages",
                                List.of(
                                        Map.of("index", 0, "startMs", 0),
                                        Map.of("index", 1, "startMs", 2_000)));

        var current = SdocVideoService.exportVideo(job(result), 3);
        var stale = SdocVideoService.exportVideo(job(result), 4);

        assertThat(current.source()).isEqualTo("export");
        assertThat(current.fileId()).isEqualTo("99");
        assertThat(current.url()).isEqualTo("/api/system/files/99/content");
        assertThat(current.durationMs()).isEqualTo(5_000L);
        assertThat(current.versionNo()).isEqualTo(3);
        assertThat(current.current()).isTrue();
        assertThat(current.pages())
                .containsExactly(
                        new SdocVideoService.SdocVideoPageVO(0, 0),
                        new SdocVideoService.SdocVideoPageVO(1, 2_000));
        assertThat(stale.current()).isFalse();
    }

    // ---------------------------------------------------------------- 工具

    private static Map<String, Object> unit(
            String semantic, Map<String, Object> data, List<String> children) {
        var unit = new HashMap<String, Object>();
        unit.put("semantic", semantic);
        unit.put("data", data);
        if (children != null) {
            unit.put("children", children);
        }
        return unit;
    }

    private static Map<String, Object> asset(
            String source, String id, String mediaType, String mime, Integer durationMs) {
        var hint = new HashMap<String, Object>();
        if (mediaType != null) {
            hint.put("mediaType", mediaType);
        }
        if (mime != null) {
            hint.put("mime", mime);
        }
        if (durationMs != null) {
            hint.put("durationMs", durationMs);
        }
        return Map.of("source", source, "id", id, "hint", hint);
    }

    /** 测试用文档：uid 由标题生成，便于断言。 */
    private static SdocDocVO doc(String title, String kind, String typeName) {
        return new SdocDocVO(
                (long) title.hashCode(),
                UUID.nameUUIDFromBytes(title.getBytes(StandardCharsets.UTF_8)).toString(),
                title,
                kind,
                null,
                typeName,
                title,
                "",
                null,
                List.of(),
                false,
                "ACTIVE",
                1,
                null,
                false,
                false,
                true);
    }

    private static SdocJobRow job(Map<String, Object> result) {
        return new SdocJobRow(
                1L,
                UUID.randomUUID(),
                SdocJobKind.EXPORT,
                10L,
                UUID.randomUUID(),
                Map.of(),
                "SUCCEEDED",
                1,
                100,
                null,
                result,
                null,
                null,
                null,
                null,
                null,
                5L,
                Instant.now(),
                Instant.now());
    }
}
