package com.xuejiai.aaf.module.ai.skill;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.framework.engine.prompt.PromptMarkdownSourceSynchronizer.SynchronizationMode;
import com.xuejiai.aaf.framework.engine.skill.SkillDefinition;
import com.xuejiai.aaf.framework.engine.skill.SkillModelRequirement;
import com.xuejiai.aaf.framework.engine.skill.SkillToolRequirement;
import com.xuejiai.aaf.framework.engine.skill.SkillVersion;
import com.xuejiai.aaf.framework.intelligent.infrastructure.assistant.persistence.SystemSkillBindingEntity;
import com.xuejiai.aaf.framework.intelligent.infrastructure.assistant.persistence.SystemSkillBindingRepository;
import com.xuejiai.aaf.framework.org.OrgIgnore;
import com.xuejiai.aaf.module.ai.skill.SkillMarkdownSourceParser.SkillSource;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * 内置技能以 {@code aaf/skills/*.md} 为源同步入库；运行时仍只通过 {@code SkillStore} 读取当前已批准版本。
 *
 * <p>技能表为空时整体初始化（与同步开关无关）：先创建全部技能（根对象与已批准的初始版本），再为这些版本绑定工具与模型要求，最后写系统级默认技能绑定。
 *
 * <p>技能表非空时按开关 {@code aaf.prompt.source-sync.mode}（与 Prompt 同步共用取值）逐个增量同步，{@code DISABLED} 不同步：
 *
 * <ul>
 *   <li>按 code 找不到技能：新建内置根对象与已批准版本，并设为当前版本；
 *   <li>同版本号已存在：内容哈希一致则跳过，不一致则启动失败（改正文必须递增 version）；
 *   <li>version 大于已有最大版本且内容哈希不同：追加已批准版本并设为当前版本；
 *   <li>version 小于已有最大版本：忽略并告警。
 * </ul>
 *
 * <p>全部操作在同一事务内，任一步失败整体回滚。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SkillMarkdownSourceSynchronizer implements ApplicationRunner {

    private static final String SOURCE_PATTERN = "classpath*:aaf/skills/*.md";
    private static final String APPROVED = "APPROVED";

    private final SkillMarkdownSourceParser parser;
    private final SkillDefinitionRepository definitionRepository;
    private final SkillVersionRepository versionRepository;
    private final SkillToolRequirementRepository toolRequirementRepository;
    private final SkillModelRequirementRepository modelRequirementRepository;
    private final SkillCategoryRepository categoryRepository;
    private final SystemSkillBindingRepository systemBindingRepository;

    @Value("${aaf.prompt.source-sync.mode:DISABLED}")
    private String mode;

    @Override
    @OrgIgnore
    @Transactional
    public void run(ApplicationArguments args) {
        var synchronizationMode = SynchronizationMode.parse(mode);
        if (definitionRepository.count() == 0) {
            seed(loadSources());
            return;
        }
        if (synchronizationMode == SynchronizationMode.DISABLED) {
            log.info("技能 Markdown 同步已关闭，跳过");
            return;
        }
        for (var source : loadSources()) {
            synchronize(source);
        }
    }

    /** 技能表为空时的整体初始化。 */
    private void seed(List<SkillSource> sources) {
        // 1 先加载技能：根对象 + 已批准的初始版本
        var versionIds = new LinkedHashMap<String, Long>();
        var skillIds = new LinkedHashMap<String, Long>();
        for (var source : sources) {
            var definition = createDefinition(source);
            var version = createVersion(definition.getId(), source);
            definition.setCurrentVersionId(version.getId());
            definitionRepository.save(definition);
            skillIds.put(source.code(), definition.getId());
            versionIds.put(source.code(), version.getId());
        }
        definitionRepository.flush();
        // 2 再绑定工具与模型要求：依赖上一步产生的版本 ID
        for (var source : sources) {
            saveRequirements(versionIds.get(source.code()), source);
        }
        // 3 最后写系统级默认技能绑定：依赖技能 ID
        for (var source : sources) {
            saveSystemBinding(skillIds.get(source.code()), source);
        }
        log.info("已从 Markdown 初始化内置技能 {} 个", sources.size());
    }

    /** 单个技能源的增量同步；系统级默认绑定只随新建技能写入，已有技能的绑定不改（可能已被管理员调整）。 */
    void synchronize(SkillSource source) {
        var existing = definitionRepository.findByCode(source.code());
        if (existing.isEmpty()) {
            var definition = createDefinition(source);
            appendVersion(definition, source);
            saveSystemBinding(definition.getId(), source);
            log.info("已从 Markdown 新增内置技能 {}@{}", source.code(), source.version());
            return;
        }
        var definition = existing.orElseThrow();
        if (!Boolean.TRUE.equals(definition.getBuiltIn())) {
            log.warn("技能 code 已被非内置技能占用，跳过 Markdown 同步: {}", source.source());
            return;
        }
        var versions = versionRepository.findBySkillIdOrderByVersionDesc(definition.getId());
        var sameVersion =
                versions.stream()
                        .filter(version -> version.getVersion().intValue() == source.version())
                        .findFirst();
        if (sameVersion.isPresent()) {
            if (!source.contentHash().equals(sameVersion.orElseThrow().getContentHash())) {
                throw new IllegalStateException(
                        "内置技能同版本号内容不一致，修改正文必须递增 version: "
                                + source.source()
                                + " version="
                                + source.version());
            }
            return;
        }
        if (!versions.isEmpty()) {
            var latest = versions.getFirst();
            if (source.version() < latest.getVersion()) {
                log.warn(
                        "内置技能源版本 {} 低于已有版本 {}，忽略: {}",
                        source.version(),
                        latest.getVersion(),
                        source.source());
                return;
            }
            if (source.contentHash().equals(latest.getContentHash())) {
                log.warn("内置技能源版本递增但内容未变，忽略: {}", source.source());
                return;
            }
        }
        definition.setName(source.name());
        definition.setSummary(source.summary());
        definition.setInstancePrompt(source.instancePrompt());
        appendVersion(definition, source);
        log.info("内置技能已升级到 {}@{}", source.code(), source.version());
    }

    /** 追加已批准版本及其工具、模型要求，并设为当前版本。 */
    private void appendVersion(SkillDefinition definition, SkillSource source) {
        var version = createVersion(definition.getId(), source);
        saveRequirements(version.getId(), source);
        definition.setCurrentVersionId(version.getId());
        definitionRepository.save(definition);
    }

    /** 系统级默认技能绑定（源文件声明了 systemBinding 时）。 */
    private void saveSystemBinding(Long skillId, SkillSource source) {
        var binding = source.systemBinding();
        if (binding == null) {
            return;
        }
        var entity = new SystemSkillBindingEntity();
        entity.setSkillId(skillId);
        entity.setActivationMode(binding.activationMode());
        entity.setEnabled(true);
        entity.setSortOrder(binding.sortOrder());
        systemBindingRepository.save(entity);
    }

    private void saveRequirements(Long versionId, SkillSource source) {
        for (var tool : source.tools()) {
            var requirement = new SkillToolRequirement();
            requirement.setSkillVersionId(versionId);
            requirement.setToolId(tool.toolName());
            requirement.setToolVersion(1L);
            requirement.setToolName(tool.toolName());
            requirement.setRequired(true);
            requirement.setUsagePurpose(tool.usagePurpose());
            requirement.setSortOrder(tool.sortOrder());
            toolRequirementRepository.save(requirement);
        }
        for (var model : source.models()) {
            var requirement = new SkillModelRequirement();
            requirement.setSkillVersionId(versionId);
            requirement.setCapability(model.capability());
            requirement.setRequired(model.required());
            requirement.setRationale(model.rationale());
            modelRequirementRepository.save(requirement);
        }
    }

    private List<SkillSource> loadSources() {
        try {
            var resources = new PathMatchingResourcePatternResolver().getResources(SOURCE_PATTERN);
            var sources = new ArrayList<SkillSource>();
            for (var resource : resources) {
                sources.add(parser.parse(resource));
            }
            var duplicated =
                    sources.stream()
                            .collect(
                                    Collectors.groupingBy(SkillSource::code, Collectors.counting()))
                            .entrySet()
                            .stream()
                            .filter(entry -> entry.getValue() > 1)
                            .map(Map.Entry::getKey)
                            .toList();
            if (!duplicated.isEmpty()) {
                throw new IllegalStateException("Skill 源文件 code 重复: " + duplicated);
            }
            sources.sort(Comparator.comparing(SkillSource::code));
            return sources;
        } catch (IOException exception) {
            throw new IllegalStateException("Skill Markdown 源文件扫描失败", exception);
        }
    }

    private SkillDefinition createDefinition(SkillSource source) {
        var definition = new SkillDefinition();
        definition.setCode(source.code());
        definition.setName(source.name());
        definition.setSummary(source.summary());
        definition.setInstancePrompt(source.instancePrompt());
        definition.setLocale("zh-CN");
        definition.setVisibility(source.visibility());
        definition.setBuiltIn(true);
        if (!source.categories().isEmpty()) {
            var categories =
                    categoryRepository.findByCodeIn(new java.util.HashSet<>(source.categories()));
            if (categories.size() != source.categories().size()) {
                throw new IllegalStateException("Skill 源引用了不存在的分类: " + source.source());
            }
            definition.getCategories().addAll(categories);
        }
        return definitionRepository.saveAndFlush(definition);
    }

    private SkillVersion createVersion(Long skillId, SkillSource source) {
        var version = new SkillVersion();
        version.setSkillId(skillId);
        version.setVersion(source.version());
        version.setStatus(APPROVED);
        version.setContent(source.content());
        version.setToolAccessMode(source.toolAccessMode());
        version.setChangeSummary(source.changeSummary());
        version.setContentHash(source.contentHash());
        version.setCreateTime(LocalDateTime.now());
        return versionRepository.save(version);
    }
}
