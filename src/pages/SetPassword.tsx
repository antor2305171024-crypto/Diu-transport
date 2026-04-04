import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Eye, EyeOff, Lock, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import SpaceBackground from '@/components/SpaceBackground';

function PasswordStrength({ password }: { password: string }) {
  const strength = useMemo(() => {
    if (!password) return { level: 0, label: '', color: '' };
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { level: 1, label: 'Weak', color: 'bg-red-500' };
    if (score <= 2) return { level: 2, label: 'Fair', color: 'bg-orange-500' };
    if (score <= 3) return { level: 3, label: 'Good', color: 'bg-yellow-500' };
    if (score <= 4) return { level: 4, label: 'Strong', color: 'bg-emerald-400' };
    return { level: 5, label: 'Very Strong', color: 'bg-emerald-500' };
  }, [password]);

  if (!password) return null;
  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= strength.level ? strength.color : 'bg-white/10'}`} />
        ))}
      </div>
      <p className={`text-xs ${strength.level <= 1 ? 'text-red-400' : strength.level <= 2 ? 'text-orange-400' : strength.level <= 3 ? 'text-yellow-400' : 'text-emerald-400'}`}>
        {strength.label}
      </p>
    </div>
  );
}

export default function SetPassword() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { user, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('পাসওয়ার্ড মিলছে না');
      return;
    }
    setLoading(true);
    try {
      // Set password on the auth user
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        toast.error('পাসওয়ার্ড সেট করতে সমস্যা: ' + updateError.message);
        setLoading(false);
        return;
      }
      // Mark has_password in profiles
      if (user) {
        await supabase.from('profiles').update({ has_password: true } as any).eq('user_id', user.id);
      }
      await refreshProfile();
      toast.success('পাসওয়ার্ড সফলভাবে সেট করা হয়েছে!');
      navigate('/', { replace: true });
    } catch {
      toast.error('পাসওয়ার্ড সেট করতে সমস্যা হয়েছে');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <SpaceBackground />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md p-6 relative z-10"
      >
        <div className="rounded-3xl bg-white/[0.03] border border-white/[0.06] backdrop-blur-sm p-8 shadow-2xl">
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[hsl(var(--primary))] to-[hsl(var(--accent))] flex items-center justify-center">
              <Lock className="w-8 h-8 text-white" />
            </div>
          </div>
          <h2 className="text-2xl font-bold text-white text-center mb-2">পাসওয়ার্ড সেট করুন</h2>
          <p className="text-white/40 text-center text-sm mb-6">
            নিরাপত্তার জন্য একটি পাসওয়ার্ড সেট করুন। পরবর্তীতে লগইন করতে এই পাসওয়ার্ড প্রয়োজন হবে।
          </p>

          <form onSubmit={handleSetPassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-white/60 text-xs font-medium uppercase tracking-wider">নতুন পাসওয়ার্ড</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] pr-12"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--primary))] hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              <PasswordStrength password={password} />
            </div>

            <div className="space-y-1.5">
              <Label className="text-white/60 text-xs font-medium uppercase tracking-wider">পাসওয়ার্ড নিশ্চিত করুন</Label>
              <Input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                minLength={6}
                className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)]"
                required
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-semibold text-base hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300 border-0 mt-2"
            >
              {loading ? (
                <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full" />
              ) : (
                <>
                  পাসওয়ার্ড সেট করুন
                  <ArrowRight className="ml-2 w-5 h-5" />
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={() => signOut()}
              className="w-full text-center text-white/40 hover:text-white/60 text-xs mt-3 transition-colors"
            >
              অন্য অ্যাকাউন্ট ব্যবহার করুন
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
