import React from 'react';
import { BrandHeader } from './BrandHeader';
import { SocialAuthButtons } from './SocialAuthButtons';
import { LoginForm } from './LoginForm';
import { AuthCallout } from './AuthCallout';

interface LoginCardProps {
  mode?: 'login' | 'register';
  onToggleMode?: () => void;
  onAtlassianSignIn?: () => void;
  onEmailSignIn?: (credentials: { email: string; password: string; name?: string; rememberDevice: boolean }) => Promise<void> | void;
  authError?: string | null;
}

export const LoginCard: React.FC<LoginCardProps> = ({
  mode = 'login',
  onToggleMode,
  onAtlassianSignIn,
  onEmailSignIn,
  authError,
}) => {
  return (
    <div className="w-full bg-surface-container-lowest rounded-lg border border-outline-variant/30 shadow-md p-6 sm:p-8 flex flex-col relative overflow-hidden">
      {/* Brand Header */}
      <BrandHeader />

      {/* Social Authentication */}
      <SocialAuthButtons onAtlassianSignIn={onAtlassianSignIn} />

      {/* Auth error */}
      {authError && (
        <div className="mb-4 px-3 py-2 rounded-md bg-error/10 border border-error/30 text-error font-body-sm text-body-sm">
          {authError}
        </div>
      )}

      {/* Email Login / Registration Form */}
      <LoginForm mode={mode} onSubmit={onEmailSignIn} />

      {/* Callout / Mode Toggle */}
      <AuthCallout mode={mode} onToggleMode={onToggleMode} />
    </div>
  );
};
