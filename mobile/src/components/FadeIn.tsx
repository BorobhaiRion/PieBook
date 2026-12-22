import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import { useReducedMotion } from "@/lib/motion";

/** Lets something settle into place the first time it appears. */
export default function FadeIn({ children }: { children: React.ReactNode }) {
  const [shown] = useState(() => new Animated.Value(0));
  const still = useReducedMotion();
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: still ? 0 : 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [shown, still]);
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : 12, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}
