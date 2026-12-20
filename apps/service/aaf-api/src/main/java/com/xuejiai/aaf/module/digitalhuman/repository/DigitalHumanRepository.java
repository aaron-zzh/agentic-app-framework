package com.xuejiai.aaf.module.digitalhuman.repository;

import java.util.List;

import com.xuejiai.aaf.framework.crud.CrudEntityRepository;
import com.xuejiai.aaf.module.digitalhuman.domain.DigitalHuman;

/**
 * 数字人数据访问层
 *
 * @author AaronZZH & Kiro
 */
public interface DigitalHumanRepository extends CrudEntityRepository<DigitalHuman> {

    /** 平台数字人（不属于任何组织与用户）；须在组织过滤豁免下调用，否则组织过滤器会把它们滤掉。 */
    List<DigitalHuman> findByOrgIdIsNullAndOwnerIdIsNullAndStatusOrderByIdAsc(String status);
}
