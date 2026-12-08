from dotenv import load_dotenv
load_dotenv()

import os
from fastapi import FastAPI, HTTPException, Depends, Header, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from datetime import datetime, timezone

import db
import auth
from agents.intake import run_intake
from agents.triage import run_triage, apply_context_boost, resolve_jurisdiction_routing
from agents.safety import run_safety
from agents.complaint import run_complaint
from agents.followup import check_all
from agents.cluster import assign
from agents.orchestrator import run_auto
from agents import whatsapp
from geo import boundaries, risk_layers
from geo.context import build_context
from metrics import map_clusters, compute_metrics
from dashboard_routes import router as dashboard_router
from dictation_routes import router as dictation_router
from whatsapp_routes import router as whatsapp_router, root_webhook_router as whatsapp_webhook_router
from email_routes import router as email_router
from dispatch import outbox
from dispatch.attachments import UPLOAD_ROOT
from agents.complaint import compose_lifecycle_email
from dispatch.recipients import resolve_recipients
from seed import run_seed

app = FastAPI(title="NagarVaani")
db.init_db()
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_ROOT)), name="uploads")
app.include_router(dashboard_router)
app.include_router(dictation_router)
app.include_router(whatsapp_router)
app.include_router(whatsapp_webhook_router)
app.include_router(email_router)

_cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if origin.strip()
]
_cors_regex = os.getenv("CORS_ORIGIN_REGEX") or (r"https://.*\.onrender\.com" if os.getenv("RENDER") else None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "nagarvaani-api"}

class IntakeIn(BaseModel):
    text: str

class TriageIn(BaseModel):
    issue_type: str
    duration_days: int | None = None
    water_in_homes: bool | None = None
    vulnerable: bool | list[str] = False
    emergency: bool = False

class SafetyIn(BaseModel):
    language: str = "en"
    issue_type: str = "other"
    water_in_homes: bool | None = None
    emergency: bool = False
    text: str = ""

class ComplaintIn(BaseModel):
    original_text: str
    language: str = "en"
    issue_type: str = "other"
    location_text: str | None = None
    duration_days: int | None = None
    water_in_homes: bool | None = None
    vulnerable: bool | list[str] = False
    severity: str = "medium"
    department: str = "GHMC"
    affected_count: int = 1

class AutoIn(BaseModel):
    text: str
    lat: float | None = None
    lng: float | None = None

class GeoResolveIn(BaseModel):
    lat: float
    lng: float
    issue_type: str | None = None

class CaseIn(BaseModel):
    original_text: str
    language: str = "en"
    issue_type: str = "other"
    location_text: str | None = None
    duration_days: int | None = None
    water_in_homes: bool | None = None
    vulnerable: bool | list[str] = False
    severity: str = "medium"
    department_en: str = ""
    reference: str = ""
    complaint_sent: bool = False
    dry_run: bool = True
    emergency: bool = False
    lat: float | None = None
    lng: float | None = None

class StatusIn(BaseModel):
    status: str
    message: str = ""

class FastForwardIn(BaseModel):
    days: float = 1

class VerifyIn(BaseModel):
    fixed: bool
    note: str = ""

class RegisterIn(BaseModel):
    name: str
    email: str
    mobile: str = ""
    password: str
    role: str = "citizen"
    department: str = ""

class VerifyOtpIn(BaseModel):
    identifier: str
    code: str
    remember_me: bool = True

class ResendOtpIn(BaseModel):
    identifier: str
    purpose: str = "register"

class LoginIn(BaseModel):
    identifier: str = ""
    email: str = ""
    password: str
    remember_me: bool = False

class ForgotPasswordIn(BaseModel):
    identifier: str

class ResetPasswordIn(BaseModel):
    identifier: str
    code: str
    new_password: str

class AssignDeptIn(BaseModel):
    department_en: str

class RoleUpdateIn(BaseModel):
    role: str
    department: str = ""

class OfficerUpdateIn(BaseModel):
    status: str
    message: str = ""

ALLOWED_STATUS = {"open", "sent", "escalated", "fixed_claimed", "verified", "reopened"}

