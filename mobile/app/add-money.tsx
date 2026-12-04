import { useState, useCallback, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  TouchableOpacity,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ActivityIndicator,
  Text,
  Modal,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { useTransactions } from '@/contexts/transactions-context';
import { useWalletBalance } from '@/hooks/use-wallet-balance';
import { syncFlutterwaveFunding } from '@/utils/sync-flutterwave-funding';
import { formatBankDisplayName } from '@/utils/transaction-display';

const FLUTTERWAVE_BANK_CODE = 'FLW';
const FLUTTERWAVE_PROVIDER = 'flutterwave';
const VA_CACHE_PREFIX = '@netpay_flw_va_';
const FUNDING_SYNC_INTERVAL_MS = 5_000;
const BALANCE_POLL_INTERVAL_MS = 5_000;
const FUNDING_SUCCESS_MODAL_DURATION_MS = 2_500;

interface VirtualAccount {
  account_number: string;
  bank_name: string;
  account_name: string;
  bank_code: string;
  tracking_reference?: string | null;
}

type IdentityType = 'nin' | 'bvn';

function formatAccountNumber(value: string) {
  const digits = value.replace(/\s/g, '');
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

function getBankInitials(bankName: string) {
  const words = bankName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
}

async function clearCachedVirtualAccounts() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const accountCacheKeys = keys.filter((key) => key.startsWith(VA_CACHE_PREFIX));
    if (accountCacheKeys.length > 0) {
      await AsyncStorage.multiRemove(accountCacheKeys);
    }
  } catch (error) {
    console.warn('Failed to remove cached virtual accounts:', error);
  }
}

