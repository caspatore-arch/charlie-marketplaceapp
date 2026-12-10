/**
 * Drizzle schema — PostgreSQL SQL, run locally on PGlite.
 * Mirrors docs/CONTRACT.md "Tables" exactly.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  index,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------------ enums */

export const categoryEnum = pgEnum('category', [
  'clothing',
  'shoes',
  'jewelry',
  'accessories',
  'dorm',
  'books',
  'tech',
  'other',
]);

export const conditionEnum = pgEnum('condition', ['new', 'like_new', 'good', 'fair']);

export const listingStatusEnum = pgEnum('listing_status', [
  'active',
  'reserved',
  'sold',
  'expired',
  'removed',
]);

export const reservationStatusEnum = pgEnum('reservation_status', [
  'requested',
  'countered',
  'accepted',
  'declined',
  'cancelled',
  'expired',
  'completed',
]);

export const reportReasonEnum = pgEnum('report_reason', [
  'prohibited_item',
  'scam',
  'harassment',
  'no_show',
  'other',
]);

export const reportStatusEnum = pgEnum('report_status', ['open', 'reviewed']);

export const handoffMethodEnum = pgEnum('handoff_method', ['code', 'tap']);

/** Which kind of device registered a push token. */
export const devicePlatformEnum = pgEnum('device_platform', ['ios', 'android', 'web', 'unknown']);

/**
 * Founder override for buying, selling, offers, booking and posting, set on
 * /admin. 'default' = the normal rule (a verified campus email is required).
 * 'approved' = a non-student "specialized seller" may trade without a campus
 * email; this is NOT campus, student or identity verification. 'blocked' =
 * may not trade at all, whatever else is verified. See backend/auth/posting-access.ts.
 */
export const postingAccessEnum = pgEnum('posting_access', ['default', 'approved', 'blocked']);

/**
 * How a listing is sold. 'fixed' is the original (and default) behaviour —
 * every pre-auction row keeps working untouched. See docs/AUCTIONS.md §1.
 */
export const saleTypeEnum = pgEnum('sale_type', ['fixed', 'auction']);

/**
 * Lifecycle of one buyer payment (docs/AUCTIONS.md §3). Only the Stripe
 * webhook may move a row into a terminal state — never the client, never a
 * tRPC mutation.
 */
export const paymentStatusEnum = pgEnum('payment_status', [
  'requires_payment',
  'paid',
  'failed',
  'refunded',
]);

/** Structured offers (docs/CONTRACT.md "Offers"). Replaces bidding. */
export const offerStatusEnum = pgEnum('offer_status', [
  'pending', // waiting on the seller
  'accepted', // price agreed; the buyer holds the item until holdExpiresAt to book
  'declined',
  'withdrawn',
  'expired',
  'booked', // used by a confirmed booking (reservationId set)
]);

/** Community interest checks: "Anyone selling a mini fridge?" */
export const communityPostKindEnum = pgEnum('community_post_kind', ['buying', 'selling']);

export const smsKindEnum = pgEnum('sms_kind', [
  'listing_posted',
  'booking_confirmed',
  'meetup_reminder',
]);

export const smsStatusEnum = pgEnum('sms_status', [
  'scheduled',
  'sending',
  'sent',
  'failed',
  'cancelled',
  'skipped',
]);

