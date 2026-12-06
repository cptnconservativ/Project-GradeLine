import { LOCATION_POLICY } from '@gradeline/core';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useAuth } from './auth';
import { isConnectionProblem, loadCache, saveCache, withTimeout } from './offline';
import { supabase } from './supabase';

/**
 * Has this person agreed to the current location policy? Checked once after
 * sign-in. Once agreed, the answer is kept on the phone, so the app opens with
 * no signal. Until they agree, the layout shows only the policy screen.
 */

type Status = 'checking' | 'needed' | 'agreed';

interface PolicyState {
  status: Status;
  /** Records the agreement. Returns an error message, or null when saved. */
  agree: () => Promise<string | null>;
}

const PolicyContext = createContext<PolicyState>({ status: 'checking', agree: async () => null });

const CACHE_NAME = `location-policy-${LOCATION_POLICY.version}`;

export function LocationPolicyProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<{ userId: string | null; status: Status }>({ userId: null, status: 'checking' });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const cached = await loadCache<boolean>(userId, CACHE_NAME);
      if (cached?.value) {
        if (!cancelled) setState({ userId, status: 'agreed' });
        return;
      }
      try {
        const { data } = await withTimeout(
          supabase
            .from('location_policy_acknowledgments')
            .select('id')
            .eq('user_id', userId)
            .eq('policy_version', LOCATION_POLICY.version)
            .maybeSingle(),
        );
        if (data) await saveCache(userId, CACHE_NAME, true);
        if (!cancelled) setState({ userId, status: data ? 'agreed' : 'needed' });
      } catch {
        // No signal and never agreed on this phone: ask (saving needs signal).
        if (!cancelled) setState({ userId, status: 'needed' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const agree = useCallback(async () => {
    if (!userId) return 'Please sign in again.';
    try {
      const { error } = await withTimeout(
        supabase.from('location_policy_acknowledgments').insert({
          user_id: userId,
          policy_version: LOCATION_POLICY.version,
          platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
        }),
      );
      // Already agreed (for example on another phone) counts as agreed.
      if (error && !error.message.includes('duplicate key')) {
        return isConnectionProblem(error.message) ? "No signal. Try again when you have signal." : error.message;
      }
    } catch {
      return 'No signal. Try again when you have signal.';
    }
    await saveCache(userId, CACHE_NAME, true);
    setState({ userId, status: 'agreed' });
    return null;
  }, [userId]);

  const status: Status = !userId ? 'checking' : state.userId === userId ? state.status : 'checking';
  return <PolicyContext.Provider value={{ status, agree }}>{children}</PolicyContext.Provider>;
}

export function useLocationPolicy() {
  return useContext(PolicyContext);
}
