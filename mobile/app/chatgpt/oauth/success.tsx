import { View, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SeoHead } from '@/components/seo-head';
import { isChatgptOAuthRedirectAllowed } from '@/utils/chatgpt-oauth-redirect';

const BRAND = '#FF7F00';

export default function ChatgptOAuthSuccessScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const safeRedirect = typeof redirect === 'string' && isChatgptOAuthRedirectAllowed(redirect) ? redirect : '';

  return (
    <ThemedView style={styles.container}>
      <SeoHead page="home" path="/chatgpt/oauth/success" title="NetPay connected" />
      <View style={styles.card}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="contain" />
        <ThemedText style={styles.title}>Connected</ThemedText>
        <ThemedText style={styles.sub}>
          Your NetPay account is linked. ChatGPT can prepare airtime, data, electricity, cable TV, education, and transfers. A payment runs only after you confirm it with your PIN.
        </ThemedText>
        {safeRedirect && Platform.OS === 'web' ? (
          <TouchableOpacity
            style={styles.btn}
            onPress={() => {
              window.location.href = safeRedirect;
            }}
          >
            <ThemedText style={styles.btnText}>Return to ChatGPT</ThemedText>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.btn} onPress={() => router.replace('/(tabs)')}>
            <ThemedText style={styles.btnText}>Back to NetPay</ThemedText>
          </TouchableOpacity>
        )}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FC', justifyContent: 'center', padding: 24 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 28,
    borderWidth: 1.5,
    borderColor: '#FFD7B0',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  logo: { width: 96, height: 96, marginBottom: 8 },
  title: { color: '#1A2B4A', fontSize: 24, fontWeight: '700', marginTop: 8, textAlign: 'center' },
  sub: { color: '#666666', marginTop: 10, lineHeight: 22, textAlign: 'center' },
  btn: {
    marginTop: 20,
    backgroundColor: BRAND,
    borderRadius: 32,
    paddingVertical: 15,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
