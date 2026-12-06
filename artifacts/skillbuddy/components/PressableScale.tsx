/**
 * PressableScale — the app's press feedback for buttons and links.
 *
 * Shrinks to ~0.97 with a slight opacity dip while pressed and springs back on
 * release, driven by the built-in Animated API on the native driver (no layout
 * work per frame). Respects the OS reduce-motion setting via the project's
 * existing hook: with reduce motion on, it behaves like a plain Pressable.
 */
import React, { useRef } from 'react';
import {
  Animated,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import useReduceMotion from '@/components/tabBar/useReduceMotion';

interface Props extends PressableProps {
  /** Applied to the animated inner view (width, radius, background…). */
  style?: StyleProp<ViewStyle>;
  /**
   * Applied to the Pressable itself — use for layout that must sit on the
   * touchable (flex: 1 in a row, absolute positioning, width).
   */
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  /** How far the surface shrinks on press. */
  scaleTo?: number;
}

export default function PressableScale({
  style,
  containerStyle,
  children,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();

  const handlePressIn = (event: GestureResponderEvent) => {
    if (!reduceMotion) {
      Animated.parallel([
        Animated.timing(scale, { toValue: scaleTo, duration: 90, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.9, duration: 90, useNativeDriver: true }),
      ]).start();
    }
    onPressIn?.(event);
  };

  const handlePressOut = (event: GestureResponderEvent) => {
    if (!reduceMotion) {
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }),
      ]).start();
    }
    onPressOut?.(event);
  };

  return (
    <Pressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      style={containerStyle}
      {...rest}
    >
      <Animated.View style={[style, { opacity, transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}
