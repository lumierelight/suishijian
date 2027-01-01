import { CARE_ICON_IDS, type CareIconId, type Occasion, type Person, type Todo, type VaultMeta } from './types';

/** 册页级的默认特别关心名称与图标；单项未覆盖时回落到这里。 */
export interface CareFallback {
  label: string;
  icon: CareIconId;
}

export interface CareMark {
  label: string;
  icon: CareIconId;
  /** 本项是否设置了覆盖（名称或图标任一）。 */
  custom: boolean;
}

export interface CareOverride {
  careLabel?: string | null;
  careIcon?: CareIconId | null;
}

const FALLBACK_LABEL = '特别关心';
const FALLBACK_ICON: CareIconId = 'star';

export function careFallback(meta: Pick<VaultMeta, 'careLabel' | 'careIcon'> | null | undefined): CareFallback {
  const label = typeof meta?.careLabel === 'string' && meta.careLabel.trim() ? meta.careLabel.trim() : FALLBACK_LABEL;
  const icon = meta?.careIcon && CARE_ICON_IDS.includes(meta.careIcon) ? meta.careIcon : FALLBACK_ICON;
  return { label, icon };
}

/** 解析某一项实际使用的名称与图标：本项覆盖 → fallback（关联对象/全局默认）。 */
export function resolveCareMark(source: CareOverride | null | undefined, fallback: CareFallback): CareMark {
  const ownLabel = typeof source?.careLabel === 'string' ? source.careLabel.trim() : '';
  const ownIcon = source?.careIcon && CARE_ICON_IDS.includes(source.careIcon) ? source.careIcon : null;
  return { label: ownLabel || fallback.label, icon: ownIcon ?? fallback.icon, custom: Boolean(ownLabel || ownIcon) };
}

export function personCareMark(person: CareOverride | null | undefined, fallback: CareFallback): CareMark {
  return resolveCareMark(person, fallback);
}

/** 当前规则：与纪念关联的人里，被标为特别关心、或被这件纪念点亮的人。 */
export function caredPeopleForOccasion(occasion: Pick<Occasion, 'personIds' | 'carePersonIds'>, peopleById: Map<string, Person>): Person[] {
  return (occasion.personIds ?? [])
    .map((id) => peopleById.get(id))
    .filter((person): person is Person => Boolean(person))
    .filter((person) => person.cared || (occasion.carePersonIds ?? []).includes(person.id));
}

/** 纪念的实际关心标记：纪念自己的覆盖 → 第一位被点亮人物的名称/图标 → 全局默认。 */
export function occasionCareMark(
  occasion: Pick<Occasion, 'personIds' | 'carePersonIds' | 'careLabel' | 'careIcon'>,
  peopleById: Map<string, Person>,
  fallback: CareFallback
): CareMark | null {
  const triggers = caredPeopleForOccasion(occasion, peopleById);
  if (!triggers.length) return null;
  return resolveCareMark(occasion, personCareMark(triggers[0], fallback));
}

export function caredPeopleForTodo(todo: Pick<Todo, 'carePersonIds'>, peopleById: Map<string, Person>): Person[] {
  return (todo.carePersonIds ?? [])
    .map((id) => peopleById.get(id))
    .filter((person): person is Person => person !== undefined)
    .filter((person) => person.cared);
}

/** 待办的实际关心标记：待办自己的覆盖 → 第一位被点亮的关心人物 → 全局默认。 */
export function todoCareMark(
  todo: Pick<Todo, 'cared' | 'carePersonIds' | 'careLabel' | 'careIcon'>,
  peopleById: Map<string, Person>,
  fallback: CareFallback
): CareMark | null {
  const triggers = caredPeopleForTodo(todo, peopleById);
  if (!todo.cared && !triggers.length) return null;
  const inherited = triggers.length ? personCareMark(triggers[0], fallback) : fallback;
  return resolveCareMark(todo, inherited);
}

export function isOccasionCared(occasion: Pick<Occasion, 'personIds' | 'carePersonIds'>, peopleById: Map<string, Person>): boolean {
  return caredPeopleForOccasion(occasion, peopleById).length > 0;
}

export function isTodoCared(todo: Pick<Todo, 'cared' | 'carePersonIds'>, peopleById: Map<string, Person>): boolean {
  return Boolean(todo.cared) || caredPeopleForTodo(todo, peopleById).length > 0;
}
