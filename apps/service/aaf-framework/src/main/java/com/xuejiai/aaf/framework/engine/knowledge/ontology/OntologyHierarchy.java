package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 生效实体类型层级的纯函数校验：不成环、深度 ≤ {@link #MAX_DEPTH}、受保护类型（OTHER）不能作为父类型且不能删除或移动。
 *
 * <p>实例不可变；{@link #withNode}、{@link #withParent}、{@link #withoutNode} 返回校验后的新层级，失败抛 {@link
 * IllegalArgumentException}。提案（REPARENT、MERGE/DELETE 改挂子类型）、片段登记与自动生效在修改项表前先用它校验。
 */
public final class OntologyHierarchy {

    public static final int MAX_DEPTH = 3;

    /** 编码 → 父类型编码；根类型的值为 null。 */
    private final Map<String, String> parentByCode;

    private final Set<String> protectedCodes;
    private final Map<String, Integer> depthByCode;

    private OntologyHierarchy(Map<String, String> parentByCode, Set<String> protectedCodes) {
        this.parentByCode = new HashMap<>(parentByCode);
        this.protectedCodes = Set.copyOf(protectedCodes);
        this.depthByCode = validate(this.parentByCode, this.protectedCodes);
    }

    /**
     * @param parentByCode 编码 → 父类型编码，根类型的值为 null
     * @param protectedCodes 受保护类型编码（OTHER）
     */
    public static OntologyHierarchy of(
            Map<String, String> parentByCode, Set<String> protectedCodes) {
        return new OntologyHierarchy(parentByCode, protectedCodes);
    }

    public static OntologyHierarchy of(OntologySnapshot snapshot, Set<String> protectedCodes) {
        var parents = new HashMap<String, String>();
        snapshot.entityTypes().forEach(type -> parents.put(type.code(), type.parentCode()));
        return new OntologyHierarchy(parents, protectedCodes);
    }

    public boolean contains(String code) {
        return parentByCode.containsKey(code);
    }

    /** 根为 1。 */
    public int depth(String code) {
        return requireDepth(code);
    }

    /** 以 code 为根的子树高度，叶子为 1。 */
    public int subtreeHeight(String code) {
        requireDepth(code);
        var base = depthByCode.get(code);
        return descendants(code).stream().mapToInt(depthByCode::get).max().orElse(base) - base + 1;
    }

    /** code 的全部后代（不含自身）。 */
    public Set<String> descendants(String code) {
        requireDepth(code);
        var result = new LinkedHashSet<String>();
        var pending = new ArrayList<>(List.of(code));
        while (!pending.isEmpty()) {
            var current = pending.removeLast();
            parentByCode.forEach(
                    (child, parent) -> {
                        if (current.equals(parent) && result.add(child)) {
                            pending.add(child);
                        }
                    });
        }
        return Set.copyOf(result);
    }

    /** 新增类型；parentCode 为 null 表示根类型。 */
    public OntologyHierarchy withNode(String code, String parentCode) {
        Objects.requireNonNull(code, "code");
        if (contains(code)) {
            throw new IllegalArgumentException("实体类型已存在: " + code);
        }
        var parents = new HashMap<>(parentByCode);
        parents.put(code, parentCode);
        return new OntologyHierarchy(parents, protectedCodes);
    }

    /** 调整父类型（整棵子树随之移动）；newParentCode 为 null 表示改为根类型。 */
    public OntologyHierarchy withParent(String code, String newParentCode) {
        requireDepth(code);
        if (protectedCodes.contains(code)) {
            throw new IllegalArgumentException("受保护类型不能调整父类型: " + code);
        }
        var parents = new HashMap<>(parentByCode);
        parents.put(code, newParentCode);
        return new OntologyHierarchy(parents, protectedCodes);
    }

    /**
     * 移除类型（合并或删除），其直接子类型改挂到 childrenNewParentCode。
     *
     * @param childrenNewParentCode 合并时为目标类型，删除时为被删类型的父类型；null 表示子类型改为根类型
     */
    public OntologyHierarchy withoutNode(String code, String childrenNewParentCode) {
        requireDepth(code);
        if (protectedCodes.contains(code)) {
            throw new IllegalArgumentException("受保护类型不能删除或合并: " + code);
        }
        if (code.equals(childrenNewParentCode)) {
            throw new IllegalArgumentException("子类型不能改挂到被移除的类型: " + code);
        }
        var parents = new HashMap<>(parentByCode);
        parents.remove(code);
        parents.replaceAll((child, parent) -> code.equals(parent) ? childrenNewParentCode : parent);
        return new OntologyHierarchy(parents, protectedCodes);
    }

    private int requireDepth(String code) {
        var depth = depthByCode.get(code);
        if (depth == null) {
            throw new IllegalArgumentException("实体类型不存在: " + code);
        }
        return depth;
    }

    private static Map<String, Integer> validate(
            Map<String, String> parentByCode, Set<String> protectedCodes) {
        var depths = new HashMap<String, Integer>();
        for (var code : parentByCode.keySet()) {
            var parent = parentByCode.get(code);
            if (parent == null) {
                continue;
            }
            if (!parentByCode.containsKey(parent)) {
                throw new IllegalArgumentException("父类型不存在: " + code + " → " + parent);
            }
            if (protectedCodes.contains(parent)) {
                throw new IllegalArgumentException("受保护类型不能作为父类型: " + parent);
            }
        }
        for (var code : parentByCode.keySet()) {
            var path = new HashSet<String>();
            var current = code;
            var depth = 0;
            while (current != null) {
                if (!path.add(current)) {
                    throw new IllegalArgumentException("实体类型层级成环: " + code);
                }
                depth++;
                current = parentByCode.get(current);
            }
            if (depth > MAX_DEPTH) {
                throw new IllegalArgumentException("实体类型层级超过 %d 层: %s".formatted(MAX_DEPTH, code));
            }
            depths.put(code, depth);
        }
        return Map.copyOf(depths);
    }
}
