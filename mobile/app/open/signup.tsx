import { Redirect, useLocalSearchParams } from 'expo-router';
import { buildRouteHref } from '@/utils/router-href';

export default function ReferralSignupRoute() {
  const { ref } = useLocalSearchParams<{ ref?: string | string[] }>();
  const referralCode = Array.isArray(ref) ? ref[0] : ref;

  return (
    <Redirect
      href={buildRouteHref('/auth/signup', referralCode?.trim() ? { ref: referralCode.trim() } : undefined)}
    />
  );
}
