import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Bus, MapPin, ArrowRight, Navigation, Zap, Shield, Wifi } from 'lucide-react';
import { motion } from 'framer-motion';
import SpaceBackground from '@/components/SpaceBackground';

export default function Login() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { signIn, signUp, user, role, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const searchParams = new URLSearchParams(window.location.search);
  const loginRole = searchParams.get('role') || 'student';
  const isDriver = loginRole === 'driver';

  const getRedirectPathAfterSignIn = async () => {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;

    if (!userId) return '/map';

    const { data } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId);

    const roles = data?.map((row) => row.role) ?? [];

    if (roles.includes('super_admin') || roles.includes('admin')) return '/admin';
    if (roles.includes('driver')) return '/driver';
    return '/map';
  };

  useEffect(() => {
    if (authLoading || !user || !role) return;

    const redirectPath = role === 'super_admin' || role === 'admin'
      ? '/admin'
      : role === 'driver'
        ? '/driver'
        : '/map';

    navigate(redirectPath, { replace: true });
  }, [authLoading, user, role, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (isSignUp) {
      const { error } = await signUp(email, password, fullName);
      if (error) {
        toast.error(error.message);
      } else {
        toast.success('Account created! Check your email to verify.');
      }
    } else {
      const { error } = await signIn(email, password);
      if (error) {
        toast.error(error.message);
      } else {
        // Immediately request location permission on successful sign-in
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            () => {},
            () => {},
            { enableHighAccuracy: true, timeout: 5000 }
          );
        }
        const redirectPath = await getRedirectPathAfterSignIn();
        navigate(redirectPath, { replace: true });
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
          {/* Logo */}
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.2 }}
            className="relative mx-auto mb-10 w-24 h-24"
          >
            {/* Floating location pin centered above bus icon */}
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

          {/* Feature pills */}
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
              {/* Floating pin on mobile */}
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
          <div className="rounded-3xl bg-white/[0.03] border border-white/[0.06] backdrop-blur-sm p-8 shadow-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-white mb-1">
              {isSignUp ? 'Create Account' : isDriver ? 'Driver Sign In' : 'Welcome Back'}
            </h2>
            <p className="text-white/40 mb-7 text-sm">
              {isSignUp
                ? isDriver ? 'Sign up as a driver' : 'Sign up to track your campus buses'
                : isDriver ? 'Sign in to your driver account' : 'Sign in to your account'}
            </p>

            <form onSubmit={handleSubmit} className="space-y-4">
              {isSignUp && (
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-white/60 text-xs font-medium uppercase tracking-wider">Full Name</Label>
                  <Input
                    id="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Mahir Islam"
                    className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all"
                    required
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-white/60 text-xs font-medium uppercase tracking-wider">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-white/60 text-xs font-medium uppercase tracking-wider">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-12 rounded-xl bg-white/[0.06] border-white/[0.1] text-white placeholder:text-white/25 focus:border-[hsl(var(--primary))] focus:ring-[hsl(var(--primary)/0.3)] transition-all pr-12"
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
              </div>

              {!isSignUp && (
                <div className="text-right -mt-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!email) {
                        toast.error('প্রথমে আপনার ইমেইল দিন');
                        return;
                      }
                      const { error } = await supabase.auth.resetPasswordForEmail(email, {
                        redirectTo: `${window.location.origin}/reset-password`,
                      });
                      if (error) toast.error(error.message);
                      else toast.success('পাসওয়ার্ড রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে!');
                    }}
                    className="text-xs text-[hsl(var(--primary))] hover:text-[hsl(var(--accent))] transition-colors"
                  >
                    পাসওয়ার্ড ভুলে গেছেন?
                  </button>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-semibold text-base hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300 border-0 mt-2"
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

            <p className="mt-6 text-center text-white/40 text-sm">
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
    </div>
  );
}
