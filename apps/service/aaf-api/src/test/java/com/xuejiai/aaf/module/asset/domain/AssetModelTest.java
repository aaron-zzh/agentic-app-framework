package com.xuejiai.aaf.module.asset.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.framework.engine.knowledge.importer.ModelAssetProfile;
import com.xuejiai.aaf.module.asset.ErrorCodeConstants;

class AssetModelTest {

    private static final ModelAssetProfile PROFILE =
            new ModelAssetProfile(
                    "glb", 14, 3, 14, 0, 0, 0L, null, null, Map.of(), List.of(), List.of(),
                    List.of());

    @Test
    @DisplayName("Given 新资产 When 连续两次修订 Then 修订号从 1 递增到 3")
    void should_increment_revision_when_next_revision() {
        // 准备参数
        var asset = new AssetModel();

        // 调用
        asset.nextRevision();
        asset.nextRevision();

        // 断言
        assertThat(asset.getDerivedRevision()).isEqualTo(3);
    }

    @Test
    @DisplayName("Given 解析失败过的资产 When 解析成功 Then 写入概要、模型名与节点名并清空原因")
    void should_record_profile_when_mark_parsed() {
        // 准备参数
        var asset = new AssetModel();
        asset.markFailed("外部引用");

        // 调用
        asset.markParsed(PROFILE, "RobotExpressive", List.of("Hand.L", "Hand.R"));

        // 断言
        assertThat(asset.isParsed()).isTrue();
        assertThat(asset.getParseStatus()).isEqualTo(AssetParseStatus.PARSED.name());
        assertThat(asset.getParseMessage()).isNull();
        assertThat(asset.getModelName()).isEqualTo("RobotExpressive");
        assertThat(asset.containsNode("Hand.R")).isTrue();
        assertThat(asset.containsNode("Head")).isFalse();
    }

    @Test
    @DisplayName("Given 曾解析成功的资产 When 解析失败 Then 保留原概要、模型名与节点名")
    void should_keep_previous_result_when_mark_failed() {
        // 准备参数
        var asset = new AssetModel();
        asset.markParsed(PROFILE, "RobotExpressive", List.of("Hand.L"));

        // 调用
        asset.markFailed("x".repeat(600));

        // 断言
        assertThat(asset.getParseStatus()).isEqualTo(AssetParseStatus.FAILED.name());
        assertThat(asset.getParseMessage()).hasSize(500);
        assertThat(asset.getProfile()).isSameAs(PROFILE);
        assertThat(asset.getModelName()).isEqualTo("RobotExpressive");
        assertThat(asset.getNodeNames()).containsExactly("Hand.L");
    }

    @Test
    @DisplayName("Given 未选父模型 When 填写挂载节点 Then 拒绝且父子字段不变")
    void should_reject_mount_node_when_parent_absent() {
        // 准备参数
        var asset = new AssetModel();

        // 调用 + 断言
        assertThatThrownBy(() -> asset.assignParent(null, "RobotMount"))
                .isInstanceOf(BusinessException.class)
                .extracting("code")
                .isEqualTo(ErrorCodeConstants.ASSET_MODEL_MOUNT_NODE_WITHOUT_PARENT.code());
        assertThat(asset.getParentId()).isNull();
        assertThat(asset.getMountNode()).isNull();
    }

    @Test
    @DisplayName("Given 已选父模型 When 设置挂载节点 Then 写入父模型，空白挂载节点视为未填写")
    void should_assign_parent_when_parent_present() {
        // 准备参数
        var asset = new AssetModel();

        // 调用
        asset.assignParent(7L, " RobotMount ");

        // 断言
        assertThat(asset.getParentId()).isEqualTo(7L);
        assertThat(asset.getMountNode()).isEqualTo("RobotMount");

        // 调用 + 断言
        asset.assignParent(null, "  ");
        assertThat(asset.getParentId()).isNull();
        assertThat(asset.getMountNode()).isNull();
    }
}
