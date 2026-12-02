/** POST /api/v1/providers/status response — the new current status entry.
 * Also the item shape of GET /providers/status-history (which additionally
 * LACKS id and timestamp fields — see getProviderStatusHistory).
 */
export interface ProviderStatusResponse {
  status: string;
  reason?: string | null;
  is_current?: boolean;
}

/** GET /api/v1/clients/profile response — the client's activity stats
 * ("My Activity" set, mirroring the web app's mapping). `total_amount_spent`
 * is a decimal STRING per schema — parse before display.
 */
export interface ClientProfileResponse {
  id: number;
  user_id: number;
  preferred_language: string;
  total_bookings: number;
  total_completed_jobs: number;
  /**
   * P3-C: every job the client posted, drafts and deleted excluded. Optional
   * because the CURRENT live backend does not return it yet (see
   * docs/backend-patches/boss-feedback.md); the profile falls back to
   * total_completed_jobs until Zeyshan deploys the branch.
   */
  total_jobs?: number;
  total_cancelled_jobs: number;
  total_active_jobs: number;
  total_reviews: number;
  star_rating: number;
  /** Decimal STRING per schema — Number() it for display, never render raw. */
  total_amount_spent: string;
}

/** One item of GET /api/v1/certifications — an uploaded provider
 * certification. `certification_url` points to the uploaded file (image or
 * PDF) — rendered as an external link/viewer on mobile.
 */
export interface CertificationResponse {
  id: number;
  provider_id: number;
  certification_url: string;
  created_at: string;
  updated_at?: string | null;
  created_by?: number | null;
  updated_by?: number | null;
}

/** POST /api/v1/certifications success body (201) — the created record as
 * a full CertificationResponse (source of truth for the list cache).
 */
export interface CertificationUploadResponse {
  message: string;
  certification: CertificationResponse;
}

/** GET /api/v1/certifications response — WRAPPED list (not a bare array).
 * No pagination/filter parameters exist (live OpenAPI: parameters: []) — the
 * endpoint scopes to the authenticated provider via the token; `total` is
 * the full count.
 */
export interface CertificationListResponse {
  certifications: CertificationResponse[];
  total: number;
}

/** Nested country of GET /api/v1/addresses (CountryResponse per the live
 * OpenAPI). iso3/phone_code are optional per the schema (anyOf null).
 */
export interface AddressCountryResponse {
  id: number;
  name: string;
  iso2: string;
  iso3?: string | null;
  phone_code?: string | null;
}

/** Nested county/city of GET /api/v1/addresses (CountyResponse /
 * CityResponse per the live OpenAPI — identical { id, name } shape).
 */
export interface AddressRegionResponse {
  id: number;
  name: string;
}

/** GET /api/v1/addresses response — a SINGLE AddressResponse object (live
 * OpenAPI Schema tab: $ref AddressResponse, "type": "object" — NOT an array
 * and no list wrapper, despite the endpoint's plural name). Text fields are
 * nullable (required but anyOf null); latitude/longitude are numeric STRINGS
 * — never Number() them for display.
 *
 * 2026-10-21 re-read of the live spec: `is_default` is NOT in the AddressResponse
 * (nor AddressCreate/AddressUpdate) schema — it is optional here and every
 * reader treats a missing flag as false. Same for `name` / `phone`: they do not
 * exist, so the app shows the account's own name/phone read-only instead.
 */
export interface AddressResponse {
  id: number;
  user_id?: number | null;
  /** Numeric STRING per the schema (e.g. "24.7453674") — never render raw. */
  latitude?: string | null;
  /** Numeric STRING per the schema — never render raw. */
  longitude?: string | null;
  house_number?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  formatted_address?: string | null;
  is_default?: boolean;
  country?: AddressCountryResponse | null;
  county?: AddressRegionResponse | null;
  city?: AddressRegionResponse | null;
  created_at: string;
  updated_at: string;
}

/** POST /api/v1/addresses request body (AddressCreate per the live OpenAPI).
 * EVERY field is optional server-side (schema has NO "required" array;
 * latitude/longitude accept number | numeric-string | null; is_default
 * defaults to false) — client-side validation decides what to insist on.
 * country_id/county_id/city_id are numeric ids sourced from the live
 * GET /api/v1/countries(/counties/cities) endpoints — never hardcoded.
 */
export interface AddressCreatePayload {
  latitude?: number | string | null;
  longitude?: number | string | null;
  country_id?: number | null;
  county_id?: number | null;
  city_id?: number | null;
  house_number?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  formatted_address?: string | null;
  is_default?: boolean | null;
}

/** PUT /api/v1/addresses/{address_id} request body (AddressUpdate per the
 * live OpenAPI — a DISTINCT schema from AddressCreate with the same
 * optional-field shape: no required[], latitude/longitude accept number |
 * numeric-string | null, is_default anyOf boolean|null). The mobile client
 * still sends the FULL body per PUT full-replace semantics (task spec):
 * every field explicit, null where no usable value exists.
 */
export interface AddressUpdatePayload {
  latitude?: number | string | null;
  longitude?: number | string | null;
  country_id?: number | null;
  county_id?: number | null;
  city_id?: number | null;
  house_number?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  formatted_address?: string | null;
  is_default?: boolean | null;
}

/** One item of GET /api/v1/clients/favorites — a saved-service bookmark.
 * Only stores service_id (NOT the service's title/price/image) — the screen
 * joins with the local services catalog for display.
 */
export interface FavoriteItemResponse {
  id: number;
  service_id: number;
  notes?: string | null;
  created_at: string;
}

/** POST /api/v1/clients/favorites success body — NOTE: no favorite id is
 * returned, only the echoed service_id (same shape the web app documents).
 * The new entry's real favorite id is learned from the next list fetch.
 */
export interface FavoriteResponse {
  message: string;
  service_id: number;
}

/** GET /api/v1/clients/favorites response. No pagination/filter parameters
 * exist (live OpenAPI: parameters: []) — `total` is the full count.
 */
export interface FavoriteListResponse {
  favorites?: FavoriteItemResponse[];
  total: number;
}

/** One item of GET /api/v1/clients/bookings' `bookings` array. The OpenAPI
 * schema is OPAQUE (additionalProperties: true, no named fields) — per the
 * task spec the real shape must NOT be guessed. The web app already ships
 * against this endpoint with defensive field-extraction helpers trying
 * candidate key names (see lib/bookingFields.ts) — mobile mirrors that.
 */
export interface ClientBooking {
  /** Present per the web app's ClientBooking type — also the list key. */
  id?: string | number;
  [key: string]: unknown;
}

/** GET /api/v1/clients/bookings response. No pagination/filter parameters
 * exist (live OpenAPI: parameters: []) — `total` is the full count.
 */
export interface ClientBookingsResponse {
  bookings?: ClientBooking[];
  total: number;
}

/** GET /api/v1/clients/dashboard response — the client's lightweight activity
 * summary (client counterpart of ProviderDashboardSummary). READ-ONLY display
 * data — refresh on dashboard entry / pull-to-refresh; never the profile and
 * never cached aggressively (stats change frequently). `total_amount_spent`
 * is a decimal STRING — parse before display.
 */
