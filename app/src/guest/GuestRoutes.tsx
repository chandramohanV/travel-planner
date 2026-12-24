// The addresses a guest has. Screens that change things exist only for a guest who may edit.
import { Navigate, Route, Routes, useLocation } from 'react-router';
import type { GuestView } from '../../../shared/share';
import { GuestHomeScreen } from '../screens/GuestHomeScreen';
import { NotFound } from '../screens/NotFound';
import { editingRoutes, readingRoutes } from '../TripRoutes';

export function GuestRoutes({ view }: { view: GuestView }) {
  const { pathname } = useLocation();
  return (
    <Routes key={pathname}>
      <Route path="/" element={<GuestHomeScreen view={view} />} />
      <Route path="/trips/:tripId" element={<Navigate to="/" replace />} />
      {readingRoutes}
      {view.role === 'edit' && editingRoutes}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
