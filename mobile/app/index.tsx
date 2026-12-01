import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Redirect, usePathname, type Href } from 'expo-router';
import { hasCompletedOnboarding } from '@/utils/onboarding';
import { getPreferredLoginRoute } from '@/utils/preferred-login-route';
import LandingScreen from './landing';

/**
 * Browser web: render the landing immediately; it routes authenticated users once auth resolves.
 * Installed PWA: login screen (password login; PIN available after email is remembered).
 * Returning native users: preferred login (PIN when available).
 * First-time native: splash / onboarding / password login.
 */
export default function RootIndex() {
  const pathname = usePathname();
  const [nextRoute, setNextRoute] = useState<Href | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    let mounted = true;

    const resolveStartupRoute = async () => {
      const completed = await hasCompletedOnboarding();
      if (!mounted) return;
      if (!completed) {
        setNextRoute('/splash');
        return;
      }
      setNextRoute(await getPreferredLoginRoute());
    };

    void resolveStartupRoute();

    return () => {
      mounted = false;
    };
  }, []);

  if (Platform.OS === 'web') {
    if (pathname && pathname !== '/') return null;
    return <LandingScreen />;
  }

  if (!nextRoute) {
    return null;
  }

  return <Redirect href={nextRoute} />;
}
