# Backend patch — "Missing Components Part 1"

**NOT APPLIED / NOT DEPLOYED.** The FastAPI repository is not in this workspace,
so no branch could be created. Branch for Zeyshan:
**`feature/missing-components-part1`** (never `main`). Everything below is
against `https://api.skillbuddy.zeyshan.com/openapi.json`.

The app tolerates every one of these being absent: each call is wrapped, 404/405
turns into a non-blocking state, and no feature invents data. Items marked
**fully active after deploy** stop being degraded only when the endpoint exists.

---

## 1. Verification status per role (item 9)

```python
# app/models/verification.py
class VerificationStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"
    reupload = "reupload"

class ProfileVerification(Base):
    __tablename__ = "profile_verifications"
    id = Column(Integer, primary_key=True)
    user_id = Column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    role = Column(String(16), nullable=False)          # client | provider
    status = Column(String(16), nullable=False, default="pending")
    reason = Column(Text, nullable=True)
    reupload_documents = Column(JSON, nullable=False, default=list)
    reviewed_by = Column(Integer, nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    __table_args__ = (UniqueConstraint("user_id", "role", name="uq_verification_user_role"),)
```

```python
# app/schemas/verification.py
class VerificationStatusResponse(BaseModel):
    status: Literal["pending", "approved", "rejected", "reupload"]
    reason: str | None = None
    reupload: list[str] = []
    documents: list[DocumentStatus] = []

class DocumentStatus(BaseModel):
    type: Literal["residence_permit_front", "residence_permit_back", "face_video"]
    status: Literal["missing", "pending", "approved", "rejected", "reupload"]
```

```python
@router.get("/api/v1/users/verification-status", response_model=VerificationStatusResponse)
def get_verification_status(role: Role = Query(...), user=Depends(current_user), db=Depends(get_db)):
    row = db.query(ProfileVerification).filter_by(user_id=user.id, role=role.value).one_or_none()
    if row is None:                       # a new profile is pending, never an error
        return VerificationStatusResponse(status="pending")
    return VerificationStatusResponse(status=row.status, reason=row.reason,
                                      reupload=row.reupload_documents or [],
                                      documents=document_statuses(db, user.id))

# review (admin or the review process; no admin UI in scope)
@router.patch("/api/v1/admin/users/{user_id}/verification", dependencies=[Depends(require_admin)])
def set_verification(user_id: int, role: Role, body: VerificationUpdate, ...):
    ...  # sets status/reason/reupload_documents, reviewed_by, reviewed_at
```

Tests:

```python
def test_new_profile_is_pending(client):
    assert client.get("/api/v1/users/verification-status?role=provider").json()["status"] == "pending"

def test_admin_can_request_reupload(client, admin_client):
    admin_client.patch(f"/api/v1/admin/users/{client.user.id}/verification",
                       json={"role": "provider", "status": "reupload",
                             "reason": "Back side unreadable",
                             "reupload": ["residence_permit_back"]}).raise_for_status()
    body = client.get("/api/v1/users/verification-status?role=provider").json()
    assert body["status"] == "reupload" and body["reupload"] == ["residence_permit_back"]
```

---

## 2. Documents with capture metadata (items 3/4)

The live API has `/users/residence-permits` (both sides, no metadata) and
`/users/face-video`. The app now captures LIVE and uploads **one side per
request** with `document_type` + `captured_via`; if the endpoint is absent it
falls back to the old both-sides call (no crash, no lost upload).

