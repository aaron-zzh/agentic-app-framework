package com.xuejiai.aaf.module.sdoc.imports;

import java.util.Map;
import java.util.Set;

/**
 * 导入处理器：一个目标类型下处理一组格式；Spring Bean 自动登记（AAF-143 design.md「处理器扩展点」）。
 *
 * <p>处理器只管组装：文件已由读取器读成 {@link Deck}，经 {@link SdocImportContext#entries()} 按合并顺序给出。须幂等：同样的输入得到同样的结构（单元
 * id 除外）。
 */
public interface SdocImportHandler {

    /** 目标类型短码，如 t-presentation；t-doc 为普通文档的兜底。 */
    String targetType();

    /** 能处理的格式：pdf / image / markdown。 */
    Set<String> formats();

    /** 新建：多个文件合并为一份文档的元数据、内容层与视图层。 */
    SdocImportOutput create(SdocImportContext context);

    /**
     * 追加：在目标文档当前快照上合并新内容，返回整份新的元数据、内容层与视图层。
     *
     * @param target 目标文档保存时的最新快照（含 title 等元数据、content、layouts）
     */
    SdocImportOutput append(SdocImportContext context, Map<String, Object> target);

    /** 处理器键，记入任务结果：目标类型短码 + 「/」+ 实现类名。 */
    default String key() {
        return targetType() + "/" + getClass().getSimpleName();
    }
}
