package com.xuejiai.aaf.module.knowledge.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.test.util.ReflectionTestUtils;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.crud.definition.CrudOperation;
import com.xuejiai.aaf.framework.crud.definition.CrudResourceDefinition;
import com.xuejiai.aaf.framework.crud.enforcement.AccessMode;
import com.xuejiai.aaf.framework.crud.enforcement.CrudEnforcementDecision;
import com.xuejiai.aaf.framework.crud.enforcement.CrudEnforcementService;
import com.xuejiai.aaf.framework.crud.resource.CrudResourceCatalogEntry;
import com.xuejiai.aaf.framework.crud.resource.CrudResourceRegistry;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeBase;
import com.xuejiai.aaf.module.knowledge.domain.KnowledgeDocument;
import com.xuejiai.aaf.module.knowledge.enums.KnowledgeFileCategory;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeBaseRepository;
import com.xuejiai.aaf.module.knowledge.repository.KnowledgeDocumentRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;
import com.xuejiai.aaf.test.BaseMockitoUnitTest;

/** 知识库模型原文件接口与文档列表筛选测试（AAF-131 #13102）。 */
class KnowledgeBaseDocumentContentServiceTest extends BaseMockitoUnitTest {

    private static final long KNOWLEDGE_BASE_ID = 3L;
    private static final long DOCUMENT_ID = 11L;

    @Mock private KnowledgeBaseRepository knowledgeBaseRepository;
    @Mock private KnowledgeDocumentRepository knowledgeDocumentRepository;
    @Mock private FileStoragePort fileStoragePort;
    @Mock private CrudResourceRegistry crudResourceRegistry;
    @Mock private CrudEnforcementService crudEnforcementService;
    @Mock private CrudResourceCatalogEntry resourceEntry;
    @Mock private CrudEnforcementDecision<KnowledgeBase> enforcementDecision;

    @InjectMocks private KnowledgeBaseService service;

    private final KnowledgeBase knowledgeBase = new KnowledgeBase();

    @BeforeEach
    void setUp() {
        // BaseCrudService 的继承字段不是 KnowledgeBaseService 构造器参数。
        ReflectionTestUtils.setField(service, "crudResourceRegistry", crudResourceRegistry);
        ReflectionTestUtils.setField(service, "crudEnforcementService", crudEnforcementService);
        knowledgeBase.setId(KNOWLEDGE_BASE_ID);
        when(crudResourceRegistry.requireByEntityType(KnowledgeBase.class))
                .thenReturn(resourceEntry);
        when(crudEnforcementService.<KnowledgeBase>enforceObjectPreflight(
                        resourceEntry, CrudOperation.GET, AccessMode.DEFAULT))
                .thenReturn(enforcementDecision);
        when(enforcementDecision.scopeSpecification())
                .thenReturn((root, query, builder) -> builder.conjunction());
        when(knowledgeBaseRepository.findOne(any(Specification.class)))
                .thenReturn(Optional.of(knowledgeBase));
    }

    @Test
    @DisplayName("Given 有读权限且文档为 glb When 读取原文件 Then 返回存储流与 model/gltf-binary")
    void should_open_model_content_when_readable_glb() {
        // 准备参数
        allowRead(true);
        var input = new ByteArrayInputStream(new byte[] {1});
        when(knowledgeDocumentRepository.findByIdAndKnowledgeBaseId(DOCUMENT_ID, KNOWLEDGE_BASE_ID))
                .thenReturn(Optional.of(document("glb")));
        when(fileStoragePort.openByKey("k/robot.glb")).thenReturn(input);

        // 调用
        var content = service.openModelContent(KNOWLEDGE_BASE_ID, DOCUMENT_ID);

        // 断言
        assertThat(content.input()).isSameAs(input);
        assertThat(content.contentType()).isEqualTo("model/gltf-binary");
        assertThat(content.size()).isEqualTo(20L);
        assertThat(content.filename()).isEqualTo("robot.glb");
    }

    @Test
    @DisplayName("Given 文档为 gltf When 读取原文件 Then Content-Type 为 model/gltf+json")
    void should_return_gltf_json_mime_when_document_is_gltf() {
        // 准备参数
        allowRead(true);
        when(knowledgeDocumentRepository.findByIdAndKnowledgeBaseId(DOCUMENT_ID, KNOWLEDGE_BASE_ID))
                .thenReturn(Optional.of(document("gltf")));
        when(fileStoragePort.openByKey("k/robot.glb"))
                .thenReturn(new ByteArrayInputStream(new byte[0]));

        // 调用 + 断言
        assertThat(service.openModelContent(KNOWLEDGE_BASE_ID, DOCUMENT_ID).contentType())
                .isEqualTo("model/gltf+json");
    }

