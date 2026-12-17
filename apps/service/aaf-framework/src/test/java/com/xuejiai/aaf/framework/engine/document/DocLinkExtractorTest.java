package com.xuejiai.aaf.framework.engine.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.jdbc.core.JdbcTemplate;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** contains 抽取与包含环、深度判定单元测试；判定的 SQL 由 mock JdbcTemplate 代替，只测参数与结果处理。 */
class DocLinkExtractorTest extends BaseMockitoUnitTest {

    private static final UUID DOC = UUID.fromString("0193f000-0000-7000-8000-000000000001");
    private static final UUID CHILD_A = UUID.fromString("0193f000-0000-7000-8000-00000000000a");
    private static final UUID CHILD_B = UUID.fromString("0193f000-0000-7000-8000-00000000000b");
    private static final UUID CHILD_C = UUID.fromString("0193f000-0000-7000-8000-00000000000c");
    private static final long DOC_ID = 10L;

    @Mock private JdbcTemplate jdbcTemplate;
    @InjectMocks private DocLinkExtractor extractor;

    // ==================== contains 抽取 ====================

    @Test
    @DisplayName(
            "Given uid 字符串与 {doc, version} 混排 When 抽取 contains Then 字符串为 SOFT、带 version 为 HARD，顺序保留")
    void should_extract_soft_and_hard_links_in_order() {
        // 准备参数
        var contains =
                List.<Object>of(
                        CHILD_A.toString(),
                        Map.of("doc", CHILD_B.toString(), "version", 3),
                        Map.of("doc", CHILD_C.toString()));

        // 调用
        var links = extractor.extractContains(DOC, contains);

        // 断言
        assertThat(links)
                .extracting(
                        DocContainsLink::toDocUid,
                        DocContainsLink::order,
                        DocContainsLink::mode,
                        DocContainsLink::pinnedVersionNo)
                .containsExactly(
                        tuple(CHILD_A, 0, "SOFT", null),
                        tuple(CHILD_B, 1, "HARD", 3),
                        tuple(CHILD_C, 2, "SOFT", null));
    }

    @Test
    @DisplayName("Given 同一父子对 When 多次抽取 Then 关系 uid 稳定且等于派生值，不同父子对不同")
    void should_derive_stable_link_uid_per_parent_child_pair() {
        // 调用
        var first = extractor.extractContains(DOC, List.of(CHILD_A.toString()));
        var second =
                extractor.extractContains(
                        DOC, List.of(Map.of("doc", CHILD_A.toString(), "version", 7)));

        // 断言：同一父子对与软硬、版本无关
        assertThat(first.get(0).uid()).isEqualTo(second.get(0).uid());
        assertThat(first.get(0).uid()).isEqualTo(DocLinkExtractor.linkUid(DOC, CHILD_A));
        assertThat(DocLinkExtractor.linkUid(DOC, CHILD_A))
                .isNotEqualTo(DocLinkExtractor.linkUid(DOC, CHILD_B));
        assertThat(DocLinkExtractor.linkUid(DOC, CHILD_A))
                .isNotEqualTo(DocLinkExtractor.linkUid(CHILD_A, DOC));
    }

    @Test
    @DisplayName("Given 同一子文档出现两次 When 抽取 contains Then 只保留第一次，序号连续")
    void should_keep_first_occurrence_when_child_duplicated() {
        // 准备参数
        var contains =
                List.<Object>of(
                        CHILD_A.toString(),
                        Map.of("doc", CHILD_A.toString(), "version", 2),
                        CHILD_B.toString());

        // 调用
        var links = extractor.extractContains(DOC, contains);

        // 断言
        assertThat(links)
                .extracting(
                        DocContainsLink::toDocUid, DocContainsLink::order, DocContainsLink::mode)
                .containsExactly(tuple(CHILD_A, 0, "SOFT"), tuple(CHILD_B, 1, "SOFT"));
    }

    @Test
    @DisplayName("Given uid 前后有空白 When 抽取 contains Then 去空白后解析")
    void should_trim_uid_when_extracting() {
        var links = extractor.extractContains(DOC, List.of("  " + CHILD_A + " "));

        assertThat(links).extracting(DocContainsLink::toDocUid).containsExactly(CHILD_A);
    }

    @Test
    @DisplayName("Given contains 为空、null 或非数组 When 抽取 Then 返回空列表")
    void should_return_empty_when_contains_absent_or_not_list() {
        assertThat(extractor.extractContains(DOC, null)).isEmpty();
        assertThat(extractor.extractContains(DOC, List.of())).isEmpty();
        assertThat(extractor.extractContains(DOC, Map.of("doc", CHILD_A.toString()))).isEmpty();
    }