/* ----------------------------------------------------------------- tables */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const campuses = pgTable('campuses', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  emailDomains: text('email_domains').array().notNull(),
  timezone: text('timezone').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  /**
   * Campus center for the "custom meetup address" radius check
   * (docs/AUCTIONS.md §2). Defaulted to the University of Arizona's
   * approximate coordinates so existing/seeded rows pick this up without a
   * seed.ts change — [FOUNDER TO CONFIRM], approximate.
   */
  centerLat: doublePrecision('center_lat').notNull().default(32.2319),
  centerLng: doublePrecision('center_lng').notNull().default(-110.9501),
  /** 2 miles. */
  meetupRadiusMeters: integer('meetup_radius_meters').notNull().default(3219),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // private — never included in public output shapes. Nullable since phone
  // sign-in: a phone-first account has no email until it verifies a campus
  // address (Postgres allows many NULLs under a UNIQUE constraint).
  email: text('email').unique(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  campusId: uuid('campus_id')
    .notNull()
    .references(() => campuses.id),
  campusEmailVerifiedAt: ts('campus_email_verified_at'),
  bio: text('bio'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
  /** Set by user.deleteAccount. Anonymized, not erased — the row stays. */
  deletedAt: ts('deleted_at'),
  /** E.164 (+15205551234). Private. Verified by SMS code — NOT a campus/student check. */
  phone: text('phone').unique(),
  phoneVerifiedAt: ts('phone_verified_at'),
  /**
   * Transactional SMS consent (listing posted, booking confirmed, meetup
   * reminder). Off until the user opts in. Verification codes are sent
   * regardless — they are requested by the user and are not notifications.
   */
  smsOptIn: boolean('sms_opt_in').notNull().default(false),
  smsOptInAt: ts('sms_opt_in_at'),
  smsOptOutAt: ts('sms_opt_out_at'),
  /**
   * Opt-in contact sharing. Both values are typed by the user and NEVER
   * verified. `contactPhone` is deliberately NOT `phone`: `phone` is UNIQUE
   * and is what phone sign-in authenticates against, so a typed-in number
   * there would let anyone claim another person's login. Neither value is
   * exposed unless its share flag is true (see toPublicUser).
   */
  instagramHandle: text('instagram_handle'),
  contactPhone: text('contact_phone'),
  shareInstagram: boolean('share_instagram').notNull().default(false),
  sharePhone: boolean('share_phone').notNull().default(false),
  /** Founder override (see postingAccessEnum). Never shown publicly except as "Approved seller". */
  postingAccess: postingAccessEnum('posting_access').notNull().default('default'),
  postingAccessChangedAt: ts('posting_access_changed_at'),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const emailCodes = pgTable(
  'email_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    code: text('code').notNull(),
    /** Wrong guesses against this code; the 5th burns it (see checkEmailCode). */
    attempts: integer('attempts').notNull().default(0),
    expiresAt: ts('expires_at').notNull(),
    consumedAt: ts('consumed_at'),
  },
  (t) => [index('email_codes_email_idx').on(t.email)],
);

export const meetupSpots = pgTable('meetup_spots', {
  id: uuid('id').primaryKey().defaultRandom(),
  campusId: uuid('campus_id')
    .notNull()
    .references(() => campuses.id),
  name: text('name').notNull(),
  /** Precise meeting description, e.g. "north entrance, by the bike racks". */
  description: text('description').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  hoursNote: text('hours_note'),
  isDemo: boolean('is_demo').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const listings = pgTable(
  'listings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    title: text('title').notNull(),
    description: text('description'),
    category: categoryEnum('category').notNull(),
    condition: conditionEnum('condition').notNull(),
    priceCents: integer('price_cents').notNull(),
    /** 'fixed' (default) or 'auction'. Auction columns below are null for 'fixed'. */
    saleType: saleTypeEnum('sale_type').notNull().default('fixed'),
    /** Auctions only: the seller's floor, >= 100 ($1). A single bid sells at this price. */
    startPriceCents: integer('start_price_cents'),
    /** Auctions only, optional: buy-it-now. Must be > startPriceCents. */
    buyoutPriceCents: integer('buyout_price_cents'),
    size: text('size'),
    brand: text('brand'),
    status: listingStatusEnum('status').notNull().default('active'),
    isSellToday: boolean('is_sell_today').notNull().default(false),
    expiresAt: ts('expires_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    soldAt: ts('sold_at'),
    /** Set when a moderator takes the listing down; the seller can't relist it. */
    removedByModeratorAt: ts('removed_by_moderator_at'),
  },
  (t) => [
    index('listings_campus_status_idx').on(t.campusId, t.status),
    // The feed filters on (campusId, status) and then orders by
    // (createdAt DESC, id DESC) for keyset pagination. With only the filter
    // indexed, Postgres reads every active listing on the campus and top-N
    // sorts it to return 20 — measured at 2,414 rows scanned per page on a
    // 24k-listing dataset, and it is the 55%-of-traffic query. Carrying the
    // sort columns in the index turns each page into a bounded index scan
    // whose cost does not grow with how much active inventory exists.
    // nullsFirst() is load-bearing: drizzle's .desc() emits "DESC NULLS LAST",
    // while a plain "ORDER BY created_at DESC" means NULLS FIRST. The operator
    // classes then do not match, and Postgres silently ignores the index for
    // ordering — it picked a bitmap scan plus a top-N sort even when index
    // scans were forced. Both columns are NOT NULL, so this only aligns the
    // declared ordering with the query's.
    index('listings_feed_idx').on(
      t.campusId,
      t.status,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index('listings_sale_type_expires_idx').on(t.saleType, t.expiresAt),
    index('listings_seller_idx').on(t.sellerId),
  ],
);

export const listingPhotos = pgTable(
  'listing_photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    width: integer('width'),
    height: integer('height'),
  },
  (t) => [index('listing_photos_listing_idx').on(t.listingId)],
);

export const listingSpots = pgTable(
  'listing_spots',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    spotId: uuid('spot_id')
      .notNull()
      .references(() => meetupSpots.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.spotId] })],
);

export const availabilityWindows = pgTable(
  'availability_windows',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at').notNull(),
  },
  (t) => [index('availability_windows_listing_idx').on(t.listingId)],
);

/**
 * One row per bid. Bids are append-only: the current price is the highest
 * amount, so history stays auditable and settlement is a simple max().
 */
export const bids = pgTable(
  'bids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    bidderId: uuid('bidder_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountCents: integer('amount_cents').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('bids_listing_amount_idx').on(t.listingId, t.amountCents.desc()),
    index('bids_bidder_idx').on(t.bidderId),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastMessageAt: ts('last_message_at'),
  },
  (t) => [uniqueIndex('conversations_listing_buyer_uq').on(t.listingId, t.buyerId)],
);

