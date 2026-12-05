import React, { useState, useEffect } from 'react';
import { X, LogOut, Lock } from 'lucide-react';
import { signInCloud, signOutCloud } from '../lib/supabase';

interface AccountModalProps {
  userEmail: string | null;
  onClose: () => void;
  onAuthSuccess: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  userEmail,
  onClose,
  onAuthSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await signInCloud(email, password);
      if (res.error) {
        setError(res.error);
      } else {
        onAuthSuccess();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSubmitting(true);
    try {
      await signOutCloud();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="cin-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Archive Sync Account"
    >
      <div className="cin-modal cin-modal--compact">
        <div className="cin-modal__header">
          <span className="cin-overline">ARCHIVAL // CLOUD SYNC</span>
          <button
            type="button"
            className="cin-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cin-modal__body cin-account">
          {userEmail ? (
            <div className="cin-account__signed-in">
              <div className="cin-account__badge">
                <span className="cin-account__dot" />
                SYNC ACTIVE
              </div>
              <p className="cin-account__email">{userEmail}</p>
              <p className="cin-account__copy">
                Your films, series, ratings, and custom posters sync automatically across devices.
              </p>
              <button
                type="button"
                className="cin-btn cin-btn--secondary"
                disabled={submitting}
                onClick={handleSignOut}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleSignIn} className="cin-account__form">
              <p className="cin-account__copy">
                Sign in with your Archival account to sync your cinema log and upload custom posters.
              </p>

              {error && <div className="cin-alert cin-alert--error">{error}</div>}

              <div className="cin-field">
                <label className="cin-field-label" htmlFor="cin-email">
                  EMAIL
                </label>
                <input
                  id="cin-email"
                  type="email"
                  className="cin-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="cin-field">
                <label className="cin-field-label" htmlFor="cin-password">
                  PASSWORD
                </label>
                <input
                  id="cin-password"
                  type="password"
                  className="cin-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="cin-btn cin-btn--primary"
                disabled={submitting}
              >
                <Lock size={14} /> {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
