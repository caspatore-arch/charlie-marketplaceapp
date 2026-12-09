/**
 * Words and types shared by the bounty screens. The promises are written once
 * here so they can't drift: the price is the most Dibbs pays, the item must
 * work, staff may lower the price after inspecting it (the seller can say no
 * and keep the item), and payment happens in person, outside the app. Nothing here may suggest Dibbs processes or protects the payment.
 */
import type { BadgeTone } from '@/components/ui/Badge';
import type { RouterOutputs } from '@/types';

export type BountySummary = RouterOutputs['bounty']['list'][number];
export type BountyClaim = RouterOutputs['bounty']['claimById'];
export type ClaimStatus = BountyClaim['status'];

export const PRICE_RULE =
  'Dibbs pays up to this price for an item in full working condition. The price may be lowered after our team inspects it.';
/** The two points every bounty highlights (owner decision, 2026-12-09). */
export const WORKING_RULE = 'Must be in full working condition.';
export const INSPECTION_RULE = 'Price may be lowered after inspection. If you don’t agree to a lower price, you keep your item.';
export const PAYMENT_RULE = 'You’re paid in person at the meetup. No money moves through the app.';
export const NO_HOURS = 'No meetup times are posted right now, so this can’t be booked yet. Check back later.';
export const DEMO_NOTE = 'Sample bounty for testing. The price is not a real offer.';

export const HOW_IT_WORKS = [
  'Pick a time when Dibbs staff are on campus.',
  'Bring the item. It must work, and staff inspect it against the description.',
  'If it checks out, you’re paid in person. If staff offer less, you can accept or keep your item.',
];

const STATUS: Record<ClaimStatus, { label: string; tone: BadgeTone; body: string }> = {
  booked: {
    label: 'Booked',
    tone: 'success',
    body: 'Bring the item to the meetup. It must work. Staff inspect it and pay you there, possibly less if it isn’t as described.',
  },
  completed: { label: 'Sold to Dibbs', tone: 'success', body: 'Dibbs took the item and recorded paying you in person.' },
  cancelled_by_seller: { label: 'You cancelled', tone: 'neutral', body: 'This meetup is off.' },
  cancelled_by_staff: { label: 'Cancelled by Dibbs', tone: 'warning', body: 'Dibbs cancelled this meetup.' },
  no_show: { label: 'Missed', tone: 'warning', body: 'This meetup was recorded as missed.' },
  declined_at_inspection: {
    label: 'Not bought',
    tone: 'danger',
    body: 'After inspecting the item, Dibbs didn’t buy it.',
  },
};

export function claimStatusCopy(status: ClaimStatus) {
  return STATUS[status];
}
