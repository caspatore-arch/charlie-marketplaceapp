/**
 * The trydibbs.com waitlist: a signed-out visitor leaves an email and that is
 * all. No account is made and no email is sent. Joining twice is not an
 * error, so the reply never tells anyone whether an address was already on it.
 * Rate limited per address in backend/hono.ts.
 */
import { z } from 'zod';

import { waitlistSignups } from '../../db/schema';
import { publicProcedure, router } from '../trpc';

export const waitlistRouter = router({
  join: publicProcedure
    .input(
      z.object({
        email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .insert(waitlistSignups)
        .values({ email: input.email, source: 'web' })
        .onConflictDoNothing();
      return { ok: true as const };
    }),
});
