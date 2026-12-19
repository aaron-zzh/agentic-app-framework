package com.xuejiai.aaf.module.digitalhuman.service;

import static com.xuejiai.aaf.common.exception.ExceptionUtil.exception;
import static com.xuejiai.aaf.module.digitalhuman.ErrorCodeConstants.DIGITAL_HUMAN_ACCESS_DENIED;
import static com.xuejiai.aaf.module.digitalhuman.ErrorCodeConstants.DIGITAL_HUMAN_ARCHIVED_CANNOT_GENERATE;
import static com.xuejiai.aaf.module.digitalhuman.ErrorCodeConstants.DIGITAL_HUMAN_AVATAR_REQUIRED;
import static com.xuejiai.aaf.module.digitalhuman.ErrorCodeConstants.DIGITAL_HUMAN_ID_REQUIRED;
import static com.xuejiai.aaf.module.digitalhuman.ErrorCodeConstants.DIGITAL_HUMAN_NOT_FOUND;

import java.time.Duration;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.xuejiai.aaf.common.exception.BusinessException;
import com.xuejiai.aaf.common.exception.GlobalErrorCode;
import com.xuejiai.aaf.framework.intelligent.infrastructure.assistant.persistence.AssistantRepository;
import com.xuejiai.aaf.framework.org.OrgContext;
import com.xuejiai.aaf.module.digitalhuman.api.DigitalHumanVideoApi;
import com.xuejiai.aaf.module.digitalhuman.domain.DigitalHuman;
import com.xuejiai.aaf.module.digitalhuman.repository.DigitalHumanRepository;
import com.xuejiai.aaf.module.system.file.api.FileStoragePort;

import lombok.RequiredArgsConstructor;

/**
 * {@link DigitalHumanVideoApi} 的实现（AAF-144），同时供本模块 {@code DigitalHumanVideoGenerationAdapter}
 * 解析形象图公网地址。
 *
 * <p>形象图地址（{@code avatarImageUrl}）两种形态：平台文件访问端点 {@code …/api/system/files/{id}/content}
 * 取该文件的临时预签名地址；其他 http(s) 地址原样使用。平台文件在本地存储时只能得到 data URL，供应商无法下载，按不可用处理。
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class DigitalHumanVideoApiService implements DigitalHumanVideoApi {

    /** 供应商下载形象图与音频的地址有效期。 */
    public static final Duration EXTERNAL_URL_EXPIRY = Duration.ofHours(2);

    private static final Pattern PLATFORM_FILE_URL =
            Pattern.compile("/api/system/files/(\\d+)/content");
    private static final String STATUS_ACTIVE = "active";

    private final DigitalHumanRepository repository;
    private final DigitalHumanCreditService creditService;
    private final FileStoragePort fileStorage;
    private final AssistantRepository assistantRepository;

    @Override
    public AvatarImage requireAvatarImage(Long digitalHumanId) {
        var digitalHuman = requireUsable(digitalHumanId);
        return new AvatarImage(
                digitalHuman.getId(),
                digitalHuman.getName(),
                publicImageUrl(digitalHuman.getAvatarImageUrl()));
    }

    @Override
    public Optional<String> linkedAssistantCode(Long digitalHumanId) {
        var assistantId = requireUsable(digitalHumanId).getAssistantId();
        if (assistantId == null) {
            return Optional.empty();
        }
        return assistantRepository.findById(assistantId).map(assistant -> assistant.getCode());
    }

    @Override
    public int estimateVideoCredits(int seconds) {
        return creditService.calculateVideoCost(Math.max(1, seconds), 1);
    }

    @Override
    public boolean hasEnoughCredits(Long userId, int credits) {
        return creditService.hasEnoughCredits(userId, credits);
    }

    @Override
    @Transactional
    public Long chargeVideo(Long userId, int seconds, String bizId) {
        return creditService.deductCredits(
                userId,
                estimateVideoCredits(seconds),
                "演示数字人视频",
                "video_generation",
                bizId,
                "DIGITAL_HUMAN");
    }

    /**
     * 形象图的公网地址。
     *
     * @throws BusinessException 地址为空或无法得到公网地址
     */
    public String publicImageUrl(String avatarImageUrl) {
        if (avatarImageUrl == null || avatarImageUrl.isBlank()) {
            throw exception(DIGITAL_HUMAN_AVATAR_REQUIRED);
        }
        var url = avatarImageUrl.trim();
        var matcher = PLATFORM_FILE_URL.matcher(url);
        if (matcher.find()) {
            var file = fileStorage.get(Long.valueOf(matcher.group(1)));
            return requirePublic(
                    fileStorage.prepareExternalAccessByKey(file.key(), EXTERNAL_URL_EXPIRY));
        }
        return requirePublic(url);
    }

    /**
     * 供应商只接受公网 http(s) 地址；本地存储得到的 data URL 不可用。
     *
     * @throws BusinessException 不是 http(s) 地址
     */
    public static String requirePublic(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            throw new BusinessException(
                    GlobalErrorCode.BAD_REQUEST, "数字人视频需要云存储：形象图与音频须为公网可下载地址，当前文件存储为本地存储");
        }
        return url;
    }

    /** 当前组织与工作区可见、未归档、有形象图的数字人（与视频执行器同一校验）。 */
    private DigitalHuman requireUsable(Long digitalHumanId) {
        if (digitalHumanId == null) {
            throw exception(DIGITAL_HUMAN_ID_REQUIRED);
        }
        var digitalHuman =
                repository
                        .findById(digitalHumanId)
                        .orElseThrow(() -> exception(DIGITAL_HUMAN_NOT_FOUND));
        var sameOrg = Objects.equals(digitalHuman.getOrgId(), OrgContext.getCurrentOrgId());
        var workspaceVisible =
                digitalHuman.getWorkspaceId() == null
                        || Objects.equals(
                                digitalHuman.getWorkspaceId(), OrgContext.getCurrentWorkspaceId());
        if (!sameOrg || !workspaceVisible) {
            throw exception(DIGITAL_HUMAN_ACCESS_DENIED);
        }
        if (!STATUS_ACTIVE.equals(digitalHuman.getStatus())) {
            throw exception(DIGITAL_HUMAN_ARCHIVED_CANNOT_GENERATE);
        }
        return digitalHuman;
    }
}