@app.get("/health")
def health():
    return {"status": "ok", "app": "NagarVaani"}

@app.post("/auth/register")
def register(body: RegisterIn):
    name = body.name.strip()
    email = body.email.strip().lower()
    mobile = body.mobile.strip()
    role = body.role if body.role in auth.ALLOWED_ROLES else "citizen"
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Please enter your full name.")
    if "@" not in email or "." not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(body.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if db.get_user_by_email(email) or (mobile and db.get_user_by_identifier(mobile)):
        raise HTTPException(status_code=409, detail="An account with this email or mobile number already exists.")
    user = db.create_user(
        name=name,
        email=email,
        password_hash=auth.hash_password(body.password),
        role=role,
        mobile=mobile,
        department=body.department,
        verified=0,
    )
    otp = auth.generate_otp(email, "register")
    return {"user": user, "identifier": email, "otp_sent": True, "dev_otp": otp}

@app.post("/auth/verify-otp")
def verify_otp(body: VerifyOtpIn, response: Response):
    user = db.get_user_by_identifier(body.identifier)
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    if not auth.check_otp(user["email"], body.code, "register"):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code.")
    db.mark_user_verified(user["id"])
    token = auth.issue_session(user["id"], remember_me=body.remember_me)
    auth.set_session_cookie(response, token, remember_me=body.remember_me)
    safe_user = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "mobile": user.get("mobile", ""),
        "role": "citizen" if user.get("role") == "resident" else user.get("role", "citizen"),
        "department": user.get("department", ""),
        "verified": True,
    }
    return {"token": token, "user": safe_user}

@app.post("/auth/resend-otp")
def resend_otp(body: ResendOtpIn):
    user = db.get_user_by_identifier(body.identifier)
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    existing = db.get_otp(user["email"])
    if existing:
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(existing["created_at"])).total_seconds()
        if age < 25:
            raise HTTPException(status_code=429, detail=f"Please wait {int(25 - age)}s before requesting a new OTP.")
    otp = auth.generate_otp(user["email"], body.purpose)
    return {"otp_sent": True, "identifier": user["email"], "dev_otp": otp}

@app.post("/auth/login")
def login(body: LoginIn, response: Response):
    ident = (body.identifier or body.email).strip()
    if not ident:
        raise HTTPException(status_code=400, detail="Please enter your email address or mobile number.")
    user = db.get_user_by_identifier(ident)
    if not user or not auth.verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email/mobile or password.")
    token = auth.issue_session(user["id"], remember_me=body.remember_me)
    auth.set_session_cookie(response, token, remember_me=body.remember_me)
    safe_user = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "mobile": user.get("mobile", ""),
        "role": "citizen" if user.get("role") == "resident" else user.get("role", "citizen"),
        "department": user.get("department", ""),
        "verified": bool(user.get("verified")),
    }
    return {"token": token, "user": safe_user}

@app.post("/auth/forgot-password")
def forgot_password(body: ForgotPasswordIn):
    user = db.get_user_by_identifier(body.identifier)
    if not user:
        raise HTTPException(status_code=404, detail="No account found with that email or mobile number.")
    otp = auth.generate_otp(user["email"], "reset")
    return {"otp_sent": True, "identifier": user["email"], "dev_otp": otp}

@app.post("/auth/reset-password")
def reset_password(body: ResetPasswordIn):
    if len(body.new_password) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters.")
    user = db.get_user_by_identifier(body.identifier)
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")
    if not auth.check_otp(user["email"], body.code, "reset"):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP code.")
    db.update_user_password(user["id"], auth.hash_password(body.new_password))
    return {"ok": True, "message": "Password reset successful. You can now sign in."}

@app.get("/auth/me")
def me(user: dict = Depends(auth.require_user)):
    return user

@app.post("/auth/logout")
def logout(request: Request, response: Response, authorization: str | None = Header(default=None)):
    token = auth.extract_token(request, authorization)
    if token:
        db.delete_session(token)
    auth.clear_session_cookie(response)
    return {"ok": True}

