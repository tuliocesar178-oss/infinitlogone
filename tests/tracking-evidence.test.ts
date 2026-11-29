import { describe, expect, test } from 'bun:test';
import { DELIVERY_EVIDENCE_FIELDS, signTrackingDelivery, trackingEvidencePath } from '../src/lib/tracking-evidence';

const orderId = 'e9f0e415-3ff3-49d2-bfb9-d9b4e40c593c';
describe('private tracking evidence', () => {
  test('resolves stored paths for all four delivery evidence fields', async () => {
    const delivery = Object.fromEntries(DELIVERY_EVIDENCE_FIELDS.map(field => [field, `${orderId}/${field}.jpg`]));
    const signed = await signTrackingDelivery({ ...delivery, receiver_name: 'Marcos' }, orderId, async path => `https://files.example/signed/${path}`);
    for (const field of DELIVERY_EVIDENCE_FIELDS) expect(signed[field]).toBe(`https://files.example/signed/${orderId}/${field}.jpg`);
    expect(signed['receiver_name']).toBe('Marcos');
  });
  test('never signs another order, arbitrary external links or traversal paths', async () => {
    let calls = 0;
    const result = await signTrackingDelivery({ pickup_photo_url: 'other-order/photo.jpg', delivery_photo_url: `${orderId}/../secret.jpg`, signature_url: 'https://example.com/image.png', invoice_url: null }, orderId, async () => { calls += 1; return 'unexpected'; });
    expect(calls).toBe(0);
    for (const field of DELIVERY_EVIDENCE_FIELDS) expect(result[field]).toBeNull();
  });
  test('renews legacy storage URLs rather than reusing expired links', () => {
    expect(trackingEvidencePath(`https://files.example/storage/v1/object/sign/order-files/${orderId}/photo.jpg?token=expired`, orderId)).toBe(`${orderId}/photo.jpg`);
    expect(trackingEvidencePath(`https://files.example/storage/v1/object/public/other-bucket/${orderId}/photo.jpg`, orderId)).toBeNull();
  });
});