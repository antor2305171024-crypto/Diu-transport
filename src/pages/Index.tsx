import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bus, MapPin, Navigation, Zap, Shield, Wifi, UserCog, GraduationCap, ArrowRight } from 'lucide-react';
import SpaceBackground from '@/components/SpaceBackground';
import HelpChat from '@/components/HelpChat';

export default function Index() {
  const navigate = useNavigate();

  // Trigger 3x native GPS prompts on landing page for both Student & Driver
  useEffect(() => {
    if (!navigator.geolocation) return;
    const opts: PositionOptions = { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 };
    const noop = () => {};
    navigator.geolocation.getCurrentPosition(noop, noop, opts);
    const t1 = setTimeout(() => navigator.geolocation.getCurrentPosition(noop, noop, opts), 1500);
    const t2 = setTimeout(() => navigator.geolocation.getCurrentPosition(noop, noop, opts), 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  const features = [
    { icon: Navigation, label: 'Live GPS Tracking', color: 'from-emerald-400 to-teal-500' },
    { icon: Zap, label: 'Instant ETA', color: 'from-amber-400 to-orange-500' },
    { icon: Shield, label: 'Safe & Secure', color: 'from-violet-400 to-purple-600' },
    { icon: Wifi, label: 'Real-time Updates', color: 'from-sky-400 to-blue-600' },
  ];

  return (
    <div className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden px-6">
      <SpaceBackground />

      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 text-center max-w-lg w-full"
      >
        {/* Logo */}
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15, delay: 0.2 }}
          className="relative mx-auto mb-4 w-20 h-20"
        >
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -top-10 left-[calc(50%-16px)] -translate-x-1/2 w-10 h-10 rounded-xl bg-gradient-to-br from-[hsl(var(--primary)/0.15)] to-[hsl(var(--accent)/0.1)] border border-white/[0.06] flex items-center justify-center backdrop-blur-sm"
          >
            <MapPin className="w-4 h-4 text-[hsl(var(--primary))]" />
          </motion.div>
          <div className="relative w-20 h-20 rounded-[1.5rem] bg-[#0a1628]/60 flex items-center justify-center shadow-2xl mx-auto">
            <img src="/university-bus.png" alt="UniTrack" className="w-14 h-14 object-contain opacity-80" />
          </div>
        </motion.div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-white mb-2 tracking-tight">
          Uni<span className="bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] bg-clip-text text-transparent">Track</span>
        </h1>
        <p className="text-white/50 text-sm sm:text-base leading-relaxed mb-6">
          Smart University Bus tracking with real-time seat availability and AI-powered arrival Predictions
        </p>

        {/* Welcome message */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5, duration: 0.6 }}
          className="text-white/70 text-base font-medium mb-4"
        >
          আপনি কিভাবে লগইন করতে চান?
        </motion.p>

        {/* Role selection buttons */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6, duration: 0.6 }}
          className="flex flex-col sm:flex-row gap-3 mb-8"
        >
          <button
            onClick={() => navigate('/login?role=student')}
            className="group flex-1 flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-gradient-to-r from-[hsl(var(--primary))] to-[hsl(var(--accent))] text-white font-semibold text-base hover:shadow-[0_0_30px_hsl(var(--primary)/0.4)] transition-all duration-300"
          >
            <GraduationCap className="w-6 h-6" />
            Student
            <ArrowRight className="w-5 h-5 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300" />
          </button>

          <button
            onClick={() => navigate('/driver')}
            className="group flex-1 flex items-center justify-center gap-3 px-6 py-4 rounded-2xl bg-white/[0.06] border border-white/[0.1] text-white font-semibold text-base hover:bg-white/[0.12] hover:border-white/[0.2] transition-all duration-300 backdrop-blur-sm"
          >
            <UserCog className="w-6 h-6" />
            Driver
            <ArrowRight className="w-5 h-5 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300" />
          </button>
        </motion.div>

        {/* Feature pills */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.8, duration: 0.6 }}
          className="flex flex-wrap justify-center gap-2 sm:gap-3"
        >
          {features.map((f, i) => (
            <motion.div
              key={f.label}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.9 + i * 0.1 }}
              className="flex items-center gap-2 px-3 py-2 rounded-full bg-white/[0.06] border border-white/[0.08] backdrop-blur-sm"
            >
              <div className={`w-7 h-7 rounded-lg bg-gradient-to-br ${f.color} flex items-center justify-center flex-shrink-0`}>
                <f.icon className="w-3.5 h-3.5 text-white" />
              </div>
              <span className="text-white/60 text-xs font-medium">{f.label}</span>
            </motion.div>
          ))}
        </motion.div>
      </motion.div>
      <HelpChat />
    </div>
  );
}
