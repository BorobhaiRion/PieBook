import { useEffect, useState } from "react";
import { Animated, Easing, View, type DimensionValue } from "react-native";
import { useReducedMotion } from "@/lib/motion";
import { colors } from "@/lib/theme";

/** Grey blocks in the shape of what is coming. They breathe slowly while it loads. */
export default function Skeleton({ blocks }: { blocks: { height: number; width?: DimensionValue }[] }) {
  const [opacity] = useState(() => new Animated.Value(1));
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const half = (toValue: number) => Animated.timing(opacity, { toValue, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([half(0.5), half(1)]));
    loop.start();
    return () => loop.stop();
  }, [opacity, still]);
  return (
    <Animated.View style={{ opacity, gap: 12 }} accessible accessibilityRole="progressbar" accessibilityLabel="Loading">
      {blocks.map((b, i) => <View key={i} style={{ height: b.height, width: b.width ?? "100%", backgroundColor: colors.block }} />)}
    </Animated.View>
  );
}

export const CARD_BLOCKS = [{ height: 14, width: 80 }, { height: 52 }, { height: 220 }, { height: 48 }] as const;
