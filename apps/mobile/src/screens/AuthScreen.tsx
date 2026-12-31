import type { UserDto } from '@lemon/shared';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  formatAuthError,
  registerWithEmailNative,
  signInWithEmailNative,
  signInWithGoogleNative,
} from '../lib/api';
import type { ThemeColors } from '../lib/theme';

interface AuthScreenProps {
  colors: ThemeColors;
  onAuthenticated: (user: UserDto) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ colors, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleEmailSubmit() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('请输入有效的邮箱地址');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('密码至少需要 6 位');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    try {
      const { user } =
        mode === 'register'
          ? await registerWithEmailNative(trimmedEmail, password)
          : await signInWithEmailNative(trimmedEmail, password);
      onAuthenticated(user);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setGoogleLoading(true);
    try {
      const { user } = await signInWithGoogleNative();
      onAuthenticated(user);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  }

  const busy = loading || googleLoading;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: colors.bg }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.brandRow}>
            <Text style={[styles.brand, { color: colors.text }]}>Lemon</Text>
            <View style={styles.cloudBadge}>
              <Text style={styles.cloudText}>CLOUD</Text>
            </View>
          </View>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            像发消息一样无压力记录闪念 · 手机与网页实时云同步
          </Text>

          {/* Login / Register Segmented Tabs */}
          <View style={[styles.tabRow, { backgroundColor: colors.bg }]}>
            <Pressable
              onPress={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              style={[
                styles.tabBtn,
                mode === 'login' && { backgroundColor: colors.surface },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: mode === 'login' ? colors.text : colors.textMuted },
                ]}
              >
                邮箱登录
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              style={[
                styles.tabBtn,
                mode === 'register' && { backgroundColor: colors.surface },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: mode === 'register' ? colors.text : colors.textMuted },
                ]}
              >
                注册新账号
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.label, { color: colors.textSecondary }]}>邮箱</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="you@example.com"
            placeholderTextColor={colors.textMuted}
            editable={!busy}
            style={[
              styles.input,
              {
                backgroundColor: colors.bg,
                borderColor: colors.borderStrong,
                color: colors.text,
              },
            ]}
          />

          <Text style={[styles.label, { color: colors.textSecondary }]}>密码</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType={mode === 'register' ? 'newPassword' : 'password'}
            placeholder={mode === 'register' ? '设置登录密码（至少 6 位）' : '输入登录密码'}
            placeholderTextColor={colors.textMuted}
            editable={!busy}
            onSubmitEditing={() => void handleEmailSubmit()}
            returnKeyType="done"
            style={[
              styles.input,
              {
                backgroundColor: colors.bg,
                borderColor: colors.borderStrong,
                color: colors.text,
              },
            ]}
          />

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <Pressable
            onPress={() => void handleEmailSubmit()}
            disabled={busy}
            style={[
              styles.submitBtn,
              { backgroundColor: colors.green, opacity: busy ? 0.65 : 1 },
            ]}
          >
            {loading ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.submitText}>
                {mode === 'register' ? '注册并进入 Lemon' : '登录我的 Lemon'}
              </Text>
            )}
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            <Text style={[styles.dividerText, { color: colors.textMuted }]}>或</Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          </View>

          <Pressable
            onPress={() => void handleGoogleLogin()}
            disabled={busy}
            style={[
              styles.googleBtn,
              {
                backgroundColor: colors.bg,
                borderColor: colors.borderStrong,
                opacity: busy ? 0.65 : 1,
              },
            ]}
          >
            {googleLoading ? (
              <ActivityIndicator color={colors.textSecondary} />
            ) : (
              <Text style={[styles.googleText, { color: colors.textSecondary }]}>
                使用 Google 账号登录（需 Chrome）
              </Text>
            )}
          </Pressable>

          <Text style={[styles.hint, { color: colors.textMuted }]}>
            登录态安全保存在本机，下次打开秒进卡片流，与网页端共用同一账号即可同步
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 24,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  brand: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  cloudBadge: {
    backgroundColor: '#323232',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  cloudText: {
    color: '#facc15',
    fontSize: 11,
    fontWeight: '700',
  },
  subtitle: {
    textAlign: 'center',
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 18,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    fontSize: 12,
    marginBottom: 5,
    marginTop: 6,
  },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 6,
  },
  errorText: {
    fontSize: 12,
    color: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 8,
  },
  submitBtn: {
    height: 46,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  submitText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 11,
  },
  googleBtn: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleText: {
    fontSize: 13,
    fontWeight: '500',
  },
  hint: {
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 14,
  },
});
