import { useState, type FormEvent } from 'react';
import { Check, ChefHat, Lock } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface ResetPasswordPageProps {
  onComplete: () => void;
}

export function ResetPasswordPage({ onComplete }: ResetPasswordPageProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) throw updateErr;
      setDone(true);
      if (window.location.hash.includes('type=recovery')) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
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
              Reset Password
            </h1>
            <p className="text-[12.5px] text-[#7A7267]">
              Choose a new password for your OneStopMealPrep account
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] px-3.5 py-2.5 text-[13px] text-[#991B1B]">
            {error}
          </div>
        )}

        {done ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[#ECFCCB] border border-[#BEF264] px-3.5 py-3 text-[13.5px] text-[#365314] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>Your password has been updated!</span>
            </div>
            <button
              type="button"
              onClick={onComplete}
              className="w-full h-10 rounded-xl bg-[#4D7C0F] hover:bg-[#3F660C] text-[#FFFFFF] text-[14px] font-semibold transition-colors"
            >
              Continue to My Kitchen
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                New Password
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7A7267] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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

            <label className="block space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#575148]">
                Confirm New Password
              </span>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7A7267] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D0C6B4] bg-[#FFFFFF] text-[14px] text-[#1C1A17] focus:border-[#4D7C0F] focus:outline-none"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-xl bg-[#4D7C0F] hover:bg-[#3F660C] text-[#FFFFFF] text-[14px] font-semibold transition-colors disabled:opacity-60"
            >
              {loading ? 'Updating…' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
