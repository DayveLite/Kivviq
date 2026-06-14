'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  href: string;
  label: string;
  icon: string;
}

const navItems: NavItem[] = [
  { href: '/runs', label: 'Runs', icon: '↳' },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-52 bg-white border-r border-stone-200 flex flex-col shrink-0">
      <nav className="flex-1 p-3 space-y-0.5 pt-4">
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`
                flex items-center gap-2.5 px-3 py-2 rounded-md text-sm
                transition-colors
                ${
                  isActive
                    ? 'bg-orange-50 text-orange-700 font-medium'
                    : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900'
                }
              `}
            >
              <span className="text-base leading-none">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-stone-100">
        <p className="text-xs text-stone-400 leading-relaxed">
          See what happened inside your AI agent.
        </p>
      </div>
    </aside>
  );
}