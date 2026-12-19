package com.xuejiai.aaf.module.ai.skill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.groups.Tuple.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.invocation.InvocationOnMock;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.util.ReflectionTestUtils;

import com.xuejiai.aaf.framework.engine.skill.SkillDefinition;
import com.xuejiai.aaf.framework.engine.skill.SkillModelRequirement;
import com.xuejiai.aaf.framework.engine.skill.SkillVersion;
import com.xuejiai.aaf.framework.intelligent.infrastructure.assistant.persistence.SystemSkillBindingRepository;
import com.xuejiai.aaf.module.ai.skill.SkillMarkdownSourceParser.ModelRequirement;
import com.xuejiai.aaf.module.ai.skill.SkillMarkdownSourceParser.SkillSource;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

class SkillMarkdownSourceSynchronizerTest extends BaseMockitoUnitTest {

    private static final String CODE = "builtin-sdoc-transcript";

    @Mock private SkillMarkdownSourceParser parser;
    @Mock private SkillDefinitionRepository definitionRepository;
    @Mock private SkillVersionRepository versionRepository;
    @Mock private SkillToolRequirementRepository toolRequirementRepository;
    @Mock private SkillModelRequirementRepository modelRequirementRepository;
    @Mock private SkillCategoryRepository categoryRepository;
    @Mock private SystemSkillBindingRepository systemBindingRepository;
    @InjectMocks private SkillMarkdownSourceSynchronizer synchronizer;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(synchronizer, "mode", "DEV_PUBLISH");
    }

    @Test
    @DisplayName("Given 技能 code 不存在 When 同步 Then 新建内置根对象与已批准版本并设为当前版本")
    void should_create_built_in_skill_when_code_not_exists() {
        // 准备参数
        var source = source(1, "hash-1");

        // mock 方法
        when(definitionRepository.findByCode(CODE)).thenReturn(Optional.empty());
        when(definitionRepository.saveAndFlush(any()))
                .thenAnswer(
                        invocation -> {
                            SkillDefinition definition = invocation.getArgument(0);
                            definition.setId(10L);
                            return definition;
                        });
        when(versionRepository.save(any())).thenAnswer(invocation -> withId(invocation, 100L));

        // 调用
        synchronizer.synchronize(source);

        // 断言
        var definitionCaptor = ArgumentCaptor.forClass(SkillDefinition.class);
        verify(definitionRepository).save(definitionCaptor.capture());
        var definition = definitionCaptor.getValue();
        assertThat(definition.getCode()).isEqualTo(CODE);
        assertThat(definition.getBuiltIn()).isTrue();
        assertThat(definition.getVisibility()).isEqualTo("INTERNAL");
        assertThat(definition.getCurrentVersionId()).isEqualTo(100L);
        var versionCaptor = ArgumentCaptor.forClass(SkillVersion.class);
        verify(versionRepository).save(versionCaptor.capture());
        assertThat(versionCaptor.getValue().getStatus()).isEqualTo("APPROVED");
        assertThat(versionCaptor.getValue().getVersion()).isEqualTo(1);
        assertThat(versionCaptor.getValue().getContentHash()).isEqualTo("hash-1");
        var modelCaptor = ArgumentCaptor.forClass(SkillModelRequirement.class);
        verify(modelRequirementRepository).save(modelCaptor.capture());
        assertThat(modelCaptor.getValue().getSkillVersionId()).isEqualTo(100L);
        assertThat(modelCaptor.getValue().getCapability()).isEqualTo("vision");
        assertThat(modelCaptor.getValue().getRequired()).isTrue();
        verifyNoInteractions(toolRequirementRepository);
    }

    @Test
    @DisplayName("Given 源版本大于已有版本且内容不同 When 同步 Then 追加已批准版本并设为当前版本")
    void should_append_version_when_source_version_greater() {
        // 准备参数
        var definition = builtIn();
        var source = source(2, "hash-2");

        // mock 方法
        when(definitionRepository.findByCode(CODE)).thenReturn(Optional.of(definition));
        when(versionRepository.findBySkillIdOrderByVersionDesc(10L))
                .thenReturn(List.of(version(1, "hash-1")));
        when(versionRepository.save(any())).thenAnswer(invocation -> withId(invocation, 200L));

        // 调用
        synchronizer.synchronize(source);

        // 断言
        var versionCaptor = ArgumentCaptor.forClass(SkillVersion.class);
        verify(versionRepository).save(versionCaptor.capture());
        assertThat(versionCaptor.getValue().getVersion()).isEqualTo(2);
        assertThat(versionCaptor.getValue().getStatus()).isEqualTo("APPROVED");
        assertThat(versionCaptor.getValue().getSkillId()).isEqualTo(10L);
        verify(definitionRepository).save(definition);
        assertThat(definition.getCurrentVersionId()).isEqualTo(200L);
        verify(modelRequirementRepository).save(any());
    }

    @Test
    @DisplayName("Given 同版本号内容哈希不同 When 同步 Then 抛出异常并指明文件与版本")
    void should_fail_when_same_version_has_different_content() {
        // 准备参数
        var source = source(1, "hash-changed");

        // mock 方法
        when(definitionRepository.findByCode(CODE)).thenReturn(Optional.of(builtIn()));
        when(versionRepository.findBySkillIdOrderByVersionDesc(10L))
                .thenReturn(List.of(version(1, "hash-1")));

        // 调用 + 断言
        assertThatThrownBy(() -> synchronizer.synchronize(source))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(CODE + ".md")
                .hasMessageContaining("version=1");
        verify(versionRepository, never()).save(any());
    }

    @Test
    @DisplayName("Given 源版本低于已有版本 When 同步 Then 忽略且不写库")
    void should_ignore_when_source_version_lower() {
        // 准备参数
        var definition = builtIn();
        var source = source(2, "hash-2");

        // mock 方法
        when(definitionRepository.findByCode(CODE)).thenReturn(Optional.of(definition));
        when(versionRepository.findBySkillIdOrderByVersionDesc(10L))
                .thenReturn(List.of(version(3, "hash-3"), version(1, "hash-1")));

        // 调用
        synchronizer.synchronize(source);

        // 断言
        verify(versionRepository, never()).save(any());
        verify(definitionRepository, never()).save(any());
        verifyNoInteractions(modelRequirementRepository, toolRequirementRepository);
        assertThat(definition.getCurrentVersionId()).isEqualTo(1L);
    }

    @Test
    @DisplayName("Given 技能表非空且同步开关关闭 When 启动 Then 不同步任何技能")
    void should_skip_when_mode_disabled() {
        // 准备参数
        ReflectionTestUtils.setField(synchronizer, "mode", "DISABLED");

        // mock 方法
        when(definitionRepository.count()).thenReturn(5L);

        // 调用
        synchronizer.run(null);

        // 断言
        verify(definitionRepository, never()).findByCode(any());
        verify(definitionRepository, never()).save(any());
        verifyNoInteractions(
                parser,
                versionRepository,
                toolRequirementRepository,
                modelRequirementRepository,
                systemBindingRepository);
    }

    @Test
    @DisplayName("Given 课件讲稿技能源文件 When 解析 Then 版本为 1、必需 vision 且无工具")
    void should_parse_transcript_skill_source() {
        // 调用
        var source =
                new SkillMarkdownSourceParser()
                        .parse(new ClassPathResource("aaf/skills/" + CODE + ".md"));

        // 断言
        assertThat(source.code()).isEqualTo(CODE);
        assertThat(source.name()).isEqualTo("课件讲稿");
        assertThat(source.version()).isPositive();
        assertThat(source.tools()).isEmpty();
        assertThat(source.models())
                .extracting(ModelRequirement::capability, ModelRequirement::required)
                .containsExactly(tuple("vision", true));
        assertThat(source.content()).contains("\"pages\"");
    }

    private static SkillSource source(int version, String hash) {
        return new SkillSource(
                CODE,
                "课件讲稿",
                "逐页生成讲稿",
                version,
                "INTERNAL",
                "RESTRICT",
                "测试版本",
                null,
                List.of(),
                null,
                List.of(),
                List.of(new ModelRequirement("vision", true, "读取页面图")),
                "正文",
                hash,
                "class path resource [aaf/skills/" + CODE + ".md]");
    }

    private static SkillDefinition builtIn() {
        var definition = new SkillDefinition();
        definition.setId(10L);
        definition.setCode(CODE);
        definition.setBuiltIn(true);
        definition.setVisibility("INTERNAL");
        definition.setCurrentVersionId(1L);
        return definition;
    }

    private static SkillVersion version(int version, String hash) {
        var entity = new SkillVersion();
        entity.setId((long) version);
        entity.setSkillId(10L);
        entity.setVersion(version);
        entity.setStatus("APPROVED");
        entity.setContentHash(hash);
        return entity;
    }

    private static SkillVersion withId(InvocationOnMock invocation, Long id) {
        SkillVersion version = invocation.getArgument(0);
        version.setId(id);
        return version;
    }
}
