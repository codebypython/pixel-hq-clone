'use client';

import {
  BookOpen,
  BriefcaseBusiness,
  Code2,
  Menu,
  Palette,
  PanelLeft,
  Sparkles,
} from 'lucide-react';
import { useHQ } from './hq-provider';
import type { TabId } from '@/lib/types';

const tabs: Array<{ id: TabId; label: string; icon: typeof Sparkles }> = [
  { id: 'desk', label: 'AI Desk', icon: Sparkles },
  { id: 'study', label: 'Học tập & Pomodoro', icon: BookOpen },
  { id: 'it', label: 'IT Workspace', icon: BriefcaseBusiness },
  { id: 'git', label: 'Git & Clash', icon: Code2 },
  { id: 'studio', label: 'Pixel Studio', icon: Palette },
];

export function HQTabs() {
  const { state, setActiveTab } = useHQ();

  const toggleSidebar = () => {
    window.dispatchEvent(new Event('pixel-hq-toggle-sidebar'));
  };

  return (
    <nav
      className="flex min-w-0 items-center gap-2 border-b border-border bg-card px-3 py-2"
      aria-label="HQ workspace tabs"
    >
      <button
        type="button"
        className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        aria-label="Toggle office sidebar"
        onClick={toggleSidebar}
      >
        <PanelLeft className="size-4" strokeWidth={1.5} />
      </button>

      <div className="flex min-w-0 flex-1 flex-nowrap gap-1 overflow-x-auto overflow-y-hidden">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = state.activeTab === id;
          return (
            <button
              type="button"
              key={id}
              aria-current={active ? 'page' : undefined}
              className={[
                'flex min-h-9 shrink-0 items-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted hover:text-foreground',
              ].join(' ')}
              onClick={() => setActiveTab(id)}
            >
              <Icon className="size-4" strokeWidth={1.5} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="hidden size-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground max-md:flex"
        aria-label="Open office menu"
        onClick={toggleSidebar}
      >
        <Menu className="size-4" strokeWidth={1.5} />
      </button>
    </nav>
  );
}

export default HQTabs;
