import type { UserDto } from '@lemon/shared';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { loadSavedServerUrl, loginToServer, testServerHealth } from '../lib/api';
import type { ThemeColors } from '../lib/theme';

interface AuthScreenProps {
  colors: ThemeColors;
  onAuthenticated: (user: UserDto) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ colors, onAuthenticated }) => {
  const [serverUrl, setServerUrl] = useState('https://');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void loadSavedServerUrl().then((saved) => {
      if (saved) setServerUrl(saved);
    });
  }, []);

  async function handleTest() {
    setErrorMsg(null);
    setStatusMsg(null);
    setTesting(true);
    try {
      const health = await testServerHealth(serverUrl);
      setStatusMsg(`连接成功 · 服务正常（FTS5: ${health.ftsTrigram ? '已启用' : '基础模式'}）`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '无法连接到服务器');
    } finally {
      setTesting(false);
    }
  }

  async function handleLogin() {
    setErrorMsg(null);
    setLoading(true);
    try {
      const { user } = await loginToServer(serverUrl, username.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: colors.bg }]}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.brandRow}>
          <Text style={[styles.brand, { color: colors.text }]}>Lemon</Text>
          <View style={styles.vpsBadge}>
            <Text style={styles.vpsText}>VPS</Text>
          </View>
        </View>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          连接到你的私有 Lemon 服务器
        </Text>

        <Text style={[styles.label, { color: colors.textSecondary }]}>VPS 服务器地址</Text>
        <View style={styles.serverRow}>
          <TextInput
            value={serverUrl}
            onChangeText={setServerUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://lemon.yourdomain.com"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              styles.serverInput,
              { backgroundColor: colors.bg, borderColor: colors.borderStrong, color: colors.text },
            ]}
          />
          <Pressable
            onPress={() => void handleTest()}
            disabled={testing}
            style={[styles.testBtn, { backgroundColor: colors.subtle }]}
          >
            {testing ? (
              <ActivityIndicator size="small" color={colors.green} />
            ) : (
              <Text style={[styles.testBtnText, { color: colors.textSecondary }]}>测速</Text>
            )}
          </Pressable>
        </View>

        <Text style={[styles.label, { color: colors.textSecondary }]}>用户名</Text>
        <TextInput
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="admin"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.bg, borderColor: colors.borderStrong, color: colors.text },
          ]}
        />

        <Text style={[styles.label, { color: colors.textSecondary }]}>密码</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="输入登录密码"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.bg, borderColor: colors.borderStrong, color: colors.text },
          ]}
        />

        {statusMsg && (
          <View style={[styles.notice, { backgroundColor: colors.greenSoft }]}>
            <Text style={{ color: colors.greenText, fontSize: 12 }}>{statusMsg}</Text>
          </View>
        )}

        {errorMsg && (
          <View style={[styles.notice, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
            <Text style={{ color: colors.danger, fontSize: 12 }}>{errorMsg}</Text>
          </View>
        )}

        <Pressable
          onPress={() => void handleLogin()}
          disabled={loading || !serverUrl.trim() || !username.trim() || !password}
          style={[
            styles.submitBtn,
            {
              backgroundColor:
                loading || !password ? colors.greenDisabled : colors.green,
            },
          ]}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>连接并登录</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 24,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  brand: { fontSize: 24, fontWeight: '700' },
  vpsBadge: { backgroundColor: '#323232', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  vpsText: { color: '#facc15', fontSize: 11, fontWeight: '700' },
  subtitle: { textAlign: 'center', fontSize: 13, marginTop: 6, marginBottom: 22 },
  label: { fontSize: 12, marginBottom: 6, marginTop: 10 },
  serverRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  serverInput: { flex: 1 },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  testBtn: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  testBtnText: { fontSize: 13, fontWeight: '600' },
  notice: { marginTop: 14, padding: 10, borderRadius: 8 },
  submitBtn: {
    marginTop: 20,
    height: 46,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
