import type { CSSProperties } from 'react';

const paths = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  home: 'm3 10 9-7 9 7M5 9v12h14V9M10 21v-7h4v7',
  camera: 'M3 6h13v12H3V6Zm13 4 5-3v10l-5-3',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 3v7h-7',
  building: 'M5 22V2h14v20M9 6h1m4 0h1M9 10h1m4 0h1M9 14h1m4 0h1M10 22v-4h4v4',
  calendar: 'M4 5h16v16H4V5Zm3-3v6m10-6v6M4 11h16',
  plus: 'M12 4v16M4 12h16',
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  package: 'm3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5M12 12v10M7 4.8l10 5.4',
  visitors: 'M10 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM2 20v-3a5 5 0 0 1 10 0v3M20 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM15 12a5 5 0 0 1 7 5v3',
  worker: 'M4 15V11a8 8 0 0 1 16 0v4M2 15h20M6 20h12M12 3v5',
  warning: 'm12 2 10 19H2L12 2Zm0 7v5m0 3v.1',
  mail: 'M3 5h18v14H3V5Zm0 1 9 7 9-7',
  map: 'm3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5Zm6-3v17m6-14v17',
  activity: 'M3 12h4l3-9 4 18 3-9h4',
  logout: 'M10 3H3v18h7m3-15 6 6-6 6M8 12h13',
  shield: 'M12 3 4 6v6c0 4.3 3.4 7.5 8 9 4.6-1.5 8-4.7 8-9V6l-8-3Zm-3 9 2 2 4-4',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 21v-2a7 7 0 0 1 14 0v2',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5V10Zm7 5v2',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eyeOff: 'm3 3 18 18M10 5.2c.6-.1 1.3-.2 2-.2 6.5 0 10 7 10 7a19 19 0 0 1-3.1 3.8M6.2 6.2C3.5 8.3 2 12 2 12s3.5 7 10 7a12 12 0 0 0 5.5-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  moon: 'M20.8 13.3A9 9 0 0 1 10.7 3.2 9 9 0 1 0 20.8 13.3Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  info: 'M12 11v6m0-10v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  server: 'M4 3h16v7H4V3Zm0 11h16v7H4v-7Zm3-7h.01M7 18h.01M11 7h6m-6 11h6',
  database: 'M20 6c0 2.2-3.6 4-8 4S4 8.2 4 6s3.6-4 8-4 8 1.8 8 4Zm0 0v12c0 2.2-3.6 4-8 4s-8-1.8-8-4V6m0 6c0 2.2 3.6 4 8 4s8-1.8 8-4',
} satisfies Record<string, string>;

const solidPaths: Partial<Record<keyof typeof paths, string>> = {
  dashboard: 'M4 19h4V10H4v9zm6 0h4V5h-4v14zm6 0h4v-7h-4v7z',
  package: 'm12 2 10 5.5v9L12 22 2 16.5v-9L12 2zm0 2.3L5.2 8 12 11.7 18.8 8 12 4.3zM4 9.6v5.7l7 3.9v-5.8L4 9.6zm16 0-7 3.8v5.8l7-3.9V9.6z',
  visitors: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM1 19v-2.5C1 14.2 5.7 13 8 13s7 1.2 7 3.5V19H1zm15-6c2.3 0 7 1.2 7 3.5V19h-6v-2.5c0-1.4-.7-2.6-2-3.5h1z',
  worker: 'M12 2a8 8 0 0 0-8 8v5h16v-5a8 8 0 0 0-8-8zM6 11a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm12 0a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM2 19h20v2H2z',
  warning: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  mail: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
  map: 'm3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5zm6-.8v12.6l6 2.1V6.3L9 4.2z',
  camera: 'M3 6h13v4l5-4v12l-5-4v4H3V6z',
};

export function Icon({ name, className = '', style, solid = false }: { name: keyof typeof paths; className?: string; style?: CSSProperties; solid?: boolean }) {
  const filled = solid ? solidPaths[name] : undefined;
  return <svg className={`icon ${className}`} style={style} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={filled ?? paths[name]} /></svg>;
}