export interface ClientDashboardSummary {
  user_id: number;
  total_bookings: number;
  total_completed_jobs: number;
  total_active_jobs: number;
  /** Decimal STRING per schema (default "0.00") — format via formatAmountSpent. */
  total_amount_spent?: string;
}

/** GET /api/v1/providers/dashboard response — lightweight, READ-ONLY summary
 * (job counts + status flags only). Deliberately NOT the full profile and
 * never used to pre-fill/overwrite the editable provider-profile cache —
 * that is GET /providers/profile (ProviderProfile above).
 */
/**
 * P3-C: the provider's net payout for the CURRENT calendar month, computed by
 * the backend in Europe/Tallinn. Optional because the CURRENT live backend does
 * not return it yet; the profile shows €0 until the branch is deployed.
 */
export interface ProviderMonthlyIncome {
  /** Integer CENTS of EUR — never a float on the wire. */
  monthly_income_cents: number;
  currency: string;
  /** `YYYY-MM` the amount covers. */
  month: string;
}

export interface ProviderDashboardSummary {
  user_id: number;
  total_jobs_completed: number;
  total_jobs_inprogress: number;
  is_available: boolean;
  is_active: boolean;
  /** P3-C — absent on the live backend until the backend branch is deployed. */
  monthly_income_cents?: number;
  monthly_income_currency?: string;
  monthly_income_month?: string;
}

/** GET /api/v1/providers/profile response (raw API shape). */
export interface ProviderProfile {
  id: number;
  user_id: number;
  bio?: string | null;
  /** Decimal STRING per schema (can be huge) — parse before display. */
  hourly_rate?: string | null;
  provider_type: string;
  is_available: boolean;
  is_active: boolean;
  total_jobs_completed: number;
  total_jobs_cancelled_by_provider: number;
  total_jobs_cancelled_by_client: number;
  total_jobs_inprogress: number;
  total_reviews: number;
  star_rating: number;
  badge_count: number;
  credibility_score: number;
  acceptance_rate: number;
  response_time_avg: number;
  service_radius: number;
  /**
   * The radius the backend actually applies (live, 2026-10-15: 10 for a saved
   * service_radius of 10). Optional here so an older payload cannot break the
   * parse; the radius control falls back to service_radius when it is absent.
   */
  effective_service_radius_km?: number | null;
  current_status?: { status: string; reason?: string | null; is_current?: boolean } | null;
}

/**
 * One row of GET /api/v1/providers/me/skills (live schema). The feed only reads
 * `is_active` (to count the provider's ACTIVE skills for its nudge) and the
 * service/category labels; this chunk never writes a skill.
 */
export interface ProviderSkill {
  id: number;
  provider_id: number;
  service_id: number;
  service_title?: string | null;
  category_id: number;
  category_name?: string | null;
  skill_type: string;
  years_of_experience: number;
  is_certified: boolean;
  certification_url?: string | null;
  is_active: boolean;
  is_verified: boolean;
  verified_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/** POST /api/v1/providers/me/skills request body (live schema: ONLY
 * `service_id` is required; the server defaults skill_type to PRIMARY,
 * years_of_experience to 0 and is_active to true — verified live 2026-10-16).
 * The screen sends `service_id` alone, so the default the backend applies is
 * the default the provider gets.
 */
export interface ProviderSkillCreatePayload {
  service_id: number;
}

/** PATCH /api/v1/providers/me/skills/{skill_id} request body. The live endpoint
 * accepts exactly three fields — `skill_type` (PRIMARY|SECONDARY),
 * `years_of_experience` (integer 0..80; 81 → 422) and `is_active` (boolean) —
 * ignores unknown keys and answers 200 to an empty body. This app sends ONLY
 * `is_active` (the on/off toggle); it never writes provider-profile `is_active`,
 * which is the backend's activation flag.
 */
export interface ProviderSkillUpdatePayload {
  is_active?: boolean;
  /** LIVE enum PRIMARY | SECONDARY — what the pilot's primary skill is. */
  skill_type?: 'PRIMARY' | 'SECONDARY';
  years_of_experience?: number;
}

export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  username?: string;
  phone?: string;
  profile_picture?: string;
  /** Raw API field (GET /users/me) — normalized into profile_picture by AuthContext. */
  profile_picture_url?: string;
  /** Raw API field — normalized into phone by AuthContext. */
  phone_number?: string;
  personal_code?: string;
  role?: 'CLIENT' | 'PROVIDER';
  active_role?: 'CLIENT' | 'PROVIDER';
  /** Roles from GET /users/me (e.g. ["CLIENT"]). Available for future role-driven UI. */
  roles?: string[];
  address?: Address;
  is_verified?: boolean;
  is_active?: boolean;
  deactivated?: boolean;
  created_at?: string;
  credit_points?: number;
  jobs_done?: number;
  active_jobs?: number;
  rating?: number;
}

export interface Address {
  street?: string;
  city?: string;
  county?: string;
  postal_code?: string;
  country?: string;
  house_number?: string;
}export interface Category {
  id: string;
  name: string;
  iconLib: 'MaterialCommunityIcons' | 'Ionicons' | 'Feather';
  iconName: string;
  color: string;
}

/** One item of GET /api/v1/categories (CategoryListResponse per the live
 * OpenAPI). id+name are REQUIRED; description/icon_url are OPTIONAL (schema
 * required: ['id','name']) — icon rendering must tolerate a missing or
 * broken icon_url. VERIFIED LIVE: public endpoint (no auth — the docs'
 * lock icon does not match), 200 currently returns an EMPTY array while
 * the backend has no seeded categories.
 */
export interface CategoryResponse {
  id: number;
  name: string;
  description?: string | null;
  icon_url?: string | null;
}

/** GET /api/v1/categories/{category_id} (CategoryResponse per the live
 * OpenAPI — a RICHER schema than the list item: is_active, status and the
 * timestamps are REQUIRED here but absent from list items, which is why a
 * cached list entry can never satisfy a detail view). description/icon_url
 * remain optional. VERIFIED LIVE (public): nonexistent id → 404
 * {"detail":"Category not found."}; non-integer id → 422 int_parsing.
 */
export interface CategoryDetailResponse {
  id: number;
  name: string;
  description?: string | null;
  icon_url?: string | null;
  /** Gating flag: false → the category must NOT be presented as browsable
   * (no services list / view action). Treated as active when missing. */
  is_active: boolean;
  /** Semantics NOT documented (possible values unknown) — captured for the
   * team; the UI gates on is_active only, never guesses this field. */
  status: string;
  /** Informational only — never displayed to end users. */
  created_at: string;
  updated_at: string;
}

