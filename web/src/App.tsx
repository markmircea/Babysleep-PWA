import { Navigate, Route, Routes } from 'react-router-dom';
import { getBabyId, getToken } from './api/client';
import Onboarding from './screens/Onboarding';
import Home from './screens/Home';
import Settings from './screens/Settings';
import Reports from './screens/Reports';
import BottomNav from './components/BottomNav';
import OfflineBanner from './components/OfflineBanner';

export default function App() {
  const onboarded = !!getToken() && getBabyId() != null;

  if (!onboarded) {
    // Until the device has a token + a selected baby, every route shows onboarding.
    return (
      <div className="app-shell">
        <Onboarding />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <OfflineBanner />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  );
}
