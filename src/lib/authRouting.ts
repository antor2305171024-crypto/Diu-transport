import type { AppRole } from '@/lib/types';

export function getDefaultRouteForRole(role: AppRole): string {
  switch (role) {
    case 'super_admin':
    case 'admin':
      return '/admin';
    case 'driver':
      return '/driver';
    default:
      return '/map';
  }
}