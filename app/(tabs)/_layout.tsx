/**
 * Bottom tabs: Browse · Sell · Call Dibbs · Bounties · Community. Call Dibbs
 * (ask the team for an offer) and Bounties (posted prices) are the two ways to
 * sell to Dibbs. Sell doesn't render its own screen — pressing it opens
 * /listing/new as a modal instead (intercepted via the tabPress listener
 * below); app/(tabs)/sell.tsx is a trivial redirect kept only so the route
 * exists for typed-routes/deep-links.
 *
 * Profile is a screen in this group but not in the bar: the account icon in each
 * tab's top corner (components/AccountButton) opens it and carries its badge.
 */
import React from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { Search, PlusCircle, Users, Send, CircleDollarSign } from 'lucide-react-native';
import { colors, breakpoints, maxContentWidth } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';

export default function TabsLayout() {
  const router = useRouter();
  const { status } = useAuth();
  const { width } = useWindowDimensions();
  const isDesktop = width >= breakpoints.lg;

  // On the website the front door is the create-account / log-in page, so a
  // signed-out visitor to trydibbs.com lands there rather than in the feed.
  // Shared links to a single listing (/listing/…) stay public — they live
  // outside this tab group. The native app keeps signed-out browsing.
  if (Platform.OS === 'web' && status === 'signedOut') return <Redirect href="/welcome" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.inkFaint,
        // Without a set line height the web build cuts off the "y" in "Community".
        tabBarLabelStyle: { lineHeight: 13, flexShrink: 0 },
        // On desktop the bar is capped to the content column's width so it
        // lines up with the grid above it. It stays a bottom bar — turning it
        // into a sidebar is a design decision nobody has made.
        //
        // Centred with `marginHorizontal: 'auto'`, NOT `alignSelf`. React
        // Navigation positions the tab bar absolutely with left and right
        // pinned, and CSS ignores `align-self` on an absolutely-positioned
        // element — so alignSelf did nothing and the bar stayed full width.
        // Auto horizontal margins against a maxWidth DO centre a positioned
        // element that has both left and right set, which is the case here.
        tabBarStyle: isDesktop
          ? {
              backgroundColor: colors.surface,
              borderTopColor: colors.line,
              maxWidth: maxContentWidth,
              marginHorizontal: 'auto',
            }
          : { backgroundColor: colors.surface, borderTopColor: colors.line },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Browse',
          tabBarIcon: ({ color, size }) => <Search color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="sell"
        options={{
          title: 'Sell',
          tabBarIcon: ({ color, size }) => <PlusCircle color={color} size={size} />,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push('/listing/new');
          },
        }}
      />
      <Tabs.Screen
        name="call-dibbs"
        options={{
          title: 'Call Dibbs',
          tabBarIcon: ({ color, size }) => <Send color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="bounties"
        options={{
          title: 'Bounties',
          tabBarIcon: ({ color, size }) => <CircleDollarSign color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: 'Community',
          tabBarIcon: ({ color, size }) => <Users color={color} size={size} />,
        }}
      />
      {/* Opened by the corner account icon, so it has no button in the bar. */}
      <Tabs.Screen name="profile" options={{ href: null }} />
    </Tabs>
  );
}
