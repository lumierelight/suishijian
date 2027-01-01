import type { UiZoomSetting } from './types';

/**
 * 窗口与界面缩放：以 1360×900 的窗口为设计基准。
 * - auto：按屏幕工作区等比求缩放因子，让整个画面一屏放得下；
 * - 手动比例：用户指定 0.75–1.5 的缩放；窗口随比例放大，最多到屏幕工作区，超出部分由页面滚动。
 */
export interface WorkAreaSize {
  width: number;
  height: number;
}

export interface WindowScalePlan {
  /** 界面缩放（webContents.setZoomFactor 用）。 */
  zoom: number;
  /** 主窗口尺寸（DIP）。 */
  width: number;
  height: number;
}

export const UI_BASE_WINDOW = { width: 1360, height: 900 } as const;
export const UI_ZOOM_MIN = 0.7;
export const UI_ZOOM_MAX = 1.35;
export const UI_MANUAL_ZOOM_MIN = 0.75;
export const UI_MANUAL_ZOOM_MAX = 1.5;
/** 自动缩放使用工作区的比例，留 2% 给窗口边缘与取整误差。 */
const AUTO_FIT = 0.98;

export function normalizeManualZoom(zoom: number): number {
  return Math.min(UI_MANUAL_ZOOM_MAX, Math.max(UI_MANUAL_ZOOM_MIN, Math.round(zoom * 100) / 100));
}

export function planWindowForWorkArea(workArea?: WorkAreaSize | null, uiZoom: UiZoomSetting = 'auto'): WindowScalePlan {
  const areaW = Math.max(640, Number(workArea?.width) || 1920);
  const areaH = Math.max(480, Number(workArea?.height) || 1040);
  let zoom: number;
  if (typeof uiZoom === 'number' && Number.isFinite(uiZoom)) {
    zoom = normalizeManualZoom(uiZoom);
  } else {
    const fit = Math.min((areaW * AUTO_FIT) / UI_BASE_WINDOW.width, (areaH * AUTO_FIT) / UI_BASE_WINDOW.height);
    zoom = Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, Math.round(fit * 100) / 100));
  }
  const width = Math.min(Math.round(UI_BASE_WINDOW.width * zoom), areaW);
  const height = Math.min(Math.round(UI_BASE_WINDOW.height * zoom), areaH);
  return { zoom, width, height };
}
