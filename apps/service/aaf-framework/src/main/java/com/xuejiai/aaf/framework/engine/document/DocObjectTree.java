package com.xuejiai.aaf.framework.engine.document;

import java.util.Map;

/**
 * 一个版本的对象树。
 *
 * @param rootHash 根对象（doc）哈希
 * @param objects 本版本涉及的全部对象，按哈希去重，后序排列（子对象在父对象之前）
 */
public record DocObjectTree(String rootHash, Map<String, DocObject> objects) {}
