import { router, Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { LocationPolicyProvider, useLocationPolicy } from '@/lib/location-policy';
// Registers the job site alert's background task when the app loads.
import '@/lib/reminders';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useAuth();
  const policy = useLocationPolicy();
  // Signed in with a temporary password from the office: pick a new one first.
  const mustChange = Boolean(session?.user.user_metadata?.must_change_password);
  // Then read and agree to the location policy before clocking in.
  const mustAgree = !!session && !mustChange && policy.status === 'needed';
  const checking = loading || (!!session && !mustChange && policy.status === 'checking');
  const blocked = mustChange || mustAgree;
  const stage = !session ? 'signed-out' : mustChange ? 'password' : mustAgree ? 'policy' : 'open';
  const lastStage = useRef(stage);
  const pathname = usePathname();

  // Steps after sign-in, in order: new password (if temporary) -> location
  // policy (if not yet agreed) -> clock screen. Keep the person on the step
  // they're at, and move on by itself when it's done.
  useEffect(() => {
    if (checking) return;
    const was = lastStage.current;
    lastStage.current = stage;
    if (stage === 'password' && pathname !== '/change-password') router.replace('/change-password');
    else if (stage === 'policy' && pathname !== '/location-policy') router.replace('/location-policy');
    else if ((was === 'password' || was === 'policy') && stage === 'open') router.replace('/');
  }, [stage, pathname, checking]);

  useEffect(() => {
    if (!checking) SplashScreen.hideAsync();
  }, [checking]);

  if (checking) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Signed-in screens */}
      <Stack.Protected guard={!!session && !blocked}>
        <Stack.Screen name="index" />
        <Stack.Screen name="clock-in" />
        <Stack.Screen name="clock-out" />
        <Stack.Screen name="crew" />
        <Stack.Screen name="crew-clock-in" />
        <Stack.Screen name="crew-clock-out" />
        <Stack.Screen name="daily-logs" />
        <Stack.Screen name="daily-log" />
        <Stack.Screen name="reminders" />
        <Stack.Screen name="schedule" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !mustChange}>
        <Stack.Screen name="location-policy" />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="change-password" />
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
      <LocationPolicyProvider>
        <RootNavigator />
      </LocationPolicyProvider>
    </AuthProvider>
  );
}
