package com.xuejiai.aaf.module.sdoc.imports;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 处理器拿到的导入上下文：任务、所有者、已读取的文件（按合并顺序）、追加位置、新建标题、舞台比例与课程设定，以及进度、取消检查与报告收集。 */
public final class SdocImportContext {

    /** 舞台比例：标准（16:9 或 9:16）。 */
    public static final String RATIO_STANDARD = "standard";

    /** 舞台比例：跟随 PDF 页面。 */
    public static final String RATIO_PDF = "pdf";

    private final UUID jobUid;
    private final long ownerId;
    private final String title;
    private final Integer position;
    private final String ratio;
    private final Map<String, Object> course;
    private final List<Entry> entries;
    private final DeckReader.Progress progress;
    private final Runnable cancelCheck;
    private final List<String> warnings = new ArrayList<>();

    /**
     * @param jobUid 任务 uid
     * @param ownerId 所有者
     * @param title 新建的标题；为空时取第一个文件的标题
     * @param position 追加位置（演示：插在第几页之后，从 1 开始；0 为最前）；为空时追加到末尾
     * @param ratio 舞台比例，见 {@link #RATIO_STANDARD}、{@link #RATIO_PDF}；为空时为标准
     * @param course 新建演示的课程设定（AAF-144 #14414，已规范化）；为空时不写
     * @param entries 已读取的文件，按合并顺序
     * @param progress 进度回调
     * @param cancelCheck 取消检查，已取消时抛异常
     */
    public SdocImportContext(
            UUID jobUid,
            long ownerId,
            String title,
            Integer position,
            String ratio,
            Map<String, Object> course,
            List<Entry> entries,
            DeckReader.Progress progress,
            Runnable cancelCheck) {
        this.jobUid = jobUid;
        this.ownerId = ownerId;
        this.title = title;
        this.position = position;
        this.ratio = ratio == null || ratio.isBlank() ? RATIO_STANDARD : ratio;
        this.course = course == null ? Map.of() : new LinkedHashMap<>(course);
        this.entries = List.copyOf(entries);
        this.progress = progress == null ? DeckReader.Progress.NONE : progress;
        this.cancelCheck = cancelCheck == null ? () -> {} : cancelCheck;
    }

    public UUID jobUid() {
        return jobUid;
    }

    public long ownerId() {
        return ownerId;
    }

    public String title() {
        return title;
    }

    public Integer position() {
        return position;
    }

    public String ratio() {
        return ratio;
    }

    /** 新建演示的课程设定（只读副本）；没有时为空 Map。 */
    public Map<String, Object> course() {
        return new LinkedHashMap<>(course);
    }

    public List<Entry> entries() {
        return entries;
    }

    /** 新建的标题：指定的标题，否则第一个文件的 Deck 标题。 */
    public String titleOrFirst() {
        if (title != null && !title.isBlank()) {
            return title.trim();
        }
        return entries.isEmpty() ? "未命名" : entries.getFirst().deck().title();
    }

    public void progress(int done, int total, String step) {
        progress.report(done, total, step);
    }

    public void checkCancelled() {
        cancelCheck.run();
    }

    /** 记一条导入报告。 */
    public void warn(String warning) {
        warnings.add(warning);
    }

    /** 读取器的警告与处理器记下的报告。 */
    public List<String> warnings() {
        var all = new ArrayList<String>();
        for (var entry : entries) {
            entry.deck().warnings().forEach(w -> all.add(entry.file().name() + "：" + w));
        }
        all.addAll(warnings);
        return all;
    }

    /**
     * 一个已读取的文件。
     *
     * @param file 平台文件
     * @param format 格式
     * @param deck 读取结果
     */
    public record Entry(ImportFile file, String format, Deck deck) {}
}
