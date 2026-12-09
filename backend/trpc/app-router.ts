import { router } from './trpc';
import { authRouter } from './routes/auth';
import { bidRouter } from './routes/bid';
import { bountyRouter, bountyStaffRouter } from './routes/bounty';
import { campusRouter } from './routes/campus';
import { communityRouter } from './routes/community';
import { conversationRouter } from './routes/conversation';
import { dibbsOfferRouter, dibbsStaffRouter } from './routes/dibbsOffer';
import { listingRouter } from './routes/listing';
import { listingCommentRouter } from './routes/listingComment';
import { moderationRouter } from './routes/moderation';
import { notificationRouter } from './routes/notification';
import { offerRouter } from './routes/offer';
import { paymentRouter } from './routes/payment';
import { reservationRouter } from './routes/reservation';
import { userRouter } from './routes/user';

export const appRouter = router({
  auth: authRouter,
  campus: campusRouter,
  listing: listingRouter,
  listingComment: listingCommentRouter,
  bid: bidRouter,
  offer: offerRouter,
  community: communityRouter,
  conversation: conversationRouter,
  reservation: reservationRouter,
  user: userRouter,
  payment: paymentRouter,
  moderation: moderationRouter,
  notification: notificationRouter,
  dibbsOffer: dibbsOfferRouter,
  dibbsStaff: dibbsStaffRouter,
  bounty: bountyRouter,
  bountyStaff: bountyStaffRouter,
});

export type AppRouter = typeof appRouter;
