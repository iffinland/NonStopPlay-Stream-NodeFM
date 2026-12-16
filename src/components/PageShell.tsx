/* ============================================================
 * NodeFM Station — Page Shell
 *
 * Consistent wrapper for page-level content.
 * ============================================================ */

import type { ReactNode } from 'react';

type PageShellProps = {
  title: string;
  children: ReactNode;
  /** Keep the heading for screen readers only, when the page shows it elsewhere. */
  hideTitle?: boolean;
};

export function PageShell({ title, children, hideTitle = false }: PageShellProps) {
  return (
    <div className="page-shell">
      <h1 className={hideTitle ? 'visually-hidden' : 'page-shell__title'}>{title}</h1>
      <div className="page-shell__content">{children}</div>
    </div>
  );
}
