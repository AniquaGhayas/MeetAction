import React from 'react';
import { BrandHeader } from './BrandHeader';
import { SocialAuthButtons } from './SocialAuthButtons';
import { LoginForm } from './LoginForm';
import { AuthCallout } from './AuthCallout';

interface LoginCardProps {
  onGoogleSignIn?: () => void;
  onAtlassianSignIn?: () => void;
  onEmailSignIn?: (credentials: { email: string; password: string; rememberDevice: boolean }) => void;
  authError?: string | null;
}

export const LoginCard: React.FC<LoginCardProps> = ({
  onGoogleSignIn,
  onAtlassianSignIn,
  onEmailSignIn,
  authError,
}) => {
  return (
    <div className="w-full bg-surface-container-lowest rounded-lg border border-outline-variant/30 shadow-md p-6 sm:p-8 flex flex-col relative overflow-hidden">
      {/* Brand Header */}
      <BrandHeader />

      {/* Social Authentication */}
      <SocialAuthButtons
        onGoogleSignIn={onGoogleSignIn}
        onAtlassianSignIn={onAtlassianSignIn}
      />

      {/* Auth error */}
      {authError && (
        <div className="mb-4 px-3 py-2 rounded-md bg-error/10 border border-error/30 text-error font-body-sm text-body-sm">
          {authError}
        </div>
      )}

      {/* Email Login Form */}
      <LoginForm onSubmit={onEmailSignIn} />

      {/* Callout / Compliance Badge */}
      <AuthCallout />
    </div>
  );
};