/** Per-participant read state for a conversation. One row per (conversation, user). */
export const conversationReads = pgTable(
  'conversation_reads',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lastReadAt: ts('last_read_at'),
  },
  (t) => [
    primaryKey({ columns: [t.conversationId, t.userId] }),
    index('conversation_reads_user_idx').on(t.userId),
  ],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('messages_conversation_idx').on(t.conversationId, t.createdAt)],
);

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: reservationStatusEnum('status').notNull().default('requested'),
    /**
     * Exactly one of `spotId` or the custom-address trio below is set — a
     * meetup happens at a curated campus spot OR a party-proposed custom
     * address, never both, never neither. Enforced by a DB check
     * constraint (docs/AUCTIONS.md §2), not just app code.
     */
    spotId: uuid('spot_id').references(() => meetupSpots.id),
    /** Free-text address as geocoded, only ever shown to the two participants. */
    customAddress: text('custom_address'),
    customLat: doublePrecision('custom_lat'),
    customLng: doublePrecision('custom_lng'),
    /** Agreed (or currently proposed) meetup time. */
    startsAt: ts('starts_at').notNull(),
    /** Who made the proposal that is currently on the table. */
    proposedById: uuid('proposed_by_id')
      .notNull()
      .references(() => users.id),
    /** Price snapshot: the asking price, or the accepted offer's amount. */
    priceCents: integer('price_cents').notNull(),
    /** Set when this booking used an accepted offer's price. */
    offerId: uuid('offer_id'),
    /** 4 digits, generated on accept; only the buyer may read it. */
    handoffCode: text('handoff_code'),
    /** The seller's wrong tries against the current handoff code; the 5th changes the code. */
    handoffAttempts: integer('handoff_attempts').notNull().default(0),
    /** After 5 wrong tries the code changes and code entry pauses until this time. */
    handoffLockedUntil: ts('handoff_locked_until'),
    buyerConfirmedAt: ts('buyer_confirmed_at'),
    sellerConfirmedAt: ts('seller_confirmed_at'),
    cancelledById: uuid('cancelled_by_id').references(() => users.id),
    cancelReason: text('cancel_reason'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    // The DB-level guarantee that an item can only have ONE accepted hold.
    // Last line of defence behind the SELECT ... FOR UPDATE in reservation.accept.
    uniqueIndex('reservations_one_accepted_per_listing')
      .on(t.listingId)
      .where(sql`${t.status} = 'accepted'`),
    // Seller/buyer double-booking backstop. New bookings start on a 15-minute
    // boundary and last one slot (MEETUP_SLOT_MINUTES), so "overlap" is
    // exactly "same start" and a plain unique index is a full guarantee.
    uniqueIndex('reservations_seller_slot_uq')
      .on(t.sellerId, t.startsAt)
      .where(sql`${t.status} = 'accepted'`),
    uniqueIndex('reservations_buyer_slot_uq')
      .on(t.buyerId, t.startsAt)
      .where(sql`${t.status} = 'accepted'`),
    index('reservations_listing_idx').on(t.listingId),
    index('reservations_buyer_idx').on(t.buyerId),
    index('reservations_seller_idx').on(t.sellerId),
    // Exactly one of spotId or the (customAddress, customLat, customLng) trio.
    check(
      'reservations_spot_xor_custom',
      sql`(
        ${t.spotId} is not null
        and ${t.customAddress} is null and ${t.customLat} is null and ${t.customLng} is null
      ) or (
        ${t.spotId} is null
        and ${t.customAddress} is not null and ${t.customLat} is not null and ${t.customLng} is not null
      )`,
    ),
  ],
);

