import os
import sqlite3, json, uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

_data_dir = os.getenv("DATA_DIR")
DB_PATH = Path(
    os.getenv("NAGARVAANI_DB_PATH")
    or (str(Path(_data_dir) / "nagarvaani.db") if _data_dir else str(Path(__file__).parent / "nagarvaani.db"))
)
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

@contextmanager
def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()

def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")

def _offset(c) -> float:
    row = c.execute("SELECT value FROM settings WHERE key = 'offset_days'").fetchone()
    return float(row["value"]) if row else 0.0

def sim_now(c=None):
    """Current time plus the demo time-machine offset."""
    if c is None:
        with db() as conn:
            off = _offset(conn)
    else:
        off = _offset(c)
    return datetime.now(timezone.utc) + timedelta(days=off)

def get_offset_days() -> float:
    with db() as c:
        return _offset(c)

def add_offset_days(n: float) -> float:
    with db() as c:
        total = _offset(c) + n
        c.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('offset_days', ?)",
            (str(total),),
        )
    return total

def reset_offset():
    with db() as c:
        c.execute("DELETE FROM settings WHERE key = 'offset_days'")

def init_db():
    with db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS cases (
            id TEXT PRIMARY KEY,
            created_at TEXT,
            updated_at TEXT,
            status TEXT,
            language TEXT,
            issue_type TEXT,
            location_text TEXT,
            severity TEXT,
            reference TEXT,
            data TEXT
        );
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            case_id TEXT,
            ts TEXT,
            kind TEXT,
            message TEXT
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT
        );
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            mobile TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            role TEXT DEFAULT 'citizen',
            department TEXT DEFAULT '',
            verified INTEGER DEFAULT 0,
            created_at TEXT
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            expires_at TEXT,
            remember_me INTEGER DEFAULT 0,
            created_at TEXT
        );
        CREATE TABLE IF NOT EXISTS otps (
            identifier TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            purpose TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """)
        case_cols = [r["name"] for r in c.execute("PRAGMA table_info(cases)").fetchall()]
        if "user_id" not in case_cols:
            c.execute("ALTER TABLE cases ADD COLUMN user_id TEXT")
        if "source" not in case_cols:
            c.execute("ALTER TABLE cases ADD COLUMN source TEXT DEFAULT 'text'")
        if "ward_name" not in case_cols:
            c.execute("ALTER TABLE cases ADD COLUMN ward_name TEXT")
        if "zone" not in case_cols:
            c.execute("ALTER TABLE cases ADD COLUMN zone TEXT")
        if "first_action_at" not in case_cols:
            c.execute("ALTER TABLE cases ADD COLUMN first_action_at TEXT")
        c.executescript("""
        CREATE INDEX IF NOT EXISTS idx_cases_created_at ON cases(created_at);
        CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
        CREATE INDEX IF NOT EXISTS idx_cases_severity ON cases(severity);
        CREATE INDEX IF NOT EXISTS idx_cases_issue_type ON cases(issue_type);
        CREATE INDEX IF NOT EXISTS idx_cases_language ON cases(language);
        CREATE INDEX IF NOT EXISTS idx_cases_ward_zone ON cases(ward_name, zone);
        CREATE INDEX IF NOT EXISTS idx_cases_source ON cases(source);
        CREATE INDEX IF NOT EXISTS idx_events_case_id ON events(case_id);
        """)
        user_cols = [r["name"] for r in c.execute("PRAGMA table_info(users)").fetchall()]
        if "mobile" not in user_cols:
            c.execute("ALTER TABLE users ADD COLUMN mobile TEXT DEFAULT ''")
        if "department" not in user_cols:
            c.execute("ALTER TABLE users ADD COLUMN department TEXT DEFAULT ''")
        if "verified" not in user_cols:
            c.execute("ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0")
        sess_cols = [r["name"] for r in c.execute("PRAGMA table_info(sessions)").fetchall()]
        if "expires_at" not in sess_cols:
            c.execute("ALTER TABLE sessions ADD COLUMN expires_at TEXT")
        if "remember_me" not in sess_cols:
            c.execute("ALTER TABLE sessions ADD COLUMN remember_me INTEGER DEFAULT 0")

def add_event(c, case_id: str, kind: str, message: str):
    c.execute(
        "INSERT INTO events (case_id, ts, kind, message) VALUES (?, ?, ?, ?)",
        (case_id, sim_now(c).isoformat(timespec="seconds"), kind, message),
    )

def create_case(data: dict, user_id: str | None = None) -> str:
    case_id = "C-" + uuid.uuid4().hex[:8].upper()
    ts = sim_now().isoformat(timespec="seconds")
    status = "sent" if data.get("complaint_sent") else "open"
    source = data.get("source") or "text"
    first_action_at = ts if data.get("complaint_sent") else None
    data = {
        **data,
        "source": source,
        "last_action_at": ts,
        "first_action_at": first_action_at,
        "escalation_level": 0,
    }
    with db() as c:
        c.execute(
            """INSERT INTO cases
               (id, created_at, updated_at, status, language, issue_type,
                location_text, severity, reference, data, user_id, source,
                ward_name, zone, first_action_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                case_id,
                ts,
                ts,
                status,
                data.get("language"),
                data.get("issue_type"),
                data.get("location_text"),
                data.get("severity"),
                data.get("reference"),
                json.dumps(data, ensure_ascii=False),
                user_id,
                source,
                data.get("ward_name"),
                data.get("zone"),
                first_action_at,
            ),
        )
        add_event(c, case_id, "received", "Report received")
        add_event(c, case_id, "routed",
                  f"Routed to {data.get('department_en')} (urgency: {data.get('severity')})")
        if data.get("complaint_sent"):
            add_event(c, case_id, "complaint", f"Complaint sent, reference {data.get('reference')}")
        else:
            add_event(c, case_id, "complaint", f"Complaint drafted, reference {data.get('reference')}")
    return case_id

