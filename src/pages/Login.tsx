import { useEffect, useState, useMemo } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { MapPin, ArrowRight, Navigation, Zap, Shield, Wifi } from 'lucide-react';
import { motion } from 'framer-motion';
import SpaceBackground from '@/components/SpaceBackground';
import HelpChat from '@/components/HelpChat';
import { getDefaultRouteForRole } from '@/lib/authRouting';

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

export default function Login() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const { signIn, signUp, user, role, hasPassword, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(window.location.search);
  const loginRole = searchParams.get('role') || 'student';
  const isDriver = loginRole === 'driver';

  // Email suggestion logic
  useEffect(() => {
    if (email && !email.includes('@') && email.length > 2) {
      setEmailSuggestion(`${email}@diu.edu.bd`);
    } else {
      setEmailSuggestion('');
    }
  }, [email]);

  useEffect(() => {
    if (authLoading || !user || !role) return;
    if (hasPassword === false) {
      navigate('/set-password', { replace: true });
      return;
    }
    navigate(getDefaultRouteForRole(role), { replace: true });
  }, [authLoading, user, role, hasPassword, navigate]);

  const handleGoogleSignIn = async () => {
    if (!isSignUp) {
      // For login mode, Google button should just select the account
      // After OAuth, the auth state change will handle redirect to verify-password
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) {
        toast.error('Google sign-in failed: ' + error.message);
      }
    } catch {
      toast.error('Google sign-in failed');
    }
    setLoading(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      toast.error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');
      return;
    }
    setLoading(true);

    if (isSignUp) {
      // Check if email already exists
      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', email)
        .maybeSingle();

      if (existingProfile) {
        toast.error('এই জিমেইলটি ইতিমধ্যে নিবন্ধিত, দয়া করে লগইন করুন।');
        setLoading(false);
        return;
      }

      const { error } = await signUp(email, password, fullName);
      if (error) {
        toast.error(error.message);
      } else {
        // Mark has_password for email signup users
        // The trigger creates the profile, we need to update it after a short delay
        setTimeout(async () => {
          const { data: { user: newUser } } = await supabase.auth.getUser();
          if (newUser) {
            await supabase.from('profiles').update({ has_password: true } as any).eq('user_id', newUser.id);
          }
        }, 1000);
        toast.success('অ্যাকাউন্ট তৈরি হয়েছে! এখন সাইন ইন করুন।');
      }
    } else {
      const { error } = await signIn(email, password);
      if (error) {
        // Check if the email exists at all
        const { data: existingProfile } = await supabase
          .from('profiles')
          .select('id')
          .eq('email', email)
          .maybeSingle();

        if (!existingProfile) {
          toast.error('এই জিমেইল দিয়ে কোনো অ্যাকাউন্ট নেই, আগে রেজিস্ট্রেশন সম্পন্ন করুন।');
        } else {
          toast.error('ভুল পাসওয়ার্ড, আবার চেষ্টা করুন।');
        }
      } else {
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(() => {}, () => {}, {
            enableHighAccuracy: true,
            timeout: 5000,
          });
        }
      }
    }
    setLoading(false);
  };

  const features = [
    { icon: Navigation, label: 'Live GPS Tracking', color: 'from-emerald-400 to-teal-500' },
    { icon: Zap, label: 'Instant ETA', color: 'from-amber-400 to-orange-500' },
    { icon: Shield, label: 'Safe & Secure', color: 'from-violet-400 to-purple-600' },
    { icon: Wifi, label: 'Real-time Updates', color: 'from-sky-400 to-blue-600' },
  ];

  return (
    <div className="min-h-screen flex relative overflow-hidden">
      <SpaceBackground />

      {/* Left - Branding (desktop) */}
      <div className="hidden lg:flex lg:w-1/2 relative items-center justify-center p-12">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 text-center max-w-lg"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.2 }}
            className="relative mx-auto mb-10 w-24 h-24"
          >
            <motion.div
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-14 left-1/2 -translate-x-1/2 w-12 h-12 rounded-2xl bg-gradient-to-br from-[hsl(var(--primary)/0.15)] to-[hsl(var(--accent)/0.1)] border border-white/[0.06] flex items-center justify-center backdrop-blur-sm"
            >
              <MapPin className="w-5 h-5 text-[hsl(var(--primary))]" />
            </motion.div>
            <div className="relative w-36 h-36 rounded-[2rem] bg-[#0a1628]/60 flex items-center justify-center shadow-2xl">
              <img src="/university-bus.png" alt="UniTrack" className="w-24 h-24 object-contain opacity-80" />
            </div>
          </motion.div>

          <h1 className="text-5xl font-extrabold text-white mb-4 tracking-tight">
            Uni<span className="bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] bg-clip-text text-transparent">Track</span>
          </h1>
          <p className="text-white/50 text-lg leading-relaxed mb-12">
            Smart university bus tracking with real-time seat availability and AI-powered arrival predictions
          </p>

          <div className="grid grid-cols-2 gap-3">
            {features.map((f, i) => (
              <motion.div
                key={f.label}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 + i * 0.1, duration: 0.5 }}
                className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.06] border border-white/[0.08] backdrop-blur-sm"
              >
                <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${f.color} flex items-center justify-center flex-shrink-0`}>
                  <f.icon className="w-4 h-4 text-white" />
                </div>
                <span className="text-white/70 text-sm font-medium">{f.label}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Right - Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <motion.div
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="w-full max-w-md"
        >
          {/* Mobile logo */}
          <div className="lg:hidden flex flex-col items-center mb-10 relative">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 15 }}
              className="relative w-16 h-16 mb-4"
            >
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute -top-10 inset-x-0 mx-auto w-8 h-8 rounded-xl bg-gradient-to-br from-[hsl(var(--primary)/0.15)] to-[hsl(var(--accent)/0.1)] border border-white/[0.06] flex items-center justify-center backdrop-blur-sm"
              >
                <MapPin className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
              </motion.div>
              <div className="relative w-16 h-16 rounded-2xl bg-[#0a1628]/60 flex items-center justify-center shadow-xl">
                <img src="/university-bus.png" alt="UniTrack" className="w-12 h-12 object-contain opacity-80" />
              </div>
            </motion.div>
            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.5 }}
              className="text-2xl font-bold text-white"
            >
              Uni<span className="bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] bg-clip-text text-transparent">Track</span>
            </motion.h1>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3, duration: 0.5 }}
              className="text-white/40 text-sm mt-1 text-center"
            >
              Smart university bus tracking
            </motion.p>
          </div>

          {/* Form card */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] backdrop-blur-sm p-5 sm:p-6 shadow-2xl">
            <h2 className="text-xl sm:text-2xl font-bold text-white mb-0.5">
              {isSignUp ? 'Create Account' : isDriver ? 'Driver Sign In' : 'Welcome Back'}
            </h2>
            <p className="text-white/40 mb-5 text-xs">
              {isSignUp
                ? isDriver ? 'Sign up as a driver' : 'Sign up to track your campus buses'
                : isDriver ? 'Sign in to your driver account' : 'Sign in to your account'}
            </p>

            {/* Google Sign In */}
            <Button
              type="button"
              variant="outline"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white text-sm hover:bg-white/[0.1] mb-4 flex items-center justify-center gap-2.5"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
              </svg>
              Continue with Google
            </Button>

            <div className="flex items-center gap-3 mb-4">
              <div className="flex-1 h-px bg-white/[0.08]" />
              <span className="text-white/30 text-xs uppercase tracking-wider">or</span>
              <div className="flex-1 h-px bg-white/[0.08]" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {isSignUp && (
                <div className="space-y-1">
                  <Label htmlFor="name" className="text-white/60 text-xs font-medium uppercase tracking-wider">Full Name</Label>
                  <Input
                    id="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Mahir Islam"
                    className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white text-sm placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all"
                    required
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label htmlFor="email" className="text-white/60 text-xs font-medium uppercase tracking-wider">Email</Label>
                <div className="relative">
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@diu.edu.bd"
                    className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white text-sm placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all"
                    required
                  />
                </div>
                {emailSuggestion && (
                  <button
                    type="button"
                    onClick={() => { setEmail(emailSuggestion); setEmailSuggestion(''); }}
                    className="text-xs text-[hsl(var(--primary))] hover:text-[hsl(var(--accent))] transition-colors mt-0.5"
                  >
                    Did you mean <span className="font-semibold">{emailSuggestion}</span>?
                  </button>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="password" className="text-white/60 text-xs font-medium uppercase tracking-wider">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    minLength={6}
                    className="h-10 rounded-xl bg-white/[0.06] border-white/[0.1] text-white text-sm placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all pr-12"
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

              {!isSignUp && (
                <div className="text-right -mt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!email) {
                        toast.error('Please enter your email first');
                        return;
                      }
                      const { error } = await supabase.auth.resetPasswordForEmail(email, {
                        redirectTo: `${window.location.origin}/reset-password`,
                      });
                      if (error) toast.error(error.message);
                      else toast.success('Password reset link sent to your email!');
                    }}
                    className="text-xs text-[hsl(var(--primary))] hover:text-[hsl(var(--accent))] transition-colors"
                  >
                    Forgot Password?
                  </button>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-semibold text-sm hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300 border-0 mt-1"
              >
                {loading ? (
                  <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }} className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full" />
                ) : (
                  <>
                    {isSignUp ? 'Create Account' : 'Sign In'}
                    <ArrowRight className="ml-2 w-5 h-5" />
                  </>
                )}
              </Button>
            </form>

            <p className="mt-4 text-center text-white/40 text-xs">
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                onClick={() => setIsSignUp(!isSignUp)}
                className="text-[hsl(var(--primary))] font-semibold hover:text-[hsl(var(--accent))] transition-colors"
              >
                {isSignUp ? 'Sign In' : 'Sign Up'}
              </button>
            </p>
          </div>

          {/* Mobile features */}
          <div className="lg:hidden flex flex-wrap justify-center gap-2 mt-6">
            {features.map((f, i) => (
              <motion.div
                key={f.label}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.3 + i * 0.08 }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.08]"
              >
                <f.icon className="w-3 h-3 text-[hsl(var(--primary))]" />
                <span className="text-white/50 text-xs">{f.label}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
      <HelpChat />
    </div>
  );
}
