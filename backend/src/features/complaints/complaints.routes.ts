import { Router } from 'express';
import {
    createComplaint,
    createGuestComplaint,
    listComplaints,
    updateComplaintStatus,
} from './complaints.controller';
import { requireAuth, requireAdmin } from '../../shared/middlewares/auth.middleware';
import { validateDto } from '../../shared/middlewares/validate.middleware';
import { CreateComplaintDto, CreateGuestComplaintDto, UpdateComplaintStatusDto } from './complaints.types';

// User-facing router, mounted at /api/v1/complaints in app.ts
const router = Router();
router.post('/', requireAuth, validateDto(CreateComplaintDto), createComplaint);
// Public (no login) — website guest complaints + account-deletion requests.
router.post('/public', validateDto(CreateGuestComplaintDto), createGuestComplaint);
export default router;

// Admin-facing router, mounted at /api/v1/admin/complaints in app.ts.
// Kept in this feature module rather than a separate `admin` feature folder,
// since complaints are the only admin-managed resource so far.
export const adminComplaintsRouter = Router();
adminComplaintsRouter.get('/', requireAuth, requireAdmin, listComplaints);
adminComplaintsRouter.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateDto(UpdateComplaintStatusDto),
    updateComplaintStatus
);
