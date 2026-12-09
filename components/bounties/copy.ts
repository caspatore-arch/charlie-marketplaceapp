/**
 * Words and types shared by the bounty screens. The promises are written once
 * here so they can't drift: the price holds only if the item matches the
 * description when staff check it, and payment happens in person, outside the
 * app. Nothing here may suggest Dibbs processes or protects the payment.
 */
import type { BadgeTone } from '@/components/ui/Badge';
import type { RouterOutputs } from '@/types';

export type BountySummary = RouterOutputs['bounty']['list'][number];
export type BountyClaim = RouterOutputs['bounty']['claimById'];
export type ClaimStatus = BountyClaim['status'];

export const PRICE_RULE = 'Dibbs pays this price if the item matches the description when our team checks it.';
export const PAYMENT_RULE = 'You’re paid in person at the meetup. No money moves through the app.';
export const NO_HOURS = 'No meetup times are posted right now, so this can’t be booked yet. Check back later.';
export const DEMO_NOTE = 'Sample bounty for testing. The price is not a real offer.';

export const HOW_IT_WORKS = [
  'Pick a time when Dibbs staff are on campus.',
  'Bring the item. They check it against the description.',
  'If it matches, you’re paid in person. If not, you keep it.',
];

const STATUS: Record<ClaimStatus, { label: string; tone: BadgeTone; body: string }> = {
  booked: {
    label: 'Booked',
    tone: 'success',
    body: 'Bring the item to the meetup. If it matches the description, Dibbs pays you there.',
  },
  completed: { label: 'Sold to Dibbs', tone: 'success', body: 'Dibbs took the item and recorded paying you in person.' },
  cancelled_by_seller: { label: 'You cancelled', tone: 'neutral', body: 'This meetup is off.' },
  cancelled_by_staff: { label: 'Cancelled by Dibbs', tone: 'warning', body: 'Dibbs cancelled this meetup.' },
  no_show: { label: 'Missed', tone: 'warning', body: 'This meetup was recorded as missed.' },
  declined_at_inspection: {
    label: 'Not bought',
    tone: 'danger',
    body: 'The item didn’t match the description, so Dibbs didn’t buy it.',
  },
};

export function claimStatusCopy(status: ClaimStatus) {
  return STATUS[status];
}
