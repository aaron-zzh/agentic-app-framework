package com.xuejiai.aaf.module.ai.role;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.common.util.JsonUtils;
import com.xuejiai.aaf.framework.engine.tool.ToolCatalogEntry;
import com.xuejiai.aaf.framework.engine.tool.ToolCatalogProvider;
import com.xuejiai.aaf.framework.intelligent.agent.port.ContextAwareToolHandler;
import com.xuejiai.aaf.framework.intelligent.assistant.model.SkillBinding;
import com.xuejiai.aaf.framework.intelligent.assistant.role.RoleVisibilityLevel;
import com.xuejiai.aaf.framework.security.authorization.FunctionPermissionChecker;
import com.xuejiai.aaf.module.ai.skill.SkillAccessQuery;

import lombok.RequiredArgsConstructor;

/**
 * Role 引用完整性校验：保存、发布时校验 {@code skill_ids} 与 {@code tool_whitelist}。
 *
 * <p>规则：
 *
 * <ul>
 *   <li>分类可为空；SYSTEM / PUBLIC 角色只能归入未删除的系统分类，PRIVATE 角色可归入系统分类或所有者自己的私有分类，否则按"分类不存在"拒绝
 *   <li>技能必须存在且有已批准的当前版本；SYSTEM / PUBLIC 角色只能引用全员可引用的技能（内置、PUBLIC、INTERNAL）， PRIVATE
 *       角色额外可引用所有者自己的私有技能；任何角色不得引用 WORKSPACE 技能
 *   <li>工具必须是已启用的内置工具或目录登记且启用的工具，不按风险等级限制；PRIVATE 角色要求所有者持有工具声明的已注册权限码
 *   <li>已绑定技能当前已批准版本中 required=true 的工具（INHERIT 技能除外）必须都在工具授权池内；授权池为空按空集合处理
 * </ul>
 *
 * <p>校验失败整体拒绝，列出越权的 {@code skillKey} 与工具名，不做部分保存，不降级放行。
 */
@Component
@RequiredArgsConstructor
public class RoleReferenceValidator {

    private final SkillAccessQuery skillAccess;
    private final ToolCatalogProvider toolCatalog;
    private final FunctionPermissionChecker permissions;
    private final ObjectProvider<ContextAwareToolHandler> builtinHandlers;
    private final RoleCategoryRepository categoryRepository;

    /**
     * 校验角色引用。
     *
     * @param level 角色可见性，只接受 SYSTEM / PUBLIC / PRIVATE
     * @param ownerId PRIVATE 角色的所有者；SYSTEM / PUBLIC 传 null
     * @param categoryId 角色分类 ID，可为空
     * @param skillBindings 技能绑定
     * @param toolWhitelistJson 工具授权池 JSON 数组
     */
    public void validate(
            RoleVisibilityLevel level,
            Long ownerId,
            Long categoryId,
            List<SkillBinding> skillBindings,
            String toolWhitelistJson) {
        Objects.requireNonNull(level, "level 不能为空");
        requireUsableCategory(level, ownerId, categoryId);
        var skillViolations = skillViolations(level, ownerId, skillBindings);
        var toolNames = toolNames(toolWhitelistJson);
        var toolViolations = toolViolations(level, ownerId, toolNames);
        var requiredToolViolations =
                requiredToolViolations(skillBindings, toolNames, skillViolations.keySet());
        if (skillViolations.isEmpty()
                && toolViolations.isEmpty()
                && requiredToolViolations.isEmpty()) {
            return;
        }
        var message = new StringBuilder("角色引用校验未通过");
        if (!skillViolations.isEmpty()) {
            message.append("；技能：").append(String.join("、", skillViolations.values()));
        }
        if (!toolViolations.isEmpty()) {
            message.append("；工具：").append(String.join("、", toolViolations));
        }
        if (!requiredToolViolations.isEmpty()) {
            message.append("；技能必需工具未授权：").append(String.join("、", requiredToolViolations));
        }
        throw new BusinessException(GlobalErrorCode.BAD_REQUEST, message.toString());
    }