export const handoffConfirmations = pgTable('handoff_confirmations', {
  id: uuid('id').primaryKey().defaultRandom(),
  reservationId: uuid('reservation_id')
    .notNull()
    .references(() => reservations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  confirmedAt: ts('confirmed_at').notNull().defaultNow(),
  method: handoffMethodEnum('method').notNull(),
});

export const blocks = pgTable(
  'blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);

export const reports = pgTable('reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterId: uuid('reporter_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetListingId: uuid('target_listing_id').references(() => listings.id, {
    onDelete: 'cascade',
  }),
  targetPostId: uuid('target_post_id').references(() => communityPosts.id, {
    onDelete: 'cascade',
  }),
  reason: reportReasonEnum('reason').notNull(),
  details: text('details'),
  status: reportStatusEnum('status').notNull().default('open'),
  reviewedById: uuid('reviewed_by_id').references(() => users.id),
  reviewedAt: ts('reviewed_at'),
  moderatorNote: text('moderator_note'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export const savedListings = pgTable(
  'saved_listings',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

/**
 * Read-through cache for `backend/geocode.ts` (Nominatim lookups). Keyed by
 * the normalized query text so repeat lookups of the same address don't hit
 * the third-party geocoder again — Nominatim's usage policy forbids heavy
 * traffic from one client.
 */
export const geocodeCache = pgTable('geocode_cache', {
  query: text('query').primaryKey(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  displayName: text('display_name').notNull(),
  fetchedAt: ts('fetched_at').notNull().defaultNow(),
});

/* -------------------------------------------------------- push notifications */

/**
 * One row per registered device. A user may have several (phone + tablet,
 * reinstalled the app, etc). `expoPushToken` is globally unique — re-registering
 * the same physical device for a different signed-in user moves the row to
 * that user rather than creating a duplicate (see backend/trpc/routes/notification.ts).
 */
export const deviceTokens = pgTable(
  'device_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expoPushToken: text('expo_push_token').notNull().unique(),
    platform: devicePlatformEnum('platform').notNull().default('unknown'),
    createdAt: ts('created_at').notNull().defaultNow(),
    lastSeenAt: ts('last_seen_at').notNull().defaultNow(),
  },
  (t) => [index('device_tokens_user_idx').on(t.userId)],
);

/**
 * One row per user, created lazily on first write. A missing row means every
 * category defaults to on — see backend/trpc/routes/notification.ts.
 */
export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  messages: boolean('messages').notNull().default(true),
  meetups: boolean('meetups').notNull().default(true),
  /** Legacy (auctions were retired); kept so old rows and old clients still parse. */
  auctions: boolean('auctions').notNull().default(true),
  offers: boolean('offers').notNull().default(true),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/* ------------------------------------------------------- payments (§3) */

/**
 * One Stripe Connect **Express** account per seller. Mirrors the flags Stripe
 * reports so the app can say "payouts not set up" without a round trip; the
 * source of truth is always Stripe, refreshed by `payment.sellerStatus` and
 * the `account.updated` webhook.
 */
export const stripeAccounts = pgTable('stripe_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  stripeAccountId: text('stripe_account_id').notNull().unique(),
  chargesEnabled: boolean('charges_enabled').notNull().default(false),
  payoutsEnabled: boolean('payouts_enabled').notNull().default(false),
  detailsSubmitted: boolean('details_submitted').notNull().default(false),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

/**
 * One payment per reservation (unique), created when the winning buyer starts
 * checkout. `amountCents` is the whole charge; `feeCents` is the platform's
 * `application_fee_amount`. The remainder is transferred to the seller's
 * connected account — a **destination charge**, so the seller is paid out on
 * their normal Stripe schedule and the money is NOT held by this app.
 */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reservationId: uuid('reservation_id')
      .notNull()
      .unique()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountCents: integer('amount_cents').notNull(),
    feeCents: integer('fee_cents').notNull(),
    stripePaymentIntentId: text('stripe_payment_intent_id').notNull(),
    stripeChargeId: text('stripe_charge_id'),
    status: paymentStatusEnum('status').notNull().default('requires_payment'),
    /** Which mode produced this row: simulated | test | live. Never rewritten. */
    mode: text('mode').notNull().default('simulated'),
    paidAt: ts('paid_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('payments_buyer_idx').on(t.buyerId),
    index('payments_seller_idx').on(t.sellerId),
    uniqueIndex('payments_intent_uq').on(t.stripePaymentIntentId),
  ],
);

/**
 * Webhook idempotency. Stripe retries deliveries and can send the same event
 * twice; the event id is the primary key, so a second delivery of the same
 * event is a no-op insert conflict rather than a double state change.
 */
export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  receivedAt: ts('received_at').notNull().defaultNow(),
});

/* ---------------------------------------------------------------- offers */

export const offers = pgTable(
  'offers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    buyerId: uuid('buyer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amountCents: integer('amount_cents').notNull(),
    /** Asking price when the offer was made, so a later price edit is visible. */
    askingPriceCents: integer('asking_price_cents').notNull(),
    message: text('message'),
    status: offerStatusEnum('status').notNull().default('pending'),
    /** Why it closed: 'item_reserved' | 'listing_expired' | 'listing_removed' | 'hold_lapsed' | … */
    closeReason: text('close_reason'),
    /** Pending offers lapse with the listing. */
    expiresAt: ts('expires_at').notNull(),
    /** Accepted offers hold the item for the buyer until this time. */
    holdExpiresAt: ts('hold_expires_at'),
    respondedAt: ts('responded_at'),
    reservationId: uuid('reservation_id').references(() => reservations.id),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    // One accepted (price-agreed, unbooked) offer per item at a time.
    uniqueIndex('offers_one_accepted_per_listing')
      .on(t.listingId)
      .where(sql`${t.status} = 'accepted'`),
    // A buyer has at most one open offer per item.
    uniqueIndex('offers_one_open_per_buyer')
      .on(t.listingId, t.buyerId)
      .where(sql`${t.status} in ('pending', 'accepted')`),
    index('offers_seller_idx').on(t.sellerId, t.status),
    index('offers_buyer_idx').on(t.buyerId, t.status),
    check('offers_amount_positive', sql`${t.amountCents} > 0`),
  ],
);

/**
 * Append-only history of a reservation. `reservations.status` is overwritten
 * in place; this keeps the durable record (booked → rescheduled → cancelled /
 * completed) that confirmed meetups need after their listing expires.
 */
export const reservationEvents = pgTable(
  'reservation_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id),
    /** 'requested' | 'booked' | 'accepted' | 'rescheduled' | 'declined' | 'cancelled' | 'completed' | 'expired' */
    kind: text('kind').notNull(),
    status: reservationStatusEnum('status').notNull(),
    startsAt: ts('starts_at').notNull(),
    spotId: uuid('spot_id'),
    priceCents: integer('price_cents').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('reservation_events_reservation_idx').on(t.reservationId, t.createdAt)],
);

/* ------------------------------------------------------------- community */

export const communityPosts = pgTable(
  'community_posts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: communityPostKindEnum('kind').notNull(),
    body: text('body').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    /**
     * Legacy: posts used to expire exactly 24h after creation. They now stay up
     * until their author or a moderator removes them, so this is NULL for new
     * posts and is never read. (Browse still keeps a listing live for 24h; that
     * lives on `listings.expiresAt`.)
     */
    expiresAt: ts('expires_at'),
    removedAt: ts('removed_at'),
    removedById: uuid('removed_by_id').references(() => users.id),
    /**
     * Set for the automatic "compact listing post" every listing gets in
     * Community. The post is only a pointer: caption, price, photo, status,
     * likes, shares and comments are all read from the listing itself, so
     * Browse and Community can never disagree. UNIQUE (NULLs are distinct), so
     * a retried create or a relist upserts the same row instead of adding one.
     */
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('community_posts_feed_idx').on(
      t.campusId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index('community_posts_author_idx').on(t.authorId),
    uniqueIndex('community_posts_listing_uniq').on(t.listingId),
  ],
);

/**
 * Likes on listings: a public popularity signal, kept separate from
 * `saved_listings` (a private bookmark). Same guarantees as the post votes:
 * the composite primary key is the UNIQUE constraint (one like per person per
 * listing, a double-tap hits ON CONFLICT DO NOTHING) and counts are always
 * COUNT(*), so they cannot drift or go negative.
 */
export const listingLikes = pgTable(
  'listing_likes',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.listingId, t.userId] }),
    // Recent-activity scans for the "hot" ranking.
    index('listing_likes_recent_idx').on(t.createdAt),
  ],
);

