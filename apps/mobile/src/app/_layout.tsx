import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
// Registers the job site alert's background task when the app loads.
import '@/lib/reminders';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Signed-in screens */}
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="index" />
        <Stack.Screen name="clock-in" />
        <Stack.Screen name="clock-out" />
        <Stack.Screen name="crew" />
        <Stack.Screen name="crew-clock-in" />
        <Stack.Screen name="crew-clock-out" />
        <Stack.Screen name="reminders" />
        <Stack.Screen name="schedule" />
      </Stack.Protected>
      {/* Signed-out screens */}
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}
