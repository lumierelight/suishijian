import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PreferencesStore } from '../src/main/settings';
import { INTRO_AUTHOR, INTRO_CONTACT, INTRO_SECTIONS, INTRO_TITLE } from '../src/renderer/introContent';

function tmpDir(): string { return fs.mkdtempSync(path.join(os.tmpdir(), 'suishijian-intro-test-')); }

test('首次使用：新 userData 没有 settings.json → introSeen=false；公开设置不含内部字段', () => {
  const dir = tmpDir();
  try {
    const store = new PreferencesStore(dir);
    assert.equal(store.preferences.introSeen, false);
    const pub = store.publicSettings() as unknown as Record<string, unknown>;
    assert.equal('introSeen' in pub, false);
    assert.equal('vaultPath' in pub, false);
    store.ackIntro();
    assert.equal(new PreferencesStore(dir).preferences.introSeen, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('老用户迁移：已有 settings.json 但没有 introSeen → 视为已看过，不再自动弹出', () => {
  const dir = tmpDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ theme: 'greek' }), 'utf8');
    const store = new PreferencesStore(dir);
    assert.equal(store.preferences.theme, 'greek');
    assert.equal(store.preferences.introSeen, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('introSeen=false 会保留（新写的 settings.json 字段）', () => {
  const dir = tmpDir();
  try {
    fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ theme: 'chinese', introSeen: false }), 'utf8');
    assert.equal(new PreferencesStore(dir).preferences.introSeen, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('说明正文定稿：含自述、德性系统、开源可改装与联系方式', () => {
  const titles = INTRO_SECTIONS.map((section) => section.title);
  for (const title of ['写在前面', '它是什么', '它能做什么', '两套主题', '德性系统：一件很私人的事', '关于「智能」与数据', '写在最后']) assert.ok(titles.includes(title), '缺少小节：' + title);
  const all = JSON.stringify(INTRO_SECTIONS);
  for (const phrase of ['高三学生', 'DeepSeek Harness', '可能显得有些复杂，甚至多余', '依据我个人的喜好做的', '代码将会开源', '重新设计一套自己的功能', '听竹', '爱琴海', '德性小印']) assert.ok(all.includes(phrase), '正文缺少：' + phrase);
  assert.equal(INTRO_TITLE, '《岁时笺》程序介绍');
  assert.equal(INTRO_CONTACT, '3139887055@qq.com');
  // 作者署名用带重音的 lumière；正文保持第一人称「我」。
  assert.equal(INTRO_AUTHOR, 'lumière');
  assert.ok(all.includes('我突发奇想') && all.includes('我会继续用它'), '正文应保留第一人称「我」');
});
