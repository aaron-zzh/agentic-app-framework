package com.xuejiai.aaf.module.sdoc.doc.service;

import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

import com.xuejiai.aaf.common.util.JsonUtils;

/**
 * 内置文档 Markdown 解析：YAML 文件头 + {@code json content} / {@code json layouts} 代码块，正文忽略。
 *
 * <p>YAML 用 Spring Boot 自带的 SnakeYAML（SafeConstructor，只构造基本类型），不新增依赖。
 */
final class SdocBuiltinParser {

    /** 文件头中属于文档身份、不进元数据的字段。 */
    private static final Set<String> IDENTITY_KEYS =
            Set.of("uid", "shortCode", "kind", "typeName", "revision");

    private static final Pattern CODE_BLOCK =
            Pattern.compile(
                    "^```json (content|layouts)[ \\t]*\\n(.*?)\\n```[ \\t]*$",
                    Pattern.MULTILINE | Pattern.DOTALL);

    private SdocBuiltinParser() {}

    /** 解析一份文件；格式不合法抛 {@link IllegalStateException}（启动失败）。 */
    @SuppressWarnings("unchecked")
    static SdocBuiltinDocument parse(String path, String raw) {
        var text = raw.replace("\r\n", "\n");
        if (!text.isEmpty() && text.charAt(0) == '\uFEFF') {
            text = text.substring(1);
        }
        if (!text.startsWith("---\n")) {
            throw invalid(path, "缺少 YAML 文件头");
        }
        var end = text.indexOf("\n---\n", 3);
        if (end < 0) {
            throw invalid(path, "YAML 文件头未闭合");
        }
        Object loaded;
        try {
            loaded =
                    new Yaml(new SafeConstructor(new LoaderOptions()))
                            .load(text.substring(4, end + 1));
        } catch (RuntimeException e) {
            throw new IllegalStateException("内置文档 " + path + " 的 YAML 文件头不合法：" + e.getMessage(), e);
        }
        if (!(loaded instanceof Map<?, ?> headerMap)) {
            throw invalid(path, "YAML 文件头不是对象");
        }
        var header = (Map<String, Object>) normalize(headerMap);

        var uid = parseUid(path, header.get("uid"));
        var shortCode = requireText(path, header, "shortCode");
        var kind = requireText(path, header, "kind");
        requireText(path, header, "title");
        if (!(header.get("revision") instanceof Integer revision) || revision < 1) {
            throw invalid(path, "revision 须为正整数");
        }
        var typeName = header.get("typeName") instanceof String s && !s.isBlank() ? s : null;

        var meta = new LinkedHashMap<String, Object>();
        header.forEach(
                (key, value) -> {
                    if (!IDENTITY_KEYS.contains(key)) {
                        meta.put(key, value);
                    }
                });

        Object content = null;
        Map<String, Object> layouts = null;
        var matcher = CODE_BLOCK.matcher(text.substring(end + 5));
        while (matcher.find()) {
            var block = matcher.group(1);
            var value = parseJson(path, block, matcher.group(2));
            if ("content".equals(block)) {
                if (content != null) {
                    throw invalid(path, "重复的 json content 代码块");
                }
                content = value;
            } else {
                if (layouts != null) {
                    throw invalid(path, "重复的 json layouts 代码块");
                }
                if (!(value instanceof Map<?, ?> layoutMap)) {
                    throw invalid(path, "json layouts 须为对象");
                }
                layouts = (Map<String, Object>) layoutMap;
            }
        }
        return new SdocBuiltinDocument(
                path, uid, shortCode, kind, typeName, revision, meta, content, layouts);
    }

    private static Object parseJson(String path, String block, String json) {
        if (json.isBlank()) {
            throw new IllegalStateException("内置文档 " + path + " 的 json " + block + " 代码块为空");
        }
        try {
            return JsonUtils.parseObject(json, Object.class);
        } catch (RuntimeException e) {
            throw new IllegalStateException(
                    "内置文档 " + path + " 的 json " + block + " 代码块不是合法 JSON：" + e.getMessage(), e);
        }
    }

    /** YAML 的时间戳转回 ISO 字符串，使元数据与 JSON 一致；其余值原样保留（Map 保持顺序）。 */
    private static Object normalize(Object value) {
        return switch (value) {
            case Map<?, ?> map -> {
                var out = new LinkedHashMap<String, Object>();
                map.forEach((k, v) -> out.put(String.valueOf(k), normalize(v)));
                yield out;
            }
            case List<?> list -> {
                var out = new ArrayList<Object>(list.size());
                list.forEach(item -> out.add(normalize(item)));
                yield out;
            }
            case Date date -> date.toInstant().atOffset(ZoneOffset.UTC).toString();
            case null -> null;
            default -> value;
        };
    }

    private static UUID parseUid(String path, Object value) {
        if (!(value instanceof String s)) {
            throw invalid(path, "缺少 uid");
        }
        try {
            return UUID.fromString(s.trim());
        } catch (IllegalArgumentException e) {
            throw invalid(path, "uid 非法: " + s);
        }
    }

    private static String requireText(String path, Map<String, Object> header, String key) {
        if (header.get(key) instanceof String s && !s.isBlank()) {
            return s;
        }
        throw invalid(path, "缺少 " + key);
    }

    private static IllegalStateException invalid(String path, String reason) {
        return new IllegalStateException("内置文档 " + path + " 格式非法：" + reason);
    }
}
