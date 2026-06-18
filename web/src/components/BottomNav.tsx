import { Link, useLocation } from 'react-router-dom';

interface NavItem {
  to: string;
  icon: string;
  label: string;
}

const ITEMS: NavItem[] = [
  { to: '/', icon: '🌙', label: 'Home' },
  { to: '/reports', icon: '📊', label: 'Reports' },
  { to: '/settings', icon: '⚙︎', label: 'Settings' },
];

/** Fixed bottom navigation bar with active-state highlighting via the route. */
export default function BottomNav() {
  const { pathname } = useLocation();

  return (
    <nav className="bottom-nav" aria-label="Primary">
      {ITEMS.map((item) => {
        const active = pathname === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            style={{ color: active ? 'var(--cyan)' : 'var(--muted)' }}
          >
            <span aria-hidden="true" style={{ fontSize: '1.3rem', lineHeight: 1 }}>
              {item.icon}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