/** One service as the server lists it — the shared `ServiceListResponse`
 * schema behind BOTH list endpoints:
 *   - GET /api/v1/services                        (global catalog)
 *   - GET /api/v1/categories/{category_id}/services
 * Both return a bare ARRAY of this shape (no wrapper, no pagination).
 * id/category_id/title are REQUIRED; category_name, description, price_from,
 * price_to, price_range and thumbnail_url are all NULLABLE.
 * IMPORTANT: price_from/price_to are numeric STRINGS on the wire (declared
 * pattern `^(?!^[-+.]*$)[+-]?0*\d*\.?\d*$`) — never numbers and often null.
 * The docs' Example Value shows astronomically long values; that is the
 * unconstrained example generator, not real data (see lib/servicePrice.ts
 * for the defensive parse/format used by every consumer).
 * VERIFIED LIVE: GET /api/v1/services → 200 [] (backend unseeded);
 * GET /api/v1/categories/1/services → 404 {"detail":"Category not found."};
 * GET /api/v1/categories/abc/services → 422 int_parsing with detail[].loc
 * ["path","category_id"].
 */
export interface ServiceListItem {
  id: number;
  category_id: number;
  title: string;
  /** Server's own category label — informational; the screen already has
   * the category name from GET /categories/{id}. */
  category_name?: string | null;
  description?: string | null;
  /** Nullable numeric STRING (not a number) — parse before display. */
  price_from?: string | null;
  /** Nullable numeric STRING (not a number) — parse before display. */
  price_to?: string | null;
  /** Server-rendered range label (nullable) — display fallback ONLY when
   * the numeric from/to pair is absent. */
  price_range?: string | null;
  /** Cover-fit thumbnail URL (nullable) — must tolerate missing/broken. */
  thumbnail_url?: string | null;
}

/** One entry of `ServiceResponse.media` (live OpenAPI schema
 * ServiceMediaResponse): id/media_type/position/is_thumbnail REQUIRED,
 * media_url nullable. Rendered in the detail screen's gallery. */
export interface ServiceMediaItem {
  id: number;
  /** Server string, e.g. "image"/"video" — semantics undocumented; the UI
   * only uses entries that carry a usable media_url. */
  media_type: string;
  media_url?: string | null;
  position: number;
  is_thumbnail: boolean;
}

/** One public gallery row (live OpenAPI schema MediaItemResponse) — the SAME
 * shape for `PublicMediaResponse.items` and for every group of
 * GET /api/v1/media-gallery/public/by-service.
 * REQUIRED on the wire: id, uploaded_by_side, feedback_type, is_public,
 * can_be_public, media_type, created_at. NULLABLE: job_id, service_id,
 * category_id, caption, url — so a row without a URL is skipped, never
 * rendered as a broken tile.
 * PRIVACY: job_id / uploaded_by_side / can_be_public describe the photo's
 * private origin and MUST never reach a public gallery view (see
 * lib/mediaGallery, which strips them into DisplayMedia).
 * VERIFIED LIVE: GET /api/v1/media-gallery/public answers 200 with no
 * Authorization header and with a bogus token → the endpoint is PUBLIC. The
 * backend is unseeded, so no populated row has been observed yet. */
export interface MediaItem {
  id: number;
  /** CLIENT | PROVIDER — internal, never displayed. */
  uploaded_by_side: string;
  /** COMPLETED | DENIAL | DISPUTE (MediaFeedbackType). Only COMPLETED may be
   * public, so every other value is filtered out of public galleries. */
  feedback_type: string;
  is_public: boolean;
  can_be_public: boolean;
  job_id?: number | null;
  service_id?: number | null;
  category_id?: number | null;
  /** Unconstrained string (no enum in the spec) — classified by prefix in
   * lib/mediaGallery.mediaKindOf; unrecognised values are skipped. */
  media_type: string;
  caption?: string | null;
  url?: string | null;
  created_at: string;
}

/** GET /api/v1/media-gallery/public → PublicMediaResponse: a WRAPPER object,
 * not a bare array. `service_id`/`category_id` echo the filter that was sent
 * (both null when unfiltered); only `items` is required. */
export interface PublicMediaResponse {
  service_id?: number | null;
  category_id?: number | null;
  items: MediaItem[];
}

/** One page of a dedicated media endpoint: GET /api/v1/services/{id}/gallery
 * answers the SAME wrapper as List Public Media ({service_id, category_id,
 * items}), so the two share one type instead of a near-duplicate interface.
 * `category_id` echoes the service's category on the wire (null while the
 * backend is unseeded) — used for screen context only, never for filtering. */
export type PublicMediaPage = PublicMediaResponse;

/** One group of GET /api/v1/media-gallery/public/by-service (live OpenAPI
 * ServiceGalleryGroup): required service_id / service_title / items, and
 * `category_id` is NULLABLE on the wire even though the brief shows a number. */
export interface ServiceMediaGroup {
  service_id: number;
  service_title: string;
  category_id?: number | null;
  items: MediaItem[];
}

/** One group of GET /api/v1/media-gallery/public/by-category (live OpenAPI
 * CategoryGalleryGroup): category_id / category_name / items are all required,
 * and each item still carries its own `service_id` (nullable).
 * This is a DIFFERENT slice of data from the by-service groups (newest N per
 * category vs newest N per service) — never merged with them. */
export interface CategoryMediaGroup {
  category_id: number;
  category_name: string;
  items: MediaItem[];
}

/** One entry of `ServiceResponse.inclusion_options` (live OpenAPI schema
 * InclusionOptionResponse): just { id, name }, both required. */
export interface ServiceInclusionOption {
  id: number;
  name: string;
}

/** GET /api/v1/services/{service_id} — the FULL service detail schema
 * (`ServiceResponse`), richer than ServiceListItem: adds what_to_expect,
 * is_active, status, created_at/updated_at (all four REQUIRED) and the
 * media / inclusion_options arrays (default []). price_from/price_to are
 * nullable numeric STRINGS exactly as in the list schema — parse via
 * lib/servicePrice.ts, never render raw. description/what_to_expect may
 * contain rich text/HTML — render through lib/sanitizeRichText.ts.
 * VERIFIED LIVE (public — no auth header needed): non-integer id → 422
 * int_parsing with detail[].loc ["path","service_id"]; a nonexistent id →
 * 404 {"detail":"Service not found."} (plain-string detail — happens even
 * though the docs document only 200/422). */
export interface ServiceDetailResponse {
  id: number;
  category_id: number;
  title: string;
  category_name?: string | null;
  description?: string | null;
  /** Nullable numeric STRING (not a number) — parse before display. */
  price_from?: string | null;
  /** Nullable numeric STRING (not a number) — parse before display. */
  price_to?: string | null;
  /** Server-rendered range label — fallback ONLY when from/to are absent. */
  price_range?: string | null;
  what_to_expect?: string | null;
  is_active: boolean;
  /** Server workflow state (semantics undocumented) — displayed only via
   * is_active; the raw value is never guessed into UI labels. */
  status: string;
  /** Informational only — never displayed to end users. */
  created_at: string;
  updated_at: string;
  media?: ServiceMediaItem[];
  inclusion_options?: ServiceInclusionOption[];
}

