import { forwardRef } from 'react';
import { motion } from 'framer-motion';
import { MapPin } from 'lucide-react';
import earthImg from '@/assets/earth.png';
import cloudsImg from '@/assets/earth-clouds.png';

function BangladeshPin() {
  return (
    <motion.div
      className="absolute z-10"
      style={{ top: '38%', left: '62%' }}
      initial={{ scale: 0, y: 10 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ delay: 1.5, type: 'spring', stiffness: 200, damping: 12 }}
    >
      <motion.div
        className="absolute -inset-3 rounded-full"
        style={{ background: 'radial-gradient(circle, hsl(var(--primary) / 0.4), transparent 70%)' }}
        animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="relative w-6 h-6 flex items-center justify-center">
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <MapPin className="w-5 h-5 text-[hsl(var(--primary))] drop-shadow-[0_0_6px_hsl(var(--primary)/0.8)]" fill="hsl(var(--primary))" />
        </motion.div>
      </div>
    </motion.div>
  );
}

const EarthGlobe = forwardRef<HTMLDivElement, { size?: 'normal' | 'tiny' }>(function EarthGlobe({ size = 'normal' }, ref) {
  const isTiny = size === 'tiny';
  const sizeClass = isTiny
    ? 'w-[38px] h-[38px]'
    : 'w-[100px] h-[100px] sm:w-[120px] sm:h-[120px] lg:w-[150px] lg:h-[150px]';

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1, y: [0, isTiny ? -4 : -10, 0] }}
      transition={{
        opacity: { duration: 0.8, delay: 0.3 },
        scale: { duration: 0.8, delay: 0.3 },
        y: { duration: isTiny ? 6 : 10, repeat: Infinity, ease: 'easeInOut' },
      }}
      className={`relative ${sizeClass}`}
    >
      {/* Atmospheric glow */}
      <div className="absolute -inset-6 rounded-full bg-[hsl(210,80%,40%/0.18)] blur-3xl" />
      <div className="absolute -inset-12 rounded-full bg-[hsl(210,80%,40%/0.08)] blur-[60px]" />

      {/* Night-side shadow */}
      <div
        className="absolute inset-0 rounded-full z-[3] pointer-events-none"
        style={{
          background: 'linear-gradient(120deg, transparent 30%, rgba(0,0,0,0.35) 50%, rgba(0,0,0,0.7) 75%, rgba(0,0,0,0.85) 100%)',
        }}
      />

      {/* Earth globe - slow rotation */}
      <motion.img
        src={earthImg}
        alt=""
        className="absolute inset-0 w-full h-full rounded-full object-cover drop-shadow-[0_0_40px_hsl(210,80%,40%/0.25)]"
        animate={{ rotate: 360 }}
        transition={{ duration: 90, repeat: Infinity, ease: 'linear' }}
      />

      {/* Cloud layer */}
      <motion.img
        src={cloudsImg}
        alt=""
        className="absolute inset-0 w-full h-full rounded-full object-cover opacity-40 mix-blend-screen"
        animate={{ rotate: -360 }}
        transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}
      />

      {/* Atmosphere rim */}
      <div className="absolute inset-0 rounded-full shadow-[inset_-10px_-5px_25px_hsl(210,80%,50%/0.12),inset_4px_2px_15px_hsl(220,60%,70%/0.08)] z-[2]" />

      {/* Bangladesh pin — hidden on tiny */}
      {!isTiny && <BangladeshPin />}
    </motion.div>
  );
});

export default EarthGlobe;