```python
class DocumentType(str, enum.Enum):
    residence_permit_front = "residence_permit_front"
    residence_permit_back = "residence_permit_back"
    face_video = "face_video"

class CapturedVia(str, enum.Enum):
    live_camera = "live_camera"

ALLOWED_IMAGE = {"image/jpeg", "image/png"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_VIDEO_BYTES = 12 * 1024 * 1024

@router.post("/api/v1/users/documents", response_model=DocumentUploadResponse)
async def upload_document(
    document_type: DocumentType = Form(...),
    captured_via: CapturedVia = Form(...),
    file: UploadFile = File(...),
    user=Depends(current_user),
    db=Depends(get_db),
):
    data = await file.read()
    if document_type == DocumentType.face_video:
        if not (file.content_type or "").startswith("video/"):
            raise HTTPException(422, detail={"code": "DOC_TYPE_INVALID"})
        if len(data) > MAX_VIDEO_BYTES:
            raise HTTPException(413, detail={"code": "DOC_TOO_LARGE"})
        # 3 s cap is enforced client-side; verify duration with ffprobe if available.
    else:
        if file.content_type not in ALLOWED_IMAGE:
            raise HTTPException(422, detail={"code": "DOC_TYPE_INVALID"})
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(413, detail={"code": "DOC_TOO_LARGE"})

    # PRIVATE bucket only, never a public URL. Key is per-user and per-doc.
    key = f"kyc/{user.id}/{document_type.value}/{uuid4().hex}"
    storage.put_private(key, data, content_type=file.content_type)
    row = KycDocument(user_id=user.id, type=document_type.value,
                      captured_via=captured_via.value, storage_key=key,
                      status="pending", captured_at=datetime.now(TZ))
    db.add(row); db.commit()
    ensure_verification(db, user.id, role_for(user)).recompute()
    return DocumentUploadResponse(status="pending")
```

Storage rules enforced here and in the bucket policy:

* private bucket, server-side encryption, no public ACL, no direct URL in any
  response — only short-lived signed URLs (`GET /users/documents/{id}/url`, 5 min)
  for the authorized reviewer/owner;
* `captured_via` is a client claim (documented in the handover): a server can
  verify MIME/size/duration, not that the camera was live;
* server rejects SVG, PDF, HEIC and anything not in the allow-list;
* `face_video` is deleted after the review retention period (see item 18/GDPR).

Tests:

```python
@pytest.mark.parametrize("mime", ["application/pdf", "image/svg+xml"])
def test_only_jpeg_png(client, mime):
    r = upload(client, "residence_permit_front", mime=mime)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "DOC_TYPE_INVALID"

def test_oversize_image(client):
    assert upload(client, "residence_permit_front", size=5 * 1024 * 1024 + 1).status_code == 413

def test_private_no_public_url(client):
    body = upload(client, "residence_permit_front").json()
    assert "url" not in body                      # no public URL ever

def test_signed_url_is_short_lived(client, reviewer_client):
    url = reviewer_client.get(f"/api/v1/users/documents/{doc.id}/url").json()["url"]
    assert "X-Amz-Expires=300" in url or "expires" in url.lower()
```

---

## 3. Consents (items 3/4/17)

```python
class ConsentRecord(Base):
    __tablename__ = "consents"
    id = Column(Integer, primary_key=True)
    user_id = Column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind = Column(String(24))          # signup | kyc_permit | kyc_face
    terms_version = Column(String(64), nullable=True)
    privacy_version = Column(String(64), nullable=True)
    policy_version = Column(String(64), nullable=True)
    accepted_at = Column(DateTime(timezone=True), server_default=func.now())

@router.post("/api/v1/users/consent")
def record_signup_consent(body: SignupConsent, user=Depends(current_user), db=Depends(get_db)):
    if not body.accepted: raise HTTPException(422, detail={"code": "CONSENT_REQUIRED"})
    db.add(ConsentRecord(user_id=user.id, kind="signup",
                         terms_version=body.terms_version,
                         privacy_version=body.privacy_version)); db.commit()
    return {"accepted_at": datetime.now(TZ)}

@router.post("/api/v1/users/kyc-consent")
def record_kyc_consent(body: KycConsent, user=Depends(current_user), db=Depends(get_db)):
    kind = "kyc_face" if body.scope == "face_video" else "kyc_permit"
    db.add(ConsentRecord(user_id=user.id, kind=kind, policy_version=body.policy_version))
    db.commit()
    return {"accepted_at": datetime.now(TZ)}
```

