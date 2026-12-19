package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.stereotype.Component;

import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;

import lombok.extern.slf4j.Slf4j;

/**
 * 已登记的导入处理器：沿目标类型的继承链（{@link SdocTypeVO#lineage()}，自身到根）逐级查找，第一个「类型短码相同且能处理全部格式」的处理器即用。
 */
@Slf4j
@Component
public class SdocImportHandlers {

    private final List<SdocImportHandler> handlers;

    public SdocImportHandlers(List<SdocImportHandler> handlers) {
        this.handlers = List.copyOf(handlers);
        handlers.forEach(
                handler -> log.info("导入处理器 {} 格式 {}", handler.key(), handler.formats()));
    }

    /** 能处理该类型下全部格式的处理器；没有时为空。 */
    public Optional<SdocImportHandler> find(SdocTypeVO type, Set<String> formats) {
        return find(type == null ? List.of() : type.lineage(), formats);
    }

    /** 同上，直接给出继承链（类型短码，自身到根）。 */
    public Optional<SdocImportHandler> find(List<String> lineage, Set<String> formats) {
        if (lineage == null) {
            return Optional.empty();
        }
        for (var shortCode : lineage) {
            for (var handler : handlers) {
                if (handler.targetType().equals(shortCode)
                        && handler.formats().containsAll(formats)) {
                    return Optional.of(handler);
                }
            }
        }
        return Optional.empty();
    }

    /** 该类型可导入的格式（继承链上所有处理器的并集），用于拒绝提交时提示。 */
    public Set<String> formatsFor(SdocTypeVO type) {
        var formats = new TreeSet<String>();
        if (type == null || type.lineage() == null) {
            return formats;
        }
        for (var handler : handlers) {
            if (type.lineage().contains(handler.targetType())) {
                formats.addAll(handler.formats());
            }
        }
        return formats;
    }
}
