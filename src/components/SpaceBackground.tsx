import { useRef } from 'react';
import { motion } from 'framer-motion';
import earthImg from '@/assets/earth.png';
import cloudsImg from '@/assets/earth-clouds.png';
import { MapPin } from 'lucide-react';

function Stars({ count = 120 }: { count?: number }) {
  const stars = useRef(
    Array.from({ length: count }, () => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 2.5 + 0.5,
      opacity: Math.random() * 0.5 + 0.5,
      twinkle: Math.random() * 2 + 1.5,
      delay: Math.random() * 5,
    }))
  ).current;

  return (
    <div className="absolute inset-0">
      {stars.map((star, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full bg-white"
          style={{
            left: `${star.x}%`,
            top: `${star.y}%`,
            width: star.size,
            height: star.size,
          }}
          animate={{ opacity: [star.opacity, star.opacity * 0.3, star.opacity] }}
          transition={{
            duration: star.twinkle,
            repeat: Infinity,
            delay: star.delay,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}

function ShootingStar() {
  return (
    <motion.div
      className="absolute w-[2px] h-[2px] bg-white rounded-full"
      style={{ top: '15%', left: '80%' }}
      initial={{ opacity: 0, x: 0, y: 0 }}
      animate={{
        opacity: [0, 1, 1, 0],
        x: [0, -200, -350],
        y: [0, 120, 200],
      }}
      transition={{
        duration: 1.5,
        repeat: Infinity,
        repeatDelay: 8,
        ease: 'easeOut',
      }}
    >
      <div className="absolute top-0 left-0 w-[60px] h-[1px] bg-gradient-to-l from-white/80 to-transparent origin-right -translate-x-full" />
    </motion.div>
  );
}

function BangladeshPin() {
  // Bangladesh is roughly at lat 23.7, lng 90.4
  // On a globe image, we position the pin relative to the Earth container
  // Bangladesh is in South Asia — roughly 58% from left, 42% from top on a front-facing globe view
  return (
    <motion.div
      className="absolute z-10"
      style={{ top: '38%', left: '62%' }}
      initial={{ scale: 0, y: 10 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ delay: 1.5, type: 'spring', stiffness: 200, damping: 12 }}
    >
      {/* Pulse ring */}
      <motion.div
        className="absolute -inset-3 rounded-full"
        style={{ background: 'radial-gradient(circle, hsl(var(--primary) / 0.4), transparent 70%)' }}
        animate={{ scale: [1, 1.8, 1], opacity: [0.6, 0, 0.6] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />
      {/* Pin icon */}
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

export default function SpaceBackground() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden">
      {/* Deep space gradient — night mode */}
      <div className="absolute inset-0 bg-gradient-to-b from-[hsl(230,25%,3%)] via-[hsl(225,30%,5%)] to-[hsl(220,35%,3%)]" />

      {/* Rotating space layer */}
      <motion.div
        className="absolute inset-[-20%]"
        animate={{ rotate: 360 }}
        transition={{ duration: 180, repeat: Infinity, ease: 'linear' }}
      >
        {/* Stars */}
        <Stars count={180} />

        {/* Shooting star */}
        <ShootingStar />

      {/* Nebula glow — subtle */}
        <div className="absolute top-[10%] right-[5%] w-[300px] h-[300px] rounded-full bg-[hsl(262,70%,30%/0.05)] blur-[80px]" />
        <div className="absolute bottom-[20%] left-[10%] w-[250px] h-[250px] rounded-full bg-[hsl(217,80%,40%/0.04)] blur-[60px]" />
      </motion.div>

      {/* Tiny Earth globe floating with stars — mobile only */}
      <div className="lg:hidden absolute top-[12%] right-[10%] z-[1]">
        <EarthGlobe size="tiny" />
      </div>

    </div>
  );
}