export interface Provider {
  id: string;
  name: string;
  avatar?: string;
  rating?: number;
  reviewCount?: number;
  jobsDone?: number;
  badge?: number;
  credibility?: number;
  specialty?: string;
  location?: string;
  isOnline?: boolean;
}

export interface Service {
  id: string;
  title: string;
  category: string;
  categoryId: string;
  provider: Provider;
  price: number;
  rating: number;
  reviewCount: number;
  image: string;
  images?: string[];
  location: string;
  description?: string;
  isBookmarked?: boolean;
  avgPriceMin?: number;
  avgPriceMax?: number;
}

export type BookingStatus =
  | 'draft'
  | 'open'
  | 'shortlisted'
  | 'assigned'
  | 'arrived'
  | 'in_progress'
  | 'revision_requested'
  | 'completed'
  | 'approved'
  | 'closed'
  | 'cancelled'
  | 'disputed'
  | 'expired'
  | 'paused';

export interface Booking {
  id: string;
  service: Service;
  provider: Provider;
  status: BookingStatus;
  date: string;
  time: string;
  price: number;
  address?: string;
  description?: string;
  isUrgent?: boolean;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'booking' | 'offer' | 'review' | 'payment' | 'system';
  time: string;
  isRead: boolean;
}

export interface ChatMessage {
  id: string;
  text?: string;
  image?: string;
  voice?: string;
  voiceDuration?: number;
  sender: 'me' | 'other';
  timestamp: string;
  senderName?: string;
  senderAvatar?: string;
}

export interface ChatThread {
  id: string;
  participant: Provider;
  lastMessage: string;
  lastTime: string;
  unreadCount: number;
  jobTitle?: string;
}

export interface Offer {
  id: string;
  title: string;
  subtitle: string;
  discount: number;
  description?: string;
  bg: string;
  bgImage?: string;
}

export interface Review {
  id: string;
  reviewer: {
    name: string;
    avatar?: string;
  };
  rating: number;
  comment: string;
  date: string;
}

// ─── Ticketing (Module 10) ─────────────────────────────────────────────────
export type TicketCategory =
  | 'Payment Issue'
  | 'Job Dispute'
  | 'Cancellation Issue'
  | 'No-show'
  | 'Misconduct'
  | 'Technical Issue'
  | 'Account Verification'
  | 'Other';

export type TicketStatus = 'Open' | 'In Review' | 'Waiting' | 'Resolved' | 'Closed';

export interface Ticket {
  id: string; // SB-TKT-YYYY-NNNNNN
  createdAt: number;
  status: TicketStatus;
  category: TicketCategory;
  description: string;
  attachments: string[];
  userId: string;
  userName: string;
  userRole: 'CLIENT' | 'PROVIDER';
  jobId?: string;
  jobCategory?: string;
  jobDate?: string;
  assignedProviderName?: string;
  amount?: number;
  paymentStatus?: string;
  transactionId?: string;
  autoGenerated?: boolean;
}

// ─── Jobs & Bidding (Phase 2) ──────────────────────────────────────────────────
export type JobUrgency = 'urgent' | 'regular';
export type JobStatus =
  | 'draft'
  | 'bidding'
  | 'short_listed'
  | 'task_assigned'
  | 'pending_payment'
  | 'arrived'
  | 'in_progress'
  | 'revision_requested'
  | 'completed'
  | 'approved'
  | 'closed'
  | 'cancelled'
  | 'expired'
  | 'disputed'
  | 'paused';

export interface Job {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  description: string;
  categoryId: string;
  category: string;
  date: string;
  time: string;
  expectedHours: number;
  hourlyRate: number;
  expectedPrice: number;
  photos: string[];
  urgency: JobUrgency;
  status: JobStatus;
  biddingEndsAt: number;
  biddingDurationMs: number;
  location: string;
  assignedProviderId?: string;
  assignedPrice?: number; // final agreed price once a bid is accepted
  paymentDeadline?: number; // epoch ms — 10-minute payment window
  paymentMethod?: PaymentMethod;
  arrivedAt?: number;
  denialCount?: number; // client can deny up to 2 times
  revisionRequest?: RevisionRequest;
  cancellation?: CancellationInfo;
  disputeReason?: string;
  clientReview?: JobReview;
  providerReview?: JobReview;
}

export type PaymentMethod = 'card' | 'apple_pay' | 'google_pay' | 'bank_transfer' | 'credit_points';

export interface RevisionRequest {
  proposedBy: 'client' | 'provider';
  extraHours: number;
  newPrice: number;
  status: 'pending' | 'approved' | 'denied';
}

export interface CancellationInfo {
  by: 'client' | 'provider';
  reason: string;
  feeCharged?: number;
}

export interface JobReview {
  rating: number;
  comment?: string;
}export interface BidProvider extends Provider {
  distanceKm: number;
  responseTimeMin: number;
}

export interface Bid {
  id: string;
  jobId: string;
  provider: BidProvider;
  price: number;
  eta: string;
  createdAt: number;
  score: number;
}

/* ────────────────────────────────────────────────────────────────────────────
 * JOBS API — server contract (POST /api/v1/jobs + /jobs/{id}/publish).
 *
 * These mirror the LIVE OpenAPI schemas exactly: JobCreate,
 * JobMilestoneCreate, JobAddressCreate, JobResponse, JobAddressResponse,
 * JobMilestoneResponse, JobAttachmentResponse, JobStatusHistoryResponse.
 *
 * They are deliberately NOT the local mock `Job` interface above: that one
 * models the app's demo jobs (string ids, hourlyRate, photos, urgency) which
 * the server contract does not have. Naming the 201 body `JobResponse` keeps
 * every existing mock-driven job screen compiling untouched.
 * ──────────────────────────────────────────────────────────────────────────── */

/** JobRequestType enum — exactly ["URGENT","REGULAR"]. */
export type JobRequestType = 'URGENT' | 'REGULAR';

/** BookingType enum — exactly ["ONE_TIME","MULTI_DAY"]. */
export type JobBookingType = 'ONE_TIME' | 'MULTI_DAY';

/** Server JobStatus enum — DISTINCT from the local mock `JobStatus` above. */
export type JobApiStatus =
  | 'DRAFT'
  | 'OPEN'
  | 'PAYMENT_PENDING'
  | 'PROVIDER_ASSIGNED'
  | 'IN_PROGRESS'
  | 'DECLINED_BY_PROVIDER'
  | 'DECLINED_BY_CLIENT'
  | 'PAUSED_BY_CLIENT'
  | 'PAUSED_BY_PROVIDER'
  | 'DISPUTED_BY_CLIENT'
  | 'DISPUTED_BY_PROVIDER'
  | 'BLOCKED'
  | 'COMPLETED'
  /** Final, reviewed state — the one POST /jobs/{id}/reviews accepts. */
  | 'CLOSED'
  | 'CANCELLED'
  | 'CANCELLED_BY_CLIENT'
  | 'CANCELLED_BY_PROVIDER';

/**
 * One milestone row of the create payload (schema JobMilestoneCreate).
 * Only `scheduled_at` is required. The schema notes milestones are intended
 * for MULTI_DAY bookings, but JobCreate exposes NO top-level scheduled_at /
 * expected_hours, so this array is the only channel for a ONE_TIME job's
 * schedule either — see the doc comment on createJob.
 */
