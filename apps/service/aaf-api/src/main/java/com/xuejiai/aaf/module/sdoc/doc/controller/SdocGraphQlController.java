package com.xuejiai.aaf.module.sdoc.doc.controller;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.BatchMapping;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.graphql.data.method.annotation.SchemaMapping;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Controller;

import com.xuejiai.aaf.module.sdoc.SdocAuthorities;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocService;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocDocWriteService;
import com.xuejiai.aaf.module.sdoc.doc.service.SdocVersionService;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocCompositionNodeVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocCreateInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocFilterInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocPageVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocSaveInput;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocDocVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocTypeVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocVersionPageVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocVersionVO;

import lombok.RequiredArgsConstructor;

/**
 * 智能文档 GraphQL 接口（schema：{@code resources/graphql/sdoc.graphqls}，端点 {@code /api/graphql}，需登录）。
 *
 * <pre>{@code
 * query {
 *   sdocDoc(ref: "cockpit") {
 *     uid title versionNo
 *     parents { shortCode title }
 *     composition(depth: 5) { uid parentUid title kind depth order }
 *   }
 * }
 * }</pre>
 */
@Controller
@RequiredArgsConstructor
@PreAuthorize("isAuthenticated()")
public class SdocGraphQlController {

    private final SdocDocService sdocDocService;
    private final SdocDocWriteService sdocDocWriteService;
    private final SdocVersionService sdocVersionService;

    /** 按 uid 或短码读取文档当前版本。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocDocVO sdocDoc(@Argument String ref) {
        return sdocDocService.find(ref).orElse(null);
    }

    /** 文档列表：分区、类型（含子类型）、上级文档、标签可组合筛选。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocDocPageVO sdocDocs(
            @Argument SdocDocFilterInput filter,
            @Argument Integer first,
            @Argument Integer offset) {
        return sdocDocService.list(filter, first, offset);
    }

    /** 版本列表，新版本在前；文档不存在或无权读取时为空页。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocVersionPageVO sdocVersions(
            @Argument String ref, @Argument Integer first, @Argument Integer offset) {
        return sdocVersionService.versions(ref, first, offset);
    }

    /** 按版本号读一个版本；不存在或无权读取时为 null。 */
    @QueryMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocVersionVO sdocVersion(@Argument String ref, @Argument int versionNo) {
        return sdocVersionService.version(ref, versionNo).orElse(null);
    }

    /** 该版本的整份文档，按对象树拼装；只在请求了 doc 字段时读取。 */
    @SchemaMapping(typeName = "SdocVersion", field = "doc")
    public Map<String, Object> versionDoc(SdocVersionVO version) {
        return sdocVersionService.doc(version);
    }

    /** 记本人打开了这份文档（画板真正打开时由前端调用）。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public boolean markSdocDocOpened(@Argument String ref) {
        return sdocDocService.markOpened(ref);
    }

    /** 创建副本：复制为本人的私有文档（只本人可见、可改），返回新文档。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_CREATE)
    public SdocDocVO copySdocDoc(@Argument String ref, @Argument String title) {
        return reload(sdocDocWriteService.copy(ref, title));
    }

    /** 新建本人私有文档（uid 由前端生成），整批成功或整批失败。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_CREATE)
    public List<SdocDocVO> createSdocDocs(@Argument List<SdocDocCreateInput> inputs) {
        return sdocDocWriteService.create(inputs).stream().map(this::reload).toList();
    }

    /** 保存新版本（所有者、基线版本号一致、幂等键防重）。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_UPDATE)
    public SdocDocVO saveSdocVersion(@Argument SdocDocSaveInput input) {
        return reload(sdocDocWriteService.save(input));
    }

    /** 移入垃圾箱，返回实际改变的份数。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_DELETE)
    public int trashSdocDocs(@Argument List<String> refs) {
        return sdocDocWriteService.trash(refs);
    }

    /** 从垃圾箱恢复，返回实际改变的份数。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_DELETE)
    public int restoreSdocDocs(@Argument List<String> refs) {
        return sdocDocWriteService.restore(refs);
    }

    /** 彻底删除垃圾箱中的文档，返回份数。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_DELETE)
    public int deleteSdocDocs(@Argument List<String> refs) {
        return sdocDocWriteService.delete(refs);
    }

    /** 收藏、收集箱（每人状态），返回更新后的文档。 */
    @MutationMapping
    @PreAuthorize(SdocAuthorities.HAS_DOC_READ)
    public SdocDocVO setSdocDocUserState(
            @Argument String ref, @Argument Boolean favorite, @Argument Boolean inInbox) {
        sdocDocWriteService.setUserState(ref, favorite, inInbox);
        return sdocDocService
                .find(ref)
                .orElseThrow(() -> new IllegalStateException("更新后读不到文档：" + ref));
    }

    private SdocDocVO reload(UUID uid) {
        return sdocDocService
                .find(uid.toString())
                .orElseThrow(() -> new IllegalStateException("写入后读不到文档：" + uid));
    }

    /** 包含本文档的父文档（PostgreSQL 一层反查）。 */
    @SchemaMapping(typeName = "SdocDoc", field = "parents")
    public List<SdocDocVO> parents(SdocDocVO doc) {
        return sdocDocService.parents(doc);
    }

    /** 业务类型（类型文档内容层，沿 extends 合并继承），按批加载：一页内相同类型只解析一次。 */
    @BatchMapping(typeName = "SdocDoc", field = "type")
    public Map<SdocDocVO, SdocTypeVO> type(List<SdocDocVO> docs) {
        return sdocDocService.types(docs);
    }

    /** 整份快照，按批加载；只在请求了 doc 字段时读取。 */
    @BatchMapping(typeName = "SdocDoc", field = "doc")
    public Map<SdocDocVO, Object> doc(List<SdocDocVO> docs) {
        return sdocDocService.snapshots(docs);
    }

    /** 组合树（Neo4j 展开，PostgreSQL 鉴权并取标题）。 */
    @SchemaMapping(typeName = "SdocDoc", field = "composition")
    public List<SdocCompositionNodeVO> composition(SdocDocVO doc, @Argument Integer depth) {
        return sdocDocService.composition(doc, depth == null ? 5 : depth);
    }
}
