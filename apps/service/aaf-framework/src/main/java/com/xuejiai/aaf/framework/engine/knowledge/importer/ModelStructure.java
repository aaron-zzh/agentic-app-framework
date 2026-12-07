package com.xuejiai.aaf.framework.engine.knowledge.importer;

import java.util.List;

import com.xuejiai.aaf.framework.engine.knowledge.graph.ExtractedTriple;
import com.xuejiai.aaf.framework.engine.knowledge.ontology.OntologyFragment;

/**
 * 结构化导入结果：确定性三元组、资产概要与所需本体片段（AAF-131）。
 *
 * @param importerVersion 导入器版本，结构化文档追加进 fingerprint，算法变化时递增
 * @param triples 确定性三元组，evidenceQuote 为章节化文本中全文唯一的句子
 * @param profile 资产概要，由资产模块解析时保存（{@code asset_model.profile}），知识库不落库
 * @param ontology 三元组所需的实体类型与关系类型，须在 run 冻结前登记
 * @param nodeNames 本模型部件与骨骼的唯一节点名，与实体名 {@code {模型名}/{节点名}} 的节点名部分一致（含 {@code #下标}），
 *     供资产侧校验挂载节点（AAF-133 D17），不进入资产概要
 */
public record ModelStructure(
        String importerVersion,
        List<ExtractedTriple> triples,
        ModelAssetProfile profile,
        OntologyFragment ontology,
        List<String> nodeNames) {

    /** 结构化导入器的单节字数上限；管道对结构化文档按不小于此值的块大小分块，保证一节落在同一分块内、证据句不跨块。 */
    public static final int MAX_SECTION_CHARACTERS = 480;

    public ModelStructure {
        triples = triples == null ? List.of() : List.copyOf(triples);
        nodeNames = nodeNames == null ? List.of() : List.copyOf(nodeNames);
    }
}
