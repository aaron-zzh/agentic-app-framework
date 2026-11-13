package com.xuejiai.aaf.module.ai.skill;

import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.engine.skill.SkillDefinition;
import com.xuejiai.aaf.framework.engine.skill.SkillVersion;
import com.xuejiai.aaf.framework.org.OrgIgnore;

import lombok.RequiredArgsConstructor;

/**
 * Skill 访问性查询：供 Role 引用校验与运行时再校验判断技能对用户是否可引用、可用。
 *
 * <p>只暴露访问判断所需的最小信息，不向 {@code module.ai.role} 暴露 Skill 实体与仓储。
 *
 * <p>按全局唯一的 code 查询，不受组织过滤：内置技能 org_id 为空，启用 orgFilter 时会被静默过滤掉；可引用性由 {@link SkillAccess} 判断。
 */
@Component
@OrgIgnore
@RequiredArgsConstructor
public class SkillAccessQuery {

    private static final String APPROVED = "APPROVED";
    private static final String PUBLIC = "PUBLIC";
    private static final String INTERNAL = "INTERNAL";
    private static final String PRIVATE = "PRIVATE";
    private static final String INHERIT = "INHERIT";

    private final SkillDefinitionRepository repository;
    private final SkillVersionRepository versionRepository;
    private final SkillToolRequirementRepository toolRequirementRepository;

    /**
     * 技能访问信息。
     *
     * @param code 技能稳定业务键
     * @param visibility 技能可见性：PRIVATE、WORKSPACE、PUBLIC、INTERNAL
     * @param builtIn 是否系统内置
     * @param ownerId 技能所有者
     * @param published 是否有已批准的当前版本
     */
    public record SkillAccess(
            String code, String visibility, boolean builtIn, Long ownerId, boolean published) {

        /** 全员可引用：内置、PUBLIC 或 INTERNAL，且有已批准的当前版本。 */
        public boolean shared() {
            return published
                    && (builtIn || PUBLIC.equals(visibility) || INTERNAL.equals(visibility));
        }

        /** 是否为指定用户自己的私有技能。 */
        public boolean privateOf(Long userId) {
            return published
                    && PRIVATE.equals(visibility)
                    && userId != null
                    && userId.equals(ownerId);
        }

        /** 技能对用户是否可见可用：全员可引用，或用户自己的私有技能；WORKSPACE 技能一律不可用。 */
        public boolean visibleTo(Long userId) {
            return shared() || privateOf(userId);
        }
    }

    /** 批量读取技能访问信息，不存在的技能不在结果里。 */
    @Transactional(readOnly = true)
    public Map<String, SkillAccess> findByCodes(Collection<String> codes) {
        var result = new HashMap<String, SkillAccess>();
        if (codes == null || codes.isEmpty()) {
            return result;
        }
        for (var definition : repository.findByCodeIn(codes)) {
            result.put(definition.getCode(), toAccess(definition));
        }
        return result;
    }

    /**
     * 批量读取技能当前已批准版本中 required=true 的工具名，按 sortOrder、id 排序。
     *
     * <p>INHERIT 版本、无已批准当前版本、不存在的技能不在结果中。固定 3 次查询，无 N+1。
     */
    @Transactional(readOnly = true)
    public Map<String, List<String>> requiredToolsByCodes(Collection<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return Map.of();
        }
        return declaredTools(repository.findByCodeIn(codes), true);
    }

    /**
     * 技能概要：供角色库展示已绑定技能，不受技能目录可见性过滤（INTERNAL 技能同样返回）。
     *
     * @param code 技能稳定业务键
     * @param name 技能名称
     * @param builtIn 是否系统内置
     * @param tools 当前已批准版本声明的全部工具名（含可选）；INHERIT 或未发布时为空
     */
    public record SkillBrief(String code, String name, boolean builtIn, List<String> tools) {

        public SkillBrief {
            tools = List.copyOf(tools);
        }
    }

    /** 批量读取技能概要，不存在的技能不在结果里；固定 3 次查询。 */
    @Transactional(readOnly = true)
    public List<SkillBrief> briefsByCodes(Collection<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return List.of();
        }
        var definitions = repository.findByCodeIn(codes);
        var tools = declaredTools(definitions, false);
        return definitions.stream()
                .map(
                        definition ->
                                new SkillBrief(
                                        definition.getCode(),
                                        definition.getName(),
                                        Boolean.TRUE.equals(definition.getBuiltIn()),
                                        tools.getOrDefault(definition.getCode(), List.of())))
                .toList();
    }

    /** 技能当前已批准、非 INHERIT 版本声明的工具名，按 sortOrder、id 排序；requiredOnly 时只取 required=true。 */
    private Map<String, List<String>> declaredTools(
            List<SkillDefinition> definitions, boolean requiredOnly) {
        var currentVersionIds =
                definitions.stream()
                        .map(SkillDefinition::getCurrentVersionId)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList();
        if (currentVersionIds.isEmpty()) {
            return Map.of();
        }
        var versions =
                versionRepository.findAllById(currentVersionIds).stream()
                        .collect(Collectors.toMap(SkillVersion::getId, Function.identity()));
        var codeByVersionId = new HashMap<Long, String>();
        for (var definition : definitions) {
            var version = versions.get(definition.getCurrentVersionId());
            if (version != null
                    && APPROVED.equals(version.getStatus())
                    && definition.getId().equals(version.getSkillId())
                    && !INHERIT.equals(version.getToolAccessMode())) {
                codeByVersionId.put(version.getId(), definition.getCode());
            }
        }
        if (codeByVersionId.isEmpty()) {
            return Map.of();
        }
        var result = new LinkedHashMap<String, LinkedHashSet<String>>();
        for (var requirement :
                toolRequirementRepository
                        .findBySkillVersionIdInOrderBySkillVersionIdAscSortOrderAscIdAsc(
                                codeByVersionId.keySet())) {
            var code = codeByVersionId.get(requirement.getSkillVersionId());
            if (code != null && (!requiredOnly || Boolean.TRUE.equals(requirement.getRequired()))) {
                result.computeIfAbsent(code, key -> new LinkedHashSet<>())
                        .add(requirement.getToolName());
            }
        }
        var copy = new LinkedHashMap<String, List<String>>();
        result.forEach((code, tools) -> copy.put(code, List.copyOf(tools)));
        return copy;
    }

    private SkillAccess toAccess(SkillDefinition definition) {
        var published =
                definition.getCurrentVersionId() != null
                        && versionRepository
                                .findByIdAndStatus(definition.getCurrentVersionId(), APPROVED)
                                .filter(version -> version.getSkillId().equals(definition.getId()))
                                .isPresent();
        return new SkillAccess(
                definition.getCode(),
                definition.getVisibility(),
                Boolean.TRUE.equals(definition.getBuiltIn()),
                definition.getOwnerId(),
                published);
    }
}
