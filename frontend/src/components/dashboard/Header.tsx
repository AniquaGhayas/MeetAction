import React from 'react';
import { ThemeToggle } from '../common/ThemeToggle';

export const Header: React.FC = () => {
  return (
    <header className="fixed top-0 left-64 right-0 h-16 bg-surface-container-lowest z-40 border-b border-surface-variant/30">
      <div className="h-16 w-full px-6 flex items-center justify-between gap-4">
        {/* Brand & Sync indicator */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded bg-primary-fixed flex items-center justify-center">
              <svg
                className="w-5 h-5 text-black"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                viewBox="0 0 24 24"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <span className="font-heading text-base text-on-surface font-semibold tracking-tight">
              Meet<span className="text-primary font-bold">Action</span>
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded bg-surface-container-low font-heading text-xs text-secondary">
            <span className="w-2 h-2 rounded bg-primary" />
            <span>Sync active</span>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2">
          <ThemeToggle variant="button" />

          <div
            className="w-8 h-8 rounded bg-primary flex items-center justify-center cursor-pointer"
            title="User Account"
          >
            <span className="material-symbols-outlined text-on-primary text-[18px]">person</span>
          </div>
        </div>
      </div>
    </header>
  );
};
