package com.xuejiai.aaf.module.sdoc.export;

import java.util.Map;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;

/**
 * 导出视频的尺寸与坐标换算（AAF-144 #14407）：分页视图的设计尺寸（如 1920×1080）按分辨率（短边 1080 / 720）等比缩放为输出尺寸，节点 frame 按同一比例换算。
 *
 * <p>输出宽高取偶数（H.264 + yuv420p 要求）。
 */
final class ExportGeometry {

    static final String RESOLUTION_1080P = "1080p";
    static final String RESOLUTION_720P = "720p";

    /** 分页视图没有 design 时的默认设计尺寸（与导入一致）。 */
    static final Size DEFAULT_DESIGN = new Size(1920, 1080);

    private ExportGeometry() {}

    /** 宽高（像素）。 */
    record Size(int width, int height) {}

    /** 矩形：左上角与宽高（像素）。 */
    record Frame(int x, int y, int w, int h) {}

    /**
     * 分辨率的短边像素。
     *
     * @throws BusinessException 不是 1080p / 720p
     */
    static int shortSideOf(String resolution) {
        if (resolution == null
                || resolution.isBlank()
                || RESOLUTION_1080P.equals(resolution.trim())) {
            return 1080;
        }
        if (RESOLUTION_720P.equals(resolution.trim())) {
            return 720;
        }
        throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "分辨率只能是 1080p 或 720p");
    }

    /** 设计尺寸：{@code {width, height}} 均为正数时取之，否则为 {@link #DEFAULT_DESIGN}。 */
    static Size designOf(Object value) {
        if (value instanceof Map<?, ?> map
                && map.get("width") instanceof Number w
                && map.get("height") instanceof Number h
                && w.intValue() > 0
                && h.intValue() > 0) {
            return new Size(w.intValue(), h.intValue());
        }
        return DEFAULT_DESIGN;
    }

    /** 输出尺寸：设计尺寸等比缩放到短边为 shortSide，宽高取偶数。 */
    static Size outputSize(Size design, int shortSide) {
        var scale = scaleOf(design, shortSide);
        return new Size(even(design.width() * scale), even(design.height() * scale));
    }

    /** 设计坐标到输出坐标的缩放比例。 */
    static double scaleOf(Size design, int shortSide) {
        return (double) shortSide / Math.min(design.width(), design.height());
    }

    /** 节点 frame（{@code {x, y, w, h}}）；缺字段或宽高不为正时为空。 */
    static Frame frameOf(Object value) {
        if (value instanceof Map<?, ?> map
                && map.get("x") instanceof Number x
                && map.get("y") instanceof Number y
                && map.get("w") instanceof Number w
                && map.get("h") instanceof Number h
                && w.doubleValue() > 0
                && h.doubleValue() > 0) {
            return new Frame(
                    (int) Math.round(x.doubleValue()),
                    (int) Math.round(y.doubleValue()),
                    (int) Math.round(w.doubleValue()),
                    (int) Math.round(h.doubleValue()));
        }
        return null;
    }

    /** 按比例换算 frame；宽高至少 2 像素。 */
    static Frame scale(Frame frame, double scale) {
        return new Frame(
                (int) Math.round(frame.x() * scale),
                (int) Math.round(frame.y() * scale),
                Math.max(2, (int) Math.round(frame.w() * scale)),
                Math.max(2, (int) Math.round(frame.h() * scale)));
    }

    /**
     * 数字人圆形区域：在换算后的 frame 内取居中的正方形，边长取偶数，并限制在画面内。
     *
     * @return 正方形（w = h）
     */
    static Frame avatarSquare(Frame frame, double scale, Size output) {
        var scaled = scale(frame, scale);
        var side = Math.max(2, Math.min(scaled.w(), scaled.h()) / 2 * 2);
        side = Math.min(side, Math.min(output.width(), output.height()) / 2 * 2);
        var x = scaled.x() + (scaled.w() - side) / 2;
        var y = scaled.y() + (scaled.h() - side) / 2;
        x = Math.clamp(x, 0, output.width() - side);
        y = Math.clamp(y, 0, output.height() - side);
        return new Frame(x, y, side, side);
    }

    /** 四舍五入后取不小于 2 的偶数。 */
    static int even(double value) {
        return Math.max(2, (int) Math.round(value / 2) * 2);
    }
}
