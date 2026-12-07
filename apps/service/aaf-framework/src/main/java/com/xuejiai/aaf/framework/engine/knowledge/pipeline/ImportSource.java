package com.xuejiai.aaf.framework.engine.knowledge.pipeline;

import java.io.IOException;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;

/** 入库管道的导入一步：返回章节与可选结构；抛 IOException 判文档失败，抛不可重试异常时文档失败且不重试。 */
@FunctionalInterface
public interface ImportSource {

    ImportResult load() throws IOException;
}
