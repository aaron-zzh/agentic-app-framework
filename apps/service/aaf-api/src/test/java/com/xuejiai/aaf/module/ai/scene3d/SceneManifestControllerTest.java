package com.xuejiai.aaf.module.ai.scene3d;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.xuejiai.aaf.common.exception.BusinessException;

class SceneManifestControllerTest {

    private final SceneManifestController controller =
            new SceneManifestController(new SceneManifestRegistry());

    @Test
    @DisplayName("Given 已登记 robot 场景 When 获取清单 Then 返回与模型节点一致的部件及动画、表情、材质")
    void should_return_robot_manifest_when_scene_registered() {
        // 调用
        var result = controller.manifest("robot");

        // 断言
        assertThat(result.isSuccess()).isTrue();
        var manifest = result.data();
        assertThat(manifest.model()).isEqualTo("/models/scene3d/robot/RobotExpressive.glb");
        assertThat(manifest.parts())
                .extracting(SceneManifest.Part::node)
                .containsExactlyInAnyOrder(
                        "Head",
                        "Torso",
                        "Shoulder.L",
                        "Arm.L",
                        "Hand.L",
                        "Shoulder.R",
                        "Arm.R",
                        "Hand.R",
                        "Leg.L",
                        "LowerLeg.L",
                        "Foot.L",
                        "Leg.R",
                        "LowerLeg.R",
                        "Foot.R");
        assertThat(manifest.parts())
                .allSatisfy(part -> assertThat(part.key()).isEqualTo(part.node()));
        assertThat(manifest.animations())
                .extracting(SceneManifest.Animation::key)
                .containsExactlyInAnyOrder(
                        "Dance",
                        "Death",
                        "Idle",
                        "Jump",
                        "No",
                        "Punch",
                        "Running",
                        "Sitting",
                        "Standing",
                        "ThumbsUp",
                        "Walking",
                        "WalkJump",
                        "Wave",
                        "Yes");
        assertThat(manifest.animations())
                .filteredOn(SceneManifest.Animation::loop)
                .extracting(SceneManifest.Animation::key)
                .containsExactlyInAnyOrder("Idle", "Walking", "Running", "Dance");
        assertThat(manifest.expressions())
                .extracting(SceneManifest.Expression::key)
                .containsExactlyInAnyOrder("Angry", "Surprised", "Sad");
        assertThat(manifest.materials())
                .extracting(SceneManifest.Material::key)
                .containsExactlyInAnyOrder("Grey", "Main", "Black");
    }

    @Test
    @DisplayName("Given 场景未登记 When 获取清单 Then 抛出 404 业务异常")
    void should_throw_not_found_when_scene_unknown() {
        // 调用 + 断言
        assertThatThrownBy(() -> controller.manifest("unknown"))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("3D 场景不存在")
                .extracting("httpStatus")
                .isEqualTo(404);
    }
}
