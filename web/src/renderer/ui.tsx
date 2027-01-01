import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { Bootstrap, ThemeId, VaultSnapshot } from '../shared/types';

export type ToastTone = 'info' | 'success' | 'error';

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface UiApi {
  bootstrap: Bootstrap;
  snapshot: VaultSnapshot;
  today: string;
  busy: boolean;
  commitSnapshot(promise: Promise<VaultSnapshot>, success?: string): Promise<VaultSnapshot | null>;
  refresh(): Promise<void>;
  notify(message: string, tone?: ToastTone): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
}

export const UiContext = createContext<UiApi | null>(null);

export function useUi(): UiApi {
  const value = useContext(UiContext);
  if (!value) throw new Error('界面上下文尚未就绪');
  return value;
}

export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '发生了未知错误');
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim() || '操作没有完成，请再试一次';
}

export function cx(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(' ');
}

const modalStack: symbol[] = [];

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

export interface ModalProps {
  title?: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'detail';
  className?: string;
  /** 没有 UiContext 时（例如欢迎页上的「说明」纸页）显式指定主题。 */
  theme?: ThemeId;
}

export function Modal({ title, eyebrow, onClose, children, footer, size = 'md', className, theme: themeOverride }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const ui = useContext(UiContext);
  const theme = themeOverride ?? ui?.bootstrap.settings.theme ?? 'chinese';
  closeRef.current = onClose;
  const idRef = useRef<symbol | null>(null);
  if (!idRef.current) idRef.current = Symbol('modal');
  const titleId = useId();
  const isTop = () => modalStack[modalStack.length - 1] === idRef.current;

  useEffect(() => {
    const id = idRef.current!;
    modalStack.push(id);
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      if (!isTop()) return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const preferred = dialog.querySelector<HTMLElement>('[data-autofocus]') || dialog.querySelector<HTMLElement>(FOCUSABLE);
      preferred?.focus({ preventScroll: true });
    }, 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => item.offsetParent !== null && item.getAttribute('aria-hidden') !== 'true'
      );
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      const index = modalStack.indexOf(id);
      if (index >= 0) modalStack.splice(index, 1);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className={`modal-backdrop theme-${theme}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && isTop()) closeRef.current();
      }}
    >
      <div
        ref={dialogRef}
        className={cx('modal-panel', `modal-${size}`, className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
      >
        <div className="modal-top">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            {title && (
              <h2 id={titleId} className="modal-title">
                {title}
              </h2>
            )}
          </div>
          <button className="icon-btn modal-close" onClick={() => closeRef.current()} aria-label="关闭" title="关闭">
            <X size={19} strokeWidth={1.7} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Seal({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('seal', className)}>{children}</span>;
}
