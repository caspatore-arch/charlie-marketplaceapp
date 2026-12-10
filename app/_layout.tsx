/**
 * Root layout: gesture handler root, safe-area provider, React Query + tRPC
 * providers, auth provider, and the root Stack (tabs + modal routes).
 */
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
// Per-weight subpath imports: the package root re-exports all 18 faces and
// would put every one of them in the web export.
import { Montserrat_400Regular } from '@expo-google-fonts/montserrat/400Regular';
import { Montserrat_500Medium } from '@expo-google-fonts/montserrat/500Medium';
import { Montserrat_600SemiBold } from '@expo-google-fonts/montserrat/600SemiBold';
import { Montserrat_700Bold } from '@expo-google-fonts/montserrat/700Bold';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { trpc, trpcClient } from '@/lib/trpc';
import { countVisit } from '@/lib/visit';
import { AuthProvider } from '@/components/AuthProvider';
import { colors, fontFamilyFor, type } from '@/constants/theme';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { HeaderCloseButton } from '@/components/ui/HeaderCloseButton';
import { NotificationPermissionGate } from '@/components/notifications/NotificationPermissionGate';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
  });
  const fontsSettled = fontsLoaded || !!fontError;

  // Hide the splash once fonts load OR fail: a font error must never trap
  // users on the splash. On error the app renders in the system font.
  useEffect(() => {
    if (fontsSettled) SplashScreen.hideAsync().catch(() => {});
  }, [fontsSettled]);

  // One visit per tab (web) or launch (phone) for the founder dashboard.
  useEffect(() => {
    countVisit();
  }, []);

  if (!fontsSettled) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <trpc.Provider client={trpcClient} queryClient={queryClient}>
            <AuthProvider>
              <StatusBar style="dark" />
              <ConnectionBanner />
              <NotificationPermissionGate />
              <Stack
                screenOptions={{
                  headerStyle: { backgroundColor: colors.bg },
                  headerTintColor: colors.ink,
                  headerShadowVisible: false,
                  contentStyle: { backgroundColor: colors.bg },
                  // Pushed screens show their own `title` and the native back
                  // button. The wordmark lives only on the tabs and the welcome
                  // screen (both headerShown: false and draw their own logo).
                  // Modal screens use headerLeft={HeaderCloseButton} instead of
                  // the system "Cancel" text.
                  headerTitleAlign: 'left',
                  headerTitleStyle: { fontFamily: fontFamilyFor('600'), fontSize: type.heading.fontSize },
                }}
              >
                {/* `title` is what the browser tab says on the web build —
                    expo-router maps it to document.title. The tabs screen
                    hides its header but still needs the title, or the web
                    MVP opens in a tab labelled "index". */}
                <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Dibbs' }} />
                <Stack.Screen name="listing/[id]" options={{ title: 'Listing' }} />
                <Stack.Screen name="bounties/[id]" options={{ title: 'Bounty' }} />
                <Stack.Screen name="bounties/claims/index" options={{ title: 'My bounties' }} />
                <Stack.Screen name="bounties/claims/[id]" options={{ title: 'Your booking' }} />
                <Stack.Screen name="staff/bounties/index" options={{ title: 'Bounties (staff)' }} />
                <Stack.Screen name="dibbs-offer/index" options={{ title: 'Dibbs offer requests' }} />
                <Stack.Screen
                  name="dibbs-offer/new"
                  options={{ presentation: 'modal', title: 'Call Dibbs', headerLeft: () => <HeaderCloseButton /> }}
                />
                <Stack.Screen name="dibbs-offer/[id]" options={{ title: 'Dibbs offer request' }} />
                <Stack.Screen
                  name="listing/new"
                  options={{ presentation: 'modal', title: 'New listing', headerLeft: () => <HeaderCloseButton /> }}
                />
                <Stack.Screen
                  name="listing/[id]/edit"
                  options={{ presentation: 'modal', title: 'Edit listing', headerLeft: () => <HeaderCloseButton /> }} />
                <Stack.Screen
                  name="reservation/request"
                  options={{ presentation: 'modal', title: 'Request meetup', headerLeft: () => <HeaderCloseButton /> }}
                />
                <Stack.Screen name="reservation/[id]" options={{ title: 'Meetup' }} />
                <Stack.Screen name="inbox/index" options={{ title: 'Meetups & messages' }} />
                <Stack.Screen name="inbox/[tab]" options={{ title: 'Meetups & messages' }} />
                <Stack.Screen name="conversation/[id]" options={{ title: 'Conversation' }} />
                <Stack.Screen name="user/[id]/index" options={{ title: 'Profile' }} />
                <Stack.Screen name="user/[id]/[tab]" options={{ title: 'Profile' }} />
                <Stack.Screen name="moderation" options={{ title: 'Moderation' }} />
                <Stack.Screen name="settings" options={{ title: 'Settings' }} />
                <Stack.Screen name="payments/[reservationId]" options={{ title: 'Payment' }} />
                <Stack.Screen name="legal/terms" options={{ title: 'Terms of Service' }} />
                <Stack.Screen name="legal/privacy" options={{ title: 'Privacy Policy' }} />
                <Stack.Screen name="support" options={{ title: 'Support' }} />
                <Stack.Screen
                  name="auth/sign-in"
                  options={{ presentation: 'modal', title: 'Sign in' }}
                />
                {/* auth/email was added after this list and never registered,
                    so expo-router fell back to the route path and the modal
                    header literally read "auth/email". */}
                <Stack.Screen
                  name="auth/email"
                  options={{ presentation: 'modal', title: 'Sign in' }}
                />
                <Stack.Screen
                  name="auth/verify"
                  options={{ presentation: 'modal', title: 'Verify code' }}
                />
                <Stack.Screen name="+not-found" />
              </Stack>
            </AuthProvider>
          </trpc.Provider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
