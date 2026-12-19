package com.xuejiai.aaf.autodev.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;

import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.xuejiai.aaf.autodev.config.AutodevDatabase;
import com.xuejiai.aaf.autodev.model.DevProject;

import lombok.RequiredArgsConstructor;

/** 开发项目的持久化。 */
@Repository
@ConditionalOnBooleanProperty(name = "aaf.autodev.enabled")
@RequiredArgsConstructor
public class DevProjectRepository {

    private static final String COLUMNS =
            """
            id, name, root_path, default_branch, integration_branch, verify_commands,
            exclusive_files, max_concurrency, auto_start,
            CAST(permission_rules AS text) AS permission_rules,
            created_at, updated_at, version""";

    private static final RowMapper<DevProject> MAPPER = DevProjectRepository::map;

    private final AutodevDatabase db;

    /** 新建项目，{@code id}、时间和版本由库生成，传入值被忽略。返回保存后的完整记录。 */
    public DevProject insert(DevProject project) {
        return db.jdbc()
                .sql(
                        """
                        INSERT INTO dev_project (
                            name, root_path, default_branch, integration_branch, verify_commands,
                            exclusive_files, max_concurrency, auto_start, permission_rules)
                        VALUES (
                            :name, :rootPath, :defaultBranch, :integrationBranch, :verifyCommands,
                            :exclusiveFiles, :maxConcurrency, :autoStart, CAST(:permissionRules AS jsonb))
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("name", project.name())
                .param("rootPath", project.rootPath())
                .param("defaultBranch", project.defaultBranch())
                .param("integrationBranch", project.integrationBranch())
                .param("verifyCommands", Rows.toArray(project.verifyCommands()))
                .param("exclusiveFiles", Rows.toArray(project.exclusiveFiles()))
                .param("maxConcurrency", project.maxConcurrency())
                .param("autoStart", project.autoStart())
                .param("permissionRules", jsonOrEmpty(project.permissionRules()))
                .query(MAPPER)
                .single();
    }

    public Optional<DevProject> findById(long id) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_project WHERE id = :id")
                .param("id", id)
                .query(MAPPER)
                .optional();
    }

    public Optional<DevProject> findByRootPath(String rootPath) {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_project WHERE root_path = :rootPath")
                .param("rootPath", rootPath)
                .query(MAPPER)
                .optional();
    }

    public List<DevProject> findAll() {
        return db.jdbc()
                .sql("SELECT " + COLUMNS + " FROM dev_project ORDER BY id")
                .query(MAPPER)
                .list();
    }

    /** 更新项目设置。{@code root_path} 创建后不可改。版本号与传入记录不一致时抛 {@link OptimisticLockingFailureException}。 */
    public DevProject update(DevProject project) {
        return db.jdbc()
                .sql(
                        """
                        UPDATE dev_project SET
                            name = :name,
                            default_branch = :defaultBranch,
                            integration_branch = :integrationBranch,
                            verify_commands = :verifyCommands,
                            exclusive_files = :exclusiveFiles,
                            max_concurrency = :maxConcurrency,
                            auto_start = :autoStart,
                            permission_rules = CAST(:permissionRules AS jsonb),
                            updated_at = CURRENT_TIMESTAMP,
                            version = version + 1
                        WHERE id = :id AND version = :version
                        RETURNING"""
                                + " "
                                + COLUMNS)
                .param("id", project.id())
                .param("version", project.version())
                .param("name", project.name())
                .param("defaultBranch", project.defaultBranch())
                .param("integrationBranch", project.integrationBranch())
                .param("verifyCommands", Rows.toArray(project.verifyCommands()))
                .param("exclusiveFiles", Rows.toArray(project.exclusiveFiles()))
                .param("maxConcurrency", project.maxConcurrency())
                .param("autoStart", project.autoStart())
                .param("permissionRules", jsonOrEmpty(project.permissionRules()))
                .query(MAPPER)
                .optional()
                .orElseThrow(
                        () ->
                                new OptimisticLockingFailureException(
                                        "项目已被修改或不存在：id=" + project.id()));
    }

    /** 删除项目，其任务、会话、事件、授权请求随之级联删除。 */
    public boolean deleteById(long id) {
        return db.jdbc().sql("DELETE FROM dev_project WHERE id = :id").param("id", id).update() > 0;
    }

    private static String jsonOrEmpty(String json) {
        return json == null || json.isBlank() ? "{}" : json;
    }

    private static DevProject map(ResultSet rs, int rowNum) throws SQLException {
        return new DevProject(
                rs.getLong("id"),
                rs.getString("name"),
                rs.getString("root_path"),
                rs.getString("default_branch"),
                rs.getString("integration_branch"),
                Rows.textList(rs, "verify_commands"),
                Rows.textList(rs, "exclusive_files"),
                rs.getInt("max_concurrency"),
                rs.getBoolean("auto_start"),
                rs.getString("permission_rules"),
                Rows.instant(rs, "created_at"),
                Rows.instant(rs, "updated_at"),
                rs.getInt("version"));
    }
}
