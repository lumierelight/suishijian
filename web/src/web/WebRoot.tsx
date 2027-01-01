import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, LoaderCircle, LogIn, Mail } from 'lucide-react';
import App from '../renderer/App';
import { cloud } from './cloud';
import { webApp } from './webApp';
import { currentSession, sendOtp, verifyOtp } from './webSync';

type Phase = 'checking' | 'login' | 'preparing' | 'ready' | 'error';
type Session = { userId: string; email: string };

const OAUTH_PROVIDER_KEY = 'suishi:oauth:provider';

function describe(error: unknown): string {
  if (error instanceof Error && error.message) return error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '').trim();
  return String(error ?? '发生了未知错误');
}

/** OAuth 回调（仅已发布 HTTPS 域名可用）：把 code/state 交回 SDK 换取会话。 */
async function consumeOAuthCallback(): Promise<{ session: Session | null; error: string | null }> {
  const search = window.location.search;
  const params = new URLSearchParams(search);
  if (!params.has('code') && !params.has('error')) return { session: null, error: null };
  let provider = params.get('provider') || '';
  try {
    provider = provider || localStorage.getItem(OAUTH_PROVIDER_KEY) || '';
  } catch {
    // 忽略
  }
  const cleanUrl = () => {
    try {
      localStorage.removeItem(OAUTH_PROVIDER_KEY);
      window.history.replaceState(null, '', window.location.pathname + (params.get('sharecode') ? `?sharecode=${params.get('sharecode')}` : '') + window.location.hash);
    } catch {
      // 忽略
    }
  };
  try {
    const result = provider === 'wechat'
      ? await (cloud.auth as unknown as { handleWechatWebCallback(search?: string): Promise<{ data?: { user?: { id?: string; email?: string } } | null; error?: unknown }> }).handleWechatWebCallback(search)
      : await (cloud.auth as unknown as { handleWorkBuddyCallback(search?: string): Promise<{ data?: { user?: { id?: string; email?: string } } | null; error?: unknown }> }).handleWorkBuddyCallback(search);
    cleanUrl();
    if (result.error) return { session: null, error: describe(result.error) };
    const user = result.data?.user;
    if (!user?.id) return { session: null, error: '第三方登录没有返回账号信息，请改用邮箱验证码登录' };
    return { session: { userId: String(user.id), email: String(user.email || '') }, error: null };
  } catch (error) {
    cleanUrl();
    return { session: null, error: describe(error) };
  }
}

function GateShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="web-gate theme-chinese">
      <div className="web-gate-backdrop" aria-hidden="true" />
      {children}
    </div>
  );
}

