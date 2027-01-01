import { useId, useState } from 'react';
import type { ThemeId, VirtueElement, VirtuePath } from '../../shared/types';
import { VIRTUE_PATHS } from '../../shared/types';
import type { VirtueDomain, VirtueValue } from '../../shared/virtue';
import {
  defaultVirtue,
  defaultVirtueScene,
  emptyVirtue,
  resolveVirtueLeaf,
  resolveVirtueValueForTheme,
  virtueCounterpart,
  virtueElementCaption,
  virtueElementMark,
  virtueElementOriginal,
  virtuePathLabel,
  virtueScenesForDomain,
  virtueThemeElements,
  virtueWords
} from '../../shared/virtue';
import { cx, Modal } from '../ui';
import { VirtueTagChip } from './VirtueTagChip';

function conceptLine(theme: ThemeId): string {
  const words = virtueWords(theme);
  return words.conceptOriginal ? `${words.concept} · ${words.conceptOriginal}` : words.concept;
}

export function VirtueTagPicker({
  theme,
  domain,
  initial,
  title,
  confirmLabel,
  onConfirm,
  onCancel
}: {
  theme: ThemeId;
  domain: VirtueDomain;
  initial?: VirtueValue | null;
  title?: string;
  confirmLabel?: string;
  onConfirm(value: { path: VirtuePath; element: VirtueElement; scene: string }): void;
  onCancel(): void;
}) {
  const uid = useId();
  const words = virtueWords(theme);
  const ring = virtueThemeElements(theme);
  const fallback = defaultVirtue(theme, domain);
  // 已有的小印按当前主题整枚对位后再作为初始值：看到什么就是什么。
  const shown = initial ? resolveVirtueValueForTheme(theme, initial) : null;
  const hasInitial = Boolean(shown?.path || shown?.element);
  const startPath: VirtuePath = shown?.path ?? fallback.path ?? 'deed';
  const startElement: VirtueElement | null = shown?.element
    ? (ring.includes(shown.element) ? shown.element : null)
    : hasInitial ? null : fallback.element;
  const startScene = shown?.scene ?? (startElement ? defaultVirtueScene(theme, domain, startPath, startElement) : '');
  const [path, setPath] = useState<VirtuePath>(startPath);
  const [element, setElement] = useState<VirtueElement | null>(startElement);
  const [scene, setScene] = useState(startScene);
  const sceneOptions = element ? virtueScenesForDomain(theme, domain, path, element) : [];
  const effectiveScene = scene.trim() || (element ? defaultVirtueScene(theme, domain, path, element) : '');
  const typed = scene.trim();
  const typedResolved = element && typed ? resolveVirtueLeaf(theme, path, element, typed) : null;
  // 自写词恰好等于另一主题内置词（且元组不同）时会对位成别的词；不让它作为自写词保存，保证自写词原样保留。
  const ambiguous = Boolean(typedResolved && (typedResolved.element !== element || typedResolved.scene !== typed));
  const counterpart = !ambiguous && element && effectiveScene ? virtueCounterpart(theme, path, element, effectiveScene) : null;
  const other: ThemeId = theme === 'chinese' ? 'greek' : 'chinese';
  const themeName = theme === 'chinese' ? '听竹' : '爱琴海';
  const otherName = other === 'chinese' ? '听竹' : '爱琴海';
  const choosePath = (next: VirtuePath) => {
    setPath(next);
    if (element) setScene(defaultVirtueScene(theme, domain, next, element));
  };
  const chooseElement = (next: VirtueElement) => {
    setElement(next);
    setScene(defaultVirtueScene(theme, domain, path, next));
  };
  const concept = conceptLine(theme);
  return (
    <Modal
      title={title ?? '德性标签'}
      eyebrow={concept}
      onClose={onCancel}
      size="sm"
      footer={(
        <div className="virtue-picker-footer">
          <span className="footer-note">{!element ? '请先选择一个元素。' : ambiguous ? '这个自写词与另一主题的内置词同名；请选内置对位词或换一个词。' : '标签随册页保存；内置情境词整枚随主题对位，自写的词原样保留。'}</span>
          <div className="footer-actions">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>取消</button>
            <button type="button" className="btn btn-primary virtue-picker-confirm" disabled={!element || ambiguous} onClick={() => { if (element && !ambiguous) onConfirm({ path, element, scene: effectiveScene }); }}>{confirmLabel ?? '记下这个标签'}</button>
          </div>
        </div>
      )}
    >
      <div className="virtue-picker" data-virtue-picker>
        <p className="virtue-picker-note">先选两类之一，再选本主题的元素；元素后面接一个此情境里的词。两级名随主题显示；内置情境词在两套世界观间一一对位（如 金 · 当行 ↔ 火 · 力行），自己写的词原样保留。</p>
        <div className="virtue-picker-section">
          <span className="virtue-picker-label">第一级 · 两类德性</span>
          <div className="virtue-picker-paths" role="group" aria-label="德性类别">
            {VIRTUE_PATHS.map((item) => (
              <button
                key={item}
                type="button"
                className={cx('virtue-path-option', path === item && 'is-active')}
                aria-pressed={path === item}
                data-virtue-path-option={item}
                onClick={() => choosePath(item)}
              >
                <strong>{words.paths[item].label}</strong>
                <small>{words.paths[item].meaning}{words.paths[item].original ? ` · ${words.paths[item].original}` : ''}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="virtue-picker-section">
          <span className="virtue-picker-label">第二级 · 元素</span>
          <div className="virtue-picker-elements" role="group" aria-label="元素">
            {ring.map((item) => (
              <button
                key={item}
                type="button"
                className={cx('virtue-element-option', element === item && 'is-active')}
                aria-pressed={element === item}
                data-virtue-element-option={item}
                aria-label={`元素：${virtueElementCaption(item, theme)}`}
                onClick={() => chooseElement(item)}
              >
                <b>{virtueElementMark(item)}</b>
                {theme === 'greek' && <small>{virtueElementOriginal(item)}</small>}
              </button>
            ))}
          </div>
        </div>
        {element && (
          <div className="virtue-picker-section">
            <span className="virtue-picker-label">情境词（{virtueElementMark(element)} 在此刻）</span>
            <div className="virtue-picker-scenes" role="group" aria-label="情境词">
              {sceneOptions.map((word) => (
                <button
                  key={word}
                  type="button"
                  className={cx('virtue-scene-option', effectiveScene === word && 'is-active')}
                  aria-pressed={effectiveScene === word}
                  onClick={() => setScene(word)}
                >
                  {word}
                </button>
              ))}
            </div>
            <div className="virtue-picker-custom">
              <label className="sr-only" htmlFor={`${uid}-scene`}>自定义情境词</label>
              <input
                id={`${uid}-scene`}
                type="text"
                maxLength={12}
                value={scene}
                placeholder="也可自己写一个短词（最多 12 字）"
                onChange={(event) => setScene(event.target.value.replace(/[<>\"'&]/g, ''))}
              />
            </div>
          </div>
        )}
        <div className="virtue-picker-preview" aria-live="polite">
          <span>预览：</span>
          <strong>{concept} › {words.paths[path].label} › {element ? virtueElementCaption(element, theme) : '未选元素'}{effectiveScene ? ` · ${effectiveScene}` : ''}</strong>
        </div>
        {counterpart && (
          <p className="virtue-picker-counterpart">换到{otherName}：{virtuePathLabel(other, path)} › {virtueElementMark(counterpart.element)} · {counterpart.scene}</p>
        )}
        {ambiguous && typedResolved && (
          <p className="virtue-picker-warn">「{typed}」是{otherName}的内置情境词，按对位在{themeName}显示为「{virtueElementMark(typedResolved.element)} · {typedResolved.scene}」；请直接选内置词「{typedResolved.scene}」，或换一个自写词。</p>
        )}
      </div>
    </Modal>
  );
}

export function VirtueTagField({
  theme,
  domain,
  value,
  onChange,
  disabled
}: {
  theme: ThemeId;
  domain: VirtueDomain;
  value: VirtueValue;
  onChange(next: VirtueValue): void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const suggestion = defaultVirtue(theme, domain);
  const has = Boolean(value.path && value.element);
  return (
    <div className="virtue-field" data-virtue-field>
      {has ? (
        <div className="virtue-field-set">
          <VirtueTagChip theme={theme} domain={domain} path={value.path!} element={value.element!} scene={value.scene} />
          <button type="button" className="text-btn virtue-field-open" disabled={disabled} onClick={() => setOpen(true)}>修改</button>
          <button type="button" className="text-btn virtue-field-clear" disabled={disabled} onClick={() => onChange(emptyVirtue())}>清除</button>
        </div>
      ) : (
        <div className="virtue-field-empty">
          <span className="virtue-field-suggestion-label">建议</span>
          <VirtueTagChip theme={theme} domain={domain} path={suggestion.path} element={suggestion.element} scene={suggestion.scene} />
          <button type="button" className="btn btn-ghost btn-sm virtue-field-open" disabled={disabled} onClick={() => setOpen(true)}>选择德性标签</button>
        </div>
      )}
      {open && (
        <VirtueTagPicker
          theme={theme}
          domain={domain}
          initial={value}
          title={has ? '修改德性标签' : '选择德性标签'}
          confirmLabel={has ? '保存标签' : '设为此标签'}
          onCancel={() => setOpen(false)}
          onConfirm={(next) => { onChange({ ...next }); setOpen(false); }}
        />
      )}
    </div>
  );
}

export default VirtueTagPicker;
