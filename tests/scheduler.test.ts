import test from 'node:test';
import assert from 'node:assert/strict';
import { Vault } from '../src/main/data/vault';
import { ReminderScheduler } from '../src/main/scheduler';
import { computeDueReminderCandidates, localTime } from '../src/shared/reminders';

function birthdayVault(): Vault {
  const vault = new Vault(':memory:');
  vault.createOccasion({
    title: '小满的生日',
    kind: 'birthday',
    personId: null,
    calendar: 'solar',
    recurrence: 'yearly',
    year: 1996,
    month: 4,
    day: 12,
    lunarLeap: false,
    leapPolicy: 'regular',
    reminderEnabled: true,
    reminderOffsetDays: 1,
    reminderTime: '09:00',
    note: ''
  });
  return vault;
}

test('调度器：刚到点会交桌面通知，之后不重复广播', () => {
  const vault = birthdayVault();
  try {
    const at = localTime('2026-04-11', '09:00');
    const notified: string[] = [];
    let missedEvents = 0;
    const scheduler = new ReminderScheduler({
      vault,
      notify: (candidate) => {
        notified.push(candidate.key);
        return true;
      },
      onMissedChanged: () => { missedEvents += 1; },
      now: () => at,
      intervalMs: 60_000,
      startupGraceMs: 30_000
    });
    try {
      scheduler.start();
      assert.equal(notified.length, 1);
      assert.equal(vault.reminderDeliveries().length, 1);
      assert.equal(vault.reminderDeliveries()[0].status, 'delivered');
      assert.equal(missedEvents, 0);
      // Next tick (and later checks) must not send the same reminder again.
      scheduler.check(new Date(at.getTime() + 15_000));
      scheduler.check(new Date(at.getTime() + 60_000));
      assert.equal(notified.length, 1);
      assert.equal(vault.reminderDeliveries().length, 1);
    } finally {
      scheduler.stop();
    }
  } finally {
    vault.close();
  }
});

test('调度器：启动前错过的提醒只补入信箱并通知界面刷新', () => {
  const vault = birthdayVault();
  try {
    const at = localTime('2026-04-11', '12:00');
    let missedEvents = 0;
    let notified = 0;
    const scheduler = new ReminderScheduler({
      vault,
      notify: () => { notified += 1; return true; },
      onMissedChanged: () => { missedEvents += 1; },
      now: () => at,
      intervalMs: 60_000
    });
    try {
      scheduler.start();
      assert.equal(notified, 0);
      assert.equal(missedEvents, 1);
      const missed = vault.snapshot().missedReminders;
      assert.equal(missed.length, 1);
      assert.equal(missed[0].title, '小满的生日');
      assert.equal(missed[0].status, 'missed');
      // The inbox refresh signal is only sent for newly-added missed items.
      scheduler.check(new Date(at.getTime() + 15_000));
      assert.equal(missedEvents, 1);
      assert.equal(vault.reminderDeliveries().length, 1);
    } finally {
      scheduler.stop();
    }
  } finally {
    vault.close();
  }
});

test('调度器：通知通道失败时降级为信箱提醒，不丢事件', () => {
  const vault = birthdayVault();
  try {
    const at = localTime('2026-04-11', '09:00');
    let missedEvents = 0;
    const scheduler = new ReminderScheduler({
      vault,
      notify: () => { throw new Error('系统通知不可用'); },
      onMissedChanged: () => { missedEvents += 1; },
      now: () => at
    });
    try {
      scheduler.start();
      assert.equal(missedEvents, 1);
      const snapshot = vault.snapshot();
      assert.equal(snapshot.missedReminders.length, 1);
      assert.equal(snapshot.missedReminders[0].status, 'missed');
    } finally {
      scheduler.stop();
    }
  } finally {
    vault.close();
  }
});

test('调度器与候选计算一致：三十秒启动宽限内仍可正常通知', () => {
  const vault = birthdayVault();
  try {
    const at = localTime('2026-04-11', '09:00') ;
    const lateByTwentySeconds = new Date(at.getTime() + 20_000);
    const candidates = computeDueReminderCandidates(vault.snapshot().occasions, [], lateByTwentySeconds);
    assert.equal(candidates.length, 1);
    let notified = 0;
    const scheduler = new ReminderScheduler({
      vault,
      notify: () => { notified += 1; return true; },
      onMissedChanged: () => {},
      now: () => lateByTwentySeconds
    });
    try {
      scheduler.start();
      assert.equal(notified, 1);
      assert.equal(vault.snapshot().missedReminders.length, 0);
    } finally {
      scheduler.stop();
    }
  } finally {
    vault.close();
  }
});
