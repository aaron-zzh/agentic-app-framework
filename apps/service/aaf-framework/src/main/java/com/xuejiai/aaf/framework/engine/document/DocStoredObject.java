package com.xuejiai.aaf.framework.engine.document;

import java.util.List;

/**
 * 库中的一个版本对象（{@code sdoc_object}），供 {@link DocAssembler} 拼装。
 *
 * @param hash 十六进制哈希
 * @param kind 对象种类
 * @param bodyJson body 的 JSON 文本
 * @param children 有序子对象哈希（十六进制）
 */
public record DocStoredObject(String hash, String kind, String bodyJson, List<String> children) {}
