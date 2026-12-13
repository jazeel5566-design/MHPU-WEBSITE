/** Minimum length for passwords people choose themselves (staff and members). */
export const MIN_PASSWORD_LENGTH = 8;
/** Staff accounts can see members' personal data, so they need longer passwords. */
export const MIN_STAFF_PASSWORD_LENGTH = 10;

export const ROLES = ["ADMIN", "PRESIDENT", "GENERAL_SECRETARY", "TREASURER", "EDITOR", "AUTHOR", "CASEWORKER", "STAFF", "MEMBER"] as const;
/** Every login that isn't a plain member. */
export const STAFF_ROLES = ROLES.filter((r) => r !== "MEMBER");

/** President and General Secretary share the same rights: full editorial, casework + inbox, and approving applications. */
export const OFFICERS = ["PRESIDENT", "GENERAL_SECRETARY"] as const;
/** Who may approve or reject membership applications. */
export const APPLICATION_APPROVERS = ["ADMIN", ...OFFICERS, "TREASURER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrator",
  PRESIDENT: "President",
  GENERAL_SECRETARY: "General Secretary",
  TREASURER: "Treasurer (finance)",
  EDITOR: "Editor (can publish)",
  AUTHOR: "Author (writes drafts)",
  CASEWORKER: "Caseworker / Organiser",
  STAFF: "Staff (access from the roles below)",
  MEMBER: "Member",
};

/** The Treasurer also looks after the website's photos and the member register. */
export const DUES_MONTHS = [1, 3, 6, 12] as const; // quick choices when paying dues
export const MAX_DUES_MONTHS = 24; // members may also type any number of months up to this
export const validDuesMonths = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_DUES_MONTHS;
export const DUES_APPROVERS = ["ADMIN", "GENERAL_SECRETARY", "TREASURER"] as const; // approve dues slips and card payments
export const MEMBER_EDITORS = ["ADMIN", "TREASURER"] as const; // correct member records, mark them reviewed
export const SITE_PHOTO_EDITORS = ["ADMIN", "TREASURER"] as const; // hero and page photos (Admin → Site photos)
export const PHOTO_STORY_EDITORS = ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR", "TREASURER"] as const; // the photo gallery

/** Which roles may enter each portal. */
export const PORTAL_ACCESS = {
  admin: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "CASEWORKER", "TREASURER"] as Role[],
  editorial: ["ADMIN", "GENERAL_SECRETARY", "PRESIDENT", "EDITOR", "AUTHOR"] as Role[],
  /** Members, and staff whose login is linked to their member record (checked by requireMember). */
  members: [...ROLES] as Role[],
};

export const ATOLLS = [
  "Malé City", "Haa Alifu", "Haa Dhaalu", "Shaviyani", "Noonu", "Raa", "Baa",
  "Lhaviyani", "Kaafu", "Alifu Alifu", "Alifu Dhaalu", "Vaavu", "Meemu", "Faafu",
  "Dhaalu", "Thaa", "Laamu", "Gaafu Alifu", "Gaafu Dhaalu", "Gnaviyani", "Addu City",
];

/** Health Service disciplines from the National Pay Commission job matrices
 *  (finance.gov.mv/national-pay-commission/job-matrices), plus Attendants, Drivers and
 *  Social Workers (added by the union), then Student and Other.
 *  "Student" is exempt from dues, so keep it. */
export const PROFESSIONS = [
  "Anesthesia & Operation Theatre Technologists",
  "Attendants",
  "Biomedical Engineers",
  "Biomedical Equipment Technicians",
  "Blood Service Managers",
  "Cardiovascular Technologists",
  "Community Health Professionals",
  "CSSD Technologists",
  "Dental Care Professionals",
  "Dental Prosthetics Professionals",
  "Dentists",
  "Dialysis Technologists",
  "Dietitians",
  "Drivers",
  "Embryologists",
  "Endoscopy Technologists",
  "Family Health Officers",
  "Food & Drug Service Managers",
  "Food Quality Assurance Professionals",
  "General Medical Practitioners",
  "Health Care Administration Managers",
  "Health Care Administration Professionals",
  "Health Care Safety & Quality Control Professionals",
  "Health Directorate Managers",
  "Health Inspections Professionals",
  "Health Laboratory Technologists",
  "Health Quality Assurance Managers",
  "Health Service Management & Development Managers",
  "Health Service Management & Development Professionals",
  "Health Service Trainees",
  "Hospital Managers & Administrators",
  "Laboratory Safety & Quality Control Professionals",
  "Medical Directors",
  "Medical Dosimetrists",
  "Medical Laboratory Technologists",
  "Medical Physicists",
  "Medical Prosthetic Professionals",
  "Medical Records & Health Information Professionals",
  "Mental Health Managers",
  "Midwifery Managers",
  "Neurodiagnostic Technologists",
  "Non-Clinical Laboratory Technologists",
  "Non-Clinical Medical Practitioners",
  "Non-Clinical Nursing Professionals",
  "Nurse Managers",
  "Nurses",
  "Occupational Therapists",
  "Opticians",
  "Optometrists",
  "Paramedics & Emergency Medical Professionals",
  "Patient Liaison Managers",
  "Patient Liaison Professionals",
  "Perfusionists",
  "Pharmacists",
  "Pharmacologists",
  "Phlebotomists",
  "Physiotherapists",
  "Public Health Managers",
  "Public Health Practitioners",
  "Public Health Professionals",
  "Pulmonary Function Technologists",
  "Radiological Technologists",
  "Regulatory Pharmacy Managers",
  "Regulatory Pharmacy Professionals",
  "Respiratory Therapists",
  "Social Workers",
  "Sonographers",
  "Special Care Nurses",
  "Specialist Dentists",
  "Specialist Medical Practitioners",
  "Specialist Nurses",
  "Speech-Language Pathologists & Audiologists",
  "Sports Dietitians",
  "Sports Medical Professionals",
  "Sports Nurses",
  "Sports Therapists",
  "Sub-Specialist Dentists",
  "Sub-Specialist Medical Practitioners",
  "Traditional & Complementary Medicine",
  "Veterinarians",
  "Veterinary Nurses",
  "Student",
  "Other",
];

