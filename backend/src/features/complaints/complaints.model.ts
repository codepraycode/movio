import { query } from '../../config/db';
import type { Complaint, ComplaintCategory, ComplaintStatus } from '../../types';
import type { ComplaintWithStudent } from './complaints.types';

export async function insertComplaint(
    studentId: string,
    description: string,
    tripId: string | null
): Promise<Complaint> {
    const result = await query<Complaint>(
        `INSERT INTO complaints (student_id, trip_id, description)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [studentId, tripId, description]
    );
    return result.rows[0];
}

/**
 * Website (no login) submission — student_id is null; traceability is the
 * contact email/phone. Also used by the account-deletion page (category).
 */
export async function insertGuestComplaint(
    description: string,
    tripId: string | null,
    contactEmail: string | null,
    contactPhone: string | null,
    category: ComplaintCategory
): Promise<Complaint> {
    const result = await query<Complaint>(
        `INSERT INTO complaints (student_id, trip_id, description, contact_email, contact_phone, category)
         VALUES (NULL, $1, $2, $3, $4, $5)
         RETURNING *`,
        [tripId, description, contactEmail, contactPhone, category]
    );
    return result.rows[0];
}

export async function findComplaints(filter: {
    status?: ComplaintStatus;
    tripId?: string;
}): Promise<ComplaintWithStudent[]> {
    // LEFT JOIN, not INNER: guest complaints have student_id = NULL and would
    // otherwise silently drop out of the admin list. Not every complaint names a trip.
    const result = await query<ComplaintWithStudent>(
        `SELECT c.*, COALESCE(u.full_name, u.username) AS student_name,
                v.plate_number, r.route_name, t.start_time AS trip_start_time
         FROM complaints c
         LEFT JOIN users u ON u.user_id = c.student_id
         LEFT JOIN trips t ON t.trip_id = c.trip_id
         LEFT JOIN vehicles v ON v.vehicle_id = t.vehicle_id
         LEFT JOIN routes r ON r.route_id = t.route_id
         WHERE ($1::text IS NULL OR c.status = $1)
           AND ($2::uuid IS NULL OR c.trip_id = $2)
         ORDER BY c.created_at DESC`,
        [filter.status ?? null, filter.tripId ?? null]
    );
    return result.rows;
}

export async function updateComplaintStatus(
    complaintId: string,
    status: ComplaintStatus
): Promise<Complaint | undefined> {
    const result = await query<Complaint>(
        `UPDATE complaints SET status = $1 WHERE complaint_id = $2 RETURNING *`,
        [status, complaintId]
    );
    return result.rows[0];
}
