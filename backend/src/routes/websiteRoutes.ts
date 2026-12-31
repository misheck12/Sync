import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getPublicPricing } from '../controllers/websitePricingController';
import { submitWebsiteContact, submitWebsiteSignup } from '../controllers/websiteRequestController';
import { BoundedMemoryRateLimitStore } from '../middleware/rateLimiter';

const router = Router();
const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: new BoundedMemoryRateLimitStore(10000),
});

router.get('/pricing', getPublicPricing);
router.post('/contact', enquiryLimiter, submitWebsiteContact);
router.post('/signup', enquiryLimiter, submitWebsiteSignup);

export default router;