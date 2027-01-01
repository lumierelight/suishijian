/**
 * 岁时笺云服务公开配置（与网页端 suishijian-cloud/src/cloudConfig.ts 一致）。
 * 这里只有可公开的 publishableKey：它只标识应用、不携带权限，安全性由服务端 Origin 校验与 RLS 保证。
 * 会话令牌 / 刷新令牌绝不写进源码或日志，只落在本机加密的会话文件里。
 */
export const CLOUD_CONFIG = {
  resourceId: 'wbcs_8lk7e2N6bWvhqHibzbXW91',
  endpoint: 'https://suishijian-49635.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_HF3O81iwKwc1zbAbAegjso_RofJk4X5enRMDsANH029sDAKiUuB1tkh'
} as const;

/** 云端册页文档结构版本：与 suishijian-backup formatVersion 3 对齐（图片另存 suishi_assets）。 */
export const SUPPORTED_SCHEMA_VERSION = 3;

/** 桌面端在请求头里声明来源站点，与已发布网页同源一致（会话刷新句柄绑定 appId + Origin）。 */
export const APP_ORIGIN = 'https://suishijian-49635.app.workbuddy.host';