/**
 * Shares of a listing, counted by one honest rule (docs/CONTRACT.md "Likes,
 * shares and Hottest"): a signed-in person handed the listing link to the OS
 * or browser share sheet and did not cancel it, or copied the link. One row per
 * person per listing. It is NOT proof that anyone posted anywhere: the platform
 * does not tell us what the other app did with it. `via` records which of the
 * two observable paths counted.
 */
export const listingShares = pgTable(
  'listing_shares',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    via: text('via').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.listingId, t.userId] }),
    index('listing_shares_recent_idx').on(t.createdAt),
  ],
);

/**
 * Votes on community posts: up (+1) or down (-1), popularity only; never an
 * endorsement or a safety signal. The composite primary key is the UNIQUE constraint: one
 * vote per user per post, enforced by the database, so concurrent double-taps
 * cannot create two rows (the second write hits ON CONFLICT DO UPDATE and just sets the same value).
 * Up/down counts are always derived from the rows (never stored).
 */
export const communityPostVotes = pgTable(
  'community_post_votes',
  {
    postId: uuid('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 1 = upvote, -1 = downvote. No row = no vote. Existing rows are upvotes. */
    value: smallint('value').notNull().default(1),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.userId] }),
    check('community_post_votes_value_check', sql`${t.value} in (1, -1)`),
    // Recent-vote scans for the "hot" ranking.
    index('community_post_votes_recent_idx').on(t.createdAt),
  ],
);

/**
 * Comments on community posts. A comment has no lifecycle of its own beyond
 * moderation: whether it can be read or written is decided by its POST's
 * live conditions (not expired, not removed, same campus) at query time, and
 * the foreign key cascades so hard-deleting a post leaves no comments behind.
 * `removedAt` is the soft removal used by the author and by moderators,
 * mirroring `communityPosts.removedAt`.
 *
 * Replies are one level deep: `parentId` always points at a top-level comment
 * on the same post (a reply to a reply is stored against that top-level
 * comment). The server enforces this; the column only cascades.
 */
export const communityComments = pgTable(
  'community_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    postId: uuid('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => communityComments.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    removedAt: ts('removed_at'),
    removedById: uuid('removed_by_id').references(() => users.id),
  },
  (t) => [
    index('community_comments_post_idx').on(t.postId, t.createdAt),
    index('community_comments_author_idx').on(t.authorId, t.createdAt),
    index('community_comments_parent_idx').on(t.parentId),
  ],
);

/**
 * Public questions and answers on a listing ("Is this still available?",
 * "Does it come with the charger?"). Same shape as community comments:
 * one level of replies via `parentId` (always a top-level comment on the same
 * listing, enforced by the server), soft removal via `removedAt` by the
 * author, the listing's seller, or a moderator. Readable while the listing is
 * not removed; writable only while it is active or reserved.
 */
export const listingComments = pgTable(
  'listing_comments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    listingId: uuid('listing_id')
      .notNull()
      .references(() => listings.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => listingComments.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: ts('created_at').notNull().defaultNow(),
    removedAt: ts('removed_at'),
    removedById: uuid('removed_by_id').references(() => users.id),
  },
  (t) => [
    index('listing_comments_listing_idx').on(t.listingId, t.createdAt),
    index('listing_comments_parent_idx').on(t.parentId),
  ],
);

/**
 * Votes on comments: same shape and guarantees as `communityPostVotes`
 * (composite primary key = one vote per person per comment, upsert on
 * conflict, value 1 or -1). Popularity only.
 */
export const communityCommentVotes = pgTable(
  'community_comment_votes',
  {
    commentId: uuid('comment_id')
      .notNull()
      .references(() => communityComments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 1 = upvote, -1 = downvote. No row = no vote. Existing rows are upvotes. */
    value: smallint('value').notNull().default(1),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.commentId, t.userId] }),
    check('community_comment_votes_value_check', sql`${t.value} in (1, -1)`),
    // Recent-vote scans for the "hot" ranking.
    index('community_comment_votes_recent_idx').on(t.createdAt),
  ],
);

/**
 * Follow graph: follower -> followee. Popularity only; a follow is never an
 * endorsement and says nothing about safety. The composite primary key is the
 * UNIQUE constraint (a double-tap hits ON CONFLICT DO NOTHING and stays one
 * row), the CHECK forbids following yourself even if a caller bypasses the
 * API, and both foreign keys cascade so a hard-deleted user leaves no edges.
 */
