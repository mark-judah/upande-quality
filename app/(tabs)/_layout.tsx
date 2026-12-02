import React from 'react';
import { StyleSheet } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, fontFamily, fontSize } from '@/src/core/theme';
import { AnimatedTabIcon } from '@/src/core/ui/AnimatedTabIcon';

type TabIconPair = {
  outline: keyof typeof Ionicons.glyphMap;
  filled: keyof typeof Ionicons.glyphMap;
};

// Icons mirror the drawer (src/core/ui/SideMenu.tsx). Outlined when unfocused,
// filled when focused — AnimatedTabIcon crossfades between the pair.
const ICONS: Record<string, TabIconPair> = {
  index:                { outline: 'home-outline',              filled: 'home' },
  traceability:         { outline: 'search-outline',            filled: 'search' },
  replacement:          { outline: 'swap-horizontal-outline',   filled: 'swap-horizontal' },
  'edit-details':       { outline: 'create-outline',            filled: 'create' },
  'pending-reshelving': { outline: 'time-outline',              filled: 'time' },
  receiving:            { outline: 'download-outline',          filled: 'download' },
  'not-received':       { outline: 'alert-circle-outline',      filled: 'alert-circle' },
  'not-shelved':        { outline: 'file-tray-outline',         filled: 'file-tray' },
  'needs-attention':    { outline: 'warning-outline',           filled: 'warning' },
  shelving:             { outline: 'albums-outline',            filled: 'albums' },
  'bucket-requests':    { outline: 'cart-outline',               filled: 'cart' },
  'bucket-transfers':   { outline: 'car-outline',                filled: 'car' },
  'bucket-return-dispatch': { outline: 'send-outline',           filled: 'send' },
  'bucket-return-receipt':  { outline: 'checkmark-done-outline', filled: 'checkmark-done' },
  'solution-mixing':    { outline: 'flask-outline',              filled: 'flask' },
  'temperature-log':    { outline: 'thermometer-outline',        filled: 'thermometer' },
  'product-temperature': { outline: 'snow-outline',              filled: 'snow' },
  'freight-dispatch':   { outline: 'airplane-outline',          filled: 'airplane' },
  'cleaning-record':    { outline: 'sparkles-outline',           filled: 'sparkles' },
  'inspection-log':     { outline: 'checkbox-outline',           filled: 'checkbox' },
  discards:             { outline: 'trash-outline',             filled: 'trash' },
  'shelf-operations':   { outline: 'repeat-outline',            filled: 'repeat' },
  'free-shelves':       { outline: 'file-tray-outline',         filled: 'file-tray' },
  'sea-freight':        { outline: 'boat-outline',              filled: 'boat' },
  'issue-offline':      { outline: 'exit-outline',              filled: 'exit' },
  'intake-qc':          { outline: 'checkmark-done-outline',    filled: 'checkmark-done' },
  'coldroom-qc':        { outline: 'snow-outline',              filled: 'snow' },
  'packhouse-qc':       { outline: 'cube-outline',              filled: 'cube' },
  'packhouse-checks':   { outline: 'sparkles-outline',          filled: 'sparkles' },
  'packhouse-inspection': { outline: 'clipboard-outline',       filled: 'clipboard' },
  'packhouse-cleaning': { outline: 'sparkles-outline',          filled: 'sparkles' },
  'packhouse-glass':    { outline: 'scan-outline',              filled: 'scan' },
  'vehicle-inspection': { outline: 'bus-outline',               filled: 'bus' },
  'greenhouse-integrity': { outline: 'leaf-outline',            filled: 'leaf' },
  'greenhouse-pest':    { outline: 'bug-outline',              filled: 'bug' },
  'bucket-cleaning':    { outline: 'water-outline',             filled: 'water' },
  'vaselife':           { outline: 'flower-outline',            filled: 'flower' },
  'flower-audit':       { outline: 'leaf-outline',              filled: 'leaf' },
  'flower-audit-entry': { outline: 'leaf-outline',              filled: 'leaf' },
};

// Off the tab bar but still a route: `href: null` now hides the route itself, and a
// hidden route redirects to Home.
const OFF_BAR = { tabBarButton: () => null, tabBarItemStyle: { display: 'none' as const } };

