package com.xuejiai.aaf.module.sdoc.doc.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.engine.document.DocValidationException;
import com.xuejiai.aaf.framework.engine.document.DocValidator;
import com.xuejiai.aaf.framework.engine.document.DocVersionWrite;
import com.xuejiai.aaf.framework.engine.document.DocVersionWriter;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 内置文档入库（document-tech.md「sdoc.doc · 内置文档」）：启动时扫描 {@code classpath:sdoc/builtin/}（跳过 {@code
 * samples/}），按 uid 比对：库中没有则新建第 1 版，文件 revision 大于库中 builtin_revision 则追加版本，否则跳过。
 *
 * <p>内置文档不设所有者：builtin = TRUE、visibility = SYSTEM、组织 / 工作区 / 所有者为空，版本来源 BUILTIN、作者
 * SYSTEM。先写类型文档再写其他文档， 实例的 type_id 按 typeName 找到类型文档（kind = type 且内容 typeName 相同）后回填；找不到类型文档时为空并告警。
 *
 * <p>写入前按文件中的类型 schema 校验全部内置文档（{@link DocValidator}）；格式或结构不合法、写入失败即启动失败。每份文档一个事务；开关 {@code
 * aaf.sdoc.builtin.enabled}（默认开启）。
 */
@Slf4j
@Component
@RequiredArgsConstructor
@ConditionalOnProperty(
        prefix = "aaf.sdoc.builtin",
        name = "enabled",
        havingValue = "true",
        matchIfMissing = true)
public class SdocBuiltinLoader implements ApplicationRunner {

    private static final String LOCATION = "classpath*:sdoc/builtin/**/*.md";
    private static final String ROOT_MARKER = "/sdoc/builtin/";
    private static final String SAMPLES_DIR = "samples/";
    private static final String KIND_TYPE = "type";

    private final DocStore docStore;
    private final DocValidator docValidator;
    private final DocVersionWriter docVersionWriter;

    @Override
    public void run(ApplicationArguments args) throws IOException {
        var documents = scan();
        validateAll(documents);
        var created = 0;
        var appended = 0;
        var missingTypes = new ArrayList<String>();
        for (var doc : documents) {
            var existing = docStore.findHead(doc.uid().toString());
            if (existing.isPresent()) {
                var head = existing.get();
                if (!head.builtin()) {
                    throw new IllegalStateException(
                            "内置文档 " + doc.path() + " 的 uid 已被非内置文档占用：" + doc.uid());
                }
                if (head.builtinRevision() != null && head.builtinRevision() >= doc.revision()) {
                    continue;
                }
            }
            Long typeId = null;
            if (doc.typeName() != null) {
                typeId = docStore.findTypeDocId(doc.typeName()).orElse(null);
                if (typeId == null) {
                    missingTypes.add(doc.typeName());
                }
            }
            var result = docVersionWriter.write(toWrite(doc, typeId));
            if (result.created()) {
                created++;
            } else {
                appended++;
            }
        }
        if (!missingTypes.isEmpty()) {
            log.warn(
                    "以下 typeName 没有对应的类型文档，type_id 留空：{}",
                    missingTypes.stream().distinct().sorted().toList());
        }
        log.info(
                "内置文档入库完成：共 {} 份，新建 {}，追加版本 {}，未变 {}",
                documents.size(),
                created,
                appended,
                documents.size() - created - appended);
    }

    /**
     * 写入前按文件中的类型文档校验全部内置文档（不论是否变化）：内容层与视图层按类型沿 extends 继承的 schema 校验，任何一份不合法即启动失败，
     * 并列出全部不合法的文件。typeName 在文件中找不到类型文档的不校验（入库时另有告警）。
     */
    private void validateAll(List<SdocBuiltinDocument> documents) {
        var types = new HashMap<String, Map<?, ?>>();
        for (var doc : documents) {
            if (KIND_TYPE.equals(doc.kind())
                    && doc.content() instanceof Map<?, ?> content
                    && content.get("typeName") instanceof String name) {
                types.putIfAbsent(name, content);
            }
        }
        var failures = new ArrayList<String>();
        for (var doc : documents) {
            var chain = typeChain(types, doc.typeName());
            if (chain.isEmpty()) {
                continue;
            }
            try {
                docValidator.validate(
                        doc.typeName(),
                        SdocDocService.inherited(chain, "contentSchema"),
                        SdocDocService.inherited(chain, "layoutsSchema"),
                        doc.content(),
                        doc.layouts());
            } catch (DocValidationException failure) {
                failures.add(doc.path() + "：" + failure.getMessage());
            }
        }
        if (!failures.isEmpty()) {
            throw new IllegalStateException(
                    "内置文档不符合类型 schema（共 "
                            + failures.size()
                            + " 份）：\n"
                            + String.join("\n", failures));
        }
    }

