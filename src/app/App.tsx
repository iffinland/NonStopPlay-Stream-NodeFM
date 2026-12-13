/* ============================================================
 * NodeFM Station — App Root
 *
 * Wraps providers + router.
 *
 * The station owner is the Qortal owner of the APP name; StationProvider
 * verifies it. Opening the app needs no account.
 * ============================================================ */

import { AppProviders } from './providers/AppProviders';
import { AppRouter } from './AppRouter';

export function App() {
  return (
    <AppProviders>
      <AppRouter />
    </AppProviders>
  );
}
