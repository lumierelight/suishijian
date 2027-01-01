import { Bell, Bookmark, Feather, Flower2, Heart, Lamp, Moon, Star } from 'lucide-react';
import type { CareIconId } from '../../shared/types';

const CARE_ICONS: Record<CareIconId, typeof Star> = {
  star: Star,
  heart: Heart,
  flower: Flower2,
  feather: Feather,
  bookmark: Bookmark,
  moon: Moon,
  bell: Bell,
  lamp: Lamp
};

export function CareGlyph({ icon, size = 14, className, ariaLabel }: { icon: CareIconId; size?: number; className?: string; ariaLabel?: string }) {
  const Icon = CARE_ICONS[icon] ?? Star;
  return <Icon size={size} strokeWidth={1.7} className={className} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true} />;
}

export default CareGlyph;
