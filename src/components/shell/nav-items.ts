import { ClipboardList, Plus, Search, UserRound, Wallet, type LucideIcon } from 'lucide-react';

export type NavItem = {
  to: string;
  label: 'browse' | 'myTasks' | 'post' | 'wallet' | 'me';
  icon: LucideIcon;
  primary?: boolean;
};

export const navItems: NavItem[] = [
  { to: '/', label: 'browse', icon: Search },
  { to: '/my-tasks', label: 'myTasks', icon: ClipboardList },
  { to: '/post', label: 'post', icon: Plus, primary: true },
  { to: '/wallet', label: 'wallet', icon: Wallet },
  { to: '/me', label: 'me', icon: UserRound },
];
