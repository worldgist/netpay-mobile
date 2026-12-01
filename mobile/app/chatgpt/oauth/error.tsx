import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { SeoHead } from '@/components/seo-head';

const BRAND = '#FF7F00';

export default function ChatgptOAuthErrorScreen() {
  const router = useRouter();
  const { message } = useLocalSearchParams<{ message?: string }>();
  const detail =
    typeof message === 'string' && message.trim()
      ? message.trim().slice(0, 240)
      : 'Something went wrong while linking ChatGPT. Start again from ChatGPT.';

  return (
    <ThemedView style={styles.container}>
      <SeoHead page="home" path="/chatgpt/oauth/error" title="Connection failed" />
      <View style={styles.card}>
        <Image source={require('@/assets/images/logo.png')} style={styles.logo} contentFit="contain" />
        <ThemedText style={styles.title}>Couldn’t connect</ThemedText>
        <ThemedText style={styles.sub}>{detail}</ThemedText>
        <ThemedText style={styles.note}>
          No money was moved. Your PIN and password stay in NetPay.
        </ThemedText>
        <TouchableOpacity style={styles.btn} onPress={() => router.replace('/(tabs)')}>
          <ThemedText style={styles.btnText}>Back to NetPay</ThemedText>
        </TouchableOpacity>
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
  note: { color: '#C2410C', marginTop: 12, lineHeight: 20, textAlign: 'center', fontSize: 13 },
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