    @Test
    @DisplayName("Given contains 包含自身 When 抽取 Then 抛出 BAD_REQUEST 业务异常")
    void should_throw_when_doc_contains_itself() {
        assertThatThrownBy(() -> extractor.extractContains(DOC, List.of(DOC.toString())))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("文档不能包含自身")
                .extracting("code")
                .isEqualTo(GlobalErrorCode.BAD_REQUEST.code());
    }

    @Test
    @DisplayName("Given contains 中 uid 非法 When 抽取 Then 抛出业务异常并带出非法值")
    void should_throw_when_uid_invalid() {
        assertThatThrownBy(() -> extractor.extractContains(DOC, List.of("not-a-uuid")))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("not-a-uuid");
        assertThatThrownBy(() -> extractor.extractContains(DOC, List.of(Map.of("doc", "bad"))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("bad");
    }

    @Test
    @DisplayName("Given contains 项既非字符串也非 {doc} 对象 When 抽取 Then 抛出格式非法业务异常")
    void should_throw_when_item_format_invalid() {
        assertThatThrownBy(() -> extractor.extractContains(DOC, List.of(123)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("contains 项格式非法");
        assertThatThrownBy(() -> extractor.extractContains(DOC, List.of(Map.of("version", 1))))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("contains 项格式非法");
        assertThatThrownBy(() -> extractor.extractContains(DOC, Arrays.asList((Object) null)))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("contains 项格式非法");
    }

    // ==================== 包含环与深度 ====================

    @Test
    @DisplayName("Given 向上 2 层、向下 3 层（合计刚好 5） When 判定包含 Then 通过，且两条查询带入文档 ID 与上限")
    void should_pass_when_total_depth_equals_limit() {
        // mock 方法
        mockDown(3, false);
        mockUp(2);

        // 调用 + 断言
        assertThatCode(() -> extractor.checkContainment(DOC_ID)).doesNotThrowAnyException();
        verify(jdbcTemplate)
                .queryForMap(
                        contains("WITH RECURSIVE down"),
                        eq(DOC_ID),
                        eq(DOC_ID),
                        eq(DocLinkExtractor.MAX_CONTAINS_DEPTH));
        verify(jdbcTemplate)
                .queryForObject(
                        contains("WITH RECURSIVE up"),
                        eq(Integer.class),
                        eq(DOC_ID),
                        eq(DOC_ID),
                        eq(DocLinkExtractor.MAX_CONTAINS_DEPTH));
    }

    @Test
    @DisplayName("Given 向上 3 层、向下 3 层（合计 6） When 判定包含 Then 抛出层级超限业务异常")
    void should_throw_when_total_depth_exceeds_limit() {
        // mock 方法
        mockDown(3, false);
        mockUp(3);

        // 调用 + 断言
        assertThatThrownBy(() -> extractor.checkContainment(DOC_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("包含层级超过 5 层")
                .hasMessageContaining("上 3 层，下 3 层");
    }

    @Test
    @DisplayName("Given 只向下 6 层 When 判定包含 Then 抛出层级超限业务异常")
    void should_throw_when_down_depth_exceeds_limit() {
        mockDown(6, false);
        mockUp(0);

        assertThatThrownBy(() -> extractor.checkContainment(DOC_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("包含层级超过");
    }

    @Test
    @DisplayName("Given 只向下 5 层且向上查询无结果 When 判定包含 Then 通过")
    void should_pass_when_down_depth_equals_limit_and_up_null() {
        mockDown(5, false);
        when(jdbcTemplate.queryForObject(
                        contains("WITH RECURSIVE up"),
                        eq(Integer.class),
                        eq(DOC_ID),
                        eq(DOC_ID),
                        eq(5)))
                .thenReturn(null);

        assertThatCode(() -> extractor.checkContainment(DOC_ID)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("Given 向下递归发现回到本文档 When 判定包含 Then 抛出成环业务异常，且不再查询向上深度")
    void should_throw_when_containment_cyclic() {
        // mock 方法
        mockDown(2, true);

        // 调用 + 断言
        assertThatThrownBy(() -> extractor.checkContainment(DOC_ID))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("包含关系成环")
                .extracting("code")
                .isEqualTo(GlobalErrorCode.BAD_REQUEST.code());
        verify(jdbcTemplate, never())
                .queryForObject(anyString(), eq(Integer.class), eq(DOC_ID), eq(DOC_ID), eq(5));
    }

    private void mockDown(int maxDepth, boolean cyclic) {
        var row = new HashMap<String, Object>();
        row.put("max_depth", maxDepth);
        row.put("cyclic", cyclic);
        when(jdbcTemplate.queryForMap(
                        contains("WITH RECURSIVE down"), eq(DOC_ID), eq(DOC_ID), eq(5)))
                .thenReturn(row);
    }

    private void mockUp(int depth) {
        when(jdbcTemplate.queryForObject(
                        contains("WITH RECURSIVE up"),
                        eq(Integer.class),
                        eq(DOC_ID),
                        eq(DOC_ID),
                        eq(5)))
                .thenReturn(depth);
    }
}