export default function TabLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={({ route }) => ({
        // Each tab's screen renders its own <Screen> with header + hamburger,
        // so the Tabs navigator itself doesn't draw a header.
        headerShown: false,
        // A tab left behind stays mounted but frozen: it stops re-rendering on store
        // updates / sync timers while hidden, so the JS thread is free and opening
        // another page is quick. It catches up the moment it is shown again.
        freezeOnBlur: true,
        sceneStyle: { backgroundColor: COLORS.bgMuted },
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          height: 64 + insets.bottom,
          paddingTop: 10,
          paddingBottom: insets.bottom,
        },
        tabBarItemStyle: { paddingTop: 4 },
        tabBarLabelStyle: { fontFamily: fontFamily.medium, fontSize: fontSize.xs },
        tabBarIcon: ({ focused, size }) => {
          const pair = ICONS[route.name];
          // No fallback icon — every visible tab is expected to have an entry
          // in ICONS above. Drawer-only routes have no tab button and won't hit
          // this path.
          if (!pair) return null;
          return (
            <AnimatedTabIcon outline={pair.outline} filled={pair.filled} focused={focused} size={size} />
          );
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="traceability" options={{ title: 'Traceability' }} />
      <Tabs.Screen name="replacement" options={{ title: 'Replacement' }} />
      <Tabs.Screen name="receiving" options={{ title: 'Receiving' }} />
      <Tabs.Screen name="shelving" options={{ title: 'Shelving' }} />
      <Tabs.Screen name="intake-qc" options={{ title: 'Intake QC' }} />
      <Tabs.Screen name="discards" options={{ title: 'Discards' }} />

      {/* Drawer-only — hide from bottom bar */}
      <Tabs.Screen name="edit-details" options={{ title: 'Edit Details', ...OFF_BAR }} />
      <Tabs.Screen name="pending-reshelving" options={{ title: 'Pending Reshelving', ...OFF_BAR }} />
      {/* opened from the home tiles (NOT RECEIVED, needs attention): registered, or the tap does not open them */}
      <Tabs.Screen name="not-received" options={{ title: 'Not Received', ...OFF_BAR }} />
      <Tabs.Screen name="not-shelved" options={{ title: 'Received Not Shelved', ...OFF_BAR }} />
      <Tabs.Screen name="needs-attention" options={{ title: 'Needs Attention', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-requests" options={{ title: 'Bucket Requests', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-transfers" options={{ title: 'Bucket Transfers', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-return-dispatch" options={{ title: 'Bucket Return Dispatch', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-return-receipt" options={{ title: 'Bucket Return Receipt', ...OFF_BAR }} />
      <Tabs.Screen name="shelf-operations" options={{ title: 'Shelf Operations', ...OFF_BAR }} />
      <Tabs.Screen name="free-shelves" options={{ title: 'Free Shelves', ...OFF_BAR }} />
      <Tabs.Screen name="issue-offline" options={{ title: 'Issue Offline', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-count" options={{ title: 'Bucket Count', ...OFF_BAR }} />
      <Tabs.Screen name="solution-mixing" options={{ title: 'Solution Mixing', ...OFF_BAR }} />
      <Tabs.Screen name="temperature-log" options={{ title: 'Temperature Log', ...OFF_BAR }} />
      <Tabs.Screen name="product-temperature" options={{ title: 'Product Temperature', ...OFF_BAR }} />
      <Tabs.Screen name="sea-freight" options={{ title: 'Sea Freight', ...OFF_BAR }} />
      <Tabs.Screen name="freight-dispatch" options={{ title: 'Freight Dispatch', ...OFF_BAR }} />
      <Tabs.Screen name="cleaning-record" options={{ title: 'Cleaning Record', ...OFF_BAR }} />
      <Tabs.Screen name="inspection-log" options={{ title: 'Inspection Log', ...OFF_BAR }} />
      <Tabs.Screen name="coldroom-qc" options={{ title: 'Coldroom QC', ...OFF_BAR }} />
      <Tabs.Screen name="packhouse-qc" options={{ title: 'Packhouse QC', ...OFF_BAR }} />
      <Tabs.Screen name="packhouse-checks" options={{ title: 'Packhouse Cleaning', ...OFF_BAR }} />
      <Tabs.Screen name="packhouse-inspection" options={{ title: 'Packhouse Inspection', ...OFF_BAR }} />
      <Tabs.Screen name="packhouse-cleaning" options={{ title: 'Packhouse Cleaning', ...OFF_BAR }} />
      <Tabs.Screen name="packhouse-glass" options={{ title: 'Glass Inspection', ...OFF_BAR }} />
      <Tabs.Screen name="vehicle-inspection" options={{ title: 'Vehicle Inspection', ...OFF_BAR }} />
      <Tabs.Screen name="greenhouse-integrity" options={{ title: 'GH Integrity', ...OFF_BAR }} />
      <Tabs.Screen name="greenhouse-pest" options={{ title: 'Greenhouse Pest', ...OFF_BAR }} />
      <Tabs.Screen name="bucket-cleaning" options={{ title: 'Bucket Cleaning', ...OFF_BAR }} />
      <Tabs.Screen name="vaselife" options={{ title: 'Vaselife', ...OFF_BAR }} />
      <Tabs.Screen name="flower-audit" options={{ title: 'Flower Audit', ...OFF_BAR }} />
      <Tabs.Screen name="flower-audit-entry" options={{ title: 'Flower Audit', ...OFF_BAR }} />
      <Tabs.Screen name="configure-station" options={{ title: 'Configure Station', ...OFF_BAR }} />
      {/* Settings is reached from the menu and has no use for the tab bar. */}
      <Tabs.Screen name="settings" options={{ title: 'Settings', ...OFF_BAR, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}

// Keep this around for downstream wiring even though Tabs reads it inline.
export const _styles = StyleSheet.create({});