export const follows = pgTable(
  'follows',
  {
    followerId: uuid('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followeeId: uuid('followee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    // "Who follows X" and X's follower count.
    index('follows_followee_idx').on(t.followeeId, t.createdAt),
    check('follows_no_self', sql`${t.followerId} <> ${t.followeeId}`),
  ],
);

/* -------------------------------------------------------- phone + SMS */

/** One-time sign-in codes. Only a sha256 hash is stored, never the code. */
export const phoneCodes = pgTable(
  'phone_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phone: text('phone').notNull(),
    codeHash: text('code_hash').notNull(),
    /** 'sign_in' (signed out) or 'link' (attach to the signed-in account). */
    purpose: text('purpose').notNull(),
    /** For purpose 'link': who asked. A link code can't be redeemed by anyone else. */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: ts('expires_at').notNull(),
    consumedAt: ts('consumed_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('phone_codes_phone_idx').on(t.phone, t.createdAt)],
);

/**
 * Durable transactional-SMS outbox. Rows are written in the same request as
 * the event; a dispatcher (backend/sms/outbox.ts) sends due rows with retries.
 * `dedupeKey` is unique, so retries and double submits can't send twice.
 */
export const smsMessages = pgTable(
  'sms_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: smsKindEnum('kind').notNull(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    body: text('body').notNull(),
    status: smsStatusEnum('status').notNull().default('scheduled'),
    sendAfter: ts('send_after').notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    providerMessageId: text('provider_message_id'),
    reservationId: uuid('reservation_id').references(() => reservations.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'cascade' }),
    /** For reminders: the meetup time the message was written for. */
    meetupStartsAt: ts('meetup_starts_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
    sentAt: ts('sent_at'),
  },
  (t) => [
    index('sms_messages_due_idx').on(t.status, t.sendAfter),
    index('sms_messages_reservation_idx').on(t.reservationId),
  ],
);

/* ------------------------------------------------------------ row types */

export type Campus = typeof campuses.$inferSelect;
export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type MeetupSpot = typeof meetupSpots.$inferSelect;
export type Listing = typeof listings.$inferSelect;
export type ListingPhoto = typeof listingPhotos.$inferSelect;
export type AvailabilityWindow = typeof availabilityWindows.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type ConversationRead = typeof conversationReads.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Reservation = typeof reservations.$inferSelect;
export type Bid = typeof bids.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type GeocodeCacheRow = typeof geocodeCache.$inferSelect;
export type StripeAccount = typeof stripeAccounts.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type PaymentStatus = Payment['status'];
export type DeviceToken = typeof deviceTokens.$inferSelect;
export type NotificationPreferences = typeof notificationPreferences.$inferSelect;
export type Offer = typeof offers.$inferSelect;
export type OfferStatus = Offer['status'];
export type CommunityPost = typeof communityPosts.$inferSelect;
export type CommunityPostVote = typeof communityPostVotes.$inferSelect;
export type CommunityComment = typeof communityComments.$inferSelect;
export type ListingComment = typeof listingComments.$inferSelect;
export type Follow = typeof follows.$inferSelect;
export type SmsMessage = typeof smsMessages.$inferSelect;
export type ReservationEvent = typeof reservationEvents.$inferSelect;

/** Durable booking confirmation email queue; recipient address is resolved at send time. */
export const bookingEmails = pgTable('booking_emails', {
  id: uuid('id').primaryKey().defaultRandom(),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  meetupStartsAt: ts('meetup_starts_at').notNull(),
  dedupeKey: text('dedupe_key').notNull().unique(),
  status: text('status').notNull().default('scheduled'),
  attempts: integer('attempts').notNull().default(0),
  sendAfter: ts('send_after').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
}, (t) => [index('booking_emails_due_idx').on(t.status, t.sendAfter)]);

/**
 * Site visits for the founder dashboard: one counter per day (campus time)
 * per platform. No IPs, accounts or devices are stored, only the count.
 */
export const siteVisits = pgTable(
  'site_visits',
  {
    day: text('day').notNull(), // YYYY-MM-DD, America/Phoenix
    platform: text('platform').notNull(), // web | ios | android
    // One of VISIT_SOURCES (backend/admin/visits.ts); never a raw referrer.
    source: text('source').notNull().default('direct'),
    visits: integer('visits').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.platform, t.source] })],
);

/**
 * New accounts per day by where the visitor came from. Same privacy rule as
 * site_visits: a count only, never tied to a user row, IP or device.
 */
export const signupSources = pgTable(
  'signup_sources',
  {
    day: text('day').notNull(), // YYYY-MM-DD, America/Phoenix
    source: text('source').notNull(),
    signups: integer('signups').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.source] })],
);

/* ------------------------------------------------- Dibbs offer requests */

/**
 * "Get a Dibbs offer": a student asks the Dibbs buying team to buy an item.
 * Private between the seller and authorized staff (DIBBS_STAFF_USER_IDS);
 * never part of Browse, Archive, profiles, Community, search or share pages.
 * State machine and rules: docs/CONTRACT.md "Dibbs offer requests".
 */
export const dibbsOfferStatusEnum = pgEnum('dibbs_offer_status', [
  'submitted', // waiting for the team (also after the seller answers a question)
  'in_review', // a staff member started reviewing
  'needs_info', // the team asked the seller a question
  'offered', // an estimate (exact or range) is waiting for the seller
  'meetup_proposed', // a campus meetup time is proposed, waiting for the other side
  'meetup_confirmed', // both agreed on a time and place
  'final_offer', // Dibbs inspected the item and made a final offer
  'final_accepted', // the seller explicitly accepted the final offer
  'completed', // the handoff happened (payment is tracked separately)
  'declined', // the team politely declined
  'seller_declined', // the seller turned down the estimate
  'final_declined', // the seller turned down the final offer
  'withdrawn', // the seller withdrew the request
  'expired', // the estimate lapsed before the seller answered
  'closed', // staff closed it with an outcome (no-show, sold elsewhere, ...)
]);