@app.post("/cases/intake")
def intake(body: IntakeIn):
    return run_intake(body.text)

@app.post("/cases/triage")
def triage(body: TriageIn):
    return run_triage(body.model_dump())

@app.post("/cases/safety")
def safety(body: SafetyIn):
    return run_safety(body.model_dump())

@app.post("/cases/complaint")
def complaint(body: ComplaintIn):
    return run_complaint(body.model_dump())

@app.post("/cases/auto")
def auto_case(body: AutoIn, user: dict | None = Depends(auth.get_current_user)):
    return run_auto(
        body.text,
        lat=body.lat,
        lng=body.lng,
        user_id=user["id"] if user else None,
    )

@app.post("/geo/resolve")
async def geo_resolve(body: GeoResolveIn):
    ctx = await build_context(body.lat, body.lng, body.issue_type)
    b_dict = ctx.boundary.model_dump()
    jr = resolve_jurisdiction_routing(body.issue_type or "other", b_dict)
    return {
        "boundary": b_dict,
        "context": ctx.model_dump(),
        "jurisdiction": {
            "authority_id": jr["authority_id"],
            "authority_name": jr["authority_name"],
            "authority_guidance": jr["authority_guidance"],
            "escalation_path": jr["escalation_path"],
            "contact": jr["contact"],
        },
    }

@app.get("/geo/status")
def geo_status():
    return {
        "boundaries": boundaries.get_boundary_status(),
        "risk_layers": risk_layers.get_risk_status(),
        "services": {
            "weather": "Open-Meteo (real-time)",
            "geocode": "OpenStreetMap Nominatim (real-time)",
        },
    }

@app.get("/map/layers")
def map_layers():
    b_stat = boundaries.get_boundary_status()
    return {
        "flood_points": risk_layers.get_flood_geojson(),
        "boundaries_loaded": b_stat["loaded"],
        "boundary_version": b_stat["boundary_version"],
    }

@app.post("/cases")
async def save_case(body: CaseIn, user: dict | None = Depends(auth.get_current_user)):
    payload = body.model_dump()
    ctx_dump = None

    if payload.get("lat") is not None and payload.get("lng") is not None:
        ctx = await build_context(payload["lat"], payload["lng"], payload.get("issue_type"))
        ctx_dump = ctx.model_dump()
        b = ctx_dump["boundary"]
        boosted_sev, ctx_reasons = apply_context_boost(
            payload["severity"],
            payload.get("issue_type") or "other",
            ctx_dump,
        )
        jr = resolve_jurisdiction_routing(payload.get("issue_type") or "other", b)
        payload["severity"] = boosted_sev
        payload["context_reasons"] = ctx_reasons
        payload["ward_id"] = b.get("ward_id")
        payload["ward_name"] = b.get("ward_name")
        payload["zone"] = b.get("zone")
        payload["authority_id"] = b.get("authority_id", "unknown")
        payload["boundary_version"] = b.get("boundary_version", "none")
        payload["escalation_path"] = jr["escalation_path"]
        payload["location_context"] = {
            "weather": ctx_dump.get("weather"),
            "flood_point": ctx_dump.get("flood_point"),
            "sources": ctx_dump.get("sources"),
        }
        if jr.get("department") and not payload.get("department_en"):
            payload["department_en"] = jr["department"].get("en", "")

    case_id = db.create_case(payload, user_id=user["id"] if user else None)
    if ctx_dump is not None:
        b = ctx_dump["boundary"]
        with db.db() as c:
            db.add_event(
                c,
                case_id,
                "location_resolved",
                f"Authority: {b.get('authority_id', 'unknown')}, Ward: {b.get('ward_name') or 'unknown'}, Boundary: {b.get('boundary_version', 'none')}",
            )
    whatsapp.send_case_update(case_id, "issue_taken")
    if payload.get("complaint_sent"):
        whatsapp.send_case_update(
            case_id,
            "email_sent",
            extra={
                "recipients": payload.get("department_en") or "GHMC Office",
                "reference": payload.get("reference") or case_id,
            },
        )
    return {"id": case_id, **assign(case_id)}