export interface JobMilestoneCreate {
  /** Local calendar date, `YYYY-MM-DD` (schema `date`). */
  date: string;
  /** One or more TimeSlotResponse.code values for this ONE task. */
  time_slots: string[];
  /** number | numeric string | null on the wire; this app always sends a number. */
  expected_hours?: number | string | null;
  /**
   * The client's optional note for this day. Read on JobMilestoneResponse today;
   * sendable only once the backend patch adds it to Create/Update (see
   * docs/api-audit-bids.md, gap D1). Normalise it with lib/dayApi.normalizeDayNote.
   */
  note?: string | null;
}

/**
 * PATCH /api/v1/jobs/{job_id}/milestones/{milestone_id} body — the Edit Day
 * endpoint (schema JobMilestoneUpdate). Every field is OPTIONAL: undefined means
 * "leave unchanged", null where the schema allows null. `note` is the field the
 * audit found missing from the schema and added by docs/backend-patches.
 */
export interface UpdateJobMilestoneRequest {
  /** Local `YYYY-MM-DD`. */
  date?: string | null;
  /** Replacement slot codes for this day (the whole set, not a delta). */
  time_slots?: string[] | null;
  expected_hours?: number | string | null;
  /** Nullable, max 500 characters, plain text with newlines kept. */
  note?: string | null;
}

/**
 * Address block of the create payload (schema JobAddressCreate). Every field
 * is optional/nullable on the server. `country_id`/`county_id`/`city_id` are
 * numeric ids from the PUBLIC geo endpoints — never invented client-side.
 * `latitude`/`longitude` are accepted but the app has no map picker, so they
 * are OMITTED rather than zero-filled (same rule the address screens use).
 */
export interface JobAddressCreate {
  latitude?: number | string | null;
  longitude?: number | string | null;
  country_id?: number | null;
  county_id?: number | null;
  city_id?: number | null;
  house_number?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  formatted_address?: string | null;
}

/**
 * POST /api/v1/jobs request body (schema JobCreate).
 * Server-REQUIRED: service_id, title (3..150 chars), milestones (>= 1 item),
 * address. category_id/description are nullable; request_type/booking_type/
 * is_draft carry server defaults.
 */
export interface CreateJobRequest {
  service_id: number;
  category_id?: number | null;
  title: string;
  description?: string | null;
  request_type?: JobRequestType;
  booking_type?: JobBookingType;
  milestones: JobMilestoneCreate[];
  address: JobAddressCreate;
  is_draft?: boolean;
}

/** Nested geo objects returned inside JobAddressResponse. */
export interface JobAddressGeo {
  id: number;
  name: string;
}

/** JobAddressResponse — the job's own address (NOT AddressResponse). */
export interface JobAddressResponse {
  id: number;
  job_id: number;
  /**
   * Decimal STRING|null per the live schema (same convention as
   * AddressResponse.latitude). Parse with parseCoordinate before any math.
   */
  latitude: string | number | null;
  longitude: string | number | null;
  house_number: string | null;
  street_address: string | null;
  postal_code: string | null;
  landmark: string | null;
  formatted_address: string | null;
  country?: (JobAddressGeo & { iso2?: string; iso3?: string | null; phone_code?: string | null }) | null;
  county?: JobAddressGeo | null;
  city?: JobAddressGeo | null;
  created_at: string;
  updated_at: string;
}

/**
 * Server MilestoneStatus enum — schema MilestoneStatus (12 values, spec order).
 * DISTINCT from JobApiStatus; a milestone has its own lifecycle.
 */
export type MilestoneStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'BLOCKED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'CANCELLED_BY_CLIENT'
  | 'CANCELLED_BY_PROVIDER'
  | 'DISPUTED_BY_CLIENT'
  | 'DISPUTED_BY_PROVIDER'
  | 'PROVIDER_NO_SHOW'
  | 'CLIENT_NO_SHOW';

/** JobMilestoneResponse — a persisted milestone. */
export interface JobMilestoneTimeSlotResponse {
  code: string;
  label: string;
  start_time: string;
  end_time: string;
  window: string;
  arrival_options: string[];
}

export interface JobMilestoneResponse {
  id: number;
  sequence: number;
  /** Local date `YYYY-MM-DD`; the new schedule field. */
  scheduled_date?: string;
  /** Every allowed slot for this ONE day/task. */
  time_slots?: JobMilestoneTimeSlotResponse[];
  /** Union of the allowed slots' 30-minute arrival marks. */
  arrival_options?: string[];
  /** Legacy field; null on new date+slots milestones. */
  scheduled_at?: string | null;
  /** Numeric STRING on the wire (same convention as service prices). */
  expected_hours?: string | null;
  confirmed_eta_minutes?: number | null;
  status: MilestoneStatus;
  started_at?: string | null;
  completed_at?: string | null;
  note?: string | null;
  created_at: string;
  updated_at: string;
}

/** JobAttachmentResponse — note media_type is an unconstrained string. */
export interface JobAttachmentResponse {
  id: number;
  media_type: string;
  media_url?: string | null;
  position: number;
  created_at: string;
}

/** JobStatusHistoryResponse — one workflow transition. */
export interface JobStatusHistoryResponse {
  id: number;
  status: JobApiStatus;
  note?: string | null;
  changed_by?: number | null;
  created_at: string;
}

/**
 * PATCH /api/v1/jobs/{job_id} body (schema JobUpdate).
 *
 * Verified against the live OpenAPI: the schema has NO required fields, so a
 * PATCH may carry any subset. It exposes EXACTLY these four properties and
 * nothing else — address changes belong to the Job Address endpoints, and
 * status / request_type / booking_type / category_id / service_id are not
 * editable here at all.
 *
 * `title` is bounded 3..150 by the server. `expected_hours` is sent as a
 * NUMBER (the same field comes back as a numeric STRING on JobResponse).
 */
export interface UpdateJobRequest {
  title?: string | null;
  description?: string | null;
  /** Replaces the whole schedule when sent (JobMilestoneCreate[]). */
  milestones?: JobMilestoneCreate[] | null;
}

/**
 * PATCH /api/v1/jobs/{job_id}/address request body (schema JobAddressUpdate).
 *
 * Contract for this task: FULL BODY only (partial bodies NOT confirmed, so
 * follow the full-body rule). All fields below are sent explicitly; the geo ids
 * are integers from the public country → county → city cascade; latitude and
 * longitude may be sent as NUMBERS or null (verified against the live OpenAPI:
 * JobAddressUpdate has no required[] and accepts null for the pair — the edit
 * form no longer re-asks for coordinates and re-sends the prefilled values as
 * they were). The caller must be sure the job already has an address — this is
 * edit-only, never the first address (that is POST /api/v1/jobs/{job_id}/address).
 */