    /** 已绑定技能的必需工具不在白名单内的部分，形如"skillKey（缺少 a、b）"；skillViolations 已报错的技能跳过。 */
    private List<String> requiredToolViolations(
            List<SkillBinding> bindings, Set<String> toolNames, Set<String> rejectedSkills) {
        if (bindings == null || bindings.isEmpty()) {
            return List.of();
        }
        var keys =
                bindings.stream()
                        .map(SkillBinding::skillKey)
                        .distinct()
                        .filter(key -> !rejectedSkills.contains(key))
                        .toList();
        var requiredTools = skillAccess.requiredToolsByCodes(keys);
        var violations = new ArrayList<String>();
        for (var key : keys) {
            var absent =
                    requiredTools.getOrDefault(key, List.of()).stream()
                            .filter(tool -> !toolNames.contains(tool))
                            .toList();
            if (!absent.isEmpty()) {
                violations.add("%s（缺少 %s）".formatted(key, String.join("、", absent)));
            }
        }
        return violations;
    }

    /**
     * 发布私有角色时沿用的分类：原分类是系统分类则保留，是私有分类或为空则不带分类。
     *
     * @param categoryId 原角色的分类 ID，可为空
     * @return 新公开角色的分类 ID，可为空
     */
    public Long retainedSystemCategory(Long categoryId) {
        if (categoryId == null) {
            return null;
        }
        return categoryRepository
                .findById(categoryId)
                .filter(AiRoleCategory::systemCategory)
                .map(AiRoleCategory::getId)
                .orElse(null);
    }

