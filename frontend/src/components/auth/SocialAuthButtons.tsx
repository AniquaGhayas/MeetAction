import React from 'react';

interface SocialAuthButtonsProps {
  onAtlassianSignIn?: () => void;
}

export const SocialAuthButtons: React.FC<SocialAuthButtonsProps> = ({
  onAtlassianSignIn,
}) => {
  return (
    <>
      <div className="flex flex-col gap-2.5 mb-5">
        {/* Atlassian SSO */}
        <button
          type="button"
          onClick={onAtlassianSignIn}
          className="w-full h-10 px-4 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors flex items-center justify-center gap-3 text-on-surface font-label-md text-label-md shadow-sm active:scale-[0.99] duration-150 cursor-pointer"
        >
          <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
            <path
              d="M11.53 2c-.22.37-.36.81-.36 1.28v8.66c0 1.21.99 2.2 2.2 2.2h4.54c.48 0 .93-.15 1.3-.39L11.53 2z"
              fill="#0052CC"
            />
            <path
              d="M11.49 9.94c0-.49-.15-.94-.39-1.32L4.78 22h7.32c1.21 0 2.2-.99 2.2-2.2v-7.66c0-1.21-.99-2.2-2.2-2.2h-.61z"
              fill="#2684FF"
            />
          </svg>
          <span>Continue with Atlassian</span>
        </button>
      </div>

      {/* Styled Divider */}
      <div className="relative flex items-center justify-center mb-5">
        <div className="w-full h-px bg-surface-variant" />
        <span className="absolute bg-surface-container-lowest px-3 font-label-sm text-[10px] tracking-wider uppercase text-secondary font-medium">
          Or continue with email
        </span>
      </div>
    </>
  );
};