export const dibbsOfferRequests = pgTable(
  'dibbs_offer_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    /** Optional public listing for the same physical item ("Also get a Dibbs offer"). */
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'set null' }),
    /** Client-generated id so a double tap or retry never creates two requests. */
    clientRequestId: uuid('client_request_id').notNull(),
    itemName: text('item_name').notNull(),
    condition: conditionEnum('condition'),
    specs: text('specs'),
    description: text('description'),
    status: dibbsOfferStatusEnum('status').notNull().default('submitted'),
    /** Optimistic-concurrency counter: every change bumps it; staff actions must send the value they saw. */
    version: integer('version').notNull().default(1),
    /** Staff member who started the review (informational; the version check prevents conflicts). */
    assignedStaffId: uuid('assigned_staff_id').references(() => users.id, { onDelete: 'set null' }),

    /* Estimate (subject to inspection). Exact = low = high. */
    estimateKind: text('estimate_kind'), // 'exact' | 'range'
    estimateLowCents: integer('estimate_low_cents'),
    estimateHighCents: integer('estimate_high_cents'),
    /** Bumped on every estimate sent; the seller's answer must name the version they saw. */
    estimateVersion: integer('estimate_version').notNull().default(0),
    estimateSentAt: ts('estimate_sent_at'),
    estimateExpiresAt: ts('estimate_expires_at'),

    /* Campus meetup (same spots and 15-minute grid as listing meetups). */
    meetupSpotId: uuid('meetup_spot_id').references(() => meetupSpots.id),
    meetupStartsAt: ts('meetup_starts_at'),
    meetupProposedBy: text('meetup_proposed_by'), // 'seller' | 'dibbs'
    meetupConfirmedAt: ts('meetup_confirmed_at'),
    /** True while this request holds its linked listing as 'reserved'. */
    holdsListing: boolean('holds_listing').notNull().default(false),

    /* Final offer after inspection; never accepted without the seller's explicit answer. */
    finalOfferCents: integer('final_offer_cents'),
    finalOfferVersion: integer('final_offer_version').notNull().default(0),
    finalOfferSentAt: ts('final_offer_sent_at'),
    finalAcceptedCents: integer('final_accepted_cents'),
    finalAcceptedAt: ts('final_accepted_at'),

    /* Handoff (meetup completion) — separate from payment. */
    completedAt: ts('completed_at'),
    /** Payout method is undecided; staff record a payout made outside the app by hand. */
    payoutStatus: text('payout_status').notNull().default('not_recorded'), // 'not_recorded' | 'recorded_outside_app'
    payoutRecordedAt: ts('payout_recorded_at'),
    closedOutcome: text('closed_outcome'),

    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('dibbs_offer_requests_client_uq').on(t.sellerId, t.clientRequestId),
    // One open request per public listing.
    uniqueIndex('dibbs_offer_requests_open_listing_uq')
      .on(t.listingId)
      .where(
        sql`${t.listingId} is not null and ${t.status} not in ('completed','declined','seller_declined','final_declined','withdrawn','expired','closed')`,
      ),
    index('dibbs_offer_requests_seller_idx').on(t.sellerId, t.createdAt),
    index('dibbs_offer_requests_status_idx').on(t.status, t.createdAt),
    check(
      'dibbs_offer_estimate_valid',
      sql`(${t.estimateLowCents} is null and ${t.estimateHighCents} is null) or (
        ${t.estimateLowCents} > 0 and ${t.estimateHighCents} >= ${t.estimateLowCents}
      )`,
    ),
    check('dibbs_offer_final_positive', sql`${t.finalOfferCents} is null or ${t.finalOfferCents} > 0`),
  ],
);

/** Photos and short videos for a request. Stored privately; served only by signed, short-lived URLs. */
export const dibbsOfferMedia = pgTable(
  'dibbs_offer_media',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Null until a request (or a reply to a question) claims the upload. */
    requestId: uuid('request_id').references(() => dibbsOfferRequests.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // 'image' | 'video'
    contentType: text('content_type').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    bytes: integer('bytes').notNull(),
    durationMs: integer('duration_ms'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('dibbs_offer_media_request_idx').on(t.requestId, t.sortOrder),
    index('dibbs_offer_media_uploader_idx').on(t.uploaderId, t.createdAt),
  ],
);

/** Append-only audit trail: who did what, and what the seller may see. */
export const dibbsOfferEvents = pgTable(
  'dibbs_offer_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => dibbsOfferRequests.id, { onDelete: 'cascade' }),
    actorKind: text('actor_kind').notNull(), // 'seller' | 'staff' | 'system'
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    message: text('message'),
    /** Amounts, spot and time for estimate/final/meetup events. */
    amountLowCents: integer('amount_low_cents'),
    amountHighCents: integer('amount_high_cents'),
    spotId: uuid('spot_id'),
    startsAt: ts('starts_at'),
    /** False for staff-only notes. */
    visibleToSeller: boolean('visible_to_seller').notNull().default(true),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('dibbs_offer_events_request_idx').on(t.requestId, t.createdAt)],
);

/**
 * Durable email queue for Dibbs offer requests (team alerts and seller
 * updates). Same pattern as booking_emails: unique dedupe key, SKIP LOCKED
 * claims, backoff retries, recipient resolved at send time.
 */
export const dibbsOfferNotifications = pgTable(
  'dibbs_offer_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => dibbsOfferRequests.id, { onDelete: 'cascade' }),
    audience: text('audience').notNull(), // 'team' | 'seller'
    kind: text('kind').notNull(),
    /** The request version (estimate version for estimates) this message describes. */
    refVersion: integer('ref_version').notNull().default(0),
    dedupeKey: text('dedupe_key').notNull().unique(),
    status: text('status').notNull().default('scheduled'), // scheduled | sending | sent | failed | skipped
    attempts: integer('attempts').notNull().default(0),
    sendAfter: ts('send_after').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('dibbs_offer_notifications_due_idx').on(t.status, t.sendAfter)],
);

export type DibbsOfferRequest = typeof dibbsOfferRequests.$inferSelect;
export type DibbsOfferStatus = DibbsOfferRequest['status'];
export type DibbsOfferMedia = typeof dibbsOfferMedia.$inferSelect;
export type DibbsOfferEvent = typeof dibbsOfferEvents.$inferSelect;

/* -------------------------------------------------------------- Bounties */

/**
 * A bounty is a price Dibbs itself will pay for a specific item: the reverse of
 * a "Dibbs offer request" (Dibbs names the price first, the student says yes).
 * The price holds if the item matches the description when staff check it, and
 * the student is paid in person, outside the app. Rules: docs/CONTRACT.md
 * "Bounties".
 */
