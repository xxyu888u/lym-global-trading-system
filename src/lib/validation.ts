import { z } from "zod";
export const adInquirySchema = z.object({
 companyName:z.string().trim().min(2).max(160),
 email:z.string().trim().email().max(254),
 placement:z.enum(["homepage-banner","featured-card","sponsor"]),
 message:z.string().trim().min(10).max(2000)
});
