import React, { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { useTheme } from '@/context/ThemeContext';

interface Props {
  min: number;
  max: number;
  valueMin: number;
  valueMax: number;
  onChange: (min: number, max: number) => void;
  step?: number;
}

const THUMB_SIZE = 22;

/**
 * Two-thumb range slider.
 *
 * FIXES:
 *   • The track was a hard-coded 220px wide, which pushed the Max box off a
 *     narrow screen. It measures its own container and fills it now.
 *   • Thumb positions were seeded once and never re-synced, so Reset or a new
 *     catalog price range left the thumbs behind. They follow valueMin /
 *     valueMax now, and a drag starts from where the thumb currently is.
 */
export default function RangeSlider({ min, max, valueMin, valueMax, onChange, step = 5 }: Props) {
  const { colors: c } = useTheme();
  const [width, setWidth] = useState(0);
  const W = width || 240;
  const range = Math.max(1, max - min);

  const clampVal = (v: number) => Math.min(max, Math.max(min, v));
  const valueToX = (v: number) => ((clampVal(v) - min) / range) * W;
  const xToValue = (x: number) => {
    const raw = min + (x / W) * range;
    const snapped = Math.round(raw / step) * step;
    return Math.min(max, Math.max(min, snapped));
  };

  const [minX, setMinX] = useState(() => valueToX(valueMin));
  const [maxX, setMaxX] = useState(() => valueToX(valueMax));
  const minXRef = useRef(minX);
  const maxXRef = useRef(maxX);

  // Thumbs follow the incoming values (external reset / catalog bounds).
  useEffect(() => {
    const lo = valueToX(valueMin);
    const hi = valueToX(valueMax);
    setMinX(lo);
    setMaxX(hi);
    minXRef.current = lo;
    maxXRef.current = hi;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueMin, valueMax, min, max, W]);

  const startRef = useRef(0);

  const minPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startRef.current = minXRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const next = Math.max(
          0,
          Math.min(startRef.current + gesture.dx, maxXRef.current - THUMB_SIZE / 2)
        );
        setMinX(next);
        minXRef.current = next;
      },
      onPanResponderRelease: () => {
        onChange(xToValue(minXRef.current), xToValue(maxXRef.current));
      },
    })
  ).current;

  const maxPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startRef.current = maxXRef.current;
      },
      onPanResponderMove: (_, gesture) => {
        const next = Math.min(
          W,
          Math.max(startRef.current + gesture.dx, minXRef.current + THUMB_SIZE / 2)
        );
        setMaxX(next);
        maxXRef.current = next;
      },
      onPanResponderRelease: () => {
        onChange(xToValue(minXRef.current), xToValue(maxXRef.current));
      },
    })
  ).current;

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={[styles.track, { backgroundColor: c.border }]} />
      <View
        style={[
          styles.fill,
          { backgroundColor: c.primary, left: minX, width: Math.max(0, maxX - minX) },
        ]}
      />
      <View
        style={[
          styles.thumb,
          { left: minX - THUMB_SIZE / 2, backgroundColor: '#FFF', borderColor: c.primary },
        ]}
        {...minPanResponder.panHandlers}
      />
      <View
        style={[
          styles.thumb,
          { left: maxX - THUMB_SIZE / 2, backgroundColor: '#FFF', borderColor: c.primary },
        ]}
        {...maxPanResponder.panHandlers}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', height: THUMB_SIZE + 8, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  fill: { position: 'absolute', height: 4, borderRadius: 2 },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 2.5,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
  },
});
