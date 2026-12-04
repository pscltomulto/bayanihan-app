import {
  Car,
  CircleEllipsis,
  GraduationCap,
  Hammer,
  Shirt,
  ShoppingBag,
  Sparkles,
  Sprout,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

// The API names Material Symbols (gap R5); the app draws Lucide, so each seeded name is mapped here.
const byMaterialName: Record<string, LucideIcon> = {
  cleaning_services: Sparkles,
  local_laundry_service: Shirt,
  yard: Sprout,
  local_car_wash: Car,
  plumbing: Wrench,
  handyman: Hammer,
  delivery_dining: ShoppingBag,
  school: GraduationCap,
  more_horiz: CircleEllipsis,
};

export function categoryIcon(materialName: string): LucideIcon {
  return byMaterialName[materialName] ?? CircleEllipsis;
}
