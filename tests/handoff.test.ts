import test from 'node:test';
import assert from 'node:assert/strict';
import { aiHandoffFileName, buildAiHandoff, handoffStamp, handoffTimeText, type AiHandoffInput } from '../src/main/handoff';

const counts = { groups: 4, people: 8, occasions: 9, relationships: 3, todos: 5, reminderDeliveries: 1, diaries: 1, diaryImages: 4 };

function makeInput(overrides: Partial<AiHandoffInput> = {}): AiHandoffInput {
  return {
    generatedAt: new Date(2027, 0, 1, 9, 5, 0),
    appVersion: '2.0.0',
    isPackaged: true,
    platform: 'win32',
    versions: { electron: '45.8.2', chrome: '146.0.0.0', node: '24.0.0' },
    settings: {
      theme: 'chinese', closeToTray: true, launchAtLogin: false, reminderSoundEnabled: true,
      defaultReminderSound: 'chime', reminderVolume: 0.65, allDayReminderTime: '09:00',
      widgetOpen: true, widgetPinned: true, quoteFavoritesCount: 3
    },
    vault: { path: 'F:\\wordss\\岁时笺数据\\岁时笺.suishijian', isDemo: false, counts },
    includeVaultPath: false,
    ...overrides
  };
}

test('AI 交接：文件名与时间戳', () => {
  const d = new Date(2027, 0, 1, 9, 5, 0);
  assert.equal(handoffStamp(d), '20270101-0905');
  assert.equal(aiHandoffFileName(d), '岁时笺-AI交接-20270101-0905.md');
  assert.equal(handoffTimeText(d), '2027-01-01 09:05');
});

test('AI 交接：包含项目概览、硬约束、架构、命令、统计与隐私声明', () => {
  const md = buildAiHandoff(makeInput());
  const needles = [
    '# 岁时笺 · AI 交接说明', '岁时笺 2.0.0', '打包态', 'Windows', '听竹', 'schema = 10', 'formatVersion = 3',
    'src/main/data/vault.ts', 'src/main/handoff.ts', 'src/shared/virtue.ts', 'src/shared/themeWorld.ts', 'npm.cmd test',
    '| 人物 people | 8 |', '| 日记图片 diaryImages | 4 |', '| 提醒投递记录 reminderDeliveries | 1 |',
    '不包含姓名、备注、日记正文、照片', 'suishijian-handoff:begin'
  ];
  for (const needle of needles) assert.ok(md.includes(needle), '交接说明缺少：' + needle);
  const json = JSON.parse(md.split('```json')[1].split('```')[0]);
  assert.equal(json.app, '岁时笺');
  assert.equal(json.appVersion, '2.0.0');
  assert.equal(json.theme, 'chinese');
  assert.deepEqual(json.vault.counts, counts);
  assert.equal(json.vault.pathIncluded, false);
  assert.equal(json.vault.opened, true);
});

test('AI 交接：册页路径默认不写，勾选后才写；未开册也有说明', () => {
  const noPath = buildAiHandoff(makeInput());
  assert.ok(noPath.includes('未包含（交接时未勾选「包含本机册页文件路径」）'));
  assert.ok(!noPath.includes('F:\\wordss\\岁时笺数据\\岁时笺.suishijian'));
  const withPath = buildAiHandoff(makeInput({ includeVaultPath: true }));
  assert.ok(withPath.includes('`F:\\wordss\\岁时笺数据\\岁时笺.suishijian`'));
  const json = JSON.parse(withPath.split('```json')[1].split('```')[0]);
  assert.equal(json.vault.pathIncluded, true);
  const none = buildAiHandoff(makeInput({ vault: null }));
  assert.ok(none.includes('尚未打开册页'));
  const noneJson = JSON.parse(none.split('```json')[1].split('```')[0]);
  assert.equal(noneJson.vault.opened, false);
});

test('AI 交接：主题、声音与开关随当前设置变化', () => {
  const md = buildAiHandoff(makeInput({
    settings: { ...makeInput().settings, theme: 'greek', defaultReminderSound: 'lyre', reminderSoundEnabled: false, closeToTray: false, launchAtLogin: true }
  }));
  assert.ok(md.includes('当前主题：爱琴海（greek）'));
  assert.ok(md.includes('默认提示音：里拉琴'));
  assert.ok(md.includes('提醒音：关'));
  assert.ok(md.includes('关闭窗口后留在托盘：关；随 Windows 启动：开'));
  assert.ok(md.includes('语录收藏夹：3 则'));
});

test('AI 交接：说明中不会出现任何个人内容字段', () => {
  const md = buildAiHandoff(makeInput());
  for (const personal of ['person.name', 'diary.html', 'diary.excerpt', 'occasion.title', 'todo.note', 'people 姓名']) {
    assert.ok(!md.includes(personal), '不应包含个人内容字段：' + personal);
  }
  assert.ok(md.includes('只读计数（不含姓名、标题、正文、照片）'));
});
