import { Node, mergeAttributes } from '@tiptap/core';
import type { ThemeId, VirtueElement, VirtuePath } from '../../shared/types';
import { VIRTUE_ELEMENTS } from '../../shared/types';
import { defaultVirtueScene, resolveVirtueLeaf, virtueElementMark, virtuePathLabel, virtueTitle } from '../../shared/virtue';

function readPath(value: unknown): VirtuePath {
  return value === 'thought' ? 'thought' : 'deed';
}

function readElement(value: unknown): VirtueElement {
  return typeof value === 'string' && (VIRTUE_ELEMENTS as string[]).includes(value) ? value as VirtueElement : 'fire';
}

/** 日记正文里的不可编辑「德性小印」节点；显示词随当前主题重新计算。 */
export function createVirtueTagNode(theme: ThemeId) {
  return Node.create({
    name: 'virtueTag',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    draggable: false,
    addAttributes() {
      return {
        path: {
          default: 'deed',
          parseHTML: (element) => readPath(element.getAttribute('data-virtue-path')),
          renderHTML: (attrs) => ({ 'data-virtue-path': readPath(attrs.path) })
        },
        element: {
          default: 'fire',
          parseHTML: (element) => readElement(element.getAttribute('data-virtue-element')),
          renderHTML: (attrs) => ({ 'data-virtue-element': readElement(attrs.element) })
        },
        scene: {
          default: '',
          parseHTML: (element) => (element.getAttribute('data-virtue-scene') ?? '').slice(0, 12),
          renderHTML: (attrs) => ({ 'data-virtue-scene': String(attrs.scene ?? '').slice(0, 12) })
        }
      };
    },
    parseHTML() {
      return [{ tag: 'span[data-virtue-tag]' }];
    },
    renderHTML({ node, HTMLAttributes }) {
      const path = readPath(node.attrs.path);
      const element = readElement(node.attrs.element);
      const rawScene = String(node.attrs.scene ?? '').trim();
      // 空情境词沿用旧行为：按当前主题补一个默认词并写回；有词时数据属性保持原值（不因预览主题改写存储）。
      const storedScene = rawScene || defaultVirtueScene(theme, 'diary', path, element);
      const leaf = resolveVirtueLeaf(theme, path, element, storedScene);
      const text = `${virtuePathLabel(theme, path)} · ${virtueElementMark(leaf.element)} · ${leaf.scene || defaultVirtueScene(theme, 'diary', path, leaf.element)}`;
      const title = virtueTitle(theme, 'diary', path, leaf.element, leaf.scene || defaultVirtueScene(theme, 'diary', path, leaf.element));
      return ['span', mergeAttributes(HTMLAttributes, {
        'data-virtue-tag': '1',
        'data-virtue-path': path,
        // 属性写存储侧的原始 (element, scene)，显示文本才按主题对位；切主题保存正文不篡改原标签。
        'data-virtue-element': element,
        'data-virtue-scene': storedScene,
        title,
        'aria-label': title
      }), text];
    },
    renderText({ node }) {
      const path = readPath(node.attrs.path);
      const element = readElement(node.attrs.element);
      const own = String(node.attrs.scene ?? '').trim() || defaultVirtueScene(theme, 'diary', path, element);
      const leaf = resolveVirtueLeaf(theme, path, element, own);
      return `${virtuePathLabel(theme, path)} · ${virtueElementMark(leaf.element)} · ${leaf.scene || defaultVirtueScene(theme, 'diary', path, leaf.element)}`;
    }
  });
}

