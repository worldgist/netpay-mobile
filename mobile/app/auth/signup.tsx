import { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { NetpayLoadingAnimation } from '@/components/netpay-loading-animation';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { checkSignupAvailability } from '@/utils/signup-availability';
import { authRedirectUrls } from '@/constants/site';
import { isExistingUnconfirmedSignup, sendVerificationCode } from '@/utils/email-verification';
import { buildRouteHref } from '@/utils/router-href';
import { SeoHead } from '@/components/seo-head';
import { AuthDivider, GoogleAuthButton } from '@/components/google-auth-button';
import { signInWithGoogle } from '@/utils/google-auth';
import { navigateAfterAuthenticatedSession } from '@/utils/post-auth-navigation';
import { showAlert } from '@/utils/show-alert';

export default function SignupScreen() {
  const router = useRouter();
  const { ref: refParam } = useLocalSearchParams<{ ref?: string }>();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [emailExists, setEmailExists] = useState(false);
  const [phoneExists, setPhoneExists] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const [formError, setFormError] = useState('');
  const emailCheckTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phoneCheckTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof refParam === 'string' && refParam.trim()) {
      setReferralCode(refParam.trim());
    }
  }, [refParam]);

  const checkEmailAvailability = async (emailToCheck: string) => {
    const trimmedEmail = emailToCheck.trim().toLowerCase();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setEmailExists(false);
      return;
    }

    try {
      setCheckingEmail(true);
      const availability = await checkSignupAvailability({ email: trimmedEmail, phone: null });

      if (!availability.success) {
        console.warn('Email availability check failed:', availability.error);
        setEmailExists(false);
        return;
      }

      setEmailExists(availability.emailExists);
    } catch (err) {
      console.error('Error checking email availability:', err);
      setEmailExists(false);
    } finally {
      setCheckingEmail(false);
    }
  };

  const checkPhoneAvailability = async (phoneToCheck: string) => {
    const sanitizedPhone = phoneToCheck.replace(/[^0-9]/g, '');

    if (!sanitizedPhone || sanitizedPhone.length < 10) {
      setPhoneExists(false);
      return;
    }

    try {
      setCheckingPhone(true);
      const availability = await checkSignupAvailability({ email: null, phone: sanitizedPhone });

      if (!availability.success) {
        console.warn('Phone availability check failed:', availability.error);
        setPhoneExists(false);
        return;
      }

      setPhoneExists(availability.phoneExists);
    } catch (err) {
      console.error('Error checking phone availability:', err);
      setPhoneExists(false);
    } finally {
      setCheckingPhone(false);
    }
  };

  // Debounced email check
  useEffect(() => {
    if (emailCheckTimeout.current) {
      clearTimeout(emailCheckTimeout.current);
    }

    emailCheckTimeout.current = setTimeout(() => {
      if (email) {
        checkEmailAvailability(email);
      } else {
        setEmailExists(false);
      }
    }, 500); // Wait 500ms after user stops typing

    return () => {
      if (emailCheckTimeout.current) {
        clearTimeout(emailCheckTimeout.current);
      }
    };
  }, [email]);

  // Debounced phone check
  useEffect(() => {
    if (phoneCheckTimeout.current) {
      clearTimeout(phoneCheckTimeout.current);
    }

    phoneCheckTimeout.current = setTimeout(() => {
      if (phone) {
        checkPhoneAvailability(phone);
      } else {
        setPhoneExists(false);
      }
    }, 500); // Wait 500ms after user stops typing

    return () => {
      if (phoneCheckTimeout.current) {
        clearTimeout(phoneCheckTimeout.current);
      }
    };
  }, [phone]);

  const handleGoogleSignUp = async () => {
    try {
      setGoogleLoading(true);
      const result = await signInWithGoogle({ referralCode });
      if (result.cancelled) return;
      if (result.error) {
        showAlert('Google Sign-Up', result.error);
        return;
      }
      if (Platform.OS !== 'web') {
        await navigateAfterAuthenticatedSession(router);
      }
    } catch (err) {
      showAlert(
        'Google Sign-Up',
        err instanceof Error ? err.message : 'Unable to sign up with Google.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const reportSignupError = (title: string, message: string) => {
    setFormError(message);
    showAlert(title, message);
  };

  const handleCreateAccount = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedFirstName = firstName.trim();
    const trimmedLastName = lastName.trim();
    const trimmedPhone = phone.trim();
    const trimmedReferral = referralCode.trim();
    const sanitizedPhone = trimmedPhone ? trimmedPhone.replace(/[^0-9]/g, '') : '';
    setFormError('');

    if (!trimmedFirstName || !trimmedLastName) {
      reportSignupError('Sign Up', 'Please provide your first and last name.');
      return;
    }

    if (!trimmedEmail) {
      reportSignupError('Sign Up', 'Please enter a valid email address.');
      return;
    }

    if (emailExists) {
      reportSignupError('Sign Up', 'This email is already registered. Please sign in instead.');
      return;
    }

    if (sanitizedPhone && phoneExists) {
      reportSignupError('Sign Up', 'This phone number is already linked to an account.');
      return;
    }

    if (!password || password.length < 6) {
      reportSignupError('Sign Up', 'Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      reportSignupError('Sign Up', 'Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const availability = await checkSignupAvailability({
        email: trimmedEmail,
        phone: sanitizedPhone || null,
      });

      if (availability.success && availability.emailExists) {
        reportSignupError('Sign Up', 'An account with this email already exists. Please sign in instead.');
        return;
      }

      if (availability.success && sanitizedPhone && availability.phoneExists) {
        reportSignupError('Sign Up', 'This phone number is already linked to an account.');
        return;
      }

      const redirectTo = authRedirectUrls.emailVerification(trimmedEmail);
      let signUpData: Awaited<ReturnType<typeof supabase.auth.signUp>>['data'] | null = null;
      let signUpError: Awaited<ReturnType<typeof supabase.auth.signUp>>['error'] | null = null;

      ({ data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            first_name: trimmedFirstName,
            last_name: trimmedLastName,
            phone: sanitizedPhone || null,
            referral_code_used: trimmedReferral || null,
          },
        },
      }));

      if (signUpError && /redirect|invalid.*url/i.test(signUpError.message)) {
        ({ data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              first_name: trimmedFirstName,
              last_name: trimmedLastName,
              phone: sanitizedPhone || null,
              referral_code_used: trimmedReferral || null,
            },
          },
        }));
      }

      if (signUpError) {
        reportSignupError('Sign Up Failed', signUpError.message || 'We could not create your account.');
        return;
      }

      if (isExistingUnconfirmedSignup(signUpData?.user)) {
        const delivery = await sendVerificationCode(trimmedEmail);

        if (!delivery.sent) {
          reportSignupError(
            'Account Already Exists',
            delivery.error ||
              'This email is already registered but not verified. Tap Resend Code on the next screen to receive a new code.',
          );
        } else {
          showAlert(
            'Verify Your Email',
            'This email is already registered but not verified. We sent a new verification code to your inbox.',
          );
        }

        router.push(buildRouteHref('/email-verification', {
          email: trimmedEmail,
          sent: delivery.sent ? '1' : '0',
        }));
        return;
      }

      const createdUserId = signUpData?.user?.id || null;

      if (trimmedReferral && createdUserId && signUpData?.session) {
        try {
          const { data: referralResponse, error: referralError } = await supabase.functions.invoke(
            'apply-referral-code',
            {
              body: {
                referral_code: trimmedReferral,
                referred_user_id: createdUserId,
                referred_email: trimmedEmail,
                referred_phone: sanitizedPhone || null,
              },
            }
          );

          if (referralError || referralResponse?.success === false) {
            const message =
              (referralResponse && 'error' in referralResponse && typeof referralResponse.error === 'string'
                ? referralResponse.error
                : referralError?.message) || 'Unable to apply referral code.';
            showAlert('Referral Code', message);
          }
        } catch (referralException) {
          console.error('Failed to apply referral code:', referralException);
          showAlert('Referral Code', 'Unable to apply referral code. Please try again later.');
        }
      }

      if (signUpData?.session) {
        router.replace('/setup-pin');
        return;
      }

      showAlert(
        'Verify Your Email',
        'We sent a 6-digit code and a verify link to your email. Enter the code in the app or tap the link to verify instantly.',
      );
      router.push(buildRouteHref('/email-verification', { email: trimmedEmail, sent: '1' }));
    } catch (err) {
      reportSignupError('Sign Up Error', err instanceof Error ? err.message : 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <SeoHead page="signup" />
      <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <ThemedView style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
              <MaterialIcons name="arrow-back" size={24} color="#000" />
            </TouchableOpacity>
            <Image
              source={require('@/assets/images/logo.png')}
              style={styles.logoImage}
              contentFit="contain"
            />
            <View style={styles.placeholder} />
          </View>

          {/* Title Section */}
          <View style={styles.titleSection}>
            <ThemedText style={styles.title}>
              Create Account
            </ThemedText>
            <ThemedText style={styles.subtitle}>
              Sign up to get started
            </ThemedText>
          </View>

          <GoogleAuthButton
            onPress={handleGoogleSignUp}
            loading={googleLoading}
            disabled={loading}
            label="Continue with Google"
          />
          <AuthDivider label="or sign up with email" />

          {/* Name Row */}
          <View style={styles.row}>
            <View style={[styles.inputContainer, styles.halfWidth]}>
              <MaterialIcons name="person" size={20} color="#FF7F00" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="First name"
                placeholderTextColor="#999"
                value={firstName}
                onChangeText={setFirstName}
                autoCapitalize="words"
                maxLength={50}
              />
            </View>
            <View style={[styles.inputContainer, styles.halfWidth]}>
              <MaterialIcons name="person" size={20} color="#FF7F00" style={styles.inputIcon} />
              <TextInput
                style={styles.input}
                placeholder="Last name"
                placeholderTextColor="#999"
                value={lastName}
                onChangeText={setLastName}
                autoCapitalize="words"
              />
            </View>
          </View>

          {/* Email Input */}
          <View>
            <View style={[styles.inputContainer, emailExists && styles.inputContainerError]}>
              <MaterialIcons 
                name="email" 
                size={20} 
                color={emailExists ? '#F44336' : '#FF7F00'} 
                style={styles.inputIcon} 
              />
              <TextInput
                style={styles.input}
                placeholder="Email address"
                placeholderTextColor="#999"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {checkingEmail ? (
                <NetpayLoadingAnimation size={22} strokeWidth={2} style={styles.checkingIndicator} />
              ) : null}
              {!checkingEmail && email.includes('@') ? (
                <MaterialIcons 
                  name={emailExists ? 'error' : 'check-circle'} 
                  size={20} 
                  color={emailExists ? '#F44336' : '#4CAF50'} 
                />
              ) : null}
            </View>
            {emailExists ? (
              <ThemedText style={styles.errorText}>
                This email is already registered. Please sign in instead.
              </ThemedText>
            ) : null}
          </View>

          {/* Phone Input */}
          <View>
            <View style={[styles.inputContainer, phoneExists && styles.inputContainerError]}>
              <MaterialIcons 
                name="phone" 
                size={20} 
                color={phoneExists ? '#F44336' : '#FF7F00'} 
                style={styles.inputIcon} 
              />
              <TextInput
                style={styles.input}
                placeholder="Phone number"
                placeholderTextColor="#999"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
              {checkingPhone ? (
                <NetpayLoadingAnimation size={22} strokeWidth={2} style={styles.checkingIndicator} />
              ) : null}
              {!checkingPhone && phone.replace(/[^0-9]/g, '').length >= 10 ? (
                <MaterialIcons 
                  name={phoneExists ? 'error' : 'check-circle'} 
                  size={20} 
                  color={phoneExists ? '#F44336' : '#4CAF50'} 
                />
              ) : null}
            </View>
            {phoneExists ? (
              <ThemedText style={styles.errorText}>
                This phone number is already linked to an account.
              </ThemedText>
            ) : null}
          </View>

          {/* Password Input */}
          <View style={styles.inputContainer}>
            <MaterialIcons name="lock" size={20} color="#FF7F00" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#999"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              style={styles.eyeIcon}>
              <MaterialIcons
                name={showPassword ? 'visibility' : 'visibility-off'}
                size={20}
                color="#FF7F00"
              />
            </TouchableOpacity>
          </View>

          {/* Confirm Password Input */}
          <View style={styles.inputContainer}>
            <MaterialIcons name="lock" size={20} color="#FF7F00" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Confirm password"
              placeholderTextColor="#999"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowConfirmPassword(!showConfirmPassword)}
              style={styles.eyeIcon}>
              <MaterialIcons
                name={showConfirmPassword ? 'visibility' : 'visibility-off'}
                size={20}
                color="#FF7F00"
              />
            </TouchableOpacity>
          </View>

          {/* Referral Code Input */}
          <View style={styles.inputContainer}>
            <MaterialIcons name="person" size={20} color="#FF7F00" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Referral code (optional)"
              placeholderTextColor="#999"
              value={referralCode}
              onChangeText={setReferralCode}
              autoCapitalize="none"
            />
          </View>

          {formError ? <ThemedText style={styles.errorText}>{formError}</ThemedText> : null}

          {/* Create Account Button */}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Create Account"
            style={[
              styles.createButton, 
              (loading || googleLoading || emailExists || phoneExists) && { opacity: 0.7 }
            ]}
            onPress={handleCreateAccount}
            disabled={loading || googleLoading || emailExists || phoneExists}>
            {loading ? (
              <NetpayLoadingAnimation size={40} variant="onBrand" strokeWidth={2.5} />
            ) : (
              <View style={styles.buttonTextContainer}>
                <ThemedText 
                  style={styles.createButtonText}
                  numberOfLines={1}
                >
                  Create Account
                </ThemedText>
              </View>
            )}
          </TouchableOpacity>

          {/* Sign In Link */}
          <View style={styles.signInContainer}>
            <ThemedText style={styles.signInText}>Already have an account? </ThemedText>
            <TouchableOpacity onPress={() => router.push('/auth/login')}>
              <ThemedText style={styles.signInLink}>Sign in</ThemedText>
            </TouchableOpacity>
          </View>
        </ThemedView>
      </ScrollView>
    </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FC',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 32,
    justifyContent: 'center',
  },
  content: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 480 : 420,
    alignSelf: 'center',
    paddingHorizontal: Platform.OS === 'web' ? 32 : 28,
    paddingTop: Platform.OS === 'ios' ? 56 : 48,
    paddingBottom: 40,
    backgroundColor: '#fff',
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
    borderBottomWidth: 0,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  logoImage: {
    width: 120,
    height: 120,
  },
  placeholder: {
    width: 40,
  },
  titleSection: {
    alignItems: 'center',
    marginBottom: 28,
    paddingHorizontal: 4,
    width: '100%',
    paddingTop: Platform.OS === 'ios' ? 12 : 0,
    paddingBottom: Platform.OS === 'ios' ? 4 : 0,
  },
  title: {
    fontSize: Platform.OS === 'ios' ? 27 : 28,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
    textAlign: 'center',
    includeFontPadding: true,
    width: '100%',
    flexShrink: 1,
    paddingHorizontal: 4,
    paddingTop: Platform.OS === 'ios' ? 8 : 0,
    paddingBottom: Platform.OS === 'ios' ? 8 : 0,
    lineHeight: Platform.OS === 'ios' ? 34 : 36,
    overflow: 'visible',
  },
  subtitle: {
    fontSize: 15,
    color: '#666',
    textAlign: 'center',
    lineHeight: 21,
    width: '100%',
    flexShrink: 1,
    alignSelf: 'stretch',
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF6EE',
    borderRadius: 32,
    paddingHorizontal: Platform.OS === 'web' ? 18 : 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#FF7F00',
    minHeight: Platform.OS === 'web' ? 64 : 56,
    height: Platform.OS === 'web' ? 64 : 56,
  },
  inputContainerError: {
    borderColor: '#F44336',
    backgroundColor: '#FFF5F5',
  },
  checkingIndicator: {
    marginLeft: 8,
  },
  errorText: {
    color: '#F44336',
    fontSize: 14,
    marginTop: -12,
    marginBottom: 8,
    marginLeft: 4,
  },
  halfWidth: {
    flex: 1,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: Platform.OS === 'web' ? 18 : 16,
    lineHeight: Platform.OS === 'web' ? 24 : undefined,
    color: '#333',
    minWidth: 0,
    minHeight: Platform.OS === 'web' ? 64 : undefined,
    paddingVertical: Platform.OS === 'web' ? 16 : 0,
    includeFontPadding: false,
    // @ts-expect-error web-only
    outlineStyle: Platform.OS === 'web' ? 'none' : undefined,
  },
  eyeIcon: {
    padding: Platform.OS === 'web' ? 10 : 4,
  },
  createButton: {
    backgroundColor: '#FF7F00',
    borderRadius: 12,
    minHeight: Platform.OS === 'web' ? 64 : 56,
    paddingVertical: 16,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
    width: '100%',
  },
  buttonTextContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButtonText: {
    color: '#fff',
    fontSize: Platform.OS === 'web' ? 18 : 16,
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
  },
  signInContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  signInText: {
    color: '#333',
    fontSize: 16,
  },
  signInLink: {
    color: '#FF7F00',
    fontSize: 16,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
