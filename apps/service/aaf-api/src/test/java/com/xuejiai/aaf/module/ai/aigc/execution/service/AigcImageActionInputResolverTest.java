package com.xuejiai.aaf.module.ai.aigc.execution.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;

import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcChannelSpecApi;
import com.xuejiai.aaf.module.ai.aigc.configuration.api.AigcSnippetApi;
import com.xuejiai.aaf.module.ai.aigc.execution.api.AigcActionCommand;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectApi;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectLifecycle;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectObjectView;
import com.xuejiai.aaf.module.ai.aigc.project.api.AigcProjectView;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class AigcImageActionInputResolverTest extends BaseMockitoUnitTest {

    private static final String PLAN =
            """
            整体方向

            ```json
            {"pages":[{"index":2,"headline":"第二页标题"}]}
            ```
            """;

    @Mock private AigcProjectApi projectApi;
    @Mock private AigcChannelSpecApi channelSpecApi;
    @Mock private AigcSnippetApi snippetApi;

    private AigcImageActionInputResolver resolver;

    @BeforeEach
    void setUp() {
        resolver = new AigcImageActionInputResolver(projectApi, channelSpecApi, snippetApi);
    }

    @Test
    @DisplayName("Given 动作参数未开启 pagePlanExcerpt When 解析图像输入 Then 不摘取上游规划")
    void should_skip_excerpt_when_page_plan_excerpt_not_enabled() {
        // mock 方法
        when(projectApi.actionInputPreset(1L, 11L, "image.generate"))
                .thenReturn(Map.of("useChannelSize", true));

        // 调用
        var resolved = resolver.resolve(project(), object(), command());

        // 断言
        assertThat(resolved.promptAppendix()).isNull();
        verify(projectApi, never()).adoptedSourceDocumentContents(anyLong(), anyLong());
    }

    @Test
    @DisplayName("Given 蓝图开启 pagePlanExcerpt When 解析图像输入 Then 按对象序号摘取本页内容")
    void should_render_excerpt_when_page_plan_excerpt_enabled() {
        // mock 方法
        when(projectApi.actionInputPreset(1L, 11L, "image.generate"))
                .thenReturn(Map.of("pagePlanExcerpt", true));
        when(projectApi.adoptedSourceDocumentContents(1L, 11L)).thenReturn(List.of(PLAN));

        // 调用
        var resolved = resolver.resolve(project(), object(), command());

        // 断言
        assertThat(resolved.promptAppendix()).contains("第 2 页").contains("第二页标题");
    }

    private AigcProjectObjectView object() {
        return new AigcProjectObjectView(
                11L,
                1L,
                "deliverables.image.02",
                "image",
                2,
                "image_deliverable",
                "推广图片 02",
                "REQUIRED",
                "DELIVERABLE",
                "MEDIA_VERSION",
                "image.generate",
                null,
                "EMPTY",
                null);
    }

    private AigcActionCommand command() {
        return new AigcActionCommand(
                1L,
                11L,
                "image.generate",
                "生成推广图",
                null,
                Map.of(),
                List.of(),
                List.of(11L),
                1,
                1L,
                true,
                "idem-image",
                null);
    }

    private AigcProjectView project() {
        return new AigcProjectView(
                1L,
                2L,
                3L,
                "推广项目",
                AigcProjectLifecycle.CREATING,
                1,
                91L,
                "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
                "new_product",
                "standard",
                "manual",
                List.of(),
                List.of(),
                null,
                BigDecimal.ZERO,
                null,
                null,
                null,
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                null,
                List.of(),
                Map.of(),
                null,
                null,
                null,
                7L);
    }
}
