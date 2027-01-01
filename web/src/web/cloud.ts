import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

/** WorkBuddy 云服务公开配置（与桌面端 src/main/sync/cloudConfig.ts 一致）。 */
export const CLOUD_PUBLIC_CONFIG = {
  resourceId: 'wbcs_8lk7e2N6bWvhqHibzbXW91',
  endpoint: 'https://suishijian-49635.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_HF3O81iwKwc1zbAbAegjso_RofJk4X5enRMDsANH029sDAKiUuB1tkh'
} as const;

export const APP_ID = 'wbapp_HF3O81iwKwc1zbAbAegjso';

/** 浏览器端云客户端：同源页面直接使用相对数据面（省略 endpoint 时 SDK 用当前 origin；本地开发/预览域名不同，显式传 endpoint）。 */
export const cloud = createWorkBuddyCloud({
  endpoint: CLOUD_PUBLIC_CONFIG.endpoint,
  oauthRelayBaseUrl: CLOUD_PUBLIC_CONFIG.oauthRelayBaseUrl,
  publishableKey: CLOUD_PUBLIC_CONFIG.publishableKey
});

export const db = cloud.database as any;
