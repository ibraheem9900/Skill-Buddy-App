/**
 * app/profile/add-address.tsx — route wrapper.
 *
 * The screen itself lives in components/AddressEditorScreen, shared verbatim
 * with Edit Address. This file stays a route so existing navigation
 * (`/profile/add-address`) keeps working.
 */
import React from 'react';
import AddressEditorScreen from '@/components/AddressEditorScreen';

export default function AddAddressScreen() {
  return <AddressEditorScreen mode="add" />;
}
