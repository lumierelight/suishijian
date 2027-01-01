import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { getPwaState, promptPwaInstall, pwaGuide, subscribePwa, type PwaState } from './pwa';

const DISMISS_KEY = 'suishi:pwa:install-dismissed-until';
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

function readDismissed(): boolean {
  try {
    return Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

/** 页面内「安装到主屏幕」引导：浏览器模式显示；已是独立窗口、弹窗打开时或用户暂不安装后隐藏。 */
export default function PwaInstall() {
  const [pwa, setPwa] = useState<PwaState>(() => getPwaState());
  const [dismissed, setDismissed] = useState(readDismissed);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState(false);
  const [trying, setTrying] = useState(false);

  useEffect(() => subscribePwa(setPwa), []);

  useEffect(() => {
    const check = () => {
      setOverlayOpen(
        Boolean(
          document.querySelector(
            '.overlay-root .modal-backdrop, .overlay-root [role="dialog"], .overlay-root .diary-board, .overlay-root .month-picker'
          )
        )
      );
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const visible = !pwa.installed && !overlayOpen;
  useEffect(() => {
    document.documentElement.classList.toggle('pwa-install-visible', visible && !dismissed);
  }, [visible, dismissed]);

  if (!visible) return null;

  const guide = pwaGuide(pwa.platform);
  const inAppBrowser = pwa.platform === 'wechat' || pwa.platform === 'qq';
  const canNativePrompt = pwa.canPrompt && !inAppBrowser && pwa.platform !== 'ios';

  const install = async () => {
    if (trying) return;
    if (canNativePrompt) {
      setTrying(true);
      let result: 'accepted' | 'dismissed' | 'unavailable' | 'timeout' = 'unavailable';
      try {
        // 系统安装提示被取消、没出现或一直不返回（某些浏览器）时，不能静默结束：最长等 1.8 秒后一律打开步骤指引。
        result = await Promise.race([
          promptPwaInstall(),
          new Promise<'timeout'>((resolve) => {
            window.setTimeout(() => resolve('timeout'), 1800);
          }),
        ]);
      } finally {
        setTrying(false);
      }
      if (result === 'accepted') return;
      setFallbackNotice(true);
    } else {
      setFallbackNotice(false);
    }
    setGuideOpen(true);
  };

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS));
    } catch {
      /* 忽略 */
    }
    setDismissed(true);
    setGuideOpen(false);
    setFallbackNotice(false);
  };

  return (
    <>
      {!dismissed && (
        <div className="pwa-install" data-testid="pwa-install-prompt" role="region" aria-label="安装到主屏幕">
          <button type="button" className="pwa-install-main" data-testid="pwa-install-action" onClick={() => void install()}>
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>{trying ? '正在唤起系统安装…' : '安装到主屏幕，全屏使用'}</span>
          </button>
          <button type="button" className="pwa-install-dismiss" data-testid="pwa-install-dismiss" aria-label="暂不安装" title="暂不安装" onClick={dismiss}>
            <X size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      )}
      {guideOpen && (
        <div
          className="pwa-install-guide"
          role="dialog"
          aria-modal="true"
          aria-label="安装到主屏幕的方法"
          data-testid="pwa-install-guide"
          onClick={(event) => {
            if (event.target === event.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="pwa-install-card">
            <button type="button" className="pwa-install-close" aria-label="关闭" onClick={() => setGuideOpen(false)}>
              <X size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <div className="pwa-install-mark" aria-hidden="true">岁</div>
            <h2 className="pwa-install-title">{guide.title}</h2>
            <p className="pwa-install-lead">{guide.lead}</p>
            {fallbackNotice && (
              <p className="pwa-install-fallback" data-testid="pwa-install-fallback">
                刚才的系统安装提示没有完成。别担心——按下面几步同样可以把它装到主屏幕。
              </p>
            )}
            <ol className="pwa-install-steps">
              {guide.steps.map((step, index) => (
                <li key={index}>
                  <span>{index + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
            {guide.note && <p className="pwa-install-note">{guide.note}</p>}
            <div className="pwa-install-actions">
              <button type="button" className="btn btn-primary" data-testid="pwa-install-close" onClick={() => setGuideOpen(false)}>
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
