import { useState, type FormEvent } from 'react';
import { ChefHat, KeyRound, Lock, Mail, Sparkles } from 'lucide-react';
import { setPendingInviteCode } from '../lib/api';
import { supabase } from '../lib/supabase';

const googleAuthEnabled = import.meta.env.VITE_ENABLE_GOOGLE_AUTH === 'true';

export function AuthPage() {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (mode === 'signin') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
      } else if (mode === 'signup') {
        const cleanInvite = inviteCode.trim().toUpperCase();
        if (cleanInvite) {
          setPendingInviteCode(cleanInvite);
        } else {
          setPendingInviteCode(null);
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            ...(cleanInvite ? { data: { invite_code: cleanInvite } } : {}),
          },
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setInfo('Check your email for a confirmation link to finish creating your account.');
        }
      } else {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: window.location.origin },
        );
        if (resetErr) throw resetErr;
        setInfo('Password reset link sent! Check your email inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    if (!supabase) return;
    setError(null);
    setLoading(true);
    try {
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1A17] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-[#FFFFFF] border border-[#E4DDD0] rounded-2xl shadow-[0_10px_30px_rgba(28,26,23,0.08)] p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#4D7C0F] text-[#FFFFFF] flex items-center justify-center shadow-sm shrink-0">
            <ChefHat className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-[#1C1A17]">
              OneStopMealPrep
            </h1>
            <p className="text-[12.5px] text-[#6B6358]">
              Indian Kitchen &amp; Meal Co-pilot — synced across devices
            </p>
          </div>
        </div>

        <div className="flex rounded-xl bg-[#FAF7F2] border border-[#E4DDD0] p-1">
          {mode === 'signup' && (
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                Household Invite Code <span className="text-[#6B6358] font-normal">(optional)</span>
              </span>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code to join an existing household"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setInfo(null);
            }}
            className={`flex-1 py-2 text-[13px] font-semibold rounded-lg transition-colors ${
              mode === 'signin'
                ? 'bg-[#FFFFFF] text-[#1C1A17] shadow-sm'
                : 'text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Sign In
          </button>
          {mode === 'signup' && (
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                Household Invite Code <span className="text-[#6B6358] font-normal">(optional)</span>
              </span>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code to join an existing household"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setInfo(null);
            }}
            className={`flex-1 py-2 text-[13px] font-semibold rounded-lg transition-colors ${
              mode === 'signup'
                ? 'bg-[#FFFFFF] text-[#1C1A17] shadow-sm'
                : 'text-[#575148] hover:text-[#1C1A17]'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] px-3.5 py-2.5 text-[13px] text-[#991B1B]">
            {error}
          </div>
        )}

        {info && (
          <div className="rounded-xl bg-[#ECFCCB] border border-[#BEF264] px-3.5 py-2.5 text-[13px] text-[#365314]">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#575148]">Email</span>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
              />
            </div>
          </label>

          {mode !== 'forgot' && (
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-[#575148]">Password</span>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setInfo(null);
                    }}
                    className="text-[12px] font-medium text-[#4D7C0F] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>
          )}

          {mode === 'signup' && (
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                Household Invite Code <span className="text-[#6B6358] font-normal">(optional)</span>
              </span>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code to join an existing household"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 rounded-xl bg-[#4D7C0F] hover:bg-[#3F660C] text-[#FFFFFF] text-[14px] font-semibold transition-colors disabled:opacity-60"
          >
            {loading
              ? 'Please wait…'
              : mode === 'signin'
                ? 'Sign In to My Kitchen'
                : mode === 'signup'
                  ? 'Create Kitchen Account'
                  : 'Send Reset Link'}
          </button>

          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className="w-full text-center text-[12.5px] font-medium text-[#575148] hover:text-[#1C1A17]"
            >
              Back to Sign In
            </button>
          )}
        </form>

        {googleAuthEnabled && (
          <>
            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#E4DDD0] w-full" />
              <span className="bg-[#FFFFFF] px-3 text-[11.5px] text-[#6B6358] uppercase tracking-wider shrink-0">
                or
              </span>
              <div className="border-t border-[#E4DDD0] w-full" />
            </div>

            {mode === 'signup' && (
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                Household Invite Code <span className="text-[#6B6358] font-normal">(optional)</span>
              </span>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#6B6358] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Enter code to join an existing household"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] font-mono-data text-[13.5px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full h-10 rounded-xl bg-[#FAF7F2] hover:bg-[#F2ECE1] border border-[#D0C6B4] text-[#1C1A17] text-[13.5px] font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 text-[#4D7C0F]" />
              <span>Continue with Google</span>
            </button>
          </>
        )}

        <p className="text-[11.5px] text-[#6B6358] text-center leading-relaxed">
          Your pantry, recipes, meal plans, and shopping lists are private to your household and encrypted in transit.
        </p>
      </div>
    </div>
  );
}
