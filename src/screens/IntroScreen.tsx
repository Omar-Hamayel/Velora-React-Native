// REC18: the branded intro, once per installation. About one second, skipped with a tap, without movement when the phone
// asks for reduced motion. The next screen is already mounted below it, so it never delays the app.
import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, useColorScheme } from "react-native";
import { INTRO_FADE_MS, INTRO_MS, INTRO_REDUCED_MS } from "../startup";

const LOGO = require("../../assets/images/logo.png");
const native = Platform.OS !== "web";

export default function IntroScreen({ onDone }: { onDone: () => void }) {
  const dark = useColorScheme() === "dark";
  const opacity = useRef(new Animated.Value(1)).current;
  const grow = useRef(new Animated.Value(0)).current;
  const finish = useRef<() => void>(() => undefined);
  useEffect(() => {
    let ended = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      if (ended) return;
      ended = true; clearTimeout(timer);
      Animated.timing(opacity, { toValue: 0, duration: INTRO_FADE_MS, useNativeDriver: native }).start(() => onDone());
    };
    finish.current = end;
    timer = setTimeout(end, INTRO_MS);
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then(reduced => {
      if (ended) return;
      if (reduced) { grow.setValue(1); clearTimeout(timer); timer = setTimeout(end, INTRO_REDUCED_MS); }
      else Animated.timing(grow, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
    });
    return () => { ended = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View testID="launch-splash" style={[StyleSheet.absoluteFill, { opacity, backgroundColor: dark ? "#10201E" : "#FFFFFF" }]}>
      <Pressable style={styles.fill} onPress={() => finish.current()} accessibilityRole="image" accessibilityLabel="VeLora">
        <Animated.Image source={LOGO} resizeMode="contain"
          style={[styles.logo, { transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }]} />
      </Pressable>
    </Animated.View>);
}
const styles = StyleSheet.create({ fill: { flex: 1, alignItems: "center", justifyContent: "center" }, logo: { width: 200, height: 200, borderRadius: 44 } });
