import React, { useState } from 'react';
import { LoginCard } from '../components/auth/LoginCard';
import { PageFooter } from '../components/auth/PageFooter';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { apiClient } from '../api/client';

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [authError, setAuthError] = useState<string | null>(() => {
    const hash = window.location.hash;
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const params = new URLSearchParams(hash.slice(qIdx + 1));
      const err = params.get('error');
      if (err) return err;
    }
    return null;
  });

  const handleAtlassianSignIn = async () => {
    setAuthError(null);
    try {
      const authUrl = await apiClient.getJiraAuthUrl();
      if (authUrl) {
        window.location.href = authUrl;
      } else {
        setAuthError('Atlassian OAuth URL is unavailable.');
      }
    } catch (err: any) {
      setAuthError(err.message || 'Failed to initiate Atlassian SSO.');
    }
  };

  const handleEmailAuth = async (credentials: {
    email: string;
    password: string;
    name?: string;
    rememberDevice: boolean;
  }) => {
    setAuthError(null);
    try {
      if (mode === 'register') {
        await apiClient.register(credentials.email, credentials.password, credentials.name);
      } else {
        await apiClient.login(credentials.email, credentials.password);
      }
      onLoginSuccess?.();
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed. Check your credentials and try again.');
    }
  };

  return (
    <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen flex items-center justify-center p-space-md relative overflow-x-hidden">
      {/* Top Bar Theme Toggle */}
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle variant="button" />
      </div>

      <main className="w-full max-w-md mx-auto relative">
        <div className="flex flex-col w-full items-center justify-center py-space-sm sm:py-space-md">
          {/* Main Login Card */}
          <LoginCard
            mode={mode}
            onToggleMode={() => {
              setAuthError(null);
              setMode((prev) => (prev === 'login' ? 'register' : 'login'));
            }}
            onAtlassianSignIn={handleAtlassianSignIn}
            onEmailSignIn={handleEmailAuth}
            authError={authError}
          />

          {/* Page Utility Footer */}
          <PageFooter />
        </div>
      </main>
    </div>
  );
};
