package com.xuejiai.aaf.module.sdoc.doc.vo;

import java.util.List;

/**
 * GraphQL {@code SdocType}：文档的业务类型，取自类型文档的内容层并沿 {@code extends} 合并继承。
 *
 * <p>前端据此推导可用视图、内容与视图层结构和字段，不按类型名写死；类型名只用于显示，判断「是不是某类」用 {@code lineage}。
 *
 * @param uid 类型文档 uid
 * @param shortCode 类型文档短码，如 {@code t-presentation}
 * @param title 类型文档标题
 * @param typeName 类型名（显示用）
 * @param baseKind 基础种类，未声明时取父类型
 * @param lineage 从自身到根的类型短码
 * @param views 实例允许的视图，未声明时取父类型
 * @param contentSchema 内容层 JSON Schema，未声明时取父类型
 * @param layoutsSchema 视图层 JSON Schema，未声明时取父类型
 * @param fields 字段定义，沿继承链按 id 合并，子类型覆盖父类型
 */
public record SdocTypeVO(
        String uid,
        String shortCode,
        String title,
        String typeName,
        String baseKind,
        List<String> lineage,
        List<String> views,
        Object contentSchema,
        Object layoutsSchema,
        List<Object> fields) {}