export interface JobAddressUpdate {
  latitude: number | null;
  longitude: number | null;
  country_id: number;
  county_id: number;
  city_id: number;
  house_number?: string | null;
  street_address?: string | null;
  postal_code?: string | null;
  landmark?: string | null;
  formatted_address?: string | null;
}

/**
 * POST /api/v1/jobs 201 body (schema JobResponse).
 * The app stores `id`, `status` and `bidding_ends_at` after creation.
 */
export interface JobResponse {
  id: number;
  client_id: number;
  category_id: number;
  service_id: number;
  title: string;
  description?: string | null;
  request_type: JobRequestType;
  booking_type: JobBookingType;
  status: JobApiStatus;
  scheduled_at?: string | null;
  /** Numeric STRING on the wire. */
  expected_hours?: string | null;
  bidding_started_at?: string | null;
  bidding_ends_at?: string | null;
  timer_restart_count: number;
  is_urgent: boolean;
  is_bidding_open: boolean;
  is_editable: boolean;
  is_cancellable: boolean;
  can_restart_timer: boolean;
  can_convert_to_regular: boolean;
  can_convert_to_urgent: boolean;
  remaining_bidding_seconds?: number | null;
  assigned_provider_id?: number | null;
  assigned_at?: string | null;
  completed_at?: string | null;
  cancellation_reason?: string | null;
  cancellation_notes?: string | null;
  cancellation_fee_charged: boolean;
  cancelled_at?: string | null;
  address?: JobAddressResponse | null;
  attachments?: JobAttachmentResponse[];
  status_history?: JobStatusHistoryResponse[];
  milestones?: JobMilestoneResponse[];
  created_at: string;
  updated_at: string;
}

/** One entry of a FastAPI 422 body. `loc` is ["body", ...path]. */
/**
 * 200 body of the job ACTION endpoints (schema JobActionResponse).
 *
 * "Generic envelope for job actions (restart timer, convert to regular, cancel, ...)
 * that returns a short message alongside the updated job." — the schema's own words.
 * Both members are REQUIRED, and `job` is the SAME full JobResponse that GET
 * /api/v1/jobs/{job_id} returns, so callers must adopt it wholesale: it already
 * carries the recalculated bidding window, permission flags and counters.
 *
 * Verified against the live OpenAPI spec: the restart-timer operation declares only
 * its 200 (this schema) and 422 (HTTPValidationError) responses, and declares NO
 * requestBody at all.
 */
export interface JobActionResponse {
  message: string;
  job: JobResponse;
}

/**
 * POST /api/v1/jobs/{job_id}/assign-provider request body
 * (schema JobAssignProviderRequest).
 *
 * The body is REQUIRED and its single property is REQUIRED — `provider_id` is an
 * integer, and it must be a real provider id: the ones the client can choose from
 * come from GET /api/v1/jobs/{job_id}/bids (each BidResponse carries
 * `provider.id`, schema BidProviderSummary) — the "Recommended SkillBuddies" /
 * "View All Offers" list. It must never be invented client-side.
 *
 * NOTE the response shape differs from the other job actions: this endpoint returns
 * the JobResponse DIRECTLY (no `{ message, job }` envelope).
 */
export interface JobAssignProviderRequest {
  provider_id: number;
}

/**
 * POST /api/v1/jobs/{job_id}/cancel request body (schema JobCancelRequest).
 *
 * The body is REQUIRED and `reason` is REQUIRED — a plain string with
 * `minLength: 3, maxLength: 255` and **no enum**, i.e. the contract itself confirms
 * FREE TEXT rather than a fixed list, so no reason value is ever invented client-side.
 * `notes` is OPTIONAL and nullable.
 *
 * NOTE the response shape differs from the other job actions: this endpoint returns
 * the JobResponse DIRECTLY (no `{ message, job }` envelope).
 */
export interface JobCancelRequest {
  reason: string;
  notes?: string | null;
  /** Set when the client confirmed a quoted cancellation fee. */
  acknowledge_fee?: boolean;
}

/** GET /api/v1/jobs/{job_id}/cancellation-quote (live schema). */
export interface CancellationQuote {
  charge_type: string;
  amount: string;
  held_amount: string;
  refund_amount: string;
  manual_refund: boolean;
  amount_due: string;
  requires_acknowledgement: boolean;
}

/** One plan of GET /api/v1/jobs/{job_id}/payment-options. */
export interface PaymentOption {
  method: 'PAY_NOW' | 'PAY_LATER' | 'INSTALLMENTS' | 'CREDIT_POINTS';
  available: boolean;
  message?: string | null;
  due_days?: number | null;
  number_of_installments?: number | null;
  amount_per_installment?: string | null;
  required_points?: number | null;
  client_balance?: number | null;
}

/** GET /api/v1/jobs/{job_id}/payment-options (live schema). */
export interface PaymentOptionsResponse {
  invoice_id: number;
  job_id: number;
  amount: string;
  currency: string;
  options: PaymentOption[];
}

/**
 * GET /api/v1/jobs/{job_id}/invoice (InvoiceResponse).
 *
 * The backend's OWN money breakdown — net, VAT rate, VAT amount, platform fee,
 * total, what has been paid, the invoice status and whether escrow has been
 * released. The app never computes VAT from a local rate: it shows these fields.
 */
export interface InvoiceResponse {
  id: number;
  job_id: number;
  subtotal: string;
  vat_rate: string;
  vat_amount: string;
  platform_fee_rate: string;
  platform_fee_amount: string;
  total_amount: string;
  currency: string;
  /** The invoice's plan (PaymentMethod enum), NOT the app's card-method union. */
  payment_method?: 'PAY_NOW' | 'PAY_LATER' | 'INSTALLMENTS' | 'CREDIT_POINTS' | null;
  status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'CANCELLED' | 'REFUNDED';
  amount_paid: string;
  due_date?: string | null;
  disputed: boolean;
  dispute_reason?: string | null;
  disputed_at?: string | null;
  escrow_released_at?: string | null;
}

/**
 * Body of the job "explanation" actions (schema JobDetailsRequest) — used by
 * POST /jobs/{job_id}/decline-by-provider AND its siblings decline-by-client,
 * pause-by-client, pause-by-provider and blocker. The schema's own description:
 * "Body for IN_PROGRESS actions that require an explanation: decline, pause, or
 * reporting a blocker."
 *
 * The single field is `details` (singular, PLURAL-looking but one string) — NOT
 * `reason`/`notes`. It is REQUIRED, `minLength: 3`, `maxLength: 1000`, and has **no
 * enum**, so the contract itself confirms FREE TEXT rather than a fixed list of
 * reasons; no reason value is ever invented client-side.
 *
 * NOTE the response shape of these endpoints differs from the other job actions: they
 * return the JobResponse DIRECTLY (no `{ message, job }` envelope).
 */
export interface JobDetailsRequest {
  details: string;
}

