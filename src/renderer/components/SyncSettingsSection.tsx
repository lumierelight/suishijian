import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  GitMerge,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload
} from 'lucide-react';
import type { SyncConflictInfo, SyncState } from '../../shared/types';
import { cx, errorMessage, useUi } from '../ui';

const STATUS_LABEL: Record<SyncState['status'], string> = {
  signedOut: '未登录',
  idle: '已登录',
  syncing: '同步中',
  synced: '已同步',
  pending: '待同步',
  offline: '离线',
  conflict: '有冲突副本',
  error: '同步出错'
};

function formatTime(iso: string | null): string {
  if (!iso) return '尚未同步';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function conflictSummary(counts: Record<string, number>): string {
  const parts: string[] = [];
  if (counts.people) parts.push(`${counts.people} 人`);
  if (counts.occasions) parts.push(`${counts.occasions} 条纪念`);
  if (counts.todos) parts.push(`${counts.todos} 条待办`);
  if (counts.diaries) parts.push(`${counts.diaries} 篇日省`);
  if (counts.diaryImages) parts.push(`${counts.diaryImages} 张照片`);
  return parts.length ? parts.join('、') : '空册';
}

export default function SyncSettingsSection() {
  const ui = useUi();
  const [state, setState] = useState<SyncState | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<{ verificationId: string; isExistingUser: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const cooldownTimer = useRef<number | null>(null);

  const apply = useCallback((next: SyncState) => {
    setState(next);
    if (next.email) setEmail((current) => current || next.email || '');
  }, []);

  useEffect(() => {
    let alive = true;
    window.suishi.sync.state().then((next) => { if (alive) apply(next); }).catch(() => undefined);
    const off = window.suishi.sync.onStateChanged((next) => apply(next));
    return () => {
      alive = false;
      off();
      if (cooldownTimer.current) window.clearInterval(cooldownTimer.current);
    };
  }, [apply]);

  const startCooldown = () => {
    setCooldown(60);
    if (cooldownTimer.current) window.clearInterval(cooldownTimer.current);
    cooldownTimer.current = window.setInterval(() => {
      setCooldown((value) => {
        if (value <= 1) {
          if (cooldownTimer.current) window.clearInterval(cooldownTimer.current);
          cooldownTimer.current = null;
          return 0;
        }
        return value - 1;
      });
    }, 1000);
  };

  const sendCode = async () => {
    if (busy) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      ui.notify('请填写正确的邮箱地址', 'error');
      return;
    }
    setBusy('send');
    try {
      const result = await window.suishi.sync.sendOtp(value);
      setChallenge(result);
      setCode('');
      startCooldown();
      ui.notify(result.isExistingUser ? '验证码已发送，请查收邮箱' : '验证码已发送；首次登录会自动注册账号', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    if (busy || !challenge) return;
    setBusy('verify');
    try {
      const next = await window.suishi.sync.verifyOtp({
        email: email.trim(),
        verificationId: challenge.verificationId,
        token: code.trim(),
        isExistingUser: challenge.isExistingUser
      });
      apply(next);
      setChallenge(null);
      setCode('');
      ui.notify('已登录，账号与同步可用', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const bind = async (mode: 'upload' | 'download' | 'merge') => {
    if (busy) return;
    const remoteRevision = state?.remoteRevision ?? 0;
    const ok = await ui.confirm({
      title: mode === 'upload' ? '以本机册页上传' : mode === 'download' ? '以云端册页覆盖本机' : '与云端册页合并',
      body: mode === 'upload'
        ? '将把当前册页整册上传为云端版本，覆盖云端已有内容。之后本机与云端自动同步。'
        : mode === 'download'
          ? `将用云端版本（第 ${remoteRevision} 版）替换本机当前册页的全部内容；本机已有的改动不会自动保留，请谨慎。`
          : '将把云端册页合并进本机（按编号更新、补充缺失条目，不删除本机已有条目），随后把合并结果上传为云端新版本。',
      confirmLabel: mode === 'upload' ? '上传并绑定' : mode === 'download' ? '覆盖本机' : '合并后上传',
      danger: mode === 'upload' || mode === 'download'
    });
    if (!ok) return;
    setBusy(mode);
    try {
      const next = await window.suishi.sync.bind(mode);
      apply(next);
      await ui.refresh();
      ui.notify(mode === 'download' ? '已拉取云端册页并绑定同步' : mode === 'upload' ? '本机册页已上传并绑定同步' : '已合并并上传云端', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const syncNow = async () => {
    if (busy) return;
    setBusy('now');
    try {
      const next = await window.suishi.sync.now();
      apply(next);
      await ui.refresh();
      ui.notify(next.status === 'error' ? next.message : next.status === 'conflict' ? '检测到冲突，已保存本机冲突副本' : next.status === 'offline' ? '当前离线，联网后会自动补传' : '已核对云端', next.status === 'error' || next.status === 'conflict' ? 'error' : 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const restoreConflict = async (conflict: SyncConflictInfo) => {
    if (busy) return;
    const ok = await ui.confirm({
      title: '恢复冲突副本',
      body: `将用这份冲突副本（${formatTime(conflict.createdAt)}，${conflictSummary(conflict.counts)}）替换本机当前册页，并尝试同步回云端。` +
        (state?.remoteExists ? '若云端在本机这期间又有新改动，会再次另存冲突副本，不会静默覆盖。' : ''),
      confirmLabel: '恢复并同步',
      danger: true
    });
    if (!ok) return;
    setBusy(`restore-${conflict.id}`);
    try {
      const next = await window.suishi.sync.restoreConflict(conflict.id);
      apply(next);
      await ui.refresh();
      ui.notify('冲突副本已恢复到本机，正在同步回云端', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const exportConflict = async (conflict: SyncConflictInfo) => {
    if (busy) return;
    setBusy(`export-${conflict.id}`);
    try {
      const result = await window.suishi.sync.exportConflict(conflict.id);
      if (!result.canceled) ui.notify(`冲突副本已导出：${result.fileName ?? '岁时笺-冲突副本.json'}`, 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const removeConflict = async (conflict: SyncConflictInfo) => {
    if (busy) return;
    const ok = await ui.confirm({
      title: '删除冲突副本',
      body: `删除后这份冲突副本（${formatTime(conflict.createdAt)}）将无法再恢复，确定删除吗？`,
      confirmLabel: '删除',
      danger: true
    });
    if (!ok) return;
    setBusy(`remove-${conflict.id}`);
    try {
      const next = await window.suishi.sync.removeConflict(conflict.id);
      apply(next);
      ui.notify('冲突副本已删除', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  const logout = async () => {
    if (busy) return;
    const ok = await ui.confirm({
      title: '退出登录',
      body: '退出后本机册页仍可照常使用，只是不再自动同步；重新登录后恢复绑定。',
      confirmLabel: '退出登录'
    });
    if (!ok) return;
    setBusy('logout');
    try {
      const next = await window.suishi.sync.logout();
      apply(next);
      setChallenge(null);
      ui.notify('已退出登录', 'success');
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (!state) {
    return (
      <section className="settings-section sync-section" data-testid="sync-section">
        <div className="settings-section-head">
          <span className="settings-section-icon"><Cloud size={18} strokeWidth={1.6} /></span>
          <div>
            <h3>账号与同步</h3>
            <p>正在读取账号状态…</p>
          </div>
        </div>
      </section>
    );
  }

  const statusTone = state.status === 'error' || state.status === 'conflict' ? 'warn' : state.status === 'synced' ? 'ok' : 'plain';

  return (
    <section className="settings-section sync-section" data-testid="sync-section">
      <div className="settings-section-head">
        <span className="settings-section-icon">{state.online ? <Cloud size={18} strokeWidth={1.6} /> : <CloudOff size={18} strokeWidth={1.6} />}</span>
        <div>
          <h3>账号与同步</h3>
          <p>同一账号在多台电脑与手机网页之间自动同步同一册岁时笺。离线时照常使用本地册，联网后自动补传；两边同时改动时不会静默覆盖，会在下方留下冲突副本。</p>
        </div>
      </div>

      {!state.signedIn ? (
        <div className="sync-login" data-testid="sync-login">
          <div className="field">
            <label htmlFor="sync-email">邮箱</label>
            <input
              id="sync-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              disabled={busy !== null}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="sync-login-row">
            <button type="button" className="btn btn-primary btn-sm" data-testid="sync-send-otp" disabled={busy !== null || cooldown > 0} onClick={() => void sendCode()}>
              {busy === 'send' ? <LoaderCircle size={14} className="spin" /> : <LogIn size={14} strokeWidth={1.7} />}
              {cooldown > 0 ? `重新发送（${cooldown}）` : challenge ? '重新发送验证码' : '获取邮箱验证码'}
            </button>
            <span className="settings-footnote sync-footnote">首次用某个邮箱登录会自动创建账号；不设密码，每次都用邮箱验证码。</span>
          </div>
          {challenge && (
            <div className="sync-code-row">
              <div className="field">
                <label htmlFor="sync-code">邮箱验证码</label>
                <input
                  id="sync-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  placeholder="6 位数字"
                  value={code}
                  disabled={busy !== null}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  onKeyDown={(event) => { if (event.key === 'Enter') void verify(); }}
                />
              </div>
              <button type="button" className="btn btn-primary btn-sm" data-testid="sync-verify-otp" disabled={busy !== null || code.trim().length < 4} onClick={() => void verify()}>
                {busy === 'verify' ? <LoaderCircle size={14} className="spin" /> : <LogIn size={14} strokeWidth={1.7} />}
                验证并登录
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="sync-account-line">
            <div className="sync-account-copy">
              <span className="field-caption">已登录账号</span>
              <strong data-testid="sync-email-shown">{state.email ?? '（未知邮箱）'}</strong>
              <small>本机：{state.deviceLabel}</small>
            </div>
            <span className={cx('sync-pill', `sync-pill-${statusTone}`)} data-testid="sync-status" data-status={state.status}>
              {state.status === 'syncing' ? <LoaderCircle size={13} className="spin" /> : state.status === 'conflict' || state.status === 'error' ? <ShieldAlert size={13} strokeWidth={1.7} /> : <Cloud size={13} strokeWidth={1.7} />}
              {STATUS_LABEL[state.status]}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" data-testid="sync-logout" disabled={busy !== null} onClick={() => void logout()}>
              {busy === 'logout' ? <LoaderCircle size={14} className="spin" /> : <LogOut size={14} strokeWidth={1.7} />}
              退出登录
            </button>
          </div>
          <p className="settings-footnote sync-status-text" data-testid="sync-message">
            {state.message || STATUS_LABEL[state.status]}
            {' · '}上次同步：{formatTime(state.lastSyncedAt)}
            {state.lastSyncedRevision !== null ? ` · 已同步到第 ${state.lastSyncedRevision} 版` : ''}
            {state.remoteRevision !== null && state.remoteRevision !== state.lastSyncedRevision ? ` · 云端第 ${state.remoteRevision} 版` : ''}
          </p>

          {!state.bound ? (
            <div className="sync-bind" data-testid="sync-bind">
              <p className="sync-bind-hint">
                {state.remoteExists
                  ? '云端已有这个账号的册页。请选择如何把当前册页与它对齐：'
                  : '云端还没有这个账号的册页。可以把当前册页设为云端同步册：'}
                {state.boundVaultPath && state.boundVaultPath !== state.vaultPath ? '（注：另一册本地册页已绑定同步；一个账号同一时间只同步一册。）' : ''}
              </p>
              <div className="sync-bind-actions">
                <button type="button" className="btn btn-primary btn-sm" data-testid="sync-bind-upload" disabled={busy !== null} onClick={() => void bind('upload')}>
                  {busy === 'upload' ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} strokeWidth={1.7} />}
                  {state.remoteExists ? '以本机册页上传（覆盖云端）' : '上传本机册页并绑定'}
                </button>
                {state.remoteExists && (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm" data-testid="sync-bind-download" disabled={busy !== null} onClick={() => void bind('download')}>
                      {busy === 'download' ? <LoaderCircle size={14} className="spin" /> : <Download size={14} strokeWidth={1.7} />}
                      从云端拉取（覆盖本机）
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" data-testid="sync-bind-merge" disabled={busy !== null} onClick={() => void bind('merge')}>
                      {busy === 'merge' ? <LoaderCircle size={14} className="spin" /> : <GitMerge size={14} strokeWidth={1.7} />}
                      与云端合并
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="settings-inline-actions sync-now-row">
              <button type="button" className="btn btn-primary btn-sm" data-testid="sync-now" disabled={busy !== null || !state.online} onClick={() => void syncNow()}>
                {busy === 'now' || state.status === 'syncing' ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} strokeWidth={1.7} />}
                立即同步
              </button>
              <span className="settings-footnote sync-footnote">本地改动约 1 秒后自动上传；切回程序、恢复联网以及每隔几秒（只核对版本号）会自动检查云端。</span>
            </div>
          )}

          {state.conflicts.length > 0 && (
            <div className="sync-conflicts" data-testid="sync-conflicts">
              <div className="sync-conflicts-head">
                <ShieldAlert size={15} strokeWidth={1.7} />
                <strong>冲突副本（{state.conflicts.length}）</strong>
                <span>两台设备同时改了这册时，本机被采纳前的改动会完整保存在这里。</span>
              </div>
              <ul className="sync-conflict-list">
                {state.conflicts.map((conflict) => (
                  <li key={conflict.id} className="sync-conflict-item" data-testid={`sync-conflict-${conflict.id}`}>
                    <div className="sync-conflict-copy">
                      <strong>{formatTime(conflict.createdAt)}</strong>
                      <small>{conflictSummary(conflict.counts)}{conflict.localRevision !== null ? ` · 本机第 ${conflict.localRevision} 版` : ''}{conflict.remoteRevision !== null ? ` · 当时云端第 ${conflict.remoteRevision} 版` : ''}</small>
                    </div>
                    <div className="sync-conflict-actions">
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void restoreConflict(conflict)}>
                        {busy === `restore-${conflict.id}` ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} strokeWidth={1.7} />}
                        恢复
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void exportConflict(conflict)}>
                        {busy === `export-${conflict.id}` ? <LoaderCircle size={13} className="spin" /> : <Download size={13} strokeWidth={1.7} />}
                        导出
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void removeConflict(conflict)}>
                        {busy === `remove-${conflict.id}` ? <LoaderCircle size={13} className="spin" /> : <Trash2 size={13} strokeWidth={1.7} />}
                        删除
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