@app.get("/cases")
def all_cases(
    ward_name: str | None = None,
    ward: str | None = None,
    zone: str | None = None,
    issue_type: str | None = None,
    severity: str | None = None,
    status: str | None = None,
    language: str | None = None,
    source: str | None = None,
    from_dt: str | None = None,
    to_dt: str | None = None,
    page: int = 1,
    page_size: int = 100,
    sort: str = "created_at",
    order: str = "desc",
):
    effective_ward = ward or ward_name
    has_filters = any([effective_ward, zone, issue_type, severity, status, language, source, from_dt, to_dt])
    if not has_filters and page == 1 and page_size >= 100 and sort == "created_at" and order == "desc":
        return db.list_cases()

    import metrics as _m
    where_sql, params = _m._build_where({
        "ward": effective_ward,
        "zone": zone,
        "issue_type": issue_type,
        "severity": severity,
        "status": status,
        "language": language,
        "source": source,
        "from": from_dt,
        "to": to_dt,
    })
    allowed_sorts = {"created_at", "severity", "status", "issue_type"}
    sort_col = sort if sort in allowed_sorts else "created_at"
    dir_sql = "ASC" if order.lower() == "asc" else "DESC"
    offset = max(page - 1, 0) * page_size

    with db.db() as c:
        rows = c.execute(
            f"""SELECT id, created_at, status, language, issue_type, location_text,
                       severity, reference,
                       COALESCE(ward_name, json_extract(data,'$.ward_name')) AS ward_name,
                       COALESCE(zone, json_extract(data,'$.zone')) AS zone,
                       COALESCE(source, json_extract(data,'$.source'), 'text') AS source,
                       COALESCE(json_extract(data,'$.affected_count'), 1) AS affected_count,
                       COALESCE(json_extract(data,'$.escalation_level'), 0) AS escalation_level
                FROM cases {where_sql}
                ORDER BY {sort_col} {dir_sql}
                LIMIT ? OFFSET ?""",
            [*params, page_size, offset],
        ).fetchall()
    return [dict(r) for r in rows]

@app.get("/cases/my")
def my_cases(user: dict = Depends(auth.require_user)):
    return db.list_cases_by_user(user["id"])

@app.get("/officer/cases")
def officer_cases(user: dict = Depends(auth.require_roles("officer", "admin"))):
    dept = "" if user["role"] == "admin" else user.get("department", "")
    return db.list_cases_by_department(dept)

@app.post("/officer/cases/{case_id}/update")
def officer_update_case(
    case_id: str,
    body: OfficerUpdateIn,
    user: dict = Depends(auth.require_roles("officer", "admin")),
):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    if user["role"] == "officer" and user.get("department"):
        case_dept = (case["data"].get("department_en") or "").lower()
        if user["department"].lower() not in case_dept and case_dept not in user["department"].lower():
            raise HTTPException(status_code=403, detail="Case is assigned to a different department.")
    if body.status not in ALLOWED_STATUS:
        raise HTTPException(status_code=400, detail="Unknown status")
    if body.status == "fixed_claimed":
        db.set_cluster_status(
            case_id,
            "fixed_claimed",
            body.message or f"Department officer ({user['name']}) marked as fixed. Asking residents to confirm.",
        )
        whatsapp.send_case_update(case_id, "resolution_check")
    else:
        db.update_status(case_id, body.status, body.message or f"Updated by officer {user['name']}.")
        whatsapp.send_case_update(case_id, "in_progress", extra={"note": body.message or ""})
    return {"ok": True}

@app.get("/admin/users")
def admin_users(user: dict = Depends(auth.require_roles("admin"))):
    return db.list_users()

@app.patch("/admin/users/{user_id}/role")
def admin_update_role(
    user_id: str,
    body: RoleUpdateIn,
    user: dict = Depends(auth.require_roles("admin")),
):
    if body.role not in auth.ALLOWED_ROLES:
        raise HTTPException(status_code=400, detail="Invalid role.")
    if not db.update_user_role(user_id, body.role, body.department):
        raise HTTPException(status_code=404, detail="User not found.")
    return {"ok": True}

