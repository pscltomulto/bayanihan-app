import { ClipboardList, Plus, Search, UserRound, Wallet, type LucideIcon } from 'lucide-react';

export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  primary?: boolean;
};

export const navItems: NavItem[] = [
  { to: '/', label: 'Browse', icon: Search },
  { to: '/my-tasks', label: 'My tasks', icon: ClipboardList },
  { to: '/post', label: 'Post a task', icon: Plus, primary: true },
  { to: '/wallet', label: 'Wallet', icon: Wallet },
  { to: '/me', label: 'Me', icon: UserRound },
];
