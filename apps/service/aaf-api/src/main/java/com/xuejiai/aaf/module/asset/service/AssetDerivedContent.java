package com.xuejiai.aaf.module.asset.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractedTriple;
import com.xuejiai.aaf.framework.engine.knowledge.importer.DocumentSection;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelStructure;
import com.xuejiai.aaf.module.asset.domain.AssetModel;

/**
 * 由导入结果与资产组合派生内容（AAF-133 D4、D7）。
 *
 * <ul>
 *   <li>章节：导入器章节（有子模型时含"组成"一节）之后追加"模型说明"一节（level 2，正文为描述；描述为空不加）；该节只分块与向量化，不抽取
 *   <li>三元组：attributes 追加 {@code assetId = stable_id}，事实证据据此回指资产
 *   <li>结构中的导入器版本、概要、本体片段与节点名原样保留
 * </ul>
 */
final class AssetDerivedContent {

    /** 事实证据中回指资产的属性名。 */
    static final String ASSET_ID_ATTRIBUTE = "assetId";

    private static final String DESCRIPTION_HEADING = "模型说明";
    private static final int DESCRIPTION_LEVEL = 2;

    private AssetDerivedContent() {}

    static ImportResult compose(ImportResult imported, AssetModel asset) {
        var assetId = asset.getStableId().toString();
        var sections = new ArrayList<>(imported.sections());
        var totalCharacters = imported.totalCharacters();
        var description = asset.getDescription();
        if (description != null && !description.isBlank()) {
            var content = DESCRIPTION_HEADING + "\n" + description.strip();
            sections.add(new DocumentSection(content, DESCRIPTION_LEVEL, Map.of()));
            totalCharacters += content.length();
        }
        var structure = imported.structure();
        if (structure != null) {
            structure =
                    new ModelStructure(
                            structure.importerVersion(),
                            structure.triples().stream()
                                    .map(triple -> withAssetId(triple, assetId))
                                    .toList(),
                            structure.profile(),
                            structure.ontology(),
                            structure.nodeNames());
        }
        return new ImportResult(
                List.copyOf(sections), imported.title(), totalCharacters, structure);
    }

    private static ExtractedTriple withAssetId(ExtractedTriple triple, String assetId) {
        var attributes = new LinkedHashMap<String, Object>(triple.attributes());
        attributes.put(ASSET_ID_ATTRIBUTE, assetId);
        return new ExtractedTriple(
                triple.subject(),
                triple.subjectType(),
                triple.subjectTypeCandidate(),
                triple.subjectDescription(),
                triple.predicate(),
                triple.relation(),
                triple.relationCandidate(),
                triple.object(),
                triple.objectKind(),
                triple.objectType(),
                triple.objectTypeCandidate(),
                triple.objectDescription(),
                triple.evidenceQuote(),
                triple.startOffset(),
                triple.endOffset(),
                triple.confidence(),
                triple.validAt(),
                triple.invalidAt(),
                attributes);
    }
}
