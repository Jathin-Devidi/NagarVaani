"""Official Grievance Dossier PDF generator (reportlab with zero-dependency fallback)."""
from __future__ import annotations

import io
import textwrap
from datetime import datetime


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_minimal_pdf(case: dict) -> bytes:
    data = case.get("data") or {}
    ref = case.get("reference") or data.get("reference") or case.get("id")
    lines = [
        "NAGARVAANI - OFFICIAL CIVIC GRIEVANCE DOSSIER",
        f"Case ID: {case.get('id')}   |   Reference: {ref}",
        f"Status: {case.get('status', 'open').upper()}   |   Severity: {case.get('severity', 'medium').upper()}",
        f"Issue Type: {(case.get('issue_type') or 'other').replace('_', ' ').title()}",
        f"Location: {data.get('location_text') or case.get('location_text') or 'Not specified'}",
        f"Ward / Circle / Zone: {data.get('ward_name') or '-'} / {data.get('circle') or '-'} / {data.get('zone') or '-'}",
        f"Coordinates: {data.get('lat')}, {data.get('lng')}",
        f"Department: {data.get('department_en') or 'GHMC'}   |   Families Affected: {data.get('affected_count', 1)}",
        f"Created At: {case.get('created_at', '')}",
        "-" * 72,
        "Resident Report:",
    ]
    desc = str(data.get("original_text") or "")[:500]
    for wrapped in textwrap.wrap(desc, width=78) or ["(No description)"]:
        lines.append(wrapped)

    lines.append("-" * 72)
    lines.append("Audit & Timeline Events:")
    for ev in (case.get("events") or [])[:12]:
        ev_line = f"[{ev.get('ts', '')}] {ev.get('kind', '')}: {ev.get('message', '')}"
        for wrapped in textwrap.wrap(ev_line, width=78):
            lines.append(wrapped)

    lines.append("-" * 72)
    lines.append(f"Officer Protocol: Reply FIXED {case.get('id')} on WhatsApp once resolved.")

    content_ops = ["BT", "/F1 10 Tf", "50 770 Td", "14 TL"]
    for idx, ln in enumerate(lines[:48]):
        safe = _pdf_escape(ln.encode("ascii", "replace").decode("ascii"))
        if idx == 0:
            content_ops.append(f"({safe}) Tj")
        else:
            content_ops.append(f"T* ({safe}) Tj")
    content_ops.append("ET")
    stream_bytes = "\n".join(content_ops).encode("latin-1")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1") + stream_bytes + b"\nendstream\nendobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(pdf))
        pdf.extend(obj)
    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    pdf.extend(f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1"))
    return bytes(pdf)


def build_grievance_dossier_pdf(case: dict) -> bytes:
    """Generate a styled A4 Official Grievance Dossier PDF (reportlab if installed, else minimal PDF)."""
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.lib import colors
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    except ImportError:
        return _build_minimal_pdf(case)

    data = case.get("data") or {}
    cid = case.get("id") or "C-DRAFT"
    sev = (case.get("severity") or "medium").title()
    sev_color = "#DC2626" if sev in ("Urgent", "High") else "#D97706"
    lat = data.get("lat")
    lng = data.get("lng")
    coord_str = f"{round(float(lat), 3)}, {round(float(lng), 3)} (~100m grid)" if (lat is not None and lng is not None) else "Text landmark"

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("DossierTitle", parent=styles["Heading1"], fontSize=17, textColor=colors.HexColor("#0F172A"), spaceAfter=4)
    sub_style = ParagraphStyle("DossierSub", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#475569"), spaceAfter=14)
    sec_style = ParagraphStyle("SectionHdr", parent=styles["Heading3"], fontSize=11, textColor=colors.HexColor("#C2410C"), spaceBefore=12, spaceAfter=6)

    elements = [
        Paragraph("NAGARVAANI CIVIC INTELLIGENCE DISPATCH", title_style),
        Paragraph(f"Automated Municipal Grievance Dossier • Generated {datetime.now().strftime('%d %b %Y, %I:%M %p IST')}", sub_style),
    ]

    meta_rows = [
        ["Case ID", cid, "Priority / Status", f"{sev.upper()} ({case.get('status', 'open').upper()})"],
        ["Target Department", data.get("department_en") or "GHMC", "GHMC Ward / Zone", f"Ward {data.get('ward_id') or '-'} ({data.get('ward_name') or '-'}, {data.get('zone') or '-'})"],
        ["Issue Category", (case.get("issue_type") or "other").replace("_", " ").title(), "Approx. Coordinates", coord_str],
        ["Cluster Impact", f"{data.get('affected_count', 1)} Families Affected", "Input Language", (data.get("language") or "en").upper()],
    ]
    meta_table = Table(meta_rows, colWidths=[110, 145, 110, 150])
    meta_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#FFF7ED")),
        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#FFF7ED")),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (3, 0), (3, 0), colors.HexColor(sev_color)),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTNAME", (3, 0), (3, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#FDBA74")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(meta_table)

    if data.get("weather_note"):
        elements.append(Spacer(1, 10))
        alert_table = Table([[f"AUTOMATED RISK ESCALATION: {data['weather_note']}"]], colWidths=[515])
        alert_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FEF2F2")),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#991B1B")),
            ("FONTNAME", (0, 0), (-1, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#F87171")),
            ("PADDING", (0, 0), (-1, -1), 8),
        ]))
        elements.append(alert_table)

    elements.append(Paragraph("1. Structured Issue Summary", sec_style))
    elements.append(Paragraph(data.get("summary_en") or data.get("location_text") or "Civic issue reported via NagarVaani.", styles["Normal"]))

    if data.get("original_text"):
        elements.append(Paragraph("2. Original Citizen Report Transcript", sec_style))
        elements.append(Paragraph(f"<i>\"{data['original_text']}\"</i>", styles["Normal"]))

    elements.append(Paragraph("3. Field Officer Resolution Protocol (No Portal Login Required)", sec_style))
    closure_box = Table([[
        f"Once resolved on-site, reply directly to the NagarVaani WhatsApp alert with:\n"
        f"FIXED {cid}\n"
        f"(Optional: attach a photo of the repaired site). Resident verification will be triggered automatically."
    ]], colWidths=[515])
    closure_box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#EFF6FF")),
        ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#1E40AF")),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#93C5FD")),
        ("PADDING", (0, 0), (-1, -1), 8),
    ]))
    elements.append(closure_box)

    doc.build(elements)
    return buffer.getvalue()
