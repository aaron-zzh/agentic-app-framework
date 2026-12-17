package com.xuejiai.aaf.framework.engine.document;

import java.util.List;

/**
 * 版本对象（{@code sdoc_object}）：按内容哈希寻址、不可变。
 *
 * @param hash 规范化 JSON 的 SHA-256 十六进制
 * @param kind 对象种类：doc / meta / content / unit / relations / json / layouts / view / page / segment
 * @param body 本对象自身的数据（普通 Java JSON 值）
 * @param bodyJson body 的规范化 JSON，入库用
 * @param children 有序子对象哈希（十六进制），至多 5 个
 */
public record DocObject(
        String hash, String kind, Object body, String bodyJson, List<String> children) {

    /** 一个对象有序子项的上限：5+1 中的 5。 */
    public static final int MAX_FANOUT = 5;
}
