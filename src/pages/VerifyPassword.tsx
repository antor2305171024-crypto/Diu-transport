import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Eye, EyeOff, ShieldCheck, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import SpaceBackground from '@/components/SpaceBackground';
import { getDefaultRouteForRole } from '@/lib/authRouting';

export default function VerifyPassword() {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    setLoading(true);
    try {
      // Sign out the OAuth session first, then sign in with password
      await supabase.auth.signOut();
      const { error } = await supabase.auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (error) {
        toast.error('পাসওয়ার্ড ভুল হয়েছে, আবার চেষ্টা করুন');
        // Re-sign in with OAuth silently won't work, user needs to re-enter
        setLoading(false);
        return;
      }
      toast.success('সফলভাবে যাচাই হয়েছে!');
      navigate(getDefaultRouteForRole(role ?? 'student'), { replace: true });
    } catch {
      toast.error('যাচাই করতে সমস্যা হয়েছে');
    }
    setLoading(false);
  };

  const handleCancel = async () => {
    await signOut();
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
              <ShieldCheck className="w-8 h-8 text-white" />
            </div>
          </div>
          <h2 className="text-2xl font-bold text-white text-center mb-2">পাসওয়ার্ড যাচাই</h2>
          <p className="text-white/40 text-center text-sm mb-6">
            নিরাপত্তার জন্য আপনার পাসওয়ার্ড দিন
          </p>

          {user?.email && (
            <div className="flex items-center gap-3 mb-5 px-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.08]">
              {user.user_metadata?.avatar_url && (
                <img src={user.user_metadata.avatar_url} alt="" className="w-8 h-8 rounded-full" />
              )}
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">{user.user_metadata?.full_name || user.email}</p>
                <p className="text-white/40 text-xs truncate">{user.email}</p>
              </div>
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-white/60 text-xs font-medium uppercase tracking-wider">পাসওয়ার্ড</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] pr-12"
                  required
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--primary))] hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-semibold text-base hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300 border-0"
            >
              {loading ? (
                <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full" />
              ) : (
                <>
                  যাচাই করুন
                  <ArrowRight className="ml-2 w-5 h-5" />
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={handleCancel}
              className="w-full text-center text-white/40 text-sm hover:text-white/60 transition-colors mt-2"
            >
              বাতিল করুন
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