export interface ValidationErrorDetail {
  loc: (string | number)[];
  msg: string;
  type: string;
  input?: unknown;
  ctx?: Record<string, unknown>;
}/**
 * One entry of GET /api/v1/jobs (schema JobListResponse).
 *
 * DELIBERATELY LIGHTER than JobResponse: the list carries NO description, NO
 * address, NO attachments, NO status_history, NO is_editable / is_cancellable
 * / can_* flags and NO assigned_provider fields. Those exist only on
 * GET /api/v1/jobs/{job_id}, so list cards must not reference them.
 *
 * `expected_hours` is a numeric STRING on the wire (same convention as service
 * prices). Status reuses the 14-value JobApiStatus union; request/booking
 * types reuse the enums added for Create Job — no duplicate types.
 */
export interface JobListItem {
  id: number;
  client_id: number;
  category_id: number;
  service_id: number;
  title: string;
  request_type: JobRequestType;
  booking_type: JobBookingType;
  status: JobApiStatus;
  scheduled_at?: string | null;
  /** Numeric STRING on the wire — parse before display. */
  expected_hours?: string | null;
  is_urgent: boolean;
  is_bidding_open: boolean;
  bidding_ends_at?: string | null;
  remaining_bidding_seconds?: number | null;
  created_at: string;
  updated_at: string;
  milestones?: JobMilestoneResponse[];
}

/**
 * Query parameters for GET /api/v1/jobs — every one is optional and nullable
 * EXCEPT the paging pair, which the server defaults to limit 20 / offset 0
 * (limit 1..100, offset >= 0). Unset params must be OMITTED from the query
 * string, never sent as null/undefined/empty.
 */
export interface ListJobsParams {
  status?: JobApiStatus | null;
  request_type?: JobRequestType | null;
  category_id?: number | null;
  service_id?: number | null;
  only_actively_bidding?: boolean;
  limit?: number;
  offset?: number;
}

/* ── Wallet ──────────────────────────────────────────────────────────────────
 * GET /api/v1/wallet/credits  → CreditWalletDetailResponse
 * GET /api/v1/wallet/provider → ProviderWalletDetailResponse
 *
 * CREDIT wallet: `balance` is an INTEGER point count (live schema).
 * PROVIDER wallet: `balance`/`amount`/`balance_after` are decimal STRINGS on
 * the wire (live schema) — parse before display, never render raw.
 */
export type CreditTransactionType = 'EARNED' | 'REDEEMED' | 'REFUND' | 'ADJUSTMENT';
export type ProviderWalletTransactionType =
  | 'ESCROW_RELEASE'
  | 'CANCELLATION_COMPENSATION'
  | 'ADJUSTMENT';

export interface CreditWalletResponse {
  id: number;
  client_id: number;
  balance: number;
}

export interface CreditTransactionResponse {
  id: number;
  transaction_type: CreditTransactionType;
  points: number;
  balance_after: number;
  reference_type?: string | null;
  reference_id?: number | null;
  description?: string | null;
  created_at: string;
}

export interface CreditWalletDetailResponse {
  wallet: CreditWalletResponse;
  transactions: CreditTransactionResponse[];
}

export interface ProviderWalletResponse {
  id: number;
  provider_id: number;
  balance: string;
  available_balance?: string | null;
  held_balance?: string | null;
}

export interface ProviderWalletTransactionResponse {
  id: number;
  transaction_type: ProviderWalletTransactionType;
  amount: string;
  balance_after: string;
  reference_type?: string | null;
  reference_id?: number | null;
  description?: string | null;
  created_at: string;
}

export interface ProviderWalletDetailResponse {
  wallet: ProviderWalletResponse;
  transactions: ProviderWalletTransactionResponse[];
}

/* ─────────────────────────────────────────────────────────────────────────────
 * BIDDING API — the live OpenAPI's bid contract (tag "Bids").
 *
 * VERIFIED against openapi.json, not inferred:
 *   BidStatus            enum: PENDING | ACCEPTED | REJECTED | WITHDRAWN | EXPIRED
 *   BidCreate            required: offered_price, eta_minutes (0..1440)
 *   BidUpdate            NO required array — every field optional/nullable
 *   BidResponse          required: id, job_id, provider, offered_price,
 *                        eta_minutes, status, and ALL SEVEN score fields
 *
 * The provider's SUBMIT and MODIFY paths are typed here (BidCreate / BidUpdate
 * in, BidResponse out). BidRejectRequest, ListMyBidsParams and the withdraw /
 * accept / reject bodies exist in the live schema but belong to the flows this
 * task excludes — see the task report for their full shapes.
 *
 * MONEY IS A STRING. BidResponse.offered_price and distance_km are nullable
 * NUMERIC STRINGS on the wire (BidResponse.offered_price is typed `string`,
 * not number|string, unlike the request field) — parse them with
 * lib/bid.parseBidPrice, never with Number(), and render through
 * formatBidPrice so a value is either correct or absent, never NaN.
 *
 * The SCORES ARE THE BACKEND'S. distance_score … total_score are computed
 * server-side (Admin A-05) and are DISPLAY-ONLY here: the app must never
 * recompute them — see lib/bid.SCORE_CRITERIA for the documented maxima used
 * in tooltips.
 * ──────────────────────────────────────────────────────────────────────────── */

/** BidStatus — exactly the five values the live OpenAPI enumerates. */
export type BidStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';

/**
 * The provider snapshot a bid carries (BidProviderSummary). Every field is
 * required EXCEPT profile_photo_url; star_rating is a real number here (not a
 * string), while the scores/rates are integers out of 100.
 */
export interface BidProviderSummary {
  id: number;
  name: string;
  profile_photo_url?: string | null;
  star_rating: number;
  badge_count: number;
  badge_tier: string;
  credibility_score: number;
  acceptance_rate: number;
  response_time_avg: number;
  total_jobs_completed: number;
}

/**
 * One bid — the 201/200 body of every bid endpoint (BidResponse).
 *
 * `is_recommended` carries a server default (false) so it is optional on read;
 * the authoritative split is still JobBidsResponse.recommended vs
 * other_offers, so a screen should group by that, not by this flag.
 */
export interface BidMilestoneResponse {
  milestone_id: number;
  sequence: number;
  scheduled_date: string;
  /** Local `HH:MM`. */
  arrival_time: string;
  arrival_at: string;
  eta_minutes: number;
  ends_at: string;
  message?: string | null;
}

export interface BidMilestoneInput {
  milestone_id: number;
  /** Local `HH:MM`, one of that milestone's arrival_options. */
  arrival_time: string;
  /** 1..1440 minutes for this milestone. */
  eta_minutes: number;
  message?: string | null;
}