    /** 类型名的继承链（自身在前、祖先在后）；类型不在文件中时为空，extends 成环或过深时截断。 */
    private static List<Map<?, ?>> typeChain(Map<String, Map<?, ?>> types, String typeName) {
        var chain = new ArrayList<Map<?, ?>>();
        var seen = new HashSet<String>();
        var name = typeName;
        while (name != null
                && chain.size() < SdocDocService.MAX_TYPE_DEPTH
                && seen.add(name)
                && types.get(name) instanceof Map<?, ?> content) {
            chain.add(content);
            name =
                    content.get("extends") instanceof String parent && !parent.isBlank()
                            ? parent
                            : null;
        }
        return chain;
    }

    /** 扫描并解析；类型文档排在前面，其余按路径排序；uid 与短码不得重复。 */
    private List<SdocBuiltinDocument> scan() throws IOException {
        var resources = new PathMatchingResourcePatternResolver().getResources(LOCATION);
        var documents = new ArrayList<SdocBuiltinDocument>(resources.length);
        for (var resource : resources) {
            var path = relativePath(resource);
            if (path == null || path.startsWith(SAMPLES_DIR)) {
                continue;
            }
            var text = resource.getContentAsString(StandardCharsets.UTF_8);
            documents.add(SdocBuiltinParser.parse(path, text));
        }
        var byUid = new HashMap<UUID, String>();
        var byShortCode = new HashMap<String, String>();
        for (var doc : documents) {
            var dupUid = byUid.put(doc.uid(), doc.path());
            if (dupUid != null) {
                throw new IllegalStateException(
                        "内置文档 uid 重复：" + doc.uid() + "（" + dupUid + "、" + doc.path() + "）");
            }
            var dupCode = byShortCode.put(doc.shortCode(), doc.path());
            if (dupCode != null) {
                throw new IllegalStateException(
                        "内置文档短码重复：" + doc.shortCode() + "（" + dupCode + "、" + doc.path() + "）");
            }
        }
        // 类型文档排在最前，其中「类型」本身（类型的类型，其余类型文档的 typeName 都指向它）第一个入库，
        // 否则按路径排在它前面的类型文档找不到自己的类型，type_id 会留空
        documents.sort(
                Comparator.comparing((SdocBuiltinDocument doc) -> !KIND_TYPE.equals(doc.kind()))
                        .thenComparing(doc -> !isMetaType(doc))
                        .thenComparing(SdocBuiltinDocument::path));
        return documents;
    }

    /** 是否为「类型的类型」：类型文档，且它定义的类型名就是自己的 typeName。 */
    private static boolean isMetaType(SdocBuiltinDocument doc) {
        return KIND_TYPE.equals(doc.kind())
                && doc.typeName() != null
                && doc.content() instanceof Map<?, ?> content
                && doc.typeName().equals(content.get("typeName"));
    }

    private DocVersionWrite toWrite(SdocBuiltinDocument doc, Long typeId) {
        return new DocVersionWrite(
                doc.uid(),
                doc.shortCode(),
                doc.kind(),
                doc.typeName(),
                typeId,
                true,
                doc.revision(),
                "SYSTEM",
                null,
                null,
                null,
                doc.meta(),
                doc.content(),
                doc.layouts(),
                "BUILTIN",
                "SYSTEM",
                null,
                null,
                null);
    }

    /** 资源相对 sdoc/builtin/ 的路径；取不到 URL 时为空。 */
    private static String relativePath(Resource resource) throws IOException {
        var url = resource.getURL().toString();
        var index = url.lastIndexOf(ROOT_MARKER);
        return index < 0 ? null : url.substring(index + ROOT_MARKER.length());
    }
}
