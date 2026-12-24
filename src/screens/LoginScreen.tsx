import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import WelcomeScreen from './WelcomeScreen';

const LoginScreen: React.FC = () => {
  const [showWelcome, setShowWelcome] = useState(true);
  const [isLogin, setIsLogin] = useState(true);
  const [step, setStep] = useState<'initial' | 'credentials'>('initial');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { signInWithPassword, signUp, signInWithGoogle } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isLogin) {
        await signInWithPassword(email, password);
      } else {
        await signUp(email, password, name);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message || 'Google sign-in failed');
      setGoogleLoading(false);
    }
  };

  const handleContinueWithEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (email.trim()) {
      setError('');
      setStep('credentials');
    }
  };

  const handleStartAuth = (loginMode: boolean) => {
    setIsLogin(loginMode);
    setShowWelcome(false);
    setStep('initial');
    setError('');
  };

  const switchMode = (loginMode: boolean) => {
    setIsLogin(loginMode);
    setError('');
    setStep('initial');
  };

  if (showWelcome) {
    return (
      <WelcomeScreen
        onGoToLogin={() => handleStartAuth(true)}
        onGoToSignUp={() => handleStartAuth(false)}
      />
    );
  }

  return (
    <div
      data-theme="light"
      className="min-h-[100dvh] w-full flex flex-col justify-between antialiased text-[#111111] relative overflow-x-clip"
      style={{
        backgroundColor: '#F7F5EE',
        backgroundImage: 'radial-gradient(rgba(17,17,17,0.08) 1.25px, transparent 1.25px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* Main Centered Ticket-Stub Auth Card */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[440px]">
          {/* Back to Welcome */}
          <button
            type="button"
            onClick={() => setShowWelcome(true)}
            className="mb-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-xs font-black uppercase tracking-wider text-[#111111] hover:bg-[#D4F94E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            Back
          </button>

          {/* Ticket-Stub Container */}
          <div className="bg-white border-2 border-[#111111] shadow-[6px_6px_0_#111111] rounded-3xl overflow-hidden">
            {/* Top Ticket Header */}
            <div className="px-6 pt-6 pb-5 bg-white">
              <div className="flex items-start justify-between gap-3 mb-5">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="EventSync"
                    className="size-12 rounded-2xl border-2 border-[#111111] shadow-[3px_3px_0_#111111] bg-[#F7F5EE] shrink-0"
                  />
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#FF5C39] text-white border-2 border-[#111111] text-[10px] font-black uppercase tracking-wider">
                      {isLogin ? 'ACCESS PASS' : 'NEW MEMBER'}
                    </span>
                    <p className="font-mono text-[10px] font-bold text-[#5A5851] tracking-wider mt-1">
                      EVENTSYNC · #ES-AUTH
                    </p>
                  </div>
                </div>
              </div>

              <h1 className="text-2xl sm:text-[28px] font-black uppercase tracking-tight leading-[1.08] text-[#111111]">
                {isLogin ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="text-xs sm:text-sm font-semibold text-[#5A5851] mt-1.5">
                {isLogin
                  ? 'Events, tasks, tickets & photos synced in one place.'
                  : 'Get started in seconds and sync with Google Calendar.'}
              </p>

              {/* Log In / Sign Up Segmented Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 mt-5 rounded-xl bg-[#EFECE2] border-2 border-[#111111]">
                <button
                  type="button"
                  onClick={() => switchMode(true)}
                  aria-selected={isLogin}
                  className={`py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    isLogin
                      ? 'bg-[#D4F94E] text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111]'
                      : 'text-[#5A5851] hover:text-[#111111] border-2 border-transparent'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode(false)}
                  aria-selected={!isLogin}
                  className={`py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    !isLogin
                      ? 'bg-[#D4F94E] text-[#111111] border-2 border-[#111111] shadow-[2px_2px_0_#111111]'
                      : 'text-[#5A5851] hover:text-[#111111] border-2 border-transparent'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            {/* Perforated Ticket Divider */}
            <div className="ticket-perf bg-white px-6 py-6">
              {error && (
                <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-[#FF5C39] text-white border-2 border-[#111111] shadow-[2px_2px_0_#111111] flex items-start gap-2 text-xs font-bold">
                  <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">error</span>
                  <span className="leading-snug">{error}</span>
                </div>
              )}

              {step === 'initial' ? (
                <>
                  {/* Continue with Google */}
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading}
                    className="w-full h-12 bg-white text-[#111111] rounded-xl border-2 border-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#F7F5EE] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[4px_4px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all flex items-center justify-center gap-2.5 text-sm font-black disabled:opacity-65"
                  >
                    {googleLoading ? (
                      <span className="size-4 border-2 border-[#111111]/30 border-t-[#111111] rounded-full animate-spin" />
                    ) : (
                      <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24">
                        <path
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          fill="#4285F4"
                        />
                        <path
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          fill="#34A853"
                        />
                        <path
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                          fill="#FBBC05"
                        />
                        <path
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                          fill="#EA4335"
                        />
                      </svg>
                    )}
                    <span>{googleLoading ? 'Connecting...' : 'Continue with Google'}</span>
                  </button>

                  {/* Divider */}
                  <div className="flex items-center gap-3 my-5">
                    <div className="flex-1 border-t-2 border-dashed border-[#111111]/30" />
                    <span className="text-[11px] font-black uppercase tracking-widest text-[#5A5851]">or email</span>
                    <div className="flex-1 border-t-2 border-dashed border-[#111111]/30" />
                  </div>

                  {/* Email Form */}
                  <form onSubmit={handleContinueWithEmail} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-black uppercase tracking-wider text-[#5A5851]">
                        Email Address
                      </label>
                      <div className="relative">
                        <span className="material-symbols-outlined text-[18px] text-[#5A5851] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                          mail
                        </span>
                        <input
                          className="w-full h-12 pl-10 pr-4 bg-[#F7F5EE] rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] focus:bg-white focus:shadow-[4px_4px_0_#111111] outline-none text-[#111111] text-[15px] sm:text-sm font-bold placeholder:text-[#8A867C] transition-all"
                          placeholder="you@example.com"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full h-12 bg-[#2563EB] text-white rounded-xl border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:bg-[#1D4ED8] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest"
                    >
                      <span>Continue with Email</span>
                      <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                    </button>
                  </form>
                </>
              ) : (
                /* Step 2: Name (Sign Up) + Password */
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-dashed border-[#111111]/25">
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-[#5A5851]">Continuing as</p>
                      <p className="text-sm font-black text-[#111111] truncate">{email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setStep('initial'); setError(''); }}
                      className="px-2.5 py-1 rounded-lg bg-[#EFECE2] border-2 border-[#111111] text-[10px] font-black uppercase tracking-wider hover:bg-[#D4F94E] shrink-0 transition-colors"
                    >
                      Change
                    </button>
                  </div>

                  {!isLogin && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-black uppercase tracking-wider text-[#5A5851]">
                        Full Name
                      </label>
                      <div className="relative">
                        <span className="material-symbols-outlined text-[18px] text-[#5A5851] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                          person
                        </span>
                        <input
                          className="w-full h-12 pl-10 pr-4 bg-[#F7F5EE] rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] focus:bg-white focus:shadow-[4px_4px_0_#111111] outline-none text-[#111111] text-[15px] sm:text-sm font-bold placeholder:text-[#8A867C] transition-all"
                          placeholder="Your Name"
                          type="text"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required={!isLogin}
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#5A5851]">
                      Password
                    </label>
                    <div className="relative">
                      <span className="material-symbols-outlined text-[18px] text-[#5A5851] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                        lock
                      </span>
                      <input
                        autoFocus
                        className="w-full h-12 pl-10 pr-12 bg-[#F7F5EE] rounded-xl border-2 border-[#111111] shadow-[2px_2px_0_#111111] focus:bg-white focus:shadow-[4px_4px_0_#111111] outline-none text-[#111111] text-[15px] sm:text-sm font-bold placeholder:text-[#8A867C] transition-all"
                        placeholder={isLogin ? 'Enter password' : 'Min. 6 characters'}
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isLogin ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        minLength={6}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 size-8 rounded-lg flex items-center justify-center text-[#5A5851] hover:text-[#111111] hover:bg-[#EFECE2] transition-colors"
                      >
                        <span className="material-symbols-outlined text-[19px]">
                          {showPassword ? 'visibility' : 'visibility_off'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full h-12 bg-[#2563EB] text-white rounded-xl border-2 border-[#111111] shadow-[4px_4px_0_#111111] hover:bg-[#1D4ED8] hover:-translate-x-[1px] hover:-translate-y-[1px] hover:shadow-[5px_5px_0_#111111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest disabled:opacity-65 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <span className="size-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    ) : (
                      <>
                        <span>{isLogin ? 'Log In' : 'Create Account'}</span>
                        <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>

            {/* Bottom Barcode Strip */}
            <div className="px-6 py-3 bg-[#EFECE2] border-t-2 border-[#111111] flex items-center justify-between gap-4">
              <div className="barcode-h h-5 flex-1 max-w-[130px] opacity-80" />
              <span className="text-[10px] font-black uppercase tracking-widest text-[#5A5851]">
                Google Sync Ready
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="py-5 px-6 text-center pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <p className="text-[#5A5851] text-xs font-semibold">
          By continuing, you agree to our{' '}
          <a href="#" onClick={(e) => e.preventDefault()} className="text-[#2563EB] font-bold hover:underline">
            Terms
          </a>{' '}
          and{' '}
          <a href="#" onClick={(e) => e.preventDefault()} className="text-[#2563EB] font-bold hover:underline">
            Privacy Policy
          </a>
          .
        </p>
      </footer>
    </div>
  );
};

export default LoginScreen;
