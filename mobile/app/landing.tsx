import { useEffect } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { Redirect, usePathname } from 'expo-router';
import { WebLandingPage } from '@/components/landing/web-landing-page';
import { AddToHomeScreenBanner } from '@/components/landing/add-to-home-screen';
import { SeoHead } from '@/components/seo-head';
import { useAuthSession } from '@/hooks/use-auth-session';
import { markOnboardingCompleted } from '@/utils/onboarding';
import { isStandalonePwa } from '@/utils/pwa';

export default function LandingScreen() {
  const pathname = usePathname();
  const { ready, isAuthenticated } = useAuthSession();

  useEffect(() => {
    void markOnboardingCompleted();
  }, []);

  // Installed PWA must never show marketing — go straight to login.
  if (Platform.OS === 'web' && typeof window !== 'undefined' && isStandalonePwa()) {
    return <Redirect href="/auth/login" />;
  }

  // Logged-in users stay in the app until logout.
  if (ready && isAuthenticated) {
    return <Redirect href="/(tabs)" />;
  }

  // The public homepage is /. Keep /landing as a permanent alias.
  if (ready && pathname === '/landing') {
    return <Redirect href="/" />;
  }

  return (
    <>
      <SeoHead page="home" />
      <View style={styles.root}>
        <WebLandingPage />
        {Platform.OS === 'web' ? <AddToHomeScreenBanner /> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