export default function AddMoneyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isMounted = useRef(true);
  const syncInFlightRef = useRef(false);
  const fundingHandledRef = useRef(false);
  const successNavigationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { refresh: refreshTransactions } = useTransactions();
  const [showFundingSuccessModal, setShowFundingSuccessModal] = useState(false);

  const handleContinueToWallet = useCallback(() => {
    if (successNavigationTimerRef.current) {
      clearTimeout(successNavigationTimerRef.current);
      successNavigationTimerRef.current = null;
    }
    setShowFundingSuccessModal(false);
    router.replace('/(tabs)');
  }, [router]);

  const handleFundingConfirmed = useCallback(async () => {
    if (fundingHandledRef.current) return;
    fundingHandledRef.current = true;
    await refreshTransactions();
    if (isMounted.current) {
      setShowFundingSuccessModal(true);
      successNavigationTimerRef.current = setTimeout(
        handleContinueToWallet,
        FUNDING_SUCCESS_MODAL_DURATION_MS,
      );
    }
  }, [handleContinueToWallet, refreshTransactions]);

  const { balance: walletBalance, refreshBalance } = useWalletBalance({
    refreshOnFocus: true,
    pollIntervalMs: BALANCE_POLL_INTERVAL_MS,
    onBalanceIncrease: () => {
      void handleFundingConfirmed();
    },
  });

  const [error, setError] = useState<string | null>(null);

  const [virtualAccount, setVirtualAccount] = useState<VirtualAccount | null>(null);
  const [virtualAccounts, setVirtualAccounts] = useState<VirtualAccount[]>([]);
  const [isLoadingAccount, setIsLoadingAccount] = useState(true);
  const [accountLoadError, setAccountLoadError] = useState<string | null>(null);
  const [identityType, setIdentityType] = useState<IdentityType>('nin');
  const [identityNumber, setIdentityNumber] = useState('');
  const [hasFlutterwaveAccount, setHasFlutterwaveAccount] = useState(false);
  const [savedNin, setSavedNin] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [isCheckingBalance, setIsCheckingBalance] = useState(false);
  const [isAutoChecking, setIsAutoChecking] = useState(false);

  const effectiveIdentityNumber = identityNumber.trim() || (identityType === 'nin' ? savedNin || '' : '');
  const maskedSavedNin = savedNin ? `********${savedNin.slice(-3)}` : null;

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      fundingHandledRef.current = false;
      if (successNavigationTimerRef.current) {
        clearTimeout(successNavigationTimerRef.current);
        successNavigationTimerRef.current = null;
      }
    };
  }, []);

  const runFundingSync = useCallback(
    async (options?: { manual?: boolean }) => {
      if (syncInFlightRef.current || fundingHandledRef.current) {
        return { synced: 0 };
      }

      syncInFlightRef.current = true;
      if (options?.manual) {
        setIsCheckingBalance(true);
      } else if (isMounted.current) {
        setIsAutoChecking(true);
      }

      try {
        const beforeBalance = walletBalance;
        const result = await syncFlutterwaveFunding();

        if (!result.success && options?.manual) {
          throw new Error(result.error || 'Failed to sync your transfer.');
        }

        if (!result.success) {
          console.warn('Flutterwave funding auto-sync failed:', result.error);
          return { synced: 0 };
        }

        await refreshBalance();

        const syncedCount = Number(result.synced ?? 0);
        const creditedBalance = Number(result.balance);
        const balanceIncreased =
          Number.isFinite(creditedBalance) && creditedBalance > beforeBalance;

        if (syncedCount > 0 || balanceIncreased) {
          await handleFundingConfirmed();
          return { synced: syncedCount || 1 };
        }

        return { synced: 0 };
      } catch (err) {
        if (options?.manual) {
          console.warn('Flutterwave funding sync error:', err);
        } else {
          console.warn('Flutterwave funding auto-sync error:', err);
        }
        return { synced: 0 };
      } finally {
        syncInFlightRef.current = false;
        if (isMounted.current) {
          setIsCheckingBalance(false);
          setIsAutoChecking(false);
        }
      }
    },
    [handleFundingConfirmed, refreshBalance, walletBalance],
  );

  const fetchVirtualAccount = useCallback(
    async (isRefresh = false) => {
      try {
        if (isMounted.current && isRefresh) {
          setRefreshing(true);
        }
        if (isMounted.current && !virtualAccount) {
          setIsLoadingAccount(true);
          setAccountLoadError(null);
        }

        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        const session = sessionData.session;
        if (!session) {
          router.replace('/auth/login');
          return;
        }

        const { data: accountRows, error: accountError } = await supabase
          .from('virtual_accounts')
          .select('account_number, bank_name, account_name, bank_code, tracking_reference, provider, updated_at')
          .eq('user_id', session.user.id)
          .order('updated_at', { ascending: false });

        if (accountError && accountError.code !== 'PGRST116') {
          throw accountError;
        }

        const accounts = ((accountRows || []) as (VirtualAccount & { provider?: string | null; updated_at?: string })[])
          .filter((row) => String(row.account_number || '').replace(/\D/g, '').length >= 10)
          .sort((a, b) => {
            const aFlutterwave = String(a.provider || '').toLowerCase() === FLUTTERWAVE_PROVIDER ? 0 : 1;
            const bFlutterwave = String(b.provider || '').toLowerCase() === FLUTTERWAVE_PROVIDER ? 0 : 1;
            return aFlutterwave - bFlutterwave;
          })
          .map((row) => ({
            account_number: row.account_number,
            bank_name: formatBankDisplayName(row.bank_name, row.bank_code),
            account_name: row.account_name,
            bank_code: row.bank_code,
            tracking_reference: row.tracking_reference,
          }));
        const hasSavedFlutterwaveAccount = (accountRows || []).some((row) =>
          String(row.provider || '').toLowerCase() === FLUTTERWAVE_PROVIDER &&
          String(row.account_number || '').replace(/\D/g, '').length >= 10
        );

        if (isMounted.current) {
          setAccountLoadError(null);
          setHasFlutterwaveAccount(hasSavedFlutterwaveAccount);
          setVirtualAccounts(accounts);
          setVirtualAccount(accounts[0] || null);
        }

        const { data: ninData, error: ninError } = await supabase
          .from('user_nin')
          .select('nin')
          .eq('user_id', session.user.id)
          .maybeSingle();
        if (ninError) {
          console.warn('Failed to load saved NIN:', ninError);
        } else if (isMounted.current) {
          setSavedNin(ninData?.nin || null);
        }
      } catch (err) {
        console.error('Failed to load virtual account:', err);
        if (isMounted.current) {
          setAccountLoadError('Unable to load your funding account. Please try again.');
        }
      } finally {
        if (isMounted.current) {
          setRefreshing(false);
          setIsLoadingAccount(false);
        }
      }
    },
    [router, virtualAccount],
  );

  useFocusEffect(
    useCallback(() => {
      fundingHandledRef.current = false;

      void (async () => {
        void clearCachedVirtualAccounts();

        if (isMounted.current) {
          setIsLoadingAccount(true);
          setAccountLoadError(null);
        }
        void refreshBalance();
        void fetchVirtualAccount();
      })();

      return () => {
        fundingHandledRef.current = false;
      };
    }, [fetchVirtualAccount, refreshBalance]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!virtualAccount) {
        return;
      }

      void runFundingSync();

      const intervalId = setInterval(() => {
        void runFundingSync();
      }, FUNDING_SYNC_INTERVAL_MS);

      return () => {
        clearInterval(intervalId);
      };
    }, [runFundingSync, virtualAccount]),
  );

  const handleRefresh = useCallback(() => {
    void refreshBalance();
    void fetchVirtualAccount(true);
    void runFundingSync();
  }, [fetchVirtualAccount, refreshBalance, runFundingSync]);

  const handleCopy = async (text: string, label: string) => {
    try {
      if (!text) {
        Alert.alert('Unavailable', `No ${label.toLowerCase()} to copy yet.`);
        return;
      }
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(text);
      } else {
        await Clipboard.setStringAsync(text);
      }
      Alert.alert('Copied', `${label} copied to clipboard`);
    } catch {
      Alert.alert('Error', 'Failed to copy to clipboard');
    }
  };

  const handleCreateVirtualAccount = async () => {
    if (!/^\d{11}$/.test(effectiveIdentityNumber)) {
      Alert.alert(
        `${identityType.toUpperCase()} Required`,
        `Please enter a valid 11-digit ${identityType.toUpperCase()} to create your account number.`,
      );
      return;
    }

    try {
      setCreating(true);
      setError(null);

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;

      const session = sessionData.session;
      if (!session) {
        router.replace('/auth/login');
        return;
      }

      const userId = session.user.id;
      const { data: profileData } = await supabase
        .from('profiles')
        .select('full_name, phone, email')
        .eq('id', userId)
        .maybeSingle();

      const fullName = profileData?.full_name || session.user.email?.split('@')[0] || 'User';
      const phoneNumber = profileData?.phone || '07067398399';
      const emailAddress = profileData?.email || session.user.email || '';

      const { data, error: invokeError } = await supabase.functions.invoke('get-flutterwave-virtual-account', {
        body: {
          email: emailAddress,
          name: fullName,
          phoneNumber,
          identityType,
          identityNumber: effectiveIdentityNumber,
        },
      });

      if (invokeError) throw invokeError;

      if (!data?.success || !data.data) {
        throw new Error(data?.error || 'Failed to create your account number. Please try again later.');
      }

      const account = data.data;

      if (isMounted.current) {
        const accountDetails = {
          account_number: account.account_number,
          account_name: account.account_name,
          bank_name: formatBankDisplayName(account.bank_name || '', account.bank_code || FLUTTERWAVE_BANK_CODE),
          bank_code: account.bank_code || FLUTTERWAVE_BANK_CODE,
          tracking_reference: account.tracking_reference || null,
        };
        setVirtualAccount(accountDetails);
        setVirtualAccounts((current) => {
          const withoutPreviousFlutterwave = current.filter(
            (item) => item.bank_code !== FLUTTERWAVE_BANK_CODE,
          );
          return [accountDetails, ...withoutPreviousFlutterwave];
        });
        setIdentityNumber('');
        setHasFlutterwaveAccount(true);
        if (identityType === 'nin') {
          setSavedNin(effectiveIdentityNumber);
        }
      }
    } catch (err) {
      console.error('Create account number error:', err);
      const message = err instanceof Error ? err.message : 'Failed to create your account number.';
      if (isMounted.current) {
        setError(message);
        await fetchVirtualAccount(true);
      }
      Alert.alert('Error', message);
    } finally {
      if (isMounted.current) {
        setCreating(false);
      }
    }
  };

  const handleCheckBalance = async () => {
    if (syncInFlightRef.current) {
      return;
    }

    await runFundingSync({ manual: true });
  };

  const renderVirtualAccountCard = (account: VirtualAccount) => {
    const bankName = formatBankDisplayName(account.bank_name, account.bank_code);

    return (
      <View style={styles.vaHeroCard}>
        <View style={styles.vaHeroPatternTop} />

        <View style={styles.vaHeroBankRow}>
          <View style={styles.vaBankLogo}>
            <ThemedText style={styles.vaBankLogoText}>{getBankInitials(bankName)}</ThemedText>
          </View>
          <View style={styles.vaHeroField}>
            <ThemedText style={styles.vaHeroFieldLabel}>Bank Name</ThemedText>
            <ThemedText style={styles.vaHeroBankName}>{bankName}</ThemedText>
          </View>
          <TouchableOpacity
            style={styles.vaHeroCopyIcon}
            onPress={() => handleCopy(bankName, 'Bank name')}
            activeOpacity={0.85}>
            <MaterialIcons name="content-copy" size={16} color="#fff" />
          </TouchableOpacity>
        </View>

        <ThemedText style={styles.vaHeroBankHint}>
          In your banking app, select {bankName} as the destination bank.
        </ThemedText>

        <View style={styles.vaActiveBadgeWrap}>
          <View style={styles.vaActiveBadge}>
            <View style={styles.vaActiveDot} />
            <ThemedText style={styles.vaActiveText}>Active</ThemedText>
          </View>
        </View>

        <View style={styles.vaHeroDivider} />

        <View style={styles.vaHeroDetailRow}>
          <View style={styles.vaHeroField}>
            <ThemedText style={styles.vaHeroFieldLabel}>Account Number</ThemedText>
            <ThemedText style={styles.vaHeroAccountNumber}>
              {formatAccountNumber(account.account_number)}
            </ThemedText>
          </View>
          <TouchableOpacity
            style={styles.vaHeroCopyIcon}
            onPress={() => handleCopy(account.account_number, 'Account number')}
            activeOpacity={0.85}>
            <MaterialIcons name="content-copy" size={16} color="#fff" />
          </TouchableOpacity>
        </View>

        <View style={styles.vaHeroDetailRow}>
          <View style={styles.vaHeroField}>
            <ThemedText style={styles.vaHeroFieldLabel}>Account Name</ThemedText>
            <ThemedText style={styles.vaHeroFieldValue}>
              {account.account_name}
            </ThemedText>
          </View>
          <TouchableOpacity
            style={styles.vaHeroCopyIcon}
            onPress={() => handleCopy(account.account_name, 'Account name')}
            activeOpacity={0.85}>
            <MaterialIcons name="content-copy" size={16} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderCreateVirtualAccountSection = (isReplacement = false) => (
    <View style={styles.createCard}>
      <View style={styles.verificationIcon}>
        <MaterialIcons name="fingerprint" size={28} color="#FF7F00" />
      </View>
      <ThemedText style={styles.createEyebrow}>SECURE ACCOUNT SETUP</ThemedText>
      <ThemedText style={styles.createTitle}>Verify your identity</ThemedText>
      <ThemedText style={styles.createDescription}>
        {isReplacement
          ? 'Choose BVN or NIN to replace your current account number.'
          : 'Choose BVN or NIN to create your dedicated account for wallet funding.'}
      </ThemedText>
      {isReplacement ? (
        <View style={styles.replaceWarning}>
          <MaterialIcons name="warning-amber" size={20} color="#B54708" />
          <ThemedText style={styles.replaceWarningText}>
            NetPay will no longer credit deposits sent to your previous account number.
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.identityTypeRow}>
        {(['nin', 'bvn'] as const).map((type) => {
          const isSelected = identityType === type;
          return (
            <TouchableOpacity
              key={type}
              style={[styles.identityTypeButton, isSelected && styles.identityTypeButtonSelected]}
              onPress={() => {
                if (identityType !== type) {
                  setIdentityNumber('');
                }
                setIdentityType(type);
              }}
              activeOpacity={0.8}>
              <ThemedText style={[styles.identityTypeText, isSelected && styles.identityTypeTextSelected]}>
                {type.toUpperCase()}
              </ThemedText>
            </TouchableOpacity>
          );
        })}
      </View>

      {identityType === 'nin' && savedNin ? (
        <View style={styles.savedNinBanner}>
          <MaterialIcons name="verified-user" size={20} color="#2E7D32" />
          <ThemedText style={styles.savedNinText}>
            NIN on file: {maskedSavedNin}. Leave the field blank to use it.
          </ThemedText>
        </View>
      ) : null}

      <View style={styles.inputGroup}>
        <ThemedText style={styles.inputLabel}>
          {identityType === 'nin' ? 'National Identification Number' : 'Bank Verification Number'}
        </ThemedText>
        <View style={styles.inputRow}>
          <MaterialIcons name="fingerprint" size={22} color="#667085" style={styles.inputIcon} />
          <TextInput
            style={styles.ninInput}
            placeholder={`Enter your 11-digit ${identityType.toUpperCase()}`}
            placeholderTextColor="#999"
            value={identityNumber}
            onChangeText={(value) => setIdentityNumber(value.replace(/\D/g, '').slice(0, 11))}
            keyboardType="numeric"
            maxLength={11}
          />
        </View>
        <ThemedText style={styles.ninHelperText}>
          {identityNumber.length}/11 digits ·{' '}
          {identityType === 'nin' && savedNin ? 'Optional if using saved NIN' : 'Required'}
        </ThemedText>
      </View>

      <TouchableOpacity
        style={[
          styles.createButton,
          (creating || !/^\d{11}$/.test(effectiveIdentityNumber)) && styles.createButtonDisabled,
        ]}
        onPress={handleCreateVirtualAccount}
        disabled={creating || !/^\d{11}$/.test(effectiveIdentityNumber)}
        activeOpacity={0.85}>
        {creating ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <ThemedText style={styles.createButtonText}>
            {isReplacement ? 'Replace account number' : 'Continue'}
          </ThemedText>
        )}
      </TouchableOpacity>
      <View style={styles.ninSecurityNote}>
        <MaterialIcons name="lock-outline" size={20} color="#667085" style={styles.securityIcon} />
        <ThemedText style={styles.ninSecurityText}>
          Your ID is sent securely to Flutterwave and saved to your account for verification. Check the beneficiary name shown by your bank before transferring; if it differs from the name here, do not send money and contact NetPay support.
        </ThemedText>
      </View>
    </View>
  );

  const renderHowItWorks = () => (
    <View style={styles.howItWorksCard}>
      <ThemedText style={styles.howItWorksTitle} lightColor="#1A2B4A">
        How it works
      </ThemedText>
      <View style={styles.howItWorksSteps}>
        <View style={styles.howItWorksStep}>
          <View style={styles.howItWorksIconWrap}>
            <MaterialIcons name="account-balance" size={22} color="#FF7F00" />
            <View style={styles.howItWorksBadge}>
              <Text style={styles.howItWorksBadgeText}>1</Text>
            </View>
          </View>
          <ThemedText style={styles.howItWorksStepTitle} lightColor="#1A2B4A">
            Transfer
          </ThemedText>
          <ThemedText style={styles.howItWorksStepDesc} lightColor="#667085">
            Transfer any amount. Select the bank name shown on your funding account.
          </ThemedText>
        </View>

        <MaterialIcons name="arrow-forward" size={18} color="#D0D5DD" style={styles.howItWorksArrow} />

        <View style={styles.howItWorksStep}>
          <View style={styles.howItWorksIconWrap}>
            <MaterialIcons name="account-balance-wallet" size={22} color="#FF7F00" />
            <View style={styles.howItWorksBadge}>
              <Text style={styles.howItWorksBadgeText}>2</Text>
            </View>
          </View>
          <ThemedText style={styles.howItWorksStepTitle} lightColor="#1A2B4A">
            Funds Reflect
          </ThemedText>
          <ThemedText style={styles.howItWorksStepDesc} lightColor="#667085">
            Funds are reflected in your NetPay wallet instantly
          </ThemedText>
        </View>

        <MaterialIcons name="arrow-forward" size={18} color="#D0D5DD" style={styles.howItWorksArrow} />

        <View style={styles.howItWorksStep}>
          <View style={styles.howItWorksIconWrap}>
            <MaterialIcons name="check-circle" size={22} color="#FF7F00" />
            <View style={styles.howItWorksBadge}>
              <Text style={styles.howItWorksBadgeText}>3</Text>
            </View>
          </View>
          <ThemedText style={styles.howItWorksStepTitle} lightColor="#1A2B4A">
            Start Using
          </ThemedText>
          <ThemedText style={styles.howItWorksStepDesc} lightColor="#667085">
            Use your balance to pay bills, buy airtime, data and more
          </ThemedText>
        </View>
      </View>
    </View>
  );

  const hasVirtualAccount = virtualAccounts.length > 0 || Boolean(virtualAccount?.account_number);
  const accountsToShow = virtualAccounts.length > 0 ? virtualAccounts : virtualAccount ? [virtualAccount] : [];

  const renderVirtualAccountScreen = () => (
    !hasVirtualAccount && isLoadingAccount ? (
      <View style={styles.accountLoadingCard}>
        <ActivityIndicator size="large" color="#FF7F00" />
        <ThemedText style={styles.accountLoadingText}>Loading your funding account…</ThemedText>
      </View>
    ) : !hasVirtualAccount && accountLoadError ? (
      <View style={styles.accountLoadingCard}>
        <MaterialIcons name="error-outline" size={28} color="#D92D20" />
        <ThemedText style={styles.accountLoadErrorText}>{accountLoadError}</ThemedText>
        <TouchableOpacity
          style={styles.retryAccountButton}
          onPress={() => void fetchVirtualAccount(true)}
          activeOpacity={0.85}>
          <ThemedText style={styles.retryAccountButtonText}>Try again</ThemedText>
        </TouchableOpacity>
      </View>
    ) : (
    <>
      {hasVirtualAccount && hasFlutterwaveAccount ? (
        <>
          <View style={styles.accountReadyHeader}>
            <View style={styles.accountReadyIcon}>
              <MaterialIcons name="check" size={25} color="#fff" />
            </View>
            <ThemedText style={styles.accountReadyTitle}>Account ready</ThemedText>
            <ThemedText style={styles.accountReadyDescription}>
              Transfer money from any bank to this account. Choose the bank name shown below in your banking app. Your NetPay wallet will be credited automatically.
            </ThemedText>
          </View>
          {accountsToShow.map((account) => (
            <View key={`${account.bank_code}-${account.account_number}`}>
              {renderVirtualAccountCard(account)}
            </View>
          ))}

          <View style={styles.infoBanner}>
            <View style={styles.infoIconContainer}>
              <ThemedText style={styles.infoIcon}>i</ThemedText>
            </View>
            <ThemedText style={styles.infoText}>
              Before sending, check that your bank shows the same account name as above. If it shows a different name, do not transfer and contact NetPay support. Your wallet is credited automatically once a transfer is confirmed.
            </ThemedText>
          </View>

          {isAutoChecking ? (
            <View style={styles.autoCheckRow}>
              <ActivityIndicator size="small" color="#FF7F00" />
              <ThemedText style={styles.autoCheckText}>Checking for your transfer…</ThemedText>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.checkBalanceButton, isCheckingBalance && styles.checkBalanceButtonDisabled]}
            onPress={handleCheckBalance}
            disabled={isCheckingBalance}
            activeOpacity={0.85}>
            {isCheckingBalance ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <ThemedText style={styles.checkBalanceButtonText}>I have added the money</ThemedText>
            )}
          </TouchableOpacity>
        </>
      ) : (
        renderCreateVirtualAccountSection(hasVirtualAccount)
      )}

      {renderHowItWorks()}
    </>
    )
  );

  return (
    <ThemedView style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <MaterialIcons name="arrow-back" size={24} color="#1A2B4A" />
        </TouchableOpacity>
        <ThemedText style={styles.headerTitle}>
          Fund Wallet
        </ThemedText>
        <TouchableOpacity
          onPress={() => router.push('/contact-us')}
          style={styles.headerAction}
          activeOpacity={0.85}>
          <MaterialIcons name="help-outline" size={24} color="#1A2B4A" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 32 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#FF7F00" colors={['#FF7F00']} />
          }>
          {error ? (
            <View style={styles.errorBanner}>
              <MaterialIcons name="error-outline" size={20} color="#d32f2f" style={styles.errorIcon} />
              <ThemedText style={styles.errorText}>{error}</ThemedText>
            </View>
          ) : null}

          {renderVirtualAccountScreen()}
        </ScrollView>
      </KeyboardAvoidingView>
      <Modal
        visible={showFundingSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={handleContinueToWallet}>
        <View style={styles.fundingSuccessOverlay}>
          <View style={styles.fundingSuccessModal}>
            <View style={styles.fundingSuccessIcon}>
              <MaterialIcons name="check" size={34} color="#fff" />
            </View>
            <ThemedText style={styles.fundingSuccessTitle}>Wallet funded successfully</ThemedText>
            <ThemedText style={styles.fundingSuccessMessage}>
              Your transfer has been confirmed and your wallet balance has been updated.
            </ThemedText>
            <TouchableOpacity
              style={styles.fundingSuccessButton}
              onPress={handleContinueToWallet}
              activeOpacity={0.85}>
              <ThemedText style={styles.fundingSuccessButtonText}>Go to dashboard</ThemedText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: '#fff',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A2B4A',
  },
  headerAction: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    flexGrow: 1,
  },
  accountLoadingCard: {
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: '#fff',
    borderRadius: 16,
  },
  accountLoadingText: {
    color: '#667085',
    fontSize: 14,
    textAlign: 'center',
  },
  accountLoadErrorText: {
    color: '#B42318',
    fontSize: 14,
    textAlign: 'center',
  },
  retryAccountButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FF7F00',
  },
  retryAccountButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  fundingSuccessOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(16, 24, 40, 0.55)',
  },
  fundingSuccessModal: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    padding: 24,
    borderRadius: 20,
    backgroundColor: '#fff',
  },
  fundingSuccessIcon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderRadius: 32,
    backgroundColor: '#22A957',
  },
  fundingSuccessTitle: {
    marginBottom: 8,
    color: '#101828',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  fundingSuccessMessage: {
    marginBottom: 20,
    color: '#667085',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  fundingSuccessButton: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#FF7F00',
  },
  fundingSuccessButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  accountReadyHeader: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 18,
  },
  accountReadyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#22A957',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  accountReadyTitle: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '800',
    color: '#101828',
    textAlign: 'center',
    marginBottom: 4,
  },
  accountReadyDescription: {
    maxWidth: 340,
    fontSize: 14,
    lineHeight: 20,
    color: '#667085',
    textAlign: 'center',
  },
  vaHeroCard: {
    backgroundColor: '#FF7F00',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    overflow: 'hidden',
  },
  vaHeroPatternTop: {
    position: 'absolute',
    right: -16,
    top: -24,
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  vaActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
  },
  vaActiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2E7D32',
  },
  vaActiveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1A2B4A',
  },
  vaHeroBankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vaBankLogo: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaBankLogoText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FF7F00',
  },
  vaHeroField: {
    flex: 1,
    minWidth: 0,
  },
  vaHeroFieldLabel: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.8)',
    marginBottom: 1,
  },
  vaHeroFieldValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },
  vaHeroBankName: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '800',
    color: '#fff',
  },
  vaHeroBankHint: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.92)',
    fontWeight: '600',
  },
  vaActiveBadgeWrap: {
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  vaHeroAccountNumber: {
    fontSize: 18,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: 0.4,
  },
  vaHeroDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginVertical: 8,
  },
  vaHeroDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  vaHeroCopyIcon: {
    padding: 4,
  },
  howItWorksCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    padding: 16,
    paddingTop: 18,
    marginBottom: 8,
    overflow: 'visible',
  },
  howItWorksTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A2B4A',
    marginBottom: 16,
  },
  howItWorksSteps: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  howItWorksStep: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
    overflow: 'visible',
  },
  howItWorksIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFF3E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    position: 'relative',
    overflow: 'visible',
  },
  howItWorksBadge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF7F00',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    zIndex: 2,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
  },
  howItWorksBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#fff',
    lineHeight: 16,
    textAlign: 'center',
    includeFontPadding: false,
  },
  howItWorksStepTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1A2B4A',
    marginBottom: 4,
    textAlign: 'center',
  },
  howItWorksStepDesc: {
    fontSize: 10,
    color: '#667085',
    lineHeight: 14,
    textAlign: 'center',
  },
  howItWorksArrow: {
    marginTop: 18,
    marginHorizontal: 2,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF3E8',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 16,
    borderRadius: 12,
  },
  infoIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF7F00',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  infoIcon: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: '#333',
    lineHeight: 18,
  },
  checkBalanceButton: {
    backgroundColor: '#FF7F00',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  autoCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 12,
  },
  autoCheckText: {
    fontSize: 13,
    color: '#667085',
  },
  checkBalanceButtonDisabled: {
    opacity: 0.6,
  },
  checkBalanceButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
  createCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 22,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EAECF0',
    shadowColor: '#101828',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    alignItems: 'stretch',
  },
  verificationIcon: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: '#FFF1E6',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  createEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1,
    fontWeight: '800',
    color: '#FF7F00',
    textAlign: 'center',
    marginBottom: 5,
  },
  createTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: '#101828',
    marginBottom: 6,
    textAlign: 'center',
  },
  createDescription: {
    fontSize: 14,
    color: '#667085',
    marginBottom: 22,
    lineHeight: 20,
    textAlign: 'center',
  },
  savedNinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#E8F5E9',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  savedNinText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#2E7D32',
  },
  identityTypeRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  identityTypeButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    backgroundColor: '#fff',
  },
  identityTypeButtonSelected: {
    borderColor: '#FF7F00',
    backgroundColor: '#FFF3E8',
  },
  identityTypeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#667085',
  },
  identityTypeTextSelected: {
    color: '#F45B00',
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#101828',
    marginBottom: 9,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 13,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#D0D5DD',
    minHeight: 56,
  },
  inputIcon: {
    marginRight: 12,
  },
  ninInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#101828',
    paddingVertical: 12,
  },
  ninHelperText: {
    marginTop: 8,
    fontSize: 12,
    color: '#667085',
  },
  createButton: {
    backgroundColor: '#F45B00',
    borderRadius: 14,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButtonDisabled: {
    opacity: 0.6,
  },
  replaceWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFAEB',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  replaceWarningText: {
    flex: 1,
    color: '#93370D',
    fontSize: 13,
    lineHeight: 18,
  },
  createButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
  ninSecurityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#EAECF0',
  },
  securityIcon: {
    marginRight: 10,
  },
  ninSecurityText: {
    flex: 1,
    fontSize: 13,
    color: '#475467',
    lineHeight: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fdecea',
    marginBottom: 16,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  errorIcon: {
    marginRight: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#d32f2f',
  },
});