    @Test
    @DisplayName("Given 无知识库读权限 When 读取原文件 Then 拒绝且不读文档与文件")
    void should_reject_when_knowledge_base_not_readable() {
        // 准备参数
        allowRead(false);
        var definition = mock(CrudResourceDefinition.class);
        doReturn(definition).when(resourceEntry).definition();
        when(definition.displayName()).thenReturn("知识库");

        // 调用 + 断言
        assertThatThrownBy(() -> service.openModelContent(KNOWLEDGE_BASE_ID, DOCUMENT_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(404);
        verifyNoInteractions(knowledgeDocumentRepository, fileStoragePort);
    }

    @Test
    @DisplayName("Given 文档不属于该知识库 When 读取原文件 Then 返回 404 且不读文件")
    void should_reject_when_document_belongs_to_other_knowledge_base() {
        // 准备参数
        allowRead(true);
        when(knowledgeDocumentRepository.findByIdAndKnowledgeBaseId(DOCUMENT_ID, KNOWLEDGE_BASE_ID))
                .thenReturn(Optional.empty());

        // 调用 + 断言
        assertThatThrownBy(() -> service.openModelContent(KNOWLEDGE_BASE_ID, DOCUMENT_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(404);
        verifyNoInteractions(fileStoragePort);
    }

    @Test
    @DisplayName("Given 文档为 pdf When 读取原文件 Then 返回 400 且不读文件")
    void should_reject_when_document_is_not_gltf() {
        // 准备参数
        allowRead(true);
        when(knowledgeDocumentRepository.findByIdAndKnowledgeBaseId(DOCUMENT_ID, KNOWLEDGE_BASE_ID))
                .thenReturn(Optional.of(document("pdf")));

        // 调用 + 断言
        assertThatThrownBy(() -> service.openModelContent(KNOWLEDGE_BASE_ID, DOCUMENT_ID))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(400);
        verify(fileStoragePort, never()).openByKey(any());
    }

    @Test
    @DisplayName("Given fileCategory=MODEL_3D When 查询文档列表 Then 只按 glb、gltf 文件类型筛选")
    void should_filter_model_documents_when_category_is_model() {
        // 准备参数
        allowRead(true);
        var pageable = PageRequest.of(0, 20);
        when(knowledgeDocumentRepository.findByKnowledgeBaseIdAndFileTypeIn(
                        KNOWLEDGE_BASE_ID, Set.of("glb", "gltf"), pageable))
                .thenReturn(
                        new PageImpl<>(List.of(document("glb"), document("gltf")), pageable, 2));

        // 调用
        var page =
                service.listDocuments(KNOWLEDGE_BASE_ID, KnowledgeFileCategory.MODEL_3D, pageable);

        // 断言
        assertThat(page.total()).isEqualTo(2);
        assertThat(page.list()).extracting("fileType").containsExactly("glb", "gltf");
        verify(knowledgeDocumentRepository, never()).findByKnowledgeBaseId(any(), any());
    }

    @Test
    @DisplayName("Given fileCategory=DOCUMENT When 查询文档列表 Then 排除 glb、gltf 文件类型")
    void should_exclude_model_documents_when_category_is_document() {
        // 准备参数
        allowRead(true);
        var pageable = PageRequest.of(0, 20);
        when(knowledgeDocumentRepository.findByKnowledgeBaseIdExcludingFileTypes(
                        KNOWLEDGE_BASE_ID, Set.of("glb", "gltf"), pageable))
                .thenReturn(new PageImpl<>(List.of(document("pdf")), pageable, 1));

        // 调用
        var page =
                service.listDocuments(KNOWLEDGE_BASE_ID, KnowledgeFileCategory.DOCUMENT, pageable);

        // 断言
        assertThat(page.total()).isEqualTo(1);
        assertThat(page.list()).extracting("fileType").containsExactly("pdf");
    }

    @Test
    @DisplayName("Given 未传 fileCategory When 查询文档列表 Then 返回全部文档")
    void should_list_all_documents_when_category_absent() {
        // 准备参数
        allowRead(true);
        var pageable = PageRequest.of(0, 20);
        when(knowledgeDocumentRepository.findByKnowledgeBaseId(KNOWLEDGE_BASE_ID, pageable))
                .thenReturn(new PageImpl<>(List.of(document("glb"), document("pdf")), pageable, 2));

        // 调用
        var page = service.listDocuments(KNOWLEDGE_BASE_ID, null, pageable);

        // 断言
        assertThat(page.list()).extracting("fileType").containsExactly("glb", "pdf");
    }

    private void allowRead(boolean allowed) {
        when(crudEnforcementService.allowsCurrentTarget(
                        eq(resourceEntry),
                        eq(enforcementDecision),
                        eq(knowledgeBase),
                        any(Map.class),
                        isNull()))
                .thenReturn(allowed);
    }

    private KnowledgeDocument document(String fileType) {
        var document = new KnowledgeDocument();
        document.setId(DOCUMENT_ID);
        document.setKnowledgeBaseId(KNOWLEDGE_BASE_ID);
        document.setTitle("robot." + fileType);
        document.setFilePath("k/robot.glb");
        document.setFileType(fileType);
        document.setFileSize(20L);
        return document;
    }
}
