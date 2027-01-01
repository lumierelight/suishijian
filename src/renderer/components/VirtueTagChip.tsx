import type { ThemeId, VirtueElement, VirtuePath } from '../../shared/types';
import type { VirtueDomain } from '../../shared/virtue';
import { resolveVirtueLeaf, virtueElementMark, virtuePathLabel, virtueSceneOf, virtueTitle } from '../../shared/virtue';

export interface VirtueTagChipProps {
  theme: ThemeId;
  domain: VirtueDomain;
  path: VirtuePath;
  element: VirtueElement;
  scene?: string | null;
}

/** 卡片上的紧凑德性小印；完整层级放在 title / aria-label 里。内置情境词随主题整枚对位。 */
export function VirtueTagChip({ theme, domain, path, element, scene }: VirtueTagChipProps) {
  const leaf = resolveVirtueLeaf(theme, path, element, scene);
  const sceneText = virtueSceneOf(theme, domain, path, leaf.element, leaf.scene);
  const title = virtueTitle(theme, domain, path, leaf.element, leaf.scene);
  return (
    <span className={`virtue-chip virtue-chip-${theme} virtue-path-${path}`} title={title} aria-label={title} data-virtue-chip={path}>
      <span className="virtue-chip-path">{virtuePathLabel(theme, path)}</span>
      <span className="virtue-chip-dot" aria-hidden="true">·</span>
      <span className="virtue-chip-element">{virtueElementMark(leaf.element)}</span>
      {sceneText && (
        <><span className="virtue-chip-dot" aria-hidden="true">·</span><span className="virtue-chip-scene">{sceneText}</span></>
      )}
    </span>
  );
}

export default VirtueTagChip;
