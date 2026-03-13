import { useRef } from 'react';
import { motion } from 'framer-motion';
import EarthGlobe from '@/components/EarthGlobe';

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

      {/* Globe A — starts immediately */}
      <motion.div
        className="absolute"
        style={{ top: '18%' }}
        initial={{ x: '-50px' }}
        animate={{ x: 'calc(100vw + 50px)' }}
        transition={{
          duration: 30,
          repeat: Infinity,
          ease: 'linear',
        }}
      >
        <EarthGlobe size="tiny" />
      </motion.div>

      {/* Globe B — starts after half cycle from left edge */}
      <motion.div
        className="absolute"
        style={{ top: '18%' }}
        initial={{ x: '-50px' }}
        animate={{ x: 'calc(100vw + 50px)' }}
        transition={{
          duration: 30,
          repeat: Infinity,
          ease: 'linear',
          delay: 25,
        }}
      >
        <EarthGlobe size="tiny" />
      </motion.div>

    </div>
  );
}
