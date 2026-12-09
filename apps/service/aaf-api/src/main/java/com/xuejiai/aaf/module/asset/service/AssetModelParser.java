package com.xuejiai.aaf.module.asset.service;

import java.io.IOException;
import java.util.List;

import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.xuejiai.aaf.framework.engine.knowledge.importer.GltfImporter;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ImportResult;
import com.xuejiai.aaf.module.asset.domain.AssetDisplayNames;
import com.xuejiai.aaf.module.asset.domain.AssetModelFormat;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * 模型文件解析：打开存储对象，经 {@link GltfImporter} 得到概要、模型名与节点名。
 *
 * <p>解析受导入器的大小与耗时上限约束，必须在数据库事务之外调用（D12），避免解析期间占用连接与行锁。 解析失败（外部引用、格式非法、超时等）返回 {@link
 * AssetModelParseResult.Failed}，存储读取失败照常抛出。
 */
@Component
@RequiredArgsConstructor
public class AssetModelParser {

    private final GltfImporter importer;
    private final FileStoragePort fileStoragePort;

    /**
     * 解析模型文件。
     *
     * @param filePath 存储对象 key
     * @param fileName 原文件名；扩展名与格式不一致时改用格式扩展名，保证导入器按正确格式解析
     */
    public AssetModelParseResult parse(String filePath, String fileName, AssetModelFormat format) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("模型解析不得在数据库事务内执行");
        }
        var importName = importName(fileName, format);
        try (var input = fileStoragePort.openByKey(filePath)) {
            var result = importer.importDocument(input, importName);
            var structure = result.structure();
            if (structure == null || structure.profile() == null) {
                return new AssetModelParseResult.Failed("未能解析出模型结构");
            }
            var modelName =
                    result.title() == null || result.title().isBlank()
                            ? baseName(importName)
                            : result.title();
            return new AssetModelParseResult.Parsed(
                    structure.profile(), modelName, structure.nodeNames());
        } catch (IOException failure) {
            return new AssetModelParseResult.Failed(message(failure));
        }
    }

    /**
     * 派生入库用的导入：带组成与显示名重载，返回完整导入结果；在知识库异步任务内调用，不限制事务状态。
     *
     * @param components 解析成功的直接子模型；为空时不写"组成"一节
     * @param displayNames 资产当前的动画与表情显示名，写入派生文本与实体描述；可空
     * @throws IOException 解析失败，由管道判文档失败
     */
    public ImportResult importDerived(
            String filePath,
            String fileName,
            AssetModelFormat format,
            List<GltfImporter.ModelComponent> components,
            AssetDisplayNames displayNames)
            throws IOException {
        var names =
                displayNames == null
                        ? null
                        : new GltfImporter.ModelDisplayNames(
                                displayNames.animations(), displayNames.expressions());
        try (var input = fileStoragePort.openByKey(filePath)) {
            return importer.importDocument(
                    input, importName(fileName, format), components, names);
        }
    }

    private static String importName(String fileName, AssetModelFormat format) {
        if (fileName != null && AssetModelFormat.fromFileName(fileName).orElse(null) == format) {
            return fileName;
        }
        return "model." + format.extension();
    }

    private static String baseName(String fileName) {
        var dot = fileName.lastIndexOf('.');
        return dot > 0 ? fileName.substring(0, dot) : fileName;
    }

    /** 导入器把运行时异常包装为"glTF 解析失败: 文件名"，具体原因在 cause 中，一并写入。 */
    private static String message(IOException failure) {
        var message = failure.getMessage() == null ? "模型解析失败" : failure.getMessage();
        var cause = failure.getCause();
        if (cause != null && cause.getMessage() != null && !cause.getMessage().isBlank()) {
            return message + "：" + cause.getMessage();
        }
        return message;
    }
}
