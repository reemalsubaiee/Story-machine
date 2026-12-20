import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { type ComponentProps, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Fonts, Shadow } from '@/constants/book';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** The app's main sections, with a floating rounded tab bar at the bottom. */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs>
      {/* The tab kit lets its screen area grow with the page but never shrink, so a page taller than
          the window was cut off and couldn't scroll. Held to the window, each screen scrolls inside it. */}
      <TabSlot style={styles.slot} />
      <TabList asChild>
        {/* Children of these slot components need one flat style object, not a list. */}
        <View style={StyleSheet.flatten([styles.barWrap, { paddingBottom: Math.max(insets.bottom, 12) }])} pointerEvents="box-none">
          <View style={StyleSheet.flatten([styles.bar, Shadow])}>
            <TabTrigger name="home" href="/" asChild>
              <TabButton icon="home" label="Home" path="/" />
            </TabTrigger>
            <TabTrigger name="create" href="/create" asChild>
              <TabButton icon="sparkles" label="Create" path="/create" />
            </TabTrigger>
            <TabTrigger name="library" href="/library" asChild>
              <TabButton icon="library" label="Library" path="/library" />
            </TabTrigger>
            <TabTrigger name="profile" href="/profile" asChild>
              <TabButton icon="person-circle" label="Profile" path="/profile" />
            </TabTrigger>
          </View>
        </View>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = TabTriggerSlotProps & { icon: IconName; label: string; path: string; ref?: Ref<HostInstance> };

function TabButton({ icon, label, path, isFocused: _unused, onPress: _kitPress, ...props }: TabButtonProps) {
  // The tab kit only wires up buttons placed directly in its tab list; ours sit inside the floating
  // bar's views, so each button works out its own state from the address and goes to its own page.
  const isFocused = usePathname() === path;
  const go = () => {
    if (!isFocused) router.navigate(path as never);
  };
  const color = isFocused ? Colors.primary : Colors.inkSoft;
  return (
    <Pressable
      {...props}
      onPress={go}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      style={StyleSheet.flatten([styles.tab, isFocused && styles.tabOn])}>
      <Ionicons name={isFocused ? icon : (`${icon}-outline` as IconName)} size={22} color={color} />
      <Text style={[styles.tabText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minHeight: 0 },
  // The tab list lays its container out as a row, so centre along the row.
  barWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'center', paddingHorizontal: 16 },
  bar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 999,
    padding: 6,
    gap: 4,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    justifyContent: 'space-between',
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 999, gap: 2 },
  tabOn: { backgroundColor: Colors.primarySoft },
  tabText: { fontFamily: Fonts.bodyBold, fontSize: 12 },
});
