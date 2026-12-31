import React, { useEffect, useMemo, useState } from 'react';

// Firebase-provisioned Google OAuth 2.0 Web Client ID for project splendid-incline-xtpdm
const GOOGLE_OAUTH_CLIENT_ID =
  '140348737718-nl5cqdoot0tk67vagnraukirdh0o6ui8.apps.googleusercontent.com';
const MOBILE_STATE = 'lemon_mobile_auth';

function createRandomNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildDirectGoogleOAuthUrl(): string {
  const redirectUri = `${window.location.origin}/__/auth/handler`;
  const params = new URLSearchParams({
    client_id: GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce: createRandomNonce(),
    state: MOBILE_STATE,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function isMobileAuthRoute(): boolean {
  const search = new URLSearchParams(window.location.search);
  if (search.get('mobile_auth') === '1') return true;
  if (window.location.pathname === '/__/auth/handler') {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    if (
      hashParams.get('state') === MOBILE_STATE ||
      queryParams.get('state') === MOBILE_STATE ||
      hashParams.has('id_token') ||
      hashParams.has('error')
    ) {
      return true;
    }
  }
  return false;
}

export const MobileAuthBridge: React.FC = () => {
  const callbackData = useMemo(() => {
    if (window.location.pathname !== '/__/auth/handler') {
      return null;
    }
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const idToken = hashParams.get('id_token');
    const error = hashParams.get('error') || queryParams.get('error');
    const errorDesc =
      hashParams.get('error_description') || queryParams.get('error_description') || '';
    return { idToken, error, errorDesc };
  }, []);

  const [redirecting, setRedirecting] = useState(false);

  const deepLink = callbackData?.idToken
    ? `lemon://auth#id_token=${encodeURIComponent(callbackData.idToken)}`
    : null;

  useEffect(() => {
    if (deepLink) {
      // Automatically hand the Google ID token back to the native Lemon Android app
      window.location.replace(deepLink);
      return;
    }

    if (!callbackData && new URLSearchParams(window.location.search).get('mobile_auth') === '1') {
      // Navigate the same Custom Tab directly to Google OAuth (no nested popup window!)
      setRedirecting(true);
      window.location.replace(buildDirectGoogleOAuthUrl());
    }
  }, [callbackData, deepLink]);

  function handleStartOAuth() {
    setRedirecting(true);
    window.location.assign(buildDirectGoogleOAuthUrl());
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-5"
      style={{ backgroundColor: 'var(--fl-bg)' }}
    >
      <div className="fl-card w-full max-w-[360px] p-7 space-y-5 text-center">
        <div className="space-y-1.5">
          <div className="inline-flex items-center justify-center gap-2">
            <span className="text-2xl font-bold tracking-tight" style={{ color: 'var(--fl-text)' }}>
              Lemon
            </span>
            <span
              className="text-[11px] font-semibold px-1.5 py-0.5 rounded"
              style={{ backgroundColor: '#323232', color: '#facc15' }}
            >
              APP
            </span>
          </div>
          <p className="text-xs" style={{ color: 'var(--fl-text-muted)' }}>
            {deepLink
              ? 'Google 授权成功，正在自动返回 Lemon 原生 App...'
              : '正在跳转 Google 安全登录（同页跳转，无需弹窗）'}
          </p>
        </div>

        {callbackData?.error && (
          <div className="text-xs px-3 py-2 rounded-lg bg-red-500/10 text-red-500 text-left">
            授权未完成：{callbackData.errorDesc || callbackData.error}
          </div>
        )}

        {deepLink ? (
          <a
            href={deepLink}
            className="block w-full py-2.5 rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            点击立即返回 Lemon App
          </a>
        ) : (
          <button
            type="button"
            disabled={redirecting}
            onClick={handleStartOAuth}
            className="w-full h-11 rounded-lg text-sm font-semibold text-white transition-opacity disabled:opacity-60 cursor-pointer"
            style={{ backgroundColor: 'var(--fl-green)' }}
          >
            {redirecting ? '正在前往 Google 登录...' : '使用 Google 账号继续'}
          </button>
        )}
      </div>
    </div>
  );
};