/** The earlier, shorter list. Existing members may still have these; staff can still pick them. */
export const LEGACY_PROFESSIONS = [
  "Nurse", "Midwife", "Medical Doctor", "Specialist / Consultant", "Dentist",
  "Pharmacist", "Laboratory Technologist", "Radiographer", "Physiotherapist",
  "Paramedic / EMT", "Public Health Officer", "Community Health Worker",
  "Health Administrator", "Support Staff",
];

export const JOIN_CATEGORIES = [
  { id: "nurse", label: "Nurses & Midwives", desc: "Staff nurses, nurse specialists, midwives and nursing officers." },
  { id: "doctor", label: "Doctors & Dentists", desc: "Medical officers, specialists, consultants and dental surgeons." },
  { id: "allied", label: "Allied Health", desc: "Lab, imaging, pharmacy, physio, paramedics and more." },
  { id: "community", label: "Public & Community Health", desc: "Health centres, island clinics and public-health teams." },
  { id: "support", label: "Support & Admin Staff", desc: "Health administration, attendants and support services." },
  { id: "expat", label: "Expatriate Health Workers", desc: "Anyone working in the health sector in the Maldives on a work permit." },
];

export const POST_STATUSES = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "ARCHIVED"] as const;
/** Byline choice that shows "Editorial" instead of the author's name. */
export const EDITORIAL_BYLINE = "editorial";

export const POST_CATEGORIES = [
  { id: "NEWS", label: "News" },
  { id: "PRESS_RELEASE", label: "Press release" },
  { id: "STATEMENT", label: "Statement" },
  { id: "NOTICE", label: "Member notice" },
  { id: "FEATURE", label: "Featured articles" },
];
/** Articles filed in a Newsroom column (Post.columnId) use this section instead of one above. */
export const COLUMN_CATEGORY = "COLUMN";
/** Value of a column in the editor's Section dropdown. */
export const COLUMN_PREFIX = "column:";

export const CASE_TYPES = [
  { id: "PAY_OVERTIME", label: "Pay & overtime" },
  { id: "WORKING_HOURS", label: "Working hours & rosters" },
  { id: "SAFETY", label: "Safety at work / staffing" },
  { id: "DISCIPLINARY", label: "Disciplinary or grievance" },
  { id: "CONTRACT", label: "Contract or job classification" },
  { id: "VISA_PERMIT", label: "Work permit / visa (expatriate)" },
  { id: "HARASSMENT", label: "Bullying, harassment or violence" },
  { id: "OTHER", label: "Something else" },
];

export const CASE_STATUSES = ["OPEN", "IN_PROGRESS", "AWAITING_MEMBER", "RESOLVED", "CLOSED"] as const;

export const RESOURCE_CATEGORIES = [
  { id: "AGREEMENT", label: "Agreements" },
  { id: "POLICY", label: "Policy & positions" },
  { id: "GUIDE", label: "Know your rights" },
  { id: "FORM", label: "Forms" },
  { id: "REPORT", label: "Reports & research" },
  { id: "CONSTITUTION", label: "Constitution & rules" },
];

export const EVENT_TYPES = ["MEETING", "TRAINING", "RALLY", "AGM", "WEBINAR"] as const;

export const MEMBER_STATUSES = ["ACTIVE", "INACTIVE", "LAPSED", "SUSPENDED", "RESIGNED"] as const;


export const labelOf = (list: { id: string; label: string }[], id: string) =>
  list.find((x) => x.id === id)?.label ?? id;