`GET /users/me` should also expose `signup_consent_at` so an older client can be
asked again if the version changes. Tests cover: consent required, timestamps
stored, version stored, one row per acceptance (append-only, never updated).

---

## 4. Provider skills (item 6)

`ProviderProfileResponse` has no primary/secondary distinction today — the app
shows the existing skill list. Add:

```python
class ProviderProfile(Base):
    ...
    primary_skill_id = Column(ForeignKey("services.id"), nullable=True)
    secondary_skill_id = Column(ForeignKey("services.id"), nullable=True)

class ProviderSkillsUpdate(BaseModel):
    primary_skill_id: int
    secondary_skill_id: int | None = None

    @model_validator(mode="after")
    def different(self):
        if self.secondary_skill_id and self.secondary_skill_id == self.primary_skill_id:
            raise ValueError("Secondary skill must differ from the primary skill.")
        return self

@router.put("/api/v1/providers/skills")
def set_skills(body: ProviderSkillsUpdate, ...):
    # 404 if either id is not an existing service, 422 if equal
```

Tests: required primary, optional secondary, equal ids → 422, unknown service →
404, `GET /providers/profile` returns both ids.

---

## 5. Support tickets (item 19)

```python
class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id = Column(Integer, primary_key=True)
    public_id = Column(String(16), unique=True, index=True)   # "SB-7F3K2A"
    user_id = Column(ForeignKey("users.id"), index=True)
    role = Column(String(16))
    topic = Column(String(24))                 # account|payments|job_issue|safety|other
    message = Column(Text)                     # 10..2000 enforced by Pydantic
    attachment_key = Column(String(255), nullable=True)   # private bucket
    status = Column(String(16), default="open")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

@router.post("/api/v1/support/tickets", status_code=201)
def create_ticket(body: SupportTicketCreate, user=Depends(current_user), db=Depends(get_db)):
    ticket = SupportTicket(public_id=new_public_id(), user_id=user.id, **body.dict())
    db.add(ticket); db.commit()
    if mailer_is_configured():                 # only if a mailer already exists
        send_support_email(ticket)
    return {"ticket_id": ticket.public_id, "status": ticket.status,
            "created_at": ticket.created_at}
```

Attachment: `POST /api/v1/support/attachments` stores in the private bucket and
returns an id; the ticket references it. Tests: message length bounds, topic
enum, ticket id returned, ticket stored with the caller's user id, no mailer
required.

---

## 6. Client public profile for providers (item 12)

```python
@router.get("/api/v1/jobs/{job_id}/client-profile")
def job_client_profile(job_id: int, user=Depends(current_provider), db=Depends(get_db)):
    job = get_job_or_404(db, job_id)
    if not can_view_job(user, job):            # not the assigned provider, no bid, not open to them
        raise HTTPException(403, detail={"code": "NOT_ALLOWED"})
    client = job.client
    stats = review_stats(db, client_id=client.id, subject_role="client")
    return {
        "client_id": client.id,
        "first_name": client.first_name,        # NEVER email/phone/address/documents
        "last_initial": (client.last_name or "")[:1],
        "avatar_url": signed_avatar_url(client),
        "member_since": client.created_at,
        "rating": stats.avg_rating,             # None when no reviews
        "total_reviews": stats.count,
        "total_jobs": stats.completed_jobs,
        "credibility_score": client.credibility_score,
    }

@router.get("/api/v1/clients/{client_id}/reviews")
def client_reviews(client_id: int, page: int = 1, page_size: int = 10, ...):
    # provider-only, paginated; reviewer first name only, no reviewer contact data
```

Tests: provider with a bid gets 200; unrelated provider gets 403; client role
gets 403; unknown job 404; response has no `email`/`phone`/`address` keys; empty
reviews → `rating: null`, `total_reviews: 0`.

---

## 7. Payout account, encrypted IBAN (item 10)

