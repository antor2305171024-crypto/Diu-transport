import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.lovable.c24b72a1c700403ca5dbd0c3d256ceaf',
  appName: 'route-guide-smart',
  webDir: 'dist',
  server: {
    url: 'https://c24b72a1-c700-403c-a5db-d0c3d256ceaf.lovableproject.com?forceHideBadge=true',
    cleartext: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#0a0a0a',
      showSpinner: false,
    },
    Geolocation: {
      permissions: ['location'],
    },
  },
};

export default config;
