import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planWindowForWorkArea, UI_BASE_WINDOW, UI_ZOOM_MAX, UI_ZOOM_MIN, UI_MANUAL_ZOOM_MIN, UI_MANUAL_ZOOM_MAX } from '../src/shared/uiScale';
import { PreferencesStore } from '../src/main/settings';

test('常见屏幕工作区都得到不超屏的等比窗口', () => {
  const areas = [
    { width: 1366, height: 728 },
    { width: 1920, height: 1040 },
    { width: 2560, height: 1400 },
    { width: 1536, height: 832 },
    { width: 1280, height: 680 },
    { width: 2048, height: 824 },
  ];
  for (const area of areas) {
    const plan = planWindowForWorkArea(area);
    assert.ok(plan.zoom >= UI_ZOOM_MIN && plan.zoom <= UI_ZOOM_MAX, area.width + 'x' + area.height + ' 缩放应在范围内');
    assert.ok(plan.width <= area.width, area.width + ' 宽不应超屏');
    assert.ok(plan.height <= area.height, area.height + ' 高不应超屏');
    assert.ok(plan.width > 0 && plan.height > 0);
    if (plan.zoom > UI_ZOOM_MIN && plan.zoom < UI_ZOOM_MAX) {
      assert.ok(Math.abs(plan.width - UI_BASE_WINDOW.width * plan.zoom) <= 1, '宽度应与基准同比例');
      assert.ok(Math.abs(plan.height - UI_BASE_WINDOW.height * plan.zoom) <= 1, '高度应与基准同比例');
    }
  }
});

test('大屏不会无限放大，小屏不会无限缩小', () => {
  const huge = planWindowForWorkArea({ width: 3840, height: 2100 });
  assert.equal(huge.zoom, UI_ZOOM_MAX);
  const tiny = planWindowForWorkArea({ width: 1024, height: 600 });
  assert.equal(tiny.zoom, UI_ZOOM_MIN);
  assert.ok(tiny.width <= 1024 && tiny.height <= 600, '极小屏也仍不超屏');
});

test('自动缩放更会利用屏幕：2048×824 从 0.84 提到 0.90，CSS 视口仍是 1360×900 的设计画面', () => {
  const hd = planWindowForWorkArea({ width: 1920, height: 1040 });
  const laptop = planWindowForWorkArea({ width: 1366, height: 728 });
  const userPc = planWindowForWorkArea({ width: 2048, height: 824 });
  assert.ok(hd.zoom > laptop.zoom, '大屏应比小屏放大更多');
  assert.ok(hd.zoom >= 1.1 && hd.zoom <= 1.2, '1080p 约 1.1 倍');
  assert.ok(laptop.zoom >= 0.75 && laptop.zoom <= 0.85, '768p 约 0.8 倍');
  assert.equal(userPc.zoom, 0.9);
  assert.ok(Math.abs(userPc.width / userPc.zoom - UI_BASE_WINDOW.width) <= 2, '自动缩放后 CSS 宽度仍是设计宽度');
  assert.ok(Math.abs(userPc.height / userPc.zoom - UI_BASE_WINDOW.height) <= 2, '自动缩放后 CSS 高度仍是设计高度');
});

test('手动缩放：按所选比例放大窗口并封顶在工作区，可直接选比自动更大的比例', () => {
  const area = { width: 2048, height: 824 };
  const auto = planWindowForWorkArea(area);
  const manual100 = planWindowForWorkArea(area, 1);
  assert.equal(manual100.zoom, 1);
  assert.ok(manual100.zoom > auto.zoom, '手动 100% 应大于自动');
  assert.equal(manual100.width, 1360);
  assert.equal(manual100.height, 824, '屏高不够时窗口被工作区封顶');
  const manual125 = planWindowForWorkArea(area, 1.25);
  assert.equal(manual125.zoom, 1.25);
  assert.equal(manual125.width, 1700);
  assert.equal(manual125.height, 824);
  assert.equal(planWindowForWorkArea(area, 0.2).zoom, UI_MANUAL_ZOOM_MIN);
  assert.equal(planWindowForWorkArea(area, 9).zoom, UI_MANUAL_ZOOM_MAX);
});

test('工作区缺失或非法时回退到安全默认', () => {
  for (const input of [undefined, null, { width: 0, height: 0 }, { width: Number.NaN, height: Number.NaN }]) {
    const plan = planWindowForWorkArea(input as any);
    assert.ok(plan.width > 0 && plan.height > 0 && plan.zoom >= UI_ZOOM_MIN && plan.zoom <= UI_ZOOM_MAX);
  }
});

test('偏好：界面缩放 uiZoom 写入后可读回，越界值收敛，可切回自动', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-zoom-'));
  try {
    const store = new PreferencesStore(dir);
    assert.equal(store.preferences.uiZoom, 'auto');
    store.update({ uiZoom: 1.1 });
    assert.equal(new PreferencesStore(dir).preferences.uiZoom, 1.1);
    store.update({ uiZoom: 2 });
    assert.equal(store.preferences.uiZoom, UI_MANUAL_ZOOM_MAX);
    store.update({ uiZoom: 0.1 });
    assert.equal(store.preferences.uiZoom, UI_MANUAL_ZOOM_MIN);
    store.update({ uiZoom: 'auto' });
    assert.equal(new PreferencesStore(dir).preferences.uiZoom, 'auto');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