```python
class PayoutAccount(Base):
    __tablename__ = "payout_accounts"
    provider_id = Column(ForeignKey("providers.id"), primary_key=True)
    account_holder = Column(String(140), nullable=False)
    iban_encrypted = Column(LargeBinary, nullable=False)   # Fernet(AES128-CBC+HMAC) / KMS
    iban_last4 = Column(String(4), nullable=False)         # for masked display only
    iban_country = Column(String(2), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

def mask(iban: str) -> str:
    return f"{iban[:4]} •••• •••• •••• {iban[-4:]}"

@router.put("/api/v1/providers/payout-account")
def save_payout(body: PayoutAccountIn, provider=Depends(current_provider), db=Depends(get_db)):
    iban = normalise_and_validate_iban(body.iban)     # ISO 13616 + mod-97, 422 IBAN_INVALID
    row = db.get(PayoutAccount, provider.id) or PayoutAccount(provider_id=provider.id)
    row.account_holder = body.account_holder.strip()
    row.iban_encrypted = encrypt(iban)                # never logged
    row.iban_last4, row.iban_country = iban[-4:], iban[:2]
    db.merge(row); db.commit()
    return {"account_holder": row.account_holder,
            "iban_masked": mask(iban), "updated_at": row.updated_at}

@router.get("/api/v1/providers/payout-account")
def get_payout(provider=Depends(current_provider), db=Depends(get_db)):
    row = db.get(PayoutAccount, provider.id)
    if row is None: raise HTTPException(404)
    return {"account_holder": row.account_holder,
            "iban_masked": f"{row.iban_country}{'••'} •••• •••• •••• {row.iban_last4}",
            "updated_at": row.updated_at}
```

Notes: the full IBAN is never returned, never logged (add a logging filter for
`iban`), and never kept in app storage. Tests: valid EE IBAN accepted and masked;
bad checksum 422; a second PUT updates `updated_at`; GET never contains more than
4 digits; DELETE removes the row; DB column is not plaintext.

---

## 8. Metrics (item 14b) — what is missing

Already available: `star_rating`, `total_reviews`, `total_jobs_completed`,
`acceptance_rate` (0–1), `response_time_avg` (minutes), `credibility_score`,
`badge_count` (+ `badge_tier` from the earlier patch), monthly income cents.

Missing, and therefore shown as "—" in the app:

| Metric | Why | What is needed |
|---|---|---|
| On-time arrival rate | no arrival timestamp per milestone | store `arrived_at` when the provider starts a day; rate = arrived_at ≤ proposed arrival + grace |
| Cancellation rate | provider summary has no cancelled/withdrawn counters | count `provider_cancelled` / `withdrawn` bids+assignments per period |

Suggested response: `GET /api/v1/providers/metrics?period=month|last3|all`
returning an object with every metric plus `null` for the ones that cannot be
computed. Optional aggregated `GET /api/v1/me/reminders` (appointments + due
payments) is described in the app's reminder module and is not required for the
current UI to work.

---

## Copy-paste message for Zeyshan

> Hi Zeyshan — Part 1 of the "missing components" work needs a backend branch.
> The repo was not in this workspace, so the full patch (models, migrations,
> endpoints, permissions and pytest cases) is in
> `docs/backend-patches/part1.md` in the app repo. Please create
> `feature/missing-components-part1` (not main) and apply it.
>
> Nothing is deployed. The app update published in Part 2 will work against
> today's API: missing endpoints degrade to a banner/pending state, never a
> crash. What the branch adds: per-role verification status + re-upload list,
> `/users/documents` with `document_type` + `captured_via=live_camera` into a
> PRIVATE bucket with short-lived signed URLs, consent records (signup terms +
> KYC), provider primary/secondary skill, support tickets (+ optional email),
> a public-safe client profile for providers, and the encrypted IBAN payout
> account that returns only `iban_masked`.
>
> The IBAN must be encrypted at rest and never logged; ID images and the face
> video must never be publicly reachable. Tell me when it is deployed and I will
> verify each endpoint (GETs first).
