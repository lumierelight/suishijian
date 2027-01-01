import { addDays, todayIso, weekdayIndex } from '../../shared/date';
import type { OccasionInput, ThemeId, TodoInput } from '../../shared/types';
import { GROUP_COLORS } from '../../shared/types';
import type { Vault } from './vault';

/**
 * 示例数据仅用于第一次体验。所有人物、日期和故事都是虚构的。
 * 开启演示库（或新建空白库后导入名单模板）后，个人数据都留在本地数据库。
 */
export function seedDemo(vault: Vault, theme: ThemeId = 'chinese'): void {
  if (vault.snapshot().occasions.length > 0 || vault.snapshot().todos.length > 0) {
    throw new Error('只能在一本空册中装入示例');
  }
  if (theme === 'greek') {
    seedGreekDemo(vault);
    return;
  }
  let snapshot = vault.createGroup({ name: '亲人', color: GROUP_COLORS[0].value });
  snapshot = vault.createGroup({ name: '同学', color: GROUP_COLORS[1].value });
  snapshot = vault.createGroup({ name: '故友', color: GROUP_COLORS[2].value });
  const g = (name: string): string => snapshot.groups.find((group) => group.name === name)!.id;
  const p = (name: string, group: string, note: string, life: { birthYear?: number; deathYear?: number; also?: string } = {}): string => {
    snapshot = vault.createPerson({
      name, groupId: g(group), groupIds: life.also ? [g(group), g(life.also)] : undefined,
      birthYear: life.birthYear ?? null, deathYear: life.deathYear ?? null, note
    });
    return snapshot.people.find((person) => person.name === name)!.id;
  };
  const mother = p('母亲', '亲人', '爱在阳台种月季。打电话时总说“吃了没”。', { birthYear: 1968 });
  const father = p('父亲', '亲人', '字写得很好，退休后开始练隶书。', { birthYear: 1965 });
  const grandmother = p('外婆', '亲人', '外婆爱在春天晒陈皮，也爱讲从前的故事。', { birthYear: 1942, deathYear: 2020 });
  const lin = p('林清和', '同学', '大学同窗，现居苏州。爱喝碧螺春。', { birthYear: 1996, also: '故友' });
  const chen = p('陈砚', '同学', '一起做过古籍修复志愿活动。', { birthYear: 1994 });
  const zhou = p('周晚晴', '同学', '读书会认识的朋友，生日在中秋前后。', { birthYear: 1998 });
  const tang = p('阿棠', '故友', '旧书摊上认识，喜欢《陶庵梦忆》。', { birthYear: 1995 });
  const teacher = p('沈老师', '故友', '中学语文老师，借过我一本《诗经》。', { birthYear: 1978 });
  // 直接关系与共同纪念分开记：这两段关系不会把任何一天自动标记成“共同纪念”。
  snapshot = vault.createRelationship({
    personAId: lin, personBId: chen, aCallsB: '同窗', bCallsA: '同窗',
    note: '一起做过古籍修复志愿活动，每年替对方留一本旧书。'
  });
  snapshot = vault.createRelationship({
    personAId: mother, personBId: father, aCallsB: '伴侣', bCallsA: '伴侣',
    note: '一个种月季，一个在旁磨墨。'
  });

  const occasions: OccasionInput[] = [
    {
      title: '母亲的生日', kind: 'birthday', personId: mother, calendar: 'solar', recurrence: 'yearly', year: 1968,
      month: 8, day: 16, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 3,
      reminderTime: '09:00', note: '今年想陪她去一趟花市。'
    },
    {
      title: '父亲的生日', kind: 'birthday', personId: father, calendar: 'solar', recurrence: 'yearly', year: 1965,
      month: 10, day: 7, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '他念叨过想要一方新砚台。'
    },
    {
      title: '外婆的忌日', kind: 'memorial', personId: grandmother, calendar: 'lunar', recurrence: 'yearly', year: 2020,
      month: 3, day: 12, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '带一束白菊。把外婆晒陈皮的法子记下来。'
    },
    {
      title: '林清和的生日', kind: 'birthday', personId: lin, calendar: 'solar', recurrence: 'yearly', year: 1996,
      month: 4, day: 12, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 3,
      reminderTime: '09:00', note: '她喜欢收旧书签。寄一张手写笺去。'
    },
    {
      title: '陈砚的生日', kind: 'birthday', personId: chen, calendar: 'solar', recurrence: 'yearly', year: 1994,
      month: 11, day: 3, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '约一顿面。'
    },
    {
      title: '周晚晴的生日', kind: 'birthday', personId: zhou, calendar: 'lunar', recurrence: 'yearly', year: 1998,
      month: 8, day: 15, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '10:00', note: '农历八月十五，中秋。'
    },
    {
      title: '与阿棠初识', kind: 'other', personId: tang, calendar: 'solar', recurrence: 'yearly', year: 2023,
      month: 9, day: 1, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '在旧书摊遇见，各买了一本《陶庵梦忆》。'
    },
    {
      title: '还书给沈老师', kind: 'other', personId: teacher, calendar: 'solar', recurrence: 'once', year: Number(todayIso().slice(0, 4)),
      month: 12, day: 31, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 1,
      reminderTime: '09:00', note: '借来的《诗经》已读完，想夹一片书签一起还回去。'
    }
  ];
  // “还书”用相对今天的真实日期覆盖，确保无论哪天开启示例都是近期的一次性事件。
  const today = todayIso();
  const later = addDays(today, 5);
  occasions[occasions.length - 1] = {
    ...occasions[occasions.length - 1],
    year: Number(later.slice(0, 4)), month: Number(later.slice(5, 7)), day: Number(later.slice(8, 10))
  };
  for (const occasion of occasions) snapshot = vault.createOccasion(occasion);
  // 演示人物的公历生卒月日与上面的手工纪念对齐：补齐后 Vault 会认领已有的公历纪念
  // （写入 lifeSource/time，保留各自的提醒与备注），不会再多建一条重复的生日/忌日。
  // 周晚晴与外婆的旧纪念是农历，人物只保留年份，避免额外生成一条公历纪念。
  snapshot = vault.updatePersonProfile(mother, { birthMonth: 8, birthDay: 16, birthTime: '08:30' });
  snapshot = vault.updatePersonProfile(father, { birthMonth: 10, birthDay: 7, birthTime: '06:15' });
  snapshot = vault.updatePersonProfile(lin, { birthMonth: 4, birthDay: 12, birthTime: '08:30' });
  snapshot = vault.updatePersonProfile(chen, { birthMonth: 11, birthDay: 3, birthTime: '14:20' });

  const plain = (value: string): string => value;
  void plain;
  const todos: TodoInput[] = [
    {
      title: '整理本周读书笔记', note: '把《陶庵梦忆》的摘抄归入卡片盒，每段只留一句自己的话。',
      startDate: today, endDate: addDays(today, 2), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    },
    {
      title: '给母亲写一封家书', note: '不赶时间，写成两页就好。问她今年中秋想不想去花市。',
      startDate: addDays(today, 3), endDate: addDays(today, 3), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    },
    {
      title: '归还图书馆的书', note: '《世说新语笺疏》已经逾期两天，今天顺路带过去。',
      startDate: addDays(today, -5), endDate: addDays(today, -1), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    },
    {
      title: '和林清和去听雨茶室', note: '临窗的位置，带一本最近在读的诗集。',
      startDate: addDays(today, 6), endDate: addDays(today, 6), allDay: false, startTime: '15:00', endTime: '17:00',
      reminderEnabled: false, reminderLeadMinutes: 60
    },
    {
      title: '把晾好的陈皮收进陶罐', note: '放在阴凉处。记得写一张小签。',
      startDate: addDays(today, -1), endDate: addDays(today, -1), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    }
  ];
  let completedTitle = '';
  for (const todo of todos) {
    snapshot = vault.createTodo(todo);
    if (todo.title === '把晾好的陈皮收进陶罐') completedTitle = todo.title;
  }
  if (completedTitle) {
    const done = snapshot.todos.find((todo) => todo.title === completedTitle);
    if (done) snapshot = vault.toggleTodo(done.id, true);
  }
  // 让一个待办从今天开始：下周五不一定在范围内，因此茶室改为每周最接近的星期五。
  const friday = addDays(today, ((4 - weekdayIndex(today) + 7) % 7) || 7);
  const tea = snapshot.todos.find((todo) => todo.title.includes('听雨茶室'));
  if (tea) {
    snapshot = vault.updateTodo(tea.id, {
      title: tea.title, note: tea.note, startDate: friday, endDate: friday, allDay: false, startTime: '15:00',
      endTime: '17:00', reminderEnabled: false, reminderLeadMinutes: 60
    });
  }
  // 示例里也留一页日记，让第一次翻开的人知道一月之一日可以怎样被记下。
  vault.saveDiary({
    date: addDays(today, -1),
    title: '雨后记',
    html: '<p>傍晚的雨把屋檐洗得很亮。把晾在窗边的旧书收起时，纸页里还留着昨天晒过的太阳气味。</p>'
  });
  vault.setDemoFlag(true);
}