@app.post("/admin/cases/{case_id}/assign")
def admin_assign_case(
    case_id: str,
    body: AssignDeptIn,
    user: dict = Depends(auth.require_roles("admin")),
):
    if not db.assign_case_department(case_id, body.department_en, actor_name=user["name"]):
        raise HTTPException(status_code=404, detail="Case not found.")
    return {"ok": True}

@app.get("/cases/{case_id}")
def one_case(case_id: str):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    return case

@app.post("/cases/{case_id}/status")
def set_status(case_id: str, body: StatusIn):
    if body.status not in ALLOWED_STATUS:
        raise HTTPException(status_code=400, detail="Unknown status")
    if not db.update_status(case_id, body.status, body.message):
        raise HTTPException(status_code=404, detail="Case not found")
    return {"ok": True}

VERIFY_PROMPTS = {
    "en": "Is the problem really fixed?",
    "te": "సమస్య నిజంగా పరిష్కారమైందా?",
    "hi": "क्या समस्या सच में ठीक हो गई है?",
}

@app.post("/cases/{case_id}/mark-fixed")
def mark_fixed(case_id: str):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    ids = db.set_cluster_status(
        case_id, "fixed_claimed",
        "Department marked the problem as fixed. Asking residents to confirm.",
    )
    whatsapp.send_case_update(case_id, "resolution_check")
    lang = case["data"].get("language") or case.get("language") or "en"
    return {"updated": ids, "verification_prompt": VERIFY_PROMPTS.get(lang, VERIFY_PROMPTS["en"])}

@app.post("/cases/{case_id}/verify")
def verify(case_id: str, body: VerifyIn):
    case = db.get_case(case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Case not found")
    if case["status"] != "fixed_claimed":
        raise HTTPException(status_code=400, detail="Nothing to verify yet")
    note = f" Note: {body.note}" if body.note else ""
    if body.fixed:
        ids = db.set_cluster_status(
            case_id, "verified",
            "Resident confirmed the problem is fixed. Case closed." + note,
            resolved=True,
        )
        whatsapp.send_case_update(case_id, "resolution_confirmed")
    else:
        ids = db.set_cluster_status(
            case_id, "reopened",
            "Resident says the problem is NOT fixed. Case reopened and the clock restarted." + note,
            reopen=True,
        )
        whatsapp.send_case_update(case_id, "reopened")
        ver_mail = compose_lifecycle_email("verification_result", case, extra={"note": body.note or ""})
        plan = resolve_recipients({**case["data"], "issue_type": case["issue_type"], "severity": case["severity"]})
        outbox.queue_email(
            case_id=case_id,
            kind="verification",
            recipients=[r.model_dump() for r in plan.primary],
            cc=[r.model_dump() for r in plan.cc],
            subject=ver_mail["subject"],
            body_text=ver_mail["body"],
            escalation_level=len(case.get("events") or []),
        )
    return {"updated": ids, "status": "verified" if body.fixed else "reopened"}

@app.get("/map/clusters")
def clusters(precision: str = "full", ward: str | None = None, severity: str | None = None, status: str | None = None, issue_type: str | None = None):
    return map_clusters(precision=precision, filters={"ward": ward, "severity": severity, "status": status, "issue_type": issue_type})

@app.get("/metrics")
def metrics():
    return compute_metrics()

@app.post("/dev/seed")
def seed():
    return run_seed()

@app.post("/dev/wipe")
def wipe_all():
    db.wipe()
    return {"ok": True}

@app.post("/dev/fast-forward")
def fast_forward(body: FastForwardIn):
    offset = db.add_offset_days(body.days)
    return {"offset_days": offset, "actions": check_all()}

@app.post("/dev/reset-clock")
def reset_clock():
    db.reset_offset()
    return {"offset_days": 0}

@app.get("/dev/clock")
def clock():
    return {"offset_days": db.get_offset_days()}