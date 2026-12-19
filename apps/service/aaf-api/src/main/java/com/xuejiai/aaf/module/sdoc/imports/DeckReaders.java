package com.xuejiai.aaf.module.sdoc.imports;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Component;

/** 已登记的读取器：按文件名与 MIME 或按格式查找。 */
@Component
public class DeckReaders {

    private final List<DeckReader> readers;

    public DeckReaders(List<DeckReader> readers) {
        this.readers = List.copyOf(readers);
    }

    /** 接受该文件的读取器；没有时为空。 */
    public Optional<DeckReader> forFile(String name, String mime) {
        return readers.stream().filter(reader -> reader.accepts(name, mime)).findFirst();
    }

    /** 指定格式的读取器；没有时为空。 */
    public Optional<DeckReader> forFormat(String format) {
        return readers.stream().filter(reader -> reader.format().equals(format)).findFirst();
    }
}
