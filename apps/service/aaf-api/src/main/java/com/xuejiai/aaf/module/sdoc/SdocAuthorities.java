package com.xuejiai.aaf.module.sdoc;

/** 智能文档功能权限码及其方法安全表达式（种子：db/seed/v701__sdoc_seed.sql）。 */
public final class SdocAuthorities {

    public static final String DOC_READ = "sdoc:doc:read";
    public static final String DOC_CREATE = "sdoc:doc:create";
    public static final String DOC_UPDATE = "sdoc:doc:update";
    public static final String DOC_DELETE = "sdoc:doc:delete";
    public static final String DOC_SHARE = "sdoc:doc:share";

    public static final String HAS_DOC_READ = "hasPermission(null, '" + DOC_READ + "')";
    public static final String HAS_DOC_CREATE = "hasPermission(null, '" + DOC_CREATE + "')";
    public static final String HAS_DOC_UPDATE = "hasPermission(null, '" + DOC_UPDATE + "')";
    public static final String HAS_DOC_DELETE = "hasPermission(null, '" + DOC_DELETE + "')";
    public static final String HAS_DOC_SHARE = "hasPermission(null, '" + DOC_SHARE + "')";

    private SdocAuthorities() {}
}
