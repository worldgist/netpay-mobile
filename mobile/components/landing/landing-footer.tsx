import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { Social3DIcon, type Social3DVariant } from '@/components/landing/social-3d-icon';
import { LANDING_BRAND as BRAND } from '@/constants/landing';
import { supabase } from '@/lib/supabase';

const FOOTER_SETTING_KEY = 'landing_footer_content';
type FooterLink = { label: string; href: string };
type FooterSocialLink = { key: Exclude<Social3DVariant, 'email'>; label: string; url: string };
type LandingFooterContent = {
  brandBlurb: string;
  companyTitle: string;
  serviceTitle: string;
  legalTitle: string;
  connectTitle: string;
  companyLinks: FooterLink[];
  serviceLinks: FooterLink[];
  legalLinks: FooterLink[];
  socialLinks: FooterSocialLink[];
  contactEmail: string;
  cacNote: string;
  copyright: string;
  registration: string;
};

const DEFAULT_FOOTER_CONTENT: LandingFooterContent = {
  brandBlurb: 'Nigeria’s best bill payments platform—powering airtime, data, entertainment, utilities, gaming, education and financial services with instant settlement, enterprise-grade security and a delightful orange-and-milk experience.',
  companyTitle: 'Company',
  serviceTitle: 'Services',
  legalTitle: 'Legal',
  connectTitle: 'Connect',
  companyLinks: [
    { label: 'About Netpay', href: '/about' },
    { label: 'Contact', href: '/contact' },
    { label: 'Features', href: '/features' },
    { label: 'FAQ', href: '/faq' },
    { label: 'Help and Support', href: '/support' },
    { label: 'Download', href: '/download' },
  ],
  serviceLinks: [
    { label: 'Airtime', href: '/airtime' },
    { label: 'Data', href: '/data' },
    { label: 'Electricity', href: '/buy/electricity' },
    { label: 'Cable TV', href: '/buy/cable-tv' },
    { label: 'Education', href: '/buy/education' },
    { label: 'Wallet', href: '/wallet' },
    { label: 'Transfers', href: '/buy/transfer' },
  ],
  legalLinks: [
    { label: 'Terms and Conditions', href: '/terms-and-conditions' },
    { label: 'Privacy Policy', href: '/privacy-policy' },
    { label: 'Contact', href: '/contact' },
    { label: 'Help and Support', href: '/support' },
  ],
  socialLinks: [
    { key: 'x', label: 'Twitter / X', url: 'https://twitter.com/netpay' },
    { key: 'instagram', label: 'Instagram', url: 'https://instagram.com/netpay' },
    { key: 'facebook', label: 'Facebook', url: 'https://facebook.com/netpay' },
    { key: 'whatsapp', label: 'WhatsApp', url: 'https://wa.me/2347067398399' },
  ],
  contactEmail: 'support@netppay.com',
  cacNote: 'Registered with the Corporate Affairs Commission (CAC), RC: RN7062973.',
  copyright: 'Netpay World Enterprise Ltd. NetPay is the digital payments service for Nigeria.',
  registration: 'Corporate Affairs Commission Registration: RN7062973.',
};

function isSocialVariant(value: unknown): value is FooterSocialLink['key'] {
  return value === 'x' || value === 'instagram' || value === 'facebook' ||
    value === 'whatsapp' || value === 'youtube';
}

function parseFooterLinks(value: unknown, fallback: FooterLink[]): FooterLink[] {
  if (!Array.isArray(value)) return fallback;
  const links = value.filter((item): item is FooterLink =>
    Boolean(item && typeof item === 'object' &&
      typeof (item as FooterLink).label === 'string' &&
      typeof (item as FooterLink).href === 'string')
  );
  return links;
}

