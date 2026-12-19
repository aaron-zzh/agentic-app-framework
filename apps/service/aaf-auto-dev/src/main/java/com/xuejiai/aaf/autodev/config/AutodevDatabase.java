package com.xuejiai.aaf.autodev.config;

import java.util.function.Supplier;

import javax.sql.DataSource;

import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import lombok.extern.slf4j.Slf4j;

/**
 * 开发功能专用的独立数据库。
 *
 * <p>数据源、{@link JdbcClient}、{@link Flyway} 都只在本对象内部持有，不作为 Bean 暴露：Spring Boot 对这三类的自动配置都是 「容器里已有同类
 * Bean 就退出」，暴露任何一个都会影响主库的自动配置，主库的 {@code FlywayCleanConfig} 也是按类型注入 Flyway。
 *
 * <p>只执行 {@code migrate}，不提供 clean 入口，开发库不随主库启动清理而重建。
 */
@Slf4j
public final class AutodevDatabase implements AutoCloseable {

    private static final String MIGRATION_LOCATION = "classpath:db/autodev";

    private static final String MIGRATION_PREFIX = "v";

    private final HikariDataSource dataSource;
    private final JdbcClient jdbc;
    private final TransactionTemplate transactions;

    public AutodevDatabase(AutodevProperties.Datasource properties) {
        if (properties.url() == null || properties.url().isBlank()) {
            throw new IllegalStateException(
                    "aaf.autodev.enabled=true 时必须配置 aaf.autodev.datasource.url，且该数据库需预先创建");
        }
        var config = new HikariConfig();
        config.setPoolName("autodev-pool");
        config.setJdbcUrl(properties.url());
        config.setUsername(properties.username());
        config.setPassword(properties.password());
        config.setMaximumPoolSize(properties.maxPoolSize());
        this.dataSource = new HikariDataSource(config);
        try {
            migrate(dataSource);
        } catch (RuntimeException e) {
            dataSource.close();
            throw e;
        }
        this.jdbc = JdbcClient.create(dataSource);
        this.transactions = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    }

    private static void migrate(DataSource dataSource) {
        var flyway =
                Flyway.configure()
                        .dataSource(dataSource)
                        .locations(MIGRATION_LOCATION)
                        // 与主库一致：脚本名为小写 v 开头，如 v1__xxx.sql；Flyway 默认是大写 V
                        .sqlMigrationPrefix(MIGRATION_PREFIX)
                        .cleanDisabled(true)
                        .load();
        // 一个脚本都没发现，说明位置或前缀配置有误。Flyway 对此只打警告，库里会静默没有表，所以这里直接失败
        if (flyway.info().all().length == 0) {
            throw new IllegalStateException(
                    "开发库没有发现任何迁移脚本，请检查位置 " + MIGRATION_LOCATION + " 与文件名前缀 " + MIGRATION_PREFIX);
        }
        var result = flyway.migrate();
        log.info("开发库迁移完成：执行 {} 个脚本", result.migrationsExecuted);
    }

    /** 对该库执行 SQL。多条语句需要原子性时使用 {@link #inTransaction(Supplier)}。 */
    public JdbcClient jdbc() {
        return jdbc;
    }

    /** 在本库的一个事务里执行，抛出异常即回滚。事务只覆盖通过 {@link #jdbc()} 执行的语句。 */
    public <T> T inTransaction(Supplier<T> action) {
        return transactions.execute(status -> action.get());
    }

    @Override
    public void close() {
        dataSource.close();
    }
}