export const bountyStatusEnum = pgEnum('bounty_status', ['active', 'paused', 'retired']);

export const bountyClaimStatusEnum = pgEnum('bounty_claim_status', [
  'booked', // a time and place with staff are held
  'completed', // staff took the item and recorded paying the seller
  'cancelled_by_seller',
  'cancelled_by_staff',
  'no_show',
  'declined_at_inspection', // staff saw the item and it didn't match
]);

export const bounties = pgTable(
  'bounties',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    /** Stable per-campus key the catalog import upserts on. */
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    category: categoryEnum('category').notNull(),
    description: text('description').notNull(),
    /** "What we accept": what staff check at the meetup. */
    accepts: text('accepts').notNull(),
    minCondition: conditionEnum('min_condition').notNull(),
    priceCents: integer('price_cents').notNull(),
    imageUrl: text('image_url'),
    /** Optional "we want N of these". Booked and completed claims count. */
    quantityWanted: integer('quantity_wanted'),
    status: bountyStatusEnum('status').notNull().default('active'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('bounties_campus_slug_uq').on(t.campusId, t.slug),
    index('bounties_campus_status_idx').on(t.campusId, t.status),
    check('bounties_price_positive', sql`${t.priceCents} > 0`),
    check('bounties_quantity_positive', sql`${t.quantityWanted} is null or ${t.quantityWanted} > 0`),
  ],
);

/** Hours a staff member will be at a meetup spot. Bookable times are the 15-minute slots inside. */
export const staffShifts = pgTable(
  'staff_shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    staffId: uuid('staff_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    spotId: uuid('spot_id')
      .notNull()
      .references(() => meetupSpots.id),
    startsAt: ts('starts_at').notNull(),
    endsAt: ts('ends_at').notNull(),
    /** Soft delete: past claims keep pointing at the shift they happened in. */
    removedAt: ts('removed_at'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('staff_shifts_campus_idx').on(t.campusId, t.endsAt),
    check('staff_shifts_ends_after_start', sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const bountyClaims = pgTable(
  'bounty_claims',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bountyId: uuid('bounty_id')
      .notNull()
      .references(() => bounties.id),
    sellerId: uuid('seller_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    campusId: uuid('campus_id')
      .notNull()
      .references(() => campuses.id),
    /** Copied from the bounty when claimed; a later price change never alters it. */
    priceCents: integer('price_cents').notNull(),
    /** The seller's own description of the item's condition. */
    condition: conditionEnum('condition').notNull(),
    note: text('note'),
    shiftId: uuid('shift_id')
      .notNull()
      .references(() => staffShifts.id),
    spotId: uuid('spot_id')
      .notNull()
      .references(() => meetupSpots.id),
    meetupStartsAt: ts('meetup_starts_at').notNull(),
    status: bountyClaimStatusEnum('status').notNull().default('booked'),
    /** Set by staff after paying the seller in person; the app moves no money. */
    paidRecordedAt: ts('paid_recorded_at'),
    paidRecordedBy: uuid('paid_recorded_by').references(() => users.id, { onDelete: 'set null' }),
    /**
     * What staff actually paid, set with paidRecordedAt. Equal to priceCents
     * unless staff lowered it after inspecting the item (never higher).
     */
    paidCents: integer('paid_cents'),
    /** Optimistic-concurrency counter, like dibbs_offer_requests.version. */
    version: integer('version').notNull().default(1),
    createdAt: ts('created_at').notNull().defaultNow(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [
    // Database-level double-booking guards. Only 'booked' rows are indexed, so
    // cancelling or finishing a claim frees both without any cleanup.
    uniqueIndex('bounty_claims_slot_uq')
      .on(t.shiftId, t.meetupStartsAt)
      .where(sql`${t.status} = 'booked'`),
    uniqueIndex('bounty_claims_open_per_seller_uq')
      .on(t.bountyId, t.sellerId)
      .where(sql`${t.status} = 'booked'`),
    index('bounty_claims_seller_idx').on(t.sellerId, t.createdAt),
    index('bounty_claims_status_idx').on(t.campusId, t.status, t.meetupStartsAt),
    index('bounty_claims_bounty_idx').on(t.bountyId, t.status),
    check('bounty_claims_price_positive', sql`${t.priceCents} > 0`),
  ],
);

/** Append-only audit trail: who did what to a claim. Everything here is visible to the seller. */
export const bountyClaimEvents = pgTable(
  'bounty_claim_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    claimId: uuid('claim_id')
      .notNull()
      .references(() => bountyClaims.id, { onDelete: 'cascade' }),
    actorKind: text('actor_kind').notNull(), // 'seller' | 'staff' | 'system' (email queue rows, see dibbs/bounty-notify.ts)
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    message: text('message'),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('bounty_claim_events_claim_idx').on(t.claimId, t.createdAt)],
);

export type Bounty = typeof bounties.$inferSelect;
export type BountyStatus = Bounty['status'];
export type StaffShift = typeof staffShifts.$inferSelect;
export type BountyClaim = typeof bountyClaims.$inferSelect;
export type BountyClaimStatus = BountyClaim['status'];
/* ------------------------------------------------------------ Waitlist */

/**
 * Emails left on the trydibbs.com waitlist by people who are not signed in.
 * Not an account: no code is sent and nothing links it to `users`. Shown on
 * /admin as a count, with a CSV download behind the admin password.
 */
export const waitlistSignups = pgTable('waitlist_signups', {
  email: text('email').primaryKey(), // trimmed and lowercased
  source: text('source').notNull().default('web'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

export type WaitlistSignup = typeof waitlistSignups.$inferSelect;