function parseFooterContent(value: unknown): LandingFooterContent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return DEFAULT_FOOTER_CONTENT;
  const content = value as Record<string, unknown>;
  const socialLinks = Array.isArray(content.socialLinks)
    ? content.socialLinks.filter((item): item is FooterSocialLink =>
      Boolean(item && typeof item === 'object' &&
        isSocialVariant((item as FooterSocialLink).key) &&
        typeof (item as FooterSocialLink).label === 'string' &&
        typeof (item as FooterSocialLink).url === 'string')
    )
    : DEFAULT_FOOTER_CONTENT.socialLinks;
  return {
    brandBlurb: typeof content.brandBlurb === 'string' ? content.brandBlurb : DEFAULT_FOOTER_CONTENT.brandBlurb,
    companyTitle: typeof content.companyTitle === 'string' ? content.companyTitle : DEFAULT_FOOTER_CONTENT.companyTitle,
    serviceTitle: typeof content.serviceTitle === 'string' ? content.serviceTitle : DEFAULT_FOOTER_CONTENT.serviceTitle,
    legalTitle: typeof content.legalTitle === 'string' ? content.legalTitle : DEFAULT_FOOTER_CONTENT.legalTitle,
    connectTitle: typeof content.connectTitle === 'string' ? content.connectTitle : DEFAULT_FOOTER_CONTENT.connectTitle,
    companyLinks: parseFooterLinks(content.companyLinks, DEFAULT_FOOTER_CONTENT.companyLinks),
    serviceLinks: parseFooterLinks(content.serviceLinks, DEFAULT_FOOTER_CONTENT.serviceLinks),
    legalLinks: parseFooterLinks(content.legalLinks, DEFAULT_FOOTER_CONTENT.legalLinks),
    socialLinks,
    contactEmail: typeof content.contactEmail === 'string' ? content.contactEmail : DEFAULT_FOOTER_CONTENT.contactEmail,
    cacNote: typeof content.cacNote === 'string' ? content.cacNote : DEFAULT_FOOTER_CONTENT.cacNote,
    copyright: typeof content.copyright === 'string' ? content.copyright : DEFAULT_FOOTER_CONTENT.copyright,
    registration: typeof content.registration === 'string' ? content.registration : DEFAULT_FOOTER_CONTENT.registration,
  };
}

function openUrl(url: string) {
  void Linking.openURL(url);
}

type LandingFooterProps = {
  onHomePress?: () => void;
};

