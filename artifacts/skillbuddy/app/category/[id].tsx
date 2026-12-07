/**
 * RETIRED standalone category page.
 *
 * Categories are no longer a separate screen: tapping one anywhere applies it
 * as a filter on the Services tab (the chip is highlighted, the list and its
 * count update in place). This route is kept ONLY as a safe redirect so old
 * links — push('/category/12'), deep links, bookmarks — still land somewhere
 * sensible instead of a dead page.
 */
import React, { useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function CategoryRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  // Stable per mount: the nonce makes the Services tab re-apply the filter even
  // if the same category was applied before.
  const [ts] = useState(() => String(Date.now()));

  const href = id
    ? `/(tabs)/services?categoryId=${encodeURIComponent(String(id))}&ts=${ts}`
    : `/(tabs)/services?ts=${ts}`;

  return <Redirect href={href as never} />;
}
