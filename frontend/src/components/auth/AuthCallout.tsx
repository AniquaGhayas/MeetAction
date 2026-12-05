import React from 'react';

interface AuthCalloutProps {
  mode?: 'login' | 'register';
  onToggleMode?: () => void;
}

export const AuthCallout: React.FC<AuthCalloutProps> = ({ mode = 'login', onToggleMode }) => {
  return (
    <div className="mt-6 pt-4 bg-surface-container-low/50 -mx-6 -mb-6 sm:-mx-8 sm:-mb-8 px-6 py-4 flex flex-col items-center gap-2 text-center">
      <p className="font-body-sm text-body-sm text-secondary">
        {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
        <button
          type="button"
          onClick={onToggleMode}
          className="text-primary font-semibold hover:underline decoration-primary transition-colors cursor-pointer"
        >
          {mode === 'login' ? 'Create account' : 'Sign in'}
        </button>
      </p>
    </div>
  );
};
