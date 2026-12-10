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
import { Platform, StyleSheet } from 'react-native';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import { Search, PlusCircle, Users, Send, CircleDollarSign } from 'lucide-react-native';
import { colors, radius, space } from '@/constants/theme';
import { useAuth } from '@/hooks/useAuth';

export default function TabsLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useAuth();

  // On the website the front door is the waitlist page, so a signed-out
  // visitor to trydibbs.com is sent there from the tabs that need an account
  // (Sell, Community, Profile). Browse (/browse and /browse/<category>) and
  // shared listing links (/listing/…, outside this tab group) stay public, and
  // `/` forwards itself (see index.tsx). The native app keeps signed-out
  // browsing.
  //
  // Match the gated tabs by name; never "everything that is not Browse".
  // usePathname() is the address of the whole app, so while a screen outside
  // the tabs (a listing, /saved) is open on top of them it is not a tab path at
  // all. Swapping <Tabs> for a <Redirect> then unmounts Browse behind that
  // screen, and the Redirect fires the moment Back returns to the tabs: the
  // visitor lands on /welcome and the browser steps back a second time.
  const isGatedTab = /^\/(sell|call-dibbs|bounties|community|profile)(\/|$)/.test(pathname);
  if (Platform.OS === 'web' && status === 'signedOut' && isGatedTab) {
    return <Redirect href="/welcome" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Every tab is brand navy, not grey (owner decision, 2026-12-09). Since
        // colour no longer separates the selected tab from the rest, the
        // selected one gets a tinted pill behind it instead.
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.accent,
        tabBarActiveBackgroundColor: colors.accentSoft,
        tabBarItemStyle: styles.tabItem,
        // Without a set line height the web build cuts off the "y" in "Community".
        tabBarLabelStyle: { lineHeight: 13, flexShrink: 0 },
        // The bar spans the whole window at every width (owner decision,
        // 2026-12-09). It used to be capped to the content column on desktop,
        // which read as a phone bar floating in the middle of the page.
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
      }}
    >
      {/* `/` only redirects to /browse; keep it out of the tab bar. */}
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen
        name="browse"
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

const styles = StyleSheet.create({
  // Rounds the selected tab's tint into a pill with a gap between neighbours.
  // No vertical margin: the bar is only ~48px tall and any is taken out of the
  // room for the label, which then collapses under the icon on phones.
  // The side gap is small because five tabs share a 375pt phone: at space.sm
  // "Call Dibbs" and "Community" were cut off.
  tabItem: {
    borderRadius: radius.md,
    marginHorizontal: space.xs / 2,
  },
});
