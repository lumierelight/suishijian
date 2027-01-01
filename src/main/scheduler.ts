import { computeDueReminderCandidates, type ReminderCandidate } from '../shared/reminders';
import type { ReminderSoundChoice, ThemeId } from '../shared/types';
import type { Vault } from './data/vault';

export interface SchedulerOptions {
  vault: Vault;
  notify: (candidate: ReminderCandidate) => boolean;
  onMissedChanged: () => void;
  playSound?: (sound: ReminderSoundChoice | null) => void;
  resolveSound?: (candidate: ReminderCandidate) => ReminderSoundChoice | null;
  getAllDayTime?: () => string;
  getTheme?: () => ThemeId;
  now?: () => Date;
  intervalMs?: number;
  startupGraceMs?: number;
}

/**
 * 每十五秒核对一次“到这个时刻该提醒什么”。
 * 到点的交桌面通知；启动前错过的记为 missed，由应用内“未读提醒”补看。
 */
export class ReminderScheduler {
  private readonly vault: Vault;
  private readonly notify: (candidate: ReminderCandidate) => boolean;
  private readonly onMissedChanged: () => void;
  private readonly now: () => Date;
  private readonly intervalMs: number;
  private readonly startupGraceMs: number;
  private readonly playSound: (sound: ReminderSoundChoice | null) => void;
  private readonly resolveSound: (candidate: ReminderCandidate) => ReminderSoundChoice | null;
  private readonly getAllDayTime: () => string;
  private readonly getTheme: () => ThemeId;
  private timer: NodeJS.Timeout | null = null;
  private startedAt = 0;
  private checking = false;

  constructor(options: SchedulerOptions) {
    this.vault = options.vault;
    this.notify = options.notify;
    this.onMissedChanged = options.onMissedChanged;
    this.now = options.now ?? (() => new Date());
    this.intervalMs = options.intervalMs ?? 15_000;
    this.startupGraceMs = options.startupGraceMs ?? 30_000;
    this.playSound = options.playSound ?? (() => {});
    this.resolveSound = options.resolveSound ?? ((candidate) => candidate.sound === 'default' ? null : candidate.sound);
    this.getAllDayTime = options.getAllDayTime ?? (() => '09:00');
    this.getTheme = options.getTheme ?? (() => 'chinese');
  }

  start(): void {
    this.startedAt = this.now().getTime();
    this.check();
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.check(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 测试时可直接传入一个“当前时刻”。返回本次新记下的提醒数量。 */
  check(at: Date = this.now()): number {
    if (this.checking) return 0;
    this.checking = true;
    try {
      const snapshot = this.vault.snapshot();
      const candidates = computeDueReminderCandidates(snapshot.occasions, snapshot.todos, at, undefined, this.getAllDayTime(), this.getTheme());
      let fresh = 0;
      let missedAdded = false;
      const ringable: ReminderCandidate[] = [];
      for (const candidate of candidates) {
        if (this.vault.hasReminderDelivery(candidate.key)) continue;
        const justStarted = this.startedAt > 0 && candidate.scheduledMs >= this.startedAt - this.startupGraceMs;
        let delivered = false;
        if (justStarted) {
          if (this.resolveSound(candidate)) ringable.push(candidate);
          try {
            delivered = this.notify(candidate);
          } catch {
            delivered = false;
          }
        }
        const status = delivered ? 'delivered' : 'missed';
        if (this.vault.recordReminderDelivery(candidate, status, at)) {
          fresh++;
          if (status === 'missed') missedAdded = true;
        }
      }
      if (ringable.length) {
        const chosen = ringable.map((item) => this.resolveSound(item)).find((sound) => sound === 'default' || Boolean(sound));
        try {
          this.playSound(chosen === 'default' ? null : chosen ?? null);
        } catch {
          // 铃声失败不影响已经落下的通知与信箱记录。
        }
      }
      if (missedAdded) this.onMissedChanged();
      return fresh;
    } finally {
      this.checking = false;
    }
  }
}