export function LandingFooter({ onHomePress }: LandingFooterProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [footerContent, setFooterContent] = useState(DEFAULT_FOOTER_CONTENT);
  const isWide = width >= 960;
  const contentWidth = Math.min(width, 1180);

  useEffect(() => {
    let active = true;
    void supabase
      .from('app_settings')
      .select('setting_value')
      .eq('setting_key', FOOTER_SETTING_KEY)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) throw error;
        if (active && data) setFooterContent(parseFooterContent(data.setting_value));
      })
      .catch((error: unknown) => {
        console.error('Failed to load landing footer content:', error);
      });
    return () => {
      active = false;
    };
  }, []);

  const goHome = () => {
    if (onHomePress) {
      onHomePress();
      return;
    }
    router.push('/' as never);
  };

  const openFooterLink = (href: string) => {
    if (/^https?:\/\//i.test(href)) {
      void Linking.openURL(href);
      return;
    }
    router.push(href as never);
  };

  return (
    <View style={styles.footer}>
      <View style={[styles.inner, { width: contentWidth }]}>
        <View style={[styles.topRow, !isWide && styles.topRowStack]}>
          <View style={[styles.brandBlock, !isWide && { maxWidth: '100%' }]}>
            <Pressable style={styles.brandRow} onPress={goHome}>
              <Image
                source={require('@/assets/images/logo.png')}
                style={styles.logo}
                contentFit="contain"
              />
              <ThemedText style={styles.brandText}>
                <ThemedText style={styles.brandAccent}>NET</ThemedText>PAY
              </ThemedText>
            </Pressable>
            <ThemedText style={styles.brandBlurb}>{footerContent.brandBlurb}</ThemedText>
          </View>

          <View style={[styles.columns, !isWide && styles.columnsStack]}>
            <View style={styles.column}>
              <ThemedText style={styles.columnTitle}>{footerContent.companyTitle}</ThemedText>
              {footerContent.companyLinks.map((link) => (
                <Pressable key={`${link.href}-${link.label}`} onPress={() => openFooterLink(link.href)}>
                  <ThemedText style={styles.columnLink}>{link.label}</ThemedText>
                </Pressable>
              ))}
              <ThemedText style={styles.cacNote}>{footerContent.cacNote}</ThemedText>
            </View>

            <View style={styles.column}>
              <ThemedText style={styles.columnTitle}>{footerContent.serviceTitle}</ThemedText>
              {footerContent.serviceLinks.map((link) => (
                <Pressable key={`${link.href}-${link.label}`} onPress={() => openFooterLink(link.href)}>
                  <ThemedText style={styles.columnLink}>{link.label}</ThemedText>
                </Pressable>
              ))}
            </View>

            <View style={styles.column}>
              <ThemedText style={styles.columnTitle}>{footerContent.legalTitle}</ThemedText>
              {footerContent.legalLinks.map((link) => (
                <Pressable key={`${link.href}-${link.label}`} onPress={() => openFooterLink(link.href)}>
                  <ThemedText style={styles.columnLink}>{link.label}</ThemedText>
                </Pressable>
              ))}
            </View>

            <View style={styles.column}>
              <ThemedText style={styles.columnTitle}>{footerContent.connectTitle}</ThemedText>
              {footerContent.socialLinks.map((link) => (
                <Pressable key={link.key} style={styles.connectRow} onPress={() => openUrl(link.url)}>
                  <Social3DIcon variant={link.key} size={26} />
                  <ThemedText style={styles.columnLink}>{link.label}</ThemedText>
                </Pressable>
              ))}
              {footerContent.contactEmail ? (
                <Pressable
                  style={styles.connectRow}
                  onPress={() => openUrl(`mailto:${footerContent.contactEmail}`)}>
                  <Social3DIcon variant="email" size={26} />
                  <ThemedText style={styles.columnLink}>{footerContent.contactEmail}</ThemedText>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>

        <View style={[styles.bottomBar, !isWide && styles.bottomBarStack]}>
          <ThemedText style={[styles.copyright, !isWide && styles.centerText]}>
            © {new Date().getFullYear()} {footerContent.copyright}
          </ThemedText>
          <ThemedText style={[styles.registration, !isWide && styles.centerText]}>
            {footerContent.registration}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,127,0,0.2)',
    paddingTop: 40,
    paddingBottom: 28,
    paddingHorizontal: 20,
  },
  inner: {
    alignSelf: 'center',
    gap: 28,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 36,
  },
  topRowStack: {
    flexDirection: 'column',
  },
  brandBlock: {
    maxWidth: 340,
    gap: 14,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,127,0,0.3)',
    backgroundColor: '#fff',
  },
  brandText: {
    color: BRAND.navy,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  brandAccent: {
    color: BRAND.orange,
    fontWeight: '800',
  },
  brandBlurb: {
    color: BRAND.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 28,
    justifyContent: 'flex-end',
  },
  columnsStack: {
    justifyContent: 'flex-start',
  },
  column: {
    minWidth: 140,
    maxWidth: 200,
    gap: 10,
  },
  columnTitle: {
    color: BRAND.navy,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  columnLink: {
    color: BRAND.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  cacNote: {
    color: 'rgba(102,112,133,0.9)',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  connectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 32,
  },
  bottomBar: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(226,232,240,0.9)',
    paddingTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  bottomBarStack: {
    flexDirection: 'column',
    alignItems: 'center',
  },
  copyright: {
    color: BRAND.muted,
    fontSize: 13,
    lineHeight: 20,
    flex: 1,
  },
  registration: {
    color: BRAND.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  centerText: {
    textAlign: 'center',
  },
});
