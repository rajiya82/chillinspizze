import { useEffect, useState } from 'react';

/** Phones handle very long timers badly, so a far deadline is checked in steps. */
const LONGEST_WAIT_MS = 60 * 60 * 1000;

/** Drops each menu the moment its deadline passes, even while the screen stays open. */
export function useStillOpen<Menu extends { deadline: string }>(menus: Menu[] | null | undefined): Menu[] {
  const [now, setNow] = useState(() => Date.now());
  const open = menus?.filter(({ deadline }) => Date.parse(deadline) > now) ?? [];
  const next = open.length ? Math.min(...open.map(({ deadline }) => Date.parse(deadline))) : undefined;

  useEffect(() => {
    if (next === undefined) return;
    const wait = Math.min(Math.max(next - Date.now(), 0), LONGEST_WAIT_MS);
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [next, now]);

  return open;
}