def get_case(case_id: str):
    with db() as c:
        row = c.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
        if not row:
            return None
        events = c.execute(
            "SELECT ts, kind, message FROM events WHERE case_id = ? ORDER BY id", (case_id,)
        ).fetchall()
    case = dict(row)
    case["data"] = json.loads(case["data"])
    case["events"] = [dict(e) for e in events]
    return case

def list_cases():
    with db() as c:
        rows = c.execute(
            """SELECT id, created_at, status, language, issue_type, location_text,
                      severity, reference FROM cases ORDER BY created_at DESC"""
        ).fetchall()
    return [dict(r) for r in rows]

def update_status(case_id: str, status: str, message: str = ""):
    with db() as c:
        cur = c.execute(
            "UPDATE cases SET status = ?, updated_at = ? WHERE id = ?",
            (status, now(), case_id),
        )
        if cur.rowcount == 0:
            return False
        add_event(c, case_id, "status", message or f"Status changed to {status}")
    return True

def active_cases():
    with db() as c:
        rows = c.execute(
            """SELECT id, created_at, status, issue_type, severity, reference, data
               FROM cases WHERE status IN ('open', 'sent', 'escalated', 'reopened')"""
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["data"] = json.loads(d["data"])
        out.append(d)
    return out

def apply_escalation(case_id: str, data: dict, status: str, message: str):
    with db() as c:
        stamp = sim_now(c).isoformat(timespec="seconds")
        c.execute(
            """UPDATE cases
               SET status = ?, updated_at = ?, data = ?,
                   first_action_at = COALESCE(first_action_at, ?)
               WHERE id = ?""",
            (status, stamp, json.dumps(data, ensure_ascii=False), stamp, case_id),
        )
        add_event(c, case_id, "escalated", message)

def update_data(case_id: str, data: dict, severity: str | None = None, event: str | None = None):
    with db() as c:
        if severity:
            c.execute(
                "UPDATE cases SET data = ?, severity = ?, updated_at = ? WHERE id = ?",
                (json.dumps(data, ensure_ascii=False), severity, now(), case_id),
            )
        else:
            c.execute(
                "UPDATE cases SET data = ?, updated_at = ? WHERE id = ?",
                (json.dumps(data, ensure_ascii=False), now(), case_id),
            )
        if event:
            add_event(c, case_id, "cluster", event)

def set_cluster_status(case_id: str, status: str, message: str,
                       reopen: bool = False, resolved: bool = False):
    """Apply a status to a case and every case in its cluster."""
    case = get_case(case_id)
    if not case:
        return None
    cluster_id = case["data"].get("cluster_id") or case_id
    updated = []
    with db() as c:
        rows = c.execute("SELECT id, data FROM cases").fetchall()
        for r in rows:
            d = json.loads(r["data"])
            if r["id"] != cluster_id and d.get("cluster_id") != cluster_id:
                continue
            stamp = sim_now(c).isoformat(timespec="seconds")
            if reopen:
                d["last_action_at"] = stamp
                d["reopen_count"] = d.get("reopen_count", 0) + 1
                d.pop("exhausted", None)
                d.pop("resolved_at", None)
            if resolved:
                d["resolved_at"] = stamp
            c.execute(
                "UPDATE cases SET status = ?, updated_at = ?, data = ? WHERE id = ?",
                (status, now(), json.dumps(d, ensure_ascii=False), r["id"]),
            )
            add_event(c, r["id"], "verification", message)
            updated.append(r["id"])
    return updated

def all_cases_full():
    with db() as c:
        rows = c.execute(
            """SELECT id, created_at, status, issue_type, location_text,
                      severity, reference, data FROM cases"""
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["data"] = json.loads(d["data"])
        out.append(d)
    return out

def wipe():
    with db() as c:
        c.execute("DELETE FROM cases")
        c.execute("DELETE FROM events")
        c.execute("DELETE FROM settings")


def create_user(
    name: str,
    email: str,
    password_hash: str,
    role: str = "citizen",
    mobile: str = "",
    department: str = "",
    verified: int = 0,
) -> dict:
    user_id = "U-" + uuid.uuid4().hex[:8].upper()
    ts = now()
    clean_email = email.strip().lower()
    clean_mobile = mobile.strip()
    norm_role = "citizen" if role == "resident" else role
    with db() as c:
        c.execute(
            """INSERT INTO users (id, name, email, mobile, password_hash, role, department, verified, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (user_id, name.strip(), clean_email, clean_mobile, password_hash, norm_role, department.strip(), verified, ts),
        )
    return {
        "id": user_id,
        "name": name.strip(),
        "email": clean_email,
        "mobile": clean_mobile,
        "role": norm_role,
        "department": department.strip(),
        "verified": bool(verified),
    }


def get_user_by_email(email: str) -> dict | None:
    clean_email = email.strip().lower()
    with db() as c:
        row = c.execute(
            "SELECT id, name, email, mobile, password_hash, role, department, verified FROM users WHERE email = ?",
            (clean_email,),
        ).fetchone()
    return dict(row) if row else None


def get_user_by_identifier(identifier: str) -> dict | None:
    ident = identifier.strip().lower()
    with db() as c:
        row = c.execute(
            """SELECT id, name, email, mobile, password_hash, role, department, verified
               FROM users WHERE lower(email) = ? OR (mobile != '' AND mobile = ?)""",
            (ident, identifier.strip()),
        ).fetchone()
    return dict(row) if row else None


def mark_user_verified(user_id: str):
    with db() as c:
        c.execute("UPDATE users SET verified = 1 WHERE id = ?", (user_id,))


def update_user_password(user_id: str, password_hash: str):
    with db() as c:
        c.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))


def create_session(user_id: str, token: str, expires_at: str, remember_me: bool = False) -> str:
    with db() as c:
        c.execute(
            "INSERT INTO sessions (token, user_id, expires_at, remember_me, created_at) VALUES (?, ?, ?, ?, ?)",
            (token, user_id, expires_at, 1 if remember_me else 0, now()),
        )
    return token


def get_user_by_token(token: str) -> dict | None:
    with db() as c:
        row = c.execute(
            """SELECT u.id, u.name, u.email, u.mobile, u.role, u.department, u.verified, s.expires_at
               FROM sessions s
               JOIN users u ON u.id = s.user_id
               WHERE s.token = ?""",
            (token,),
        ).fetchone()
        if not row:
            return None
        d = dict(row)
        exp = d.pop("expires_at", None)
        if exp:
            if datetime.fromisoformat(exp) < datetime.now(timezone.utc):
                c.execute("DELETE FROM sessions WHERE token = ?", (token,))
                return None
        d["role"] = "citizen" if d.get("role") == "resident" else (d.get("role") or "citizen")
        d["verified"] = bool(d.get("verified"))
        return d


def delete_session(token: str):
    with db() as c:
        c.execute("DELETE FROM sessions WHERE token = ?", (token,))


def save_otp(identifier: str, code: str, purpose: str, expires_at: str):
    ident = identifier.strip().lower()
    with db() as c:
        c.execute(
            """INSERT OR REPLACE INTO otps (identifier, code, purpose, expires_at, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (ident, code, purpose, expires_at, now()),
        )


def get_otp(identifier: str) -> dict | None:
    ident = identifier.strip().lower()
    with db() as c:
        row = c.execute("SELECT * FROM otps WHERE identifier = ?", (ident,)).fetchone()
    return dict(row) if row else None


def delete_otp(identifier: str):
    ident = identifier.strip().lower()
    with db() as c:
        c.execute("DELETE FROM otps WHERE identifier = ?", (ident,))


def list_users() -> list[dict]:
    with db() as c:
        rows = c.execute(
            "SELECT id, name, email, mobile, role, department, verified, created_at FROM users ORDER BY created_at DESC"
        ).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["role"] = "citizen" if d.get("role") == "resident" else d.get("role")
        d["verified"] = bool(d.get("verified"))
        out.append(d)
    return out


def update_user_role(user_id: str, role: str, department: str = "") -> bool:
    with db() as c:
        cur = c.execute(
            "UPDATE users SET role = ?, department = ? WHERE id = ?",
            (role, department.strip(), user_id),
        )
    return cur.rowcount > 0


def list_cases_by_user(user_id: str) -> list[dict]:
    with db() as c:
        rows = c.execute(
            """SELECT id, created_at, status, language, issue_type, location_text,
                      severity, reference FROM cases WHERE user_id = ? ORDER BY created_at DESC""",
            (user_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def list_cases_by_department(department: str) -> list[dict]:
    dept_low = (department or "").strip().lower()
    out = []
    for c in all_cases_full():
        case_dept = (c["data"].get("department_en") or "").lower()
        if not dept_low or dept_low in case_dept or case_dept in dept_low:
            out.append({
                "id": c["id"],
                "created_at": c["created_at"],
                "status": c["status"],
                "issue_type": c["issue_type"],
                "location_text": c["location_text"],
                "severity": c["severity"],
                "reference": c["reference"],
                "department_en": c["data"].get("department_en", ""),
                "affected_count": c["data"].get("affected_count", 1),
            })
    out.sort(key=lambda x: x["created_at"], reverse=True)
    return out


def assign_case_department(case_id: str, department_en: str, actor_name: str = "Admin") -> bool:
    case = get_case(case_id)
    if not case:
        return False
    d = case["data"]
    d["department_en"] = department_en
    with db() as c:
        c.execute(
            "UPDATE cases SET data = ?, updated_at = ? WHERE id = ?",
            (json.dumps(d, ensure_ascii=False), now(), case_id),
        )
        add_event(c, case_id, "routed", f"Assigned to {department_en} by {actor_name}.")
    return True