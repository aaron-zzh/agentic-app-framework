package com.xuejiai.aaf.module.asset.service;

import java.util.List;
import java.util.Objects;

import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;

/** 一次模型解析的结果：成功时带概要、模型名与节点名，失败时带原因。 */
public sealed interface AssetModelParseResult
        permits AssetModelParseResult.Parsed, AssetModelParseResult.Failed {

    /**
     * 解析成功。
     *
     * @param modelName 导入器得到的模型名（{@code ImportResult.title()}），即图谱 MODEL 实体名
     * @param nodeNames 部件与骨骼的唯一节点名，用于校验子模型挂载节点
     */
    record Parsed(ModelAssetProfile profile, String modelName, List<String> nodeNames)
            implements AssetModelParseResult {

        public Parsed {
            Objects.requireNonNull(profile, "profile");
            Objects.requireNonNull(modelName, "modelName");
            nodeNames = nodeNames == null ? List.of() : List.copyOf(nodeNames);
        }
    }

    /** 解析失败，message 写入 parse_message。 */
    record Failed(String message) implements AssetModelParseResult {}
}
