import { createBrowserRouter } from 'react-router';
import { LandingPage } from './pages/landing/LandingPage';
import { DashboardHome } from './pages/dashboard/DashboardHome';
import { WorkspaceDashboard } from './pages/dashboard/WorkspaceDashboard';
import { InviteAcceptPage } from './pages/dashboard/InviteAcceptPage';
import { RoomPage } from './pages/room/RoomPage';
import { StudioPage } from './pages/studio/StudioPage';

export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/dashboard', element: <DashboardHome /> },
  { path: '/dashboard/:slug/*', element: <WorkspaceDashboard /> },
  { path: '/invite/:code', element: <InviteAcceptPage /> },
  { path: '/room/:slug', element: <RoomPage /> },
  { path: '/studio/:slug', element: <StudioPage /> },
]);
