import { useRef } from 'react';
import { motion } from 'framer-motion';
import earthImg from '@/assets/earth.png';
import cloudsImg from '@/assets/earth-clouds.png';

function Stars({ count = 120 }: { count?: number }) {
  const stars = useRef(
    Array.from({ length: count }, () => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 2.5 + 0.5,
      opacity: Math.random() * 0.7 + 0.3,
      twinkle: Math.random() * 3 + 2,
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
          animate={{ opacity: [star.opacity, star.opacity * 0.2, star.opacity] }}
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
      {/* Deep space gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-[hsl(230,30%,4%)] via-[hsl(225,35%,8%)] to-[hsl(220,40%,6%)]" />

      {/* Stars */}
      <Stars count={150} />

      {/* Shooting star */}
      <ShootingStar />

      {/* Nebula glow */}
      <div className="absolute top-[10%] right-[5%] w-[300px] h-[300px] rounded-full bg-[hsl(262,70%,40%/0.06)] blur-[80px]" />
      <div className="absolute bottom-[20%] left-[10%] w-[250px] h-[250px] rounded-full bg-[hsl(217,80%,50%/0.05)] blur-[60px]" />

      {/* Earth */}
      <div className="absolute bottom-[8%] left-1/2 -translate-x-1/2 lg:bottom-auto lg:top-1/2 lg:left-[25%] lg:-translate-y-1/2">
        <motion.div
          animate={{ y: [0, -12, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          className="relative w-[220px] h-[220px] sm:w-[280px] sm:h-[280px] lg:w-[360px] lg:h-[360px]"
        >
          {/* Atmospheric glow */}
          <div className="absolute -inset-4 rounded-full bg-[hsl(200,80%,60%/0.15)] blur-2xl" />
          <div className="absolute -inset-8 rounded-full bg-[hsl(200,80%,60%/0.06)] blur-3xl" />

          {/* Earth globe - slow rotation */}
          <motion.img
            src={earthImg}
            alt=""
            className="absolute inset-0 w-full h-full rounded-full object-cover drop-shadow-[0_0_40px_hsl(200,80%,50%/0.3)]"
            animate={{ rotate: 360 }}
            transition={{ duration: 120, repeat: Infinity, ease: 'linear' }}
          />

          {/* Cloud layer - faster counter-rotation */}
          <motion.img
            src={cloudsImg}
            alt=""
            className="absolute inset-0 w-full h-full rounded-full object-cover opacity-50 mix-blend-screen"
            animate={{ rotate: -360 }}
            transition={{ duration: 80, repeat: Infinity, ease: 'linear' }}
          />

          {/* Atmosphere rim light */}
          <div className="absolute inset-0 rounded-full shadow-[inset_-8px_-4px_20px_hsl(200,80%,70%/0.15),inset_4px_2px_12px_hsl(220,60%,90%/0.1)]" />
        </motion.div>
      </div>
    </div>
  );
}
