import { Router } from 'express';
import {
    topupCash,
    getMyWallet,
    getMyTransactions,
    initiateAppTopupController,
    verifyAppTopupController,
    getFare,
} from './wallet.controller';
import { requireAuth, requireRole } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { rateLimit } from '../../shared/middlewares/rateLimit.middleware';
import { InitiateAppTopupDto, TopupCashDto, VerifyAppTopupDto } from './wallet.types';

const router = Router();

// The logged-in student's own balance (any authenticated user).
router.get('/', requireAuth, getMyWallet);

// The logged-in user's own credit transaction history.
router.get('/transactions', requireAuth, getMyTransactions);

router.post('/topup-cash', requireAuth, requireRole('transport_personnel'), validateDto(TopupCashDto), topupCash);

// The price of one credit, so the website charges what the backend will credit.
router.get('/fare', getFare);

// Website (no login) Paystack top-up — deposit-only by design. Looking up by
// username/matric/email has no verification step; the response only ever carries
// a short name. See website plan §D and backend/README.md.
// The account's own email is never used or returned: Paystack gets the payer's.
//
// Anyone can call initiate and learn whether an account exists, so it is limited
// per visitor: a few refused lookups (guessing), and a higher ceiling overall.
// Many students can share one address (campus Wi-Fi, mobile carrier NAT), which
// is why successful top-ups don't count toward the low limit. The numbers are
// starting guesses; revisit them with real pilot traffic.
const FIFTEEN_MINUTES = 15 * 60 * 1000;
router.post(
    '/topup-app/initiate',
    rateLimit({ windowMs: FIFTEEN_MINUTES, max: 60 }),
    rateLimit({ windowMs: FIFTEEN_MINUTES, max: 10, failuresOnly: true }),
    validateDto(InitiateAppTopupDto),
    initiateAppTopupController
);
router.post('/topup-app/verify', validateDto(VerifyAppTopupDto), verifyAppTopupController);

export default router;
