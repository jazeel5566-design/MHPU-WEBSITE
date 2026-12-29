import "server-only";
import { LOGIN_DETAILS_DAYS } from "./passwords";

/** The "Your MHPU login details" email: username and a temporary password that works alongside their current one. */
export function loginDetailsEmail(o: { fullName: string; membershipNo: string; to: string; loginEmail: string; password: string; site: string }) {
  return {
    subject: "Your MHPU login details",
    paragraphs: [
      `Dear ${o.fullName},`,
      "Here are your login details for the MHPU member portal.",
      `**Sign in at:** ${o.site}/login\n**Username:** ${o.membershipNo}${o.to.toLowerCase() === o.loginEmail.trim().toLowerCase() ? " (or this email address)" : ""}\n**Temporary password:** ${o.password}`,
      `After signing in you'll be asked to choose your own password. Please keep it private.`,
      `If the link doesn't open, type ${o.site.replace(/^https?:\/\//, "")}/login into your browser.`,
      `This temporary password works for ${LOGIN_DETAILS_DAYS} days. If you already have a password, it still works until you use this one. If this one has expired, choose "Forgot your password?" on the sign-in page.`,
      "Maldives Health Professionals Union\ninfo@mhpu.org",
    ],
  };
}