function LoginPanel({ notice, onLoggedIn }: { notice?: string | null; onLoggedIn: (session: Session) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<{ verificationId: string; isExistingUser: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const requestCode = async () => {
    if (busy) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError('请填写正确的邮箱地址');
      return;
    }
    setBusy('send');
    setError('');
    try {
      const next = await sendOtp(value);
      setChallenge(next);
      setCooldown(60);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    if (!challenge) {
      await requestCode();
      return;
    }
    if (!/^\d{4,8}$/.test(code.trim())) {
      setError('请填写邮件里的数字验证码');
      return;
    }
    setBusy('verify');
    setError('');
    try {
      const session = await verifyOtp({ email: email.trim(), verificationId: challenge.verificationId, token: code.trim(), isExistingUser: challenge.isExistingUser });
      onLoggedIn(session);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const startOAuth = async (provider: 'workbuddy' | 'wechat') => {
    if (busy) return;
    setBusy(provider);
    setError('');
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}`;
      const result = await cloud.auth.signInWithOAuth({ provider, redirectTo });
      if (result.error) throw new Error(describe(result.error));
      const url = (result.data as { url?: string } | undefined)?.url;
      if (!url) throw new Error('未能获取第三方登录地址');
      try {
        localStorage.setItem(OAUTH_PROVIDER_KEY, provider);
      } catch {
        // 忽略
      }
      window.location.href = url;
    } catch (err) {
      setBusy(null);
      setError(`${provider === 'wechat' ? '微信' : 'WorkBuddy'} 登录在当前地址不可用（需在已发布的 HTTPS 域名下使用），请改用邮箱验证码。`);
      console.warn('[web] OAuth 启动失败：', describe(err));
    }
  };

  return (
    <main className="web-login-card" data-testid="web-login">
      <header className="web-login-head">
        <div className="web-login-seal" aria-hidden="true">岁</div>
        <p className="web-login-kicker">岁时有序 · 念念不忘</p>
        <h1 className="web-login-title">岁时笺</h1>
        <p className="web-login-sub">一册温润的纸上光阴 · 账号登录后，电脑与手机看到的是同一册</p>
      </header>

      {notice && <div className="notice notice-paper web-login-notice"><Mail size={15} strokeWidth={1.6} /><p>{notice}</p></div>}
      {!challenge ? (
        <form className="web-login-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="web-login-email">邮箱</label>
            <input
              id="web-login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              disabled={busy !== null}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary web-login-submit" data-testid="web-login-send" disabled={busy !== null}>
            {busy === 'send' ? <LoaderCircle size={15} className="spin" /> : <Mail size={15} strokeWidth={1.7} />}
            获取邮箱验证码
          </button>
          <p className="web-login-hint">首次用某个邮箱登录会自动注册账号；不设密码，每次都用邮件验证码。</p>
        </form>
      ) : (
        <form className="web-login-form" onSubmit={submit}>
          <div className="web-login-sent">
            <Mail size={15} strokeWidth={1.6} />
            <span>验证码已发到 <strong>{email.trim()}</strong>，有效期 5 分钟。</span>
          </div>
          <div className="field">
            <label htmlFor="web-login-code">邮箱验证码</label>
            <input
              id="web-login-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              placeholder="6 位数字"
              value={code}
              autoFocus
              disabled={busy !== null}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            />
          </div>
          <button type="submit" className="btn btn-primary web-login-submit" data-testid="web-login-verify" disabled={busy !== null}>
            {busy === 'verify' ? <LoaderCircle size={15} className="spin" /> : <LogIn size={15} strokeWidth={1.7} />}
            验证并翻开册页
          </button>
          <div className="web-login-secondary">
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null || cooldown > 0} onClick={() => void requestCode()}>
              {cooldown > 0 ? `重新发送（${cooldown}）` : '重新发送验证码'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => { setChallenge(null); setCode(''); setError(''); }}>
              <ArrowLeft size={13} strokeWidth={1.7} /> 换一个邮箱
            </button>
          </div>
        </form>
      )}

      {error && <div className="notice notice-warn web-login-notice" role="alert"><p data-testid="web-login-error">{error}</p></div>}

      <div className="web-login-divider"><span>或</span></div>
      <div className="web-login-oauth">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void startOAuth('workbuddy')}>
          {busy === 'workbuddy' ? <LoaderCircle size={14} className="spin" /> : null}WorkBuddy 账号登录
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void startOAuth('wechat')}>
          {busy === 'wechat' ? <LoaderCircle size={14} className="spin" /> : null}微信登录
        </button>
      </div>
      <footer className="web-login-foot">
        <span>岁时笺 · 云同步网页版</span>
        <i />
        <span>数据只存在你的账号下</span>
      </footer>
    </main>
  );
}

export default function WebRoot() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [notice, setNotice] = useState<string | null>(null);
  const [fatal, setFatal] = useState('');

  const attach = useCallback(async (session: Session) => {
    setPhase('preparing');
    try {
      await webApp.attachSession(session);
      setPhase('ready');
    } catch (error) {
      console.warn('[web] 加载册页失败：', describe(error));
      setFatal(describe(error));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const onLogout = () => {
      if (!alive) return;
      setNotice('已退出登录。本机册页缓存已清除，重新登录即可继续使用同一册。');
      setPhase('login');
    };
    window.addEventListener('suishi:web:logout', onLogout);
    void (async () => {
      try {
        const oauth = await consumeOAuthCallback();
        if (!alive) return;
        if (oauth.error) setNotice(oauth.error);
        const session = oauth.session ?? (await currentSession());
        if (!alive) return;
        if (session) await attach(session);
        else setPhase('login');
      } catch (error) {
        if (!alive) return;
        setFatal(describe(error));
        setPhase('error');
      }
    })();
    return () => {
      alive = false;
      window.removeEventListener('suishi:web:logout', onLogout);
    };
  }, [attach]);

  if (phase === 'ready') return <App />;

  return (
    <GateShell>
      {phase === 'checking' && (
        <main className="web-gate-loading" data-testid="web-gate-loading">
          <div className="web-login-seal" aria-hidden="true">岁</div>
          <p>正在翻开册页…</p>
          <span className="loading-line" />
        </main>
      )}
      {phase === 'preparing' && (
        <main className="web-gate-loading" data-testid="web-gate-preparing">
          <div className="web-login-seal" aria-hidden="true">岁</div>
          <p>正在与云端核对册页…</p>
          <span className="loading-line" />
        </main>
      )}
      {phase === 'login' && <LoginPanel notice={notice} onLoggedIn={(session) => { setNotice(null); void attach(session); }} />}
      {phase === 'error' && (
        <main className="web-login-card" data-testid="web-gate-error">
          <header className="web-login-head">
            <div className="web-login-seal" aria-hidden="true">岁</div>
            <h1 className="web-login-title">册页没有顺利翻开</h1>
            <p className="web-login-sub">{fatal || '请检查网络后重试'}</p>
          </header>
          <button type="button" className="btn btn-primary web-login-submit" onClick={() => window.location.reload()}>
            再试一次
          </button>
        </main>
      )}
    </GateShell>
  );
}
