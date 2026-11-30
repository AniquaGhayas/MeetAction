import React, { useState } from 'react';
import { LoginCard } from '../components/auth/LoginCard';
import { PageFooter } from '../components/auth/PageFooter';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { apiClient } from '../api/client';

interface LoginPageProps {
  onLoginSuccess?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess }) => {
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleSignIn = () => {
    console.log('Google OAuth flow will be configured in integration phase');
  };

  const handleAtlassianSignIn = () => {
    console.log('Atlassian OAuth flow will be configured in integration phase');
  };

  const handleEmailSignIn = async (credentials: { email: string; password: string; rememberDevice: boolean }) => {
    setAuthError(null);
    try {
      await apiClient.login(credentials.email, credentials.password);
      onLoginSuccess?.();
    } catch (err: any) {
      setAuthError(err.message || 'Sign-in failed. Check your credentials and try again.');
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
            onGoogleSignIn={handleGoogleSignIn}
            onAtlassianSignIn={handleAtlassianSignIn}
            onEmailSignIn={handleEmailSignIn}
            authError={authError}
          />

          {/* Page Utility Footer */}
          <PageFooter />
        </div>
      </main>
    </div>
  );
};
