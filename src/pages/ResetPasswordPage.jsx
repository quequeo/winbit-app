import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Spinner } from '../components/ui/Spinner';
import { confirmPasswordReset } from '../services/api';

const WINBIT_MARK_SRC = '/images/login/logo-winbit-w-clear.png';

// El enlace del mail trae ?token=...: se lee una vez y se saca de la barra de
// direcciones para que no quede en el historial.
const readTokenFromUrl = () => {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('token') ?? '';
};

/** "Olvidé mi contraseña": elegir la clave nueva con el enlace del mail. */
export const ResetPasswordPage = () => {
  const { t } = useTranslation();
  const [token] = useState(readTokenFromUrl);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (token && window.history?.replaceState) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [token]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError(t('auth.changePassword.tooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('auth.changePassword.mismatch'));
      return;
    }

    setSubmitting(true);
    const result = await confirmPasswordReset(token, newPassword);
    setSubmitting(false);

    if (result.success) {
      setDone(true);
      return;
    }
    setError(result.code === 'invalid_reset_token' ? t('auth.reset.invalidLink') : result.error);
  };

  return (
    <div className="login-page">
      <div className="login-page__cream" aria-hidden="true" />

      <div className="login-page__inner">
        <div className="login-brand">
          <img
            src={WINBIT_MARK_SRC}
            alt=""
            className="login-brand__mark"
            width={120}
            height={120}
            decoding="async"
          />
        </div>

        <div className="login-page__content">
          <header className="login-panel__header">
            <span className="login-panel__accent" aria-hidden="true" />
            <h1 className="login-panel__title">{t('auth.reset.title')}</h1>
            <p className="login-panel__subtitle">{t('auth.reset.subtitle')}</p>
          </header>

          {!token ? (
            <div className="login-panel__body">
              <div role="alert" className="login-panel__error">
                {t('auth.reset.invalidLink')}
              </div>
              <Link to="/login" className="login-link-back">
                {t('auth.reset.goToLogin')}
              </Link>
            </div>
          ) : done ? (
            <div className="login-panel__body">
              <div role="status" className="login-panel__notice">
                {t('auth.reset.success')}
              </div>
              <Link to="/login" className="login-link-back">
                {t('auth.reset.goToLogin')}
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="login-panel__body login-panel__form">
              <div>
                <label htmlFor="reset-new" className="sr-only">
                  {t('auth.changePassword.new')}
                </label>
                <input
                  id="reset-new"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="login-input"
                  placeholder={t('auth.changePassword.new')}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label htmlFor="reset-confirm" className="sr-only">
                  {t('auth.changePassword.confirm')}
                </label>
                <input
                  id="reset-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="login-input"
                  placeholder={t('auth.changePassword.confirm')}
                  autoComplete="new-password"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="login-cta login-cta--google disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span className="login-cta__shape login-cta__shape--fill">
                  <span className="login-cta-google__side" aria-hidden="true">
                    {submitting ? <Spinner size="sm" /> : null}
                  </span>
                  <span className="login-cta-google__label">
                    {submitting ? t('auth.reset.saving') : t('auth.reset.submit')}
                  </span>
                </span>
              </button>

              <Link to="/login" className="login-link-back">
                {t('auth.reset.goToLogin')}
              </Link>

              {error ? (
                <div role="alert" className="login-panel__error">
                  {error}
                </div>
              ) : null}
            </form>
          )}
        </div>

        <p className="login-copyright">{t('footer.copyright')}</p>
      </div>
    </div>
  );
};
