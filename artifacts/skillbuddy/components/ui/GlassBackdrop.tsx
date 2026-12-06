/**
 * GlassBackdrop — the tinted gradient plus soft colour blobs every glass screen
 * sits on. Without something behind it, translucency reads as flat grey.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useGlass } from './theme';

export default function GlassBackdrop() {
  const g = useGlass();
  return (
    <>
      <LinearGradient
        colors={g.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.layer}>
        <View
          style={[
            styles.blob,
            { width: 220, height: 220, top: -60, right: -40, backgroundColor: g.blobs[0] },
          ]}
        />
        <View
          style={[
            styles.blob,
            { width: 180, height: 180, top: '38%', left: -80, backgroundColor: g.blobs[1] },
          ]}
        />
        <View
          style={[
            styles.blob,
            { width: 240, height: 240, bottom: 30, right: -90, backgroundColor: g.blobs[2] },
          ]}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  blob: { position: 'absolute', borderRadius: 999 },
});