/**
 * 爱琴海示例册：人物、地点与故事均为虚构。
 * 它不是把中文名字换成希腊名字，而是让生辰、追念、友爱与日课都在另一套语汇里生活。
 */
function seedGreekDemo(vault: Vault): void {
  let snapshot = vault.createGroup({ name: '亲族', color: GROUP_COLORS[0].value });
  snapshot = vault.createGroup({ name: '学园', color: GROUP_COLORS[1].value });
  snapshot = vault.createGroup({ name: '旧友', color: GROUP_COLORS[2].value });
  const g = (name: string): string => snapshot.groups.find((group) => group.name === name)!.id;
  const p = (name: string, group: string, profile: { status: string; occupation: string; location: string; bio: string; cared?: boolean; birthYear?: number; deathYear?: number; also?: string }): string => {
    snapshot = vault.createPerson({
      name, groupId: g(group), groupIds: profile.also ? [g(group), g(profile.also)] : undefined,
      birthYear: profile.birthYear ?? null, deathYear: profile.deathYear ?? null, note: profile.bio,
      status: profile.status, occupation: profile.occupation, location: profile.location, bio: profile.bio, cared: Boolean(profile.cared)
    });
    return snapshot.people.find((person) => person.name === name)!.id;
  };

  const sophia = p('索菲娅', '亲族', {
    status: '在庭院里晾晒无花果', occupation: '照料庭院的母亲', location: '科林斯',
    bio: '她相信人的德性在日复一日的照料中长成。橄榄熟时，总给路过的人留一碗。', cared: true, birthYear: 1968
  });
  const nikos = p('尼科斯', '亲族', {
    status: '在描一艘还未下水的船', occupation: '造船匠', location: '比雷埃夫斯',
    bio: '木屑落在肩头也不拍去。他说一艘船先要有值得托付给它的方向。', birthYear: 1965
  });
  const theodora = p('忒奥多拉', '亲族', {
    status: '在给远行的朋友写信', occupation: '织染学徒', location: '科林斯',
    bio: '她总把新染的布晾在院墙边，说颜色要在太阳里慢慢定下来，情谊也是。', birthYear: 1998
  });
  const agathon = p('阿伽通', '学园', {
    status: '在柱廊下抄写残篇', occupation: '抄写者', location: '雅典',
    bio: '相信一场不急于求胜的谈话，能让彼此把心里的话说得更清楚。', cared: true, birthYear: 1992, also: '旧友'
  });
  const hermia = p('赫米娅', '学园', {
    status: '在准备一场关于友爱的晚谈', occupation: '修辞学徒', location: '雅典',
    bio: '读书时爱在页边写问题。她问得认真，也愿意听别人把话说完。', birthYear: 1996
  });
  const calliope = p('卡利俄佩', '学园', {
    status: '在读《尼各马可伦理学》', occupation: '诗歌学徒', location: '雅典',
    bio: '把每天的微小选择写进诗里，也把朋友的名字写进诗里。', birthYear: 1995
  });
  const lykos = p('吕科斯', '旧友', {
    status: '在港湾修一只旧船', occupation: '舵手', location: '罗得岛',
    bio: '少年时一同看过海上的日出。如今他仍记得每一种风的名字。', birthYear: 1994
  });
  const seraph = p('塞拉芬', '旧友', {
    status: '在橄榄树下等我们', occupation: '老师', location: '德尔斐',
    bio: '借给我一本边角磨圆的《会饮》，扉页只写着：愿你一生都在学习如何爱。', birthYear: 1941, deathYear: 2020
  });

  snapshot = vault.createRelationship({
    personAId: agathon, personBId: hermia, aCallsB: '同行者', bCallsA: '同行者',
    note: '他们常在柱廊下辨难，也一同照料学园里那盏总是快熄的灯。'
  });
  snapshot = vault.createRelationship({
    personAId: sophia, personBId: nikos, aCallsB: '伴侣', bCallsA: '伴侣',
    note: '一个把家照料成港湾，一个把港湾造成家。'
  });
  snapshot = vault.createRelationship({
    personAId: agathon, personBId: calliope, aCallsB: '同读者', bCallsA: '同读者',
    note: '每周三在学园的廊下读同一卷书，约好只从最难的那页开始。'
  });

  const today = todayIso();
  const later = addDays(today, 5);
  const occasions: OccasionInput[] = [
    {
      title: '索菲娅的生辰', kind: 'birthday', personId: sophia, calendar: 'solar', recurrence: 'yearly', year: 1968,
      month: 8, day: 16, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 3,
      reminderTime: '09:00', note: '今年想陪她去集市挑一盆新开的迷迭香。'
    },
    {
      title: '尼科斯的生辰', kind: 'birthday', personId: nikos, calendar: 'solar', recurrence: 'yearly', year: 1965,
      month: 10, day: 7, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '他念叨过想要一把好用的木尺。'
    },
    {
      title: '塞拉芬的追念', kind: 'memorial', personId: seraph, calendar: 'solar', recurrence: 'yearly', year: 2020,
      month: 2, day: 12, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '带一枝橄榄，把他说过的话再读给同行的朋友听。'
    },
    {
      title: '阿伽通的生辰', kind: 'birthday', personId: agathon, calendar: 'solar', recurrence: 'yearly', year: 1992,
      month: 4, day: 12, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 3,
      reminderTime: '09:00', reminderSound: 'lyre', note: '送他一支新笔，再约一次不带目的的散步。'
    },
    {
      title: '赫米娅的生辰', kind: 'birthday', personId: hermia, calendar: 'solar', recurrence: 'yearly', year: 1996,
      month: 11, day: 3, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '把一直想问她的话写成一封短短的信。'
    },
    {
      title: '忒奥多拉的生辰', kind: 'birthday', personId: theodora, calendar: 'solar', recurrence: 'yearly', year: 1998,
      month: 7, day: 9, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '替她挑一卷颜色像傍晚海面的线。'
    },
    {
      title: '与吕科斯初航', kind: 'other', personId: lykos, calendar: 'solar', recurrence: 'yearly', year: 2023,
      month: 9, day: 1, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 0,
      reminderTime: '09:00', note: '第一次一同出海，海面像一块未写的石板。'
    },
    {
      title: '与阿伽通、赫米娅共读《会饮》', kind: 'other', personId: agathon, personIds: [agathon, hermia],
      carePersonIds: [agathon], calendar: 'solar', recurrence: 'yearly', year: 2025,
      month: 12, day: 31, lunarLeap: false, leapPolicy: 'regular', reminderEnabled: true, reminderOffsetDays: 0,
      reminderTime: '18:00', reminderSound: 'lyre', note: '从阿里斯托芬的那段话读起。带一壶清水和三个杯子。'
    },
    {
      title: '把《会饮》还给塞拉芬', kind: 'other', personId: seraph, calendar: 'solar', recurrence: 'once',
      year: Number(later.slice(0, 4)), month: Number(later.slice(5, 7)), day: Number(later.slice(8, 10)),
      lunarLeap: false, leapPolicy: 'regular', reminderEnabled: false, reminderOffsetDays: 1,
      reminderTime: '09:00', note: '书已读完，想夹一片橄榄叶一起还回去。'
    }
  ];
  for (const occasion of occasions) snapshot = vault.createOccasion(occasion);
  // 与中文示例同理：给已有公历生辰/追念的人物补全月日与时刻，触发自动联动并认领旧的手工纪念。
  // 卡利俄佩没有现成的纪念、吕科斯的旧纪念是「初航」，都保留只记年份。
  snapshot = vault.updatePersonProfile(sophia, { birthMonth: 8, birthDay: 16, birthTime: '08:30' });
  snapshot = vault.updatePersonProfile(nikos, { birthMonth: 10, birthDay: 7, birthTime: '06:15' });
  snapshot = vault.updatePersonProfile(seraph, { deathMonth: 2, deathDay: 12, deathTime: '07:10' });
  snapshot = vault.updatePersonProfile(agathon, { birthMonth: 4, birthDay: 12, birthTime: '08:45' });
  snapshot = vault.updatePersonProfile(hermia, { birthMonth: 11, birthDay: 3 });
  snapshot = vault.updatePersonProfile(theodora, { birthMonth: 7, birthDay: 9, birthTime: '10:10' });

  const todos: TodoInput[] = [
    {
      title: '整理学园晚谈的札记', note: '把关于友爱的对话按问题归类，只留下仍愿意再想一遍的句子。',
      startDate: today, endDate: addDays(today, 2), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    },
    {
      title: '给母亲写一封家书', note: '问她今年的无花果熟了没有，也告诉她我最近在学着怎样把一天过好。',
      startDate: addDays(today, 3), endDate: addDays(today, 3), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0, cared: true, carePersonIds: [sophia]
    },
    {
      title: '把借来的《会饮》还给塞拉芬', note: '扉页上的赠言已经读完许多遍，今天该让它回到主人手边。',
      startDate: addDays(today, -5), endDate: addDays(today, -1), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    },
    {
      title: '与赫米娅去柱廊散步', note: '带上最近在想的那个问题，不必急着得到答案。',
      startDate: addDays(today, 6), endDate: addDays(today, 6), allDay: false, startTime: '17:00', endTime: '19:00',
      reminderEnabled: false, reminderLeadMinutes: 60
    },
    {
      title: '为廊下的灯盏添油', note: '灯芯剪短一些，记得把灯罩擦亮。',
      startDate: addDays(today, -1), endDate: addDays(today, -1), allDay: true, startTime: null, endTime: null,
      reminderEnabled: false, reminderLeadMinutes: 0
    }
  ];
  let completedTitle = '';
  for (const todo of todos) {
    snapshot = vault.createTodo(todo);
    if (todo.title === '为廊下的灯盏添油') completedTitle = todo.title;
  }
  if (completedTitle) {
    const done = snapshot.todos.find((todo) => todo.title === completedTitle);
    if (done) snapshot = vault.toggleTodo(done.id, true);
  }
  const friday = addDays(today, ((4 - weekdayIndex(today) + 7) % 7) || 7);
  const walk = snapshot.todos.find((todo) => todo.title.includes('柱廊散步'));
  if (walk) {
    snapshot = vault.updateTodo(walk.id, {
      title: walk.title, note: walk.note, startDate: friday, endDate: friday, allDay: false, startTime: '17:00',
      endTime: '19:00', reminderEnabled: false, reminderLeadMinutes: 60
    });
  }
  vault.updateCare({ label: '系念', icon: 'lamp' });
  vault.saveDiary({
    date: addDays(today, -1),
    title: '柱廊下的晚风',
    html: '<p>傍晚坐在柱廊下读《会饮》。风从海上来，把书页翻到讲友爱的那一段。抬眼时，朋友们正在不远处说话，忽然觉得所谓好生活，也许就是仍愿意把心放回这样寻常的一刻。</p>'
  });
  vault.setDemoFlag(true);
}
