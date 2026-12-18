/* ============================================================
 * NodeFM Station — App Router
 *
 * Route definitions for public and admin areas.
 * Admin routes are lazy-loaded and owner-gated.
 * Uses BrowserRouter below the _qdnBase path given by Qortal Core.
 * ============================================================ */

import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getRouterBasename } from '../qortium/bridge';
import { useAccountRequest, useAuth } from './providers/authContext';
import { useStation } from '../features/station';
import { Layout } from './Layout';
import { AdminLayout } from './AdminLayout';
import { LoadingState } from '../components/LoadingState';

// ── Public Pages ──────────────────────────────────────────────────

const RadioPage = lazy(() => import('../pages/RadioPage'));
const PlaylistsPage = lazy(() => import('../pages/PlaylistsPage'));
const PlaylistDetailPage = lazy(() => import('../pages/PlaylistDetailPage'));
const MyPlaylistsPage = lazy(() => import('../pages/MyPlaylistsPage'));
const ListenerPlaylistEditorPage = lazy(() => import('../pages/ListenerPlaylistEditorPage'));
const ListenerPlaylistDetailPage = lazy(() => import('../pages/ListenerPlaylistDetailPage'));
const MyLikesPage = lazy(() => import('../pages/MyLikesPage'));
const SchedulePublicPage = lazy(() => import('../pages/SchedulePublicPage'));
const SubmitMusicPage = lazy(() => import('../pages/SubmitMusicPage'));
const AboutPage = lazy(() => import('../pages/AboutPage'));

// ── Admin Pages ───────────────────────────────────────────────────

const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const ManageAdminsPage = lazy(() => import('../pages/admin/ManageAdminsPage'));
const LibraryPage = lazy(() => import('../pages/admin/LibraryPage'));
const PlaylistsAdminPage = lazy(() => import('../pages/admin/PlaylistsAdminPage'));
const PlaylistEditorPage = lazy(() => import('../pages/admin/PlaylistEditorPage'));
const AdminPlaylistSubmissionsPage = lazy(
  () => import('../pages/admin/AdminPlaylistSubmissionsPage'),
);
const SchedulePage = lazy(() => import('../pages/admin/SchedulePage'));
const MessagesPage = lazy(() => import('../pages/admin/MessagesPage'));
const StationSettingsPage = lazy(() => import('../pages/admin/StationSettingsPage'));

// ── Page Loader ───────────────────────────────────────────────────

function PageLoader() {
  return <LoadingState message="Loading page…" />;
}

// ── Admin Guard ───────────────────────────────────────────────────

function AdminGuard({ children }: { children: React.ReactNode }) {
  const { auth } = useAuth();
  const { canManage, ownerLookupLoading } = useStation();
  // An admin address can be opened directly, before anyone asked for the account.
  useAccountRequest();
  const [asked, setAsked] = useState(false);
  useLayoutEffect(() => setAsked(true), []);

  if (!asked || auth.status === 'loading' || ownerLookupLoading) {
    return <LoadingState message="Checking authorization…" />;
  }

  if (!canManage) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

// ── Router ────────────────────────────────────────────────────────

export function AppRouter() {
  const basename = getRouterBasename();

  return (
    <BrowserRouter basename={basename}>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* ── Public Routes ── */}
          <Route element={<Layout />}>
            <Route index element={<RadioPage />} />
            <Route path="playlists" element={<PlaylistsPage />} />
            <Route path="playlists/:playlistId" element={<PlaylistDetailPage />} />
            <Route path="my-playlists" element={<MyPlaylistsPage />} />
            <Route path="my-playlists/new" element={<ListenerPlaylistEditorPage />} />
            <Route path="my-playlists/:playlistId/play" element={<ListenerPlaylistDetailPage />} />
            <Route path="my-playlists/:playlistId" element={<ListenerPlaylistEditorPage />} />
            <Route path="my-likes" element={<MyLikesPage />} />
            <Route path="schedule" element={<SchedulePublicPage />} />
            <Route path="submit-music" element={<SubmitMusicPage />} />
            <Route path="about" element={<AboutPage />} />
          </Route>

          {/* ── Admin Routes (owner or authorized collaborator) ── */}
          <Route
            path="admin"
            element={
              <AdminGuard>
                <AdminLayout />
              </AdminGuard>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="admins" element={<ManageAdminsPage />} />
            <Route path="library" element={<LibraryPage />} />
            <Route path="playlists" element={<PlaylistsAdminPage />} />
            <Route path="playlists/:playlistId" element={<PlaylistEditorPage />} />
            <Route path="playlist-submissions" element={<AdminPlaylistSubmissionsPage />} />
            <Route path="schedule" element={<SchedulePage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="station" element={<StationSettingsPage />} />
          </Route>

          {/* ── Catch-all → Home ── */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
