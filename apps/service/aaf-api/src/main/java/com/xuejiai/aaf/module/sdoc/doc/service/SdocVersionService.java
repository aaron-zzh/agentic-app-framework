package com.xuejiai.aaf.module.sdoc.doc.service;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.xuejiai.aaf.framework.engine.document.DocAssembler;
import com.xuejiai.aaf.framework.engine.document.DocStore;
import com.xuejiai.aaf.framework.engine.document.DocVersionRow;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocVersionPageVO;
import com.xuejiai.aaf.module.sdoc.doc.vo.SdocVersionVO;

import lombok.RequiredArgsConstructor;

/**
 * 版本历史读取：版本列表与按版本号读整份文档（对象树拼装，{@link DocAssembler}）。
 *
 * <p>权限同读当前版本：文档须可读（经 {@link SdocDocQuery}），可读即可看全部历史版本；不存在或无权读取时列表为空、单个版本为空。
 */
@Service
@RequiredArgsConstructor
public class SdocVersionService {

    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;

    private final SdocDocQuery docQuery;
    private final DocStore docStore;
    private final DocAssembler docAssembler;

    /** 版本列表，新版本在前。 */
    public SdocVersionPageVO versions(String ref, Integer first, Integer offset) {
        var doc = readable(ref);
        if (doc.isEmpty()) {
            return new SdocVersionPageVO(List.of(), 0);
        }
        var row = doc.get();
        var limit = Math.clamp(first == null ? DEFAULT_PAGE_SIZE : first, 1, MAX_PAGE_SIZE);
        var skip = Math.max(0, offset == null ? 0 : offset);
        var items =
                docStore.findVersions(row.id(), limit, skip).stream()
                        .map(version -> toVO(row, version))
                        .toList();
        return new SdocVersionPageVO(items, docStore.countVersions(row.id()));
    }

    /** 按版本号取一个版本；不存在或无权读取时为空。 */
    public Optional<SdocVersionVO> version(String ref, int versionNo) {
        return readable(ref)
                .flatMap(
                        row ->
                                docStore.findVersion(row.id(), versionNo)
                                        .map(version -> toVO(row, version)));
    }

    /** 拼装该版本的整份文档（与快照同形）。 */
    public Map<String, Object> doc(SdocVersionVO version) {
        return docAssembler.assemble(version.rootHash());
    }

    private Optional<SdocDocRow> readable(String ref) {
        if (ref == null || ref.isBlank()) {
            return Optional.empty();
        }
        return docQuery.findAll(SdocDocQuery.Criteria.byRef(ref.trim())).stream().findFirst();
    }

    private static SdocVersionVO toVO(SdocDocRow doc, DocVersionRow version) {
        return new SdocVersionVO(
                doc.uid().toString(),
                version.versionNo(),
                version.versionNo() == doc.versionNo(),
                version.source(),
                version.authorType(),
                version.authorId() == null ? null : version.authorId().toString(),
                version.createTime().toString(),
                version.rootHash());
    }
}
