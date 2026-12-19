package com.xuejiai.aaf.module.sdoc.imports;

/**
 * 导入读取器：一种格式一个实现，Spring Bean 自动登记；只读平台文件、输出 {@link Deck}，不保存（AAF-143 design.md「处理器扩展点」）。
 */
public interface DeckReader {

    /** 格式：pdf / image / markdown。 */
    String format();

    /** 是否接受该文件（按扩展名与 MIME）。 */
    boolean accepts(String name, String mime);

    /** 单个文件上限（字节）。 */
    long maxBytes();

    /**
     * 读取一个文件。
     *
     * @param file 平台文件
     * @param progress 进度回调；步骤之间调用，同时检查是否已取消
     * @throws com.xuejiai.aaf.common.exception.BusinessException 文件损坏、加密或超限，message 为中文提示
     */
    Deck read(ImportFile file, Progress progress);

    /** 读取进度回调。 */
    @FunctionalInterface
    interface Progress {
        /** 已完成 done / total，step 为当前步骤说明。 */
        void report(int done, int total, String step);

        /** 不汇报进度。 */
        Progress NONE = (done, total, step) -> {};
    }
}