    /** SYSTEM / PUBLIC 只能用系统分类；PRIVATE 可用系统分类或所有者的私有分类。不满足一律按不存在处理，不泄露他人分类。 */
    private void requireUsableCategory(RoleVisibilityLevel level, Long ownerId, Long categoryId) {
        if (categoryId == null) {
            return;
        }
        var usable =
                categoryRepository
                        .findById(categoryId)
                        .filter(
                                category ->
                                        category.systemCategory()
                                                || (level == RoleVisibilityLevel.PRIVATE
                                                        && category.privateOf(ownerId)))
                        .isPresent();
        if (!usable) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "分类不存在");
        }
    }

    /** 技能违规：skillKey → 带原因的违规描述，保持绑定顺序。 */
    private Map<String, String> skillViolations(
            RoleVisibilityLevel level, Long ownerId, List<SkillBinding> bindings) {
        if (bindings == null || bindings.isEmpty()) {
            return Map.of();
        }
        var keys = bindings.stream().map(SkillBinding::skillKey).distinct().toList();
        var found = skillAccess.findByCodes(keys);
        var violations = new LinkedHashMap<String, String>();
        for (var key : keys) {
            var access = found.get(key);
            if (access == null) {
                violations.put(key, key + "（不存在）");
            } else if (!access.published()) {
                violations.put(key, key + "（没有已批准的当前版本）");
            } else if ("WORKSPACE".equals(access.visibility())) {
                violations.put(key, key + "（工作区技能不支持被角色引用）");
            } else if (access.shared()) {
                continue;
            } else if (level == RoleVisibilityLevel.PRIVATE && access.privateOf(ownerId)) {
                continue;
            } else if (level == RoleVisibilityLevel.PRIVATE) {
                violations.put(key, key + "（不是你可见的技能）");
            } else {
                violations.put(key, key + "（私有技能不能被内置或公开角色引用）");
            }
        }
        return violations;
    }

    private List<String> toolViolations(
            RoleVisibilityLevel level, Long ownerId, Set<String> toolNames) {
        var violations = new LinkedHashSet<String>();
        for (var name : toolNames) {
            if (isBuiltin(name)) {
                continue;
            }
            var entry = toolCatalog.find(name);
            if (entry.isEmpty()) {
                violations.add(name + "（未登记）");
            } else if (!entry.get().enabled()) {
                violations.add(name + "（已停用）");
            } else if (level == RoleVisibilityLevel.PRIVATE && !permitted(entry.get(), ownerId)) {
                violations.add(name + "（你没有该工具所需权限）");
            }
        }
        return List.copyOf(violations);
    }

    /** 工具声明了已注册的权限码时，所有者必须全部持有；与 ToolVisibilityFilter 同口径。 */
    private boolean permitted(ToolCatalogEntry entry, Long ownerId) {
        var declared = entry.permissionCode();
        if (declared == null || declared.isBlank()) {
            return true;
        }
        var registered =
                Arrays.stream(declared.split(","))
                        .map(String::trim)
                        .filter(code -> !code.isBlank())
                        .filter(permissions::isRegistered)
                        .toList();
        if (registered.isEmpty()) {
            return true;
        }
        return ownerId != null
                && registered.stream().allMatch(code -> permissions.hasPermission(ownerId, code));
    }

    private boolean isBuiltin(String toolName) {
        return builtinHandlers.stream().anyMatch(handler -> handler.toolName().equals(toolName));
    }

    /**
     * 用户创建私有角色时可选的工具：内置工具加目录中已启用、且用户持有所需权限的工具。
     *
     * @param name 工具名
     * @param category 工具分类，内置工具为空
     * @param riskLevel 风险等级，内置工具为空；仅作展示，不影响可选性
     * @param requireConfirm 调用时是否需要人工确认
     * @param readOnly 是否只读
     * @param displayName 工具中文名，取自工具目录；未配置时为空
     */
    public record SelectableTool(
            String name,
            String category,
            String riskLevel,
            boolean requireConfirm,
            boolean readOnly,
            String displayName) {}

    /** 列出用户可选的工具，按工具名排序、去重。 */
    public List<SelectableTool> selectableTools(Long ownerId) {
        var tools = new TreeMap<String, SelectableTool>();
        builtinHandlers.stream()
                .forEach(
                        handler ->
                                tools.put(
                                        handler.toolName(),
                                        new SelectableTool(
                                                handler.toolName(),
                                                null,
                                                null,
                                                handler.requireConfirm(),
                                                handler.readOnly(),
                                                handler.displayName() != null
                                                        ? handler.displayName()
                                                        : toolCatalog
                                                                .find(handler.toolName())
                                                                .map(ToolCatalogEntry::displayName)
                                                                .orElse(null))));
        for (var entry : toolCatalog.listEnabled()) {
            if (!permitted(entry, ownerId)) {
                continue;
            }
            tools.putIfAbsent(
                    entry.toolName(),
                    new SelectableTool(
                            entry.toolName(),
                            entry.category(),
                            entry.riskLevel() == null ? null : entry.riskLevel().name(),
                            entry.requireConfirm(),
                            entry.readOnly(),
                            entry.displayName()));
        }
        return List.copyOf(tools.values());
    }

    private static Set<String> toolNames(String toolWhitelistJson) {
        if (toolWhitelistJson == null || toolWhitelistJson.isBlank()) {
            return Set.of();
        }
        try {
            var names = new LinkedHashSet<String>();
            var root = JsonUtils.readTreeStrict(toolWhitelistJson);
            if (!root.isArray()) {
                throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "工具授权池必须是 JSON 字符串数组");
            }
            for (var item : root) {
                if (!item.isString() || item.asString().isBlank()) {
                    throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "工具授权池必须是 JSON 字符串数组");
                }
                names.add(item.asString().trim());
            }
            return names;
        } catch (BusinessException exception) {
            throw exception;
        } catch (RuntimeException failure) {
            throw new BusinessException(GlobalErrorCode.BAD_REQUEST, "工具授权池必须是合法 JSON 字符串数组");
        }
    }
}
