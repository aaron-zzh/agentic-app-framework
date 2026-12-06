package com.xuejiai.aaf.framework.engine.knowledge.ontology;

import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * 事实关系的方向规范化与类型约束校验，只依赖 run 冻结的本体快照。
 *
 * <p>规则：
 *
 * <ul>
 *   <li>未归类事实（关系为 null）没有方向与约束，直接接受。
 *   <li>命中关系反向写法时交换主客体；字面值客体不能交换，拒绝。
 *   <li>主体类型须为 {@code subjectTypeCodes} 中某项本身或其后代，ENTITY 客体同理；集合为空表示不限。
 *   <li>LITERAL 客体要求 {@code allowsLiteralObject}，ENTITY 客体要求 {@code allowsEntityObject}。
 *   <li>对称关系在计算 fact_key 前按实体 ID 的字符串字典序排序（与 PostgreSQL uuid 排序一致），A-B 与 B-A 落到同一事实。
 * </ul>
 */
public final class FactRelationNormalizer {

    private FactRelationNormalizer() {}

    /** 校验结果。 */
    public sealed interface Outcome {

        /** 接受；{@code swapped} 为 true 表示按反向写法交换了主客体。 */
        record Accepted(boolean swapped) implements Outcome {}

        record Rejected(String reason) implements Outcome {}
    }

    /**
     * 方向规范化与类型约束校验。
     *
     * @param relation 已归类的生效关系类型；未归类为 null
     * @param inverse 关系写法是否为反向写法
     * @param subjectTypeCode 抽取时的主体类型编码
     * @param literalObject 客体是否为字面值
     * @param objectTypeCode 抽取时的 ENTITY 客体类型编码，字面值为 null
     */
    public static Outcome normalize(
            OntologySnapshot snapshot,
            RelationTypeDef relation,
            boolean inverse,
            String subjectTypeCode,
            boolean literalObject,
            String objectTypeCode) {
        Objects.requireNonNull(snapshot, "snapshot");
        if (relation == null) {
            return new Outcome.Accepted(false);
        }
        if (literalObject) {
            if (!relation.allowsLiteralObject()) {
                return new Outcome.Rejected("关系 " + relation.code() + " 不允许字面值客体");
            }
            if (inverse) {
                return new Outcome.Rejected("关系 " + relation.code() + " 的反向写法不能用于字面值客体");
            }
            return allowed(snapshot, relation.subjectTypeCodes(), subjectTypeCode)
                    ? new Outcome.Accepted(false)
                    : new Outcome.Rejected(
                            "主体类型 " + subjectTypeCode + " 不满足关系 " + relation.code() + " 的约束");
        }
        if (!relation.allowsEntityObject()) {
            return new Outcome.Rejected("关系 " + relation.code() + " 不允许实体客体");
        }
        var swapped = inverse && !relation.symmetric();
        var subject = swapped ? objectTypeCode : subjectTypeCode;
        var object = swapped ? subjectTypeCode : objectTypeCode;
        if (!allowed(snapshot, relation.subjectTypeCodes(), subject)) {
            return new Outcome.Rejected(
                    "主体类型 " + subject + " 不满足关系 " + relation.code() + " 的约束");
        }
        if (!allowed(snapshot, relation.objectTypeCodes(), object)) {
            return new Outcome.Rejected(
                    "客体类型 " + object + " 不满足关系 " + relation.code() + " 的约束");
        }
        return new Outcome.Accepted(swapped);
    }

    /** 对称关系且主体 ID 字典序大于客体 ID 时返回 true，调用方据此交换主客体。 */
    public static boolean shouldOrderSymmetric(
            RelationTypeDef relation, UUID subjectId, UUID objectId) {
        return relation != null
                && relation.symmetric()
                && objectId != null
                && subjectId.toString().compareTo(objectId.toString()) > 0;
    }

    private static boolean allowed(
            OntologySnapshot snapshot, Set<String> allowedCodes, String typeCode) {
        return allowedCodes.isEmpty()
                || allowedCodes.stream()
                        .anyMatch(allowed -> snapshot.isSubtypeOf(typeCode, allowed));
    }
}
