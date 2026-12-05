import { useState, useEffect } from 'react';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { apiClient, authToken } from './api/client';

type AppScreen = 'login' | 'dashboard';

function App() {
  const [screen, setScreen] = useState<AppScreen>(() => {
    const hash = window.location.hash;
    const queryIdx = hash.indexOf('?');
    if (queryIdx !== -1) {
      const params = new URLSearchParams(hash.slice(queryIdx + 1));
      const oauthToken = params.get('token');
      if (oauthToken) {
        authToken.set(oauthToken);
        params.delete('token');
        const cleanHash = hash.slice(0, queryIdx) + (params.toString() ? `?${params.toString()}` : '');
        window.history.replaceState(null, '', cleanHash || '#dashboard');
      }
    }

    const lowerHash = window.location.hash.toLowerCase();
    if (lowerHash === '#login') return 'login';
    if (!authToken.get()) return 'login';
    return 'dashboard';
  });

  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.toLowerCase();
      if (!api.isAuthenticated()) {
        setScreen('login');
        return;
      }

      if (hash === '#login') {
        setScreen('login');
      } else if (
        hash === '#dashboard' ||
        hash === '#transcript-review' ||
        hash === '#capture-and-ingest' ||
        hash === '#integrations-and-settings'
      ) {
        setScreen('dashboard');
      }
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const handleLoginSuccess = () => {
    setScreen('dashboard');
    window.location.hash = 'dashboard';
  };

  const handleSignOut = () => {
    apiClient.logout();
    setScreen('login');
    window.location.hash = 'login';
  };

  if (screen === 'dashboard') {
    return (
      <DashboardPage
        onSignOut={handleSignOut}
        onNewMeeting={() => console.log('New meeting clicked')}
      />
    );
  }

  return <LoginPage onLoginSuccess={handleLoginSuccess} />;
}

export default App;