export interface BidResponse {
  id: number;
  job_id: number;
  provider: BidProviderSummary;
  /** Numeric STRING per the schema — parse, never render raw. */
  offered_price: string;
  /** Legacy top-level ETA; new responses use total_eta_minutes. */
  eta_minutes?: number;
  total_eta_minutes?: number;
  milestones?: BidMilestoneResponse[];
  message?: string | null;
  status: BidStatus;
  /** Nullable numeric STRING (km). Null means unknown, not zero. */
  distance_km?: string | null;
  distance_score: number;
  star_rating_score: number;
  badge_tier_score: number;
  credibility_score: number;
  /**
   * NOT sent by the live schema (BidResponse has no acceptance_rate_score or
   * response_time_score — verified 2026-11-24). Optional so the type stops
   * promising a field that never arrives; nothing displays them.
   */
  acceptance_rate_score?: number;
  response_time_score?: number;
  total_score: number;
  is_recommended?: boolean;
  /** true when the client short-listed this bid (the API's "favourites"). */
  is_favourite?: boolean;
  favourited_at?: string | null;
  /** Set when the bidding window closed without an acceptance. */
  expired_at?: string | null;
  expiry_reason?: string | null;
  accepted_at?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  withdrawn_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * POST /api/v1/jobs/{job_id}/bids (BidCreate) — the ONLY bid request body this
 * app sends.
 *
 * The live schema types `offered_price` as `number` (exclusiveMinimum 0) OR a
 * numeric string, and `eta_minutes` as an integer 0..1440. The app sends the
 * NUMBER from lib/bid.validateBidPrice — taken from integer cents, so it is
 * already rounded to 2 decimals and no long binary fraction reaches the wire.
 *
 * `message` is the ONLY optional field: `required` is [offered_price,
 * eta_minutes], and the schema allows `string maxLength 1000 | null`. It is sent
 * as null rather than omitted when the provider wrote nothing.
 *
 * (BidRejectRequest, the CLIENT's Decline Bid body, and ListMyBidsParams, the
 * provider's My Bids query, are both declared below — those actions are
 * connected.)
 */
export interface BidCreateRequest {
  offered_price: number;
  message?: string | null;
  /** Exactly one entry per job milestone (backend requires this now). */
  milestones: BidMilestoneInput[];
}

/**
 * PUT /api/v1/jobs/{job_id}/bids/{bid_id} request body (schema BidUpdate) — the
 * provider's Modify Bid.
 *
 * THE WHOLE BODY IS OPTIONAL. The live schema declares NO `required` array and
 * types all three fields as `... | null`, unlike BidCreate (required:
 * [offered_price, eta_minutes]) — i.e. a partial update is explicitly allowed.
 * The app nevertheless sends the FULL set with concrete values
 * (lib/bid.buildBidUpdateRequest): unchanged fields then keep their current
 * values whatever the backend's merge rule is, and a cleared message is sent as
 * null exactly the way Create Bid sends it.
 *
 * Constraints are BidCreate's, re-read from the live schema: offered_price is a
 * number (exclusiveMinimum 0) or a numeric string whose pattern caps it at 2
 * decimals; eta_minutes is an integer 0..1440; message is a string of at most
 * 1000 characters.
 *
 * The RESPONSE is a full BidResponse, not this object.
 */
export interface BidUpdateRequest {
  offered_price?: number | null;
  eta_minutes?: number | null;
  message?: string | null;
  milestones?: BidMilestoneInput[];
}

/**
 * POST /api/v1/jobs/{job_id}/bids/{bid_id}/reject (schema BidRejectRequest) —
 * the CLIENT's Decline Bid body.
 *
 * THE REASON IS OPTIONAL AND MAY BE EMPTY — read from the live schema and then
 * MEASURED against the deployed backend, because the Swagger UI's `"reason":
 * "string"` and the operation's "Request body required" both suggest otherwise:
 *
 *   the schema declares NO `required` array, and types reason as
 *   `anyOf: [string maxLength 255, null]` — no enum and no minLength;
 *   measured on POST …/reject (against an unknown bid, so a body that passes
 *   validation falls through to the row lookup):
 *     NO body at all          → 422 {"type":"missing","loc":["body"]}
 *                               (the BODY OBJECT is required — @Body() is not)
 *     `{}` / {"reason":null}  → passes validation
 *     {"reason":""}          → passes validation
 *     {"reason":"x"*256}     → 422 string_too_long on ["body","reason"]
 *     {"reason":5}           → 422 string_type on ["body","reason"]
 *     unknown extra fields   → ignored
 *
 * So `reason` is declared optional-nullable here, and the screen collects it as
 * free text the client may leave blank. No reason LIST is invented: the schema
 * has no enum, and the Dev Modules doc defines no reason picker for a declined
 * bid (it does for cancelling a job) — see the task report.
 */
export interface BidRejectRequest {
  /** Free text, at most 255 characters. Omitted/blank/null are all accepted. */
  reason?: string | null;
}

/**
 * GET /api/v1/bids/mine (schema List My Bids) — the PROVIDER's own bids, every
 * job included.
 */
export interface ListMyBidsParams {
  /** One of the five BidStatus values, UPPER CASE, or null for every status. */
  status?: BidStatus | null;
  /** 1..100, server default 20. */
  limit?: number | null;
  /** >= 0, server default 0. Past the end answers an empty page, not an error. */
  offset?: number | null;
}

/**
 * GET /api/v1/jobs/{job_id}/bids (schema JobBidsResponse) — one job's bids, as
 * the CLIENT's Bids screen consumes them.
 *
 * ALL FOUR FIELDS ARE REQUIRED, and `other_offers` is the point: the schema
 * describes the response as "the top 3 scores as 'Recommended SkillBuddies', the
 * rest behind 'View All Offers'", so `recommended` is the (already ordered) top
 * 3 and `other_offers` is the remainder — the backend, not the app, decides the
 * split. Swagger's auto-generated EXAMPLE omits other_offers; the schema and the
 * live response both carry it (see the task report).
 *
 * `total_bids` is the server's own count and is NOT the sum of the two arrays:
 * it can exceed them (statuses the client is not shown). Never derive it locally.
 *
 * No query parameters exist on this operation (live schema: job_id path param
 * only), so there is nothing to page or filter with — the sort chips are applied
 * locally to these arrays.
 */
export interface JobBidsResponse {
  job_id: number;
  /** Highest-scoring bids, top 3, in the backend's order. */
  recommended: BidResponse[];
  /** The remaining offers, in the backend's order. */
  other_offers: BidResponse[];
  /** Server-side total (may exceed the visible arrays). */
  total_bids: number;
  /**
   * The client's shortlist. Optional because it arrived after the app was built
   * (live schema declares it with a default of []); those bids ALSO still appear
   * in recommended/other_offers, so a screen must not render this twice.
   */
  favourites?: BidResponse[];
}

/**
 * The bidding-window block the client's Bids screen needs, so the countdown and
 * the restart counter never depend on the phone clock or on a second request.
 *
 * NOT RETURNED BY THE LIVE API YET (2026-11-24): the fields exist today only as
 * JobResponse.bidding_started_at / bidding_ends_at / timer_restart_count /
 * remaining_bidding_seconds, and there is no `server_time` anywhere. This shape
 * is the contract the backend patch adds to JobBidsResponse.
 */
export interface BiddingInfo {
  /** ISO 8601 instant with an offset, or null when bidding has not started. */
  closes_at: string | null;
  /** The SERVER's clock at response time — the countdown's anchor. */
  server_time: string;
  /** How many times the client has already restarted the window. */
  restarts_used: number;
  /** The product's cap (3). */
  restarts_max: number;
}
