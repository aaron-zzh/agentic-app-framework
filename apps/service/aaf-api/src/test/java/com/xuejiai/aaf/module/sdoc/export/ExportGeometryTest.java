package com.xuejiai.aaf.module.sdoc.export;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Frame;
import com.xuejiai.aaf.module.sdoc.export.ExportGeometry.Size;

/** 导出尺寸与坐标换算单元测试。 */
class ExportGeometryTest {

    @Test
    @DisplayName("Given 分辨率 When 取短边 Then 1080p 为 1080、720p 为 720、空为 1080，其他报错")
    void should_parse_resolution() {
        assertThat(ExportGeometry.shortSideOf("1080p")).isEqualTo(1080);
        assertThat(ExportGeometry.shortSideOf("720p")).isEqualTo(720);
        assertThat(ExportGeometry.shortSideOf(null)).isEqualTo(1080);
        assertThatThrownBy(() -> ExportGeometry.shortSideOf("4k"))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("Given 横竖设计尺寸 When 按 720p 换算 Then 短边为 720 且宽高为偶数")
    void should_scale_output_size() {
        assertThat(ExportGeometry.outputSize(new Size(1920, 1080), 720))
                .isEqualTo(new Size(1280, 720));
        assertThat(ExportGeometry.outputSize(new Size(1080, 1920), 720))
                .isEqualTo(new Size(720, 1280));
        // PDF 比例 1920×1358：缩放后 1018.2 → 1018
        assertThat(ExportGeometry.outputSize(new Size(1920, 1358), 720).width()).isEven();
    }

    @Test
    @DisplayName("Given 设计尺寸缺失 When 读取 Then 默认 1920×1080")
    void should_default_design() {
        assertThat(ExportGeometry.designOf(null)).isEqualTo(new Size(1920, 1080));
        assertThat(ExportGeometry.designOf(Map.of("width", 1080, "height", 1920)))
                .isEqualTo(new Size(1080, 1920));
    }

    @Test
    @DisplayName("Given 数字人 frame When 按 720p 换算 Then 为居中正方形且边长为偶数")
    void should_map_avatar_square() {
        // 准备参数：横版默认 frame(1580, 560, 280, 280)，比例 2/3
        var frame = ExportGeometry.frameOf(Map.of("x", 1580, "y", 560, "w", 280, "h", 280));

        // 调用
        var square = ExportGeometry.avatarSquare(frame, 720.0 / 1080, new Size(1280, 720));

        // 断言：280×2/3≈187 → 186
        assertThat(square).isEqualTo(new Frame(1053, 373, 186, 186));
    }

    @Test
    @DisplayName("Given 越出画面的 frame When 换算数字人区域 Then 限制在画面内")
    void should_clamp_avatar_inside_output() {
        var square =
                ExportGeometry.avatarSquare(
                        new Frame(1900, 1000, 300, 300), 1.0, new Size(1920, 1080));

        assertThat(square.x() + square.w()).isLessThanOrEqualTo(1920);
        assertThat(square.y() + square.h()).isLessThanOrEqualTo(1080);
    }

    @Test
    @DisplayName("Given 缺字段或宽为 0 的 frame When 读取 Then 为空")
    void should_reject_invalid_frame() {
        assertThat(ExportGeometry.frameOf(Map.of("x", 0, "y", 0, "w", 0, "h", 10))).isNull();
        assertThat(ExportGeometry.frameOf(Map.of("x", 0, "y", 0))).isNull();
    }
}
