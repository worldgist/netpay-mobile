import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { SeoHead } from '@/components/seo-head';
import { InstallPwaButton } from '@/components/landing/add-to-home-screen';
import { LandingShell } from '@/components/landing/landing-shell';
import { featurePath } from '@/constants/seo-features';
import { LANDING_BRAND as BRAND } from '@/constants/landing';

const LINKS = [
  { label: 'Airtime recharge', slug: 'airtime' },
  { label: 'Buy data', slug: 'data' },
  { label: 'Electricity payments', slug: 'electricity' },
  { label: 'Cable TV', slug: 'cable-tv' },
  { label: 'Education payments', slug: 'education' },
  { label: 'Fund a wallet', slug: 'wallet' },
] as const;

export default function DownloadPage() {
  const router = useRouter();

  return (
    <LandingShell activeHref="/download">
      <SeoHead page="download" />
      <View style={styles.page}>
        <View style={styles.crumbRow}>
          <Pressable onPress={() => router.push('/' as never)}>
            <ThemedText style={styles.crumbLink}>Home</ThemedText>
          </Pressable>
          <ThemedText style={styles.crumb}> / Download</ThemedText>
        </View>
        <ThemedText style={styles.eyebrow}>NETPAY APP</ThemedText>
        <ThemedText accessibilityRole="header" aria-level={1} style={styles.title}>
          Use Netpay on your phone
        </ThemedText>
        <ThemedText style={styles.summary}>
          Netpay is available in the browser at netppay.com. Add it to your home screen to open the
          same account for airtime, data, electricity, cable TV, education payments, wallet funding
          and transfers.
        </ThemedText>
        <InstallPwaButton />
        <ThemedText style={styles.note}>
          Open this page in Chrome on Android, or in Safari on iPhone, then use Add to Home Screen.
          Your login, wallet and receipts stay on the same Netpay account.
        </ThemedText>
        <View style={styles.links}>
          {LINKS.map((link) => (
            <Pressable key={link.slug} onPress={() => router.push(featurePath(link.slug) as never)}>
              <ThemedText style={styles.link}>{link.label}</ThemedText>
            </Pressable>
          ))}
        </View>
      </View>
    </LandingShell>
  );
}

const styles = StyleSheet.create({
  page: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 760,
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 56,
    gap: 16,
  },
  crumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  crumb: {
    color: BRAND.muted,
    fontSize: 14,
  },
  crumbLink: {
    color: BRAND.orangeDeep,
    fontWeight: '700',
    fontSize: 14,
  },
  eyebrow: {
    color: BRAND.orange,
    fontWeight: '800',
    letterSpacing: 1.2,
    fontSize: 12,
  },
  title: {
    color: BRAND.navy,
    fontSize: 36,
    fontWeight: '800',
  },
  summary: {
    color: BRAND.text,
    fontSize: 16,
    lineHeight: 24,
  },
  note: {
    color: BRAND.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 8,
  },
  link: {
    color: BRAND.orangeDeep,
    fontWeight: '700',
  },
});
