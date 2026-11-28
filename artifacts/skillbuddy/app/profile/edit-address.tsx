/**
 * app/profile/edit-address.tsx — route wrapper.
 *
 * Same component as Add Address (components/AddressEditorScreen); `mode="edit"`
 * only changes the title, which address is loaded and which write is sent.
 */
import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import AddressEditorScreen from '@/components/AddressEditorScreen';

export default function EditAddressScreen() {
  const params = useLocalSearchParams<{ address_id?: string }>();
  const raw = Array.isArray(params.address_id) ? params.address_id[0] : params.address_id;
  const addressId = Number(raw);

  return (
    <AddressEditorScreen
      mode="edit"
      addressId={Number.isFinite(addressId) && addressId > 0 ? addressId : undefined}
    />
  );
}
