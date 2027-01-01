import { useId } from 'react';
import { CARE_ICON_IDS, type CareIconId } from '../../shared/types';
import { cx } from '../ui';
import { CareGlyph } from './CareGlyph';

export interface CareStyleValue {
  label: string;
  icon: CareIconId | '';
}

export interface CareStylePatch {
  careLabel: string | null;
  careIcon: CareIconId | null;
}

export function initialCareStyle(style: { careLabel?: string | null; careIcon?: CareIconId | null } | null | undefined): CareStyleValue {
  return { label: style?.careLabel ?? '', icon: style?.careIcon ?? '' };
}

export function careStylePatch(value: CareStyleValue): CareStylePatch {
  return { careLabel: value.label.trim() || null, careIcon: value.icon || null };
}

/** 单项的特别关心名称/图标覆盖；留空即沿用册页默认。 */
export function CareStyleFields({
  value,
  onChange,
  defaultLabel,
  defaultIcon,
  hint
}: {
  value: CareStyleValue;
  onChange(next: CareStyleValue): void;
  defaultLabel: string;
  defaultIcon: CareIconId;
  hint?: string;
}) {
  const fieldId = useId();
  const previewIcon = value.icon || defaultIcon;
  const previewLabel = value.label.trim() || defaultLabel;
  return (
    <div className="care-style-fields">
      <div className="care-style-heading">
        <strong>本项特别关心的名称与图标</strong>
        <span className="optional">仅此一项，可留空沿用默认</span>
      </div>
      <div className="care-style-default" aria-live="polite">
        <span>显示为：</span>
        <CareGlyph icon={previewIcon} size={12} />
        <span>{previewLabel}</span>
      </div>
      <div className="care-name-line">
        <label className="sr-only" htmlFor={`${fieldId}-care-label`}>本项特别关心的名称</label>
        <input
          id={`${fieldId}-care-label`}
          type="text"
          maxLength={12}
          placeholder={`默认：${defaultLabel}`}
          value={value.label}
          onChange={(event) => onChange({ ...value, label: event.target.value })}
        />
        <button
          type="button"
          className="text-btn"
          disabled={!value.label.trim() && !value.icon}
          onClick={() => onChange({ label: '', icon: '' })}
        >
          沿用默认
        </button>
      </div>
      <div className="care-icon-grid" role="group" aria-label="本项特别关心的图标">
        {CARE_ICON_IDS.map((icon) => (
          <button
            key={icon}
            type="button"
            className={cx('care-icon-choice', value.icon === icon && 'active')}
            aria-label={`使用图标：${icon}`}
            aria-pressed={value.icon === icon}
            onClick={() => onChange({ ...value, icon: value.icon === icon ? '' : icon })}
          >
            <CareGlyph icon={icon} size={15} />
          </button>
        ))}
      </div>
      <p className="field-hint">{hint ?? '未填写名称或未选择图标时，沿用册页默认的名称与图标。'}</p>
    </div>
  );
}

