"""Generate docs/SignalIQ_RCA_Level2_Final.pptx — 12-slide widescreen dark-theme deck
for IIT Madras–FedEx SMART Centre Hackathon (Level 2: Complete Solution — Final Stage).

Usage:
    python scripts/build_level2_deck.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

# ---------------------------------------------------------------------------
# Color Palette (Dark Observability Theme)
# ---------------------------------------------------------------------------
BG_DARK = RGBColor(0x0B, 0x11, 0x20)        # #0B1120 deep slate/navy
CARD_BG = RGBColor(0x11, 0x18, 0x27)        # #111827 card container
CARD_ALT = RGBColor(0x17, 0x20, 0x33)       # #172033 elevated card
BORDER = RGBColor(0x33, 0x41, 0x55)         # #334155 subtle slate border
TEXT_WHITE = RGBColor(0xF8, 0xFA, 0xFC)     # #F8FAFC primary text
TEXT_LIGHT = RGBColor(0xCB, 0xD5, 0xE1)     # light gray body
TEXT_MUTED = RGBColor(0x94, 0xA3, 0xB8)     # #94A3B8 secondary text
CYAN = RGBColor(0x38, 0xBD, 0xF8)           # #38BDF8 accent
CYAN_BG = RGBColor(0x0C, 0x24, 0x36)
EMERALD = RGBColor(0x10, 0xB9, 0x81)        # #10B981 read-only / ok
EMERALD_BG = RGBColor(0x0A, 0x29, 0x22)
AMBER = RGBColor(0xF5, 0x9E, 0x0B)          # #F59E0B human gate / warning
AMBER_BG = RGBColor(0x2E, 0x21, 0x09)
RED = RGBColor(0xEF, 0x44, 0x44)            # #EF4444 blocked / high risk
RED_BG = RGBColor(0x31, 0x11, 0x14)
BLUE_DARK = RGBColor(0x0F, 0x17, 0x2A)      # code/formula container

FONT = "Segoe UI"
MONO = "Consolas"

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)
MARGIN_X = Inches(0.6)
CONTENT_W = SLIDE_W - MARGIN_X * 2


# ---------------------------------------------------------------------------
# Low-level shape & text helpers
# ---------------------------------------------------------------------------
def set_slide_bg(slide, color: RGBColor = BG_DARK) -> None:
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_rect(
    slide,
    left,
    top,
    width,
    height,
    fill_color: RGBColor = CARD_BG,
    border_color: RGBColor | None = BORDER,
    border_pt: float = 1.0,
    shape_type=MSO_SHAPE.ROUNDED_RECTANGLE,
    radius: float | None = 0.04,
):
    shp = slide.shapes.add_shape(shape_type, left, top, width, height)
    shp.fill.solid()
    shp.fill.fore_color.rgb = fill_color
    if border_color is not None:
        shp.line.color.rgb = border_color
        shp.line.width = Pt(border_pt)
    else:
        shp.line.fill.background()
    if shape_type == MSO_SHAPE.ROUNDED_RECTANGLE and radius is not None:
        try:
            shp.adjustments[0] = radius
        except Exception:
            pass
    shp.shadow.inherit = False
    return shp


def add_textbox(
    slide,
    left,
    top,
    width,
    height,
    text: str,
    font_size: int = 14,
    color: RGBColor = TEXT_LIGHT,
    bold: bool = False,
    italic: bool = False,
    font_name: str = FONT,
    align=PP_ALIGN.LEFT,
    valign=MSO_ANCHOR.TOP,
    line_spacing: float = 1.18,
):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = valign
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = line_spacing
    run = p.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    run.font.bold = bold
    run.font.italic = italic
    return tb


def add_bullets(
    slide,
    left,
    top,
    width,
    height,
    items: list[str],
    font_size: int = 12,
    color: RGBColor = TEXT_LIGHT,
    bullet_char: str = "•  ",
    bullet_color: RGBColor = CYAN,
    space_after: int = 5,
    font_name: str = FONT,
):
    tb = slide.shapes.add_textbox(left, top, width, height)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.04)
    tf.margin_right = Inches(0.04)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    for idx, item in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(space_after)
        p.line_spacing = 1.15
        r_b = p.add_run()
        r_b.text = bullet_char
        r_b.font.name = font_name
        r_b.font.size = Pt(font_size)
        r_b.font.color.rgb = bullet_color
        r_b.font.bold = True

        r_t = p.add_run()
        r_t.text = item
        r_t.font.name = font_name
        r_t.font.size = Pt(font_size)
        r_t.font.color.rgb = color
    return tb


def add_badge(
    slide,
    left,
    top,
    width,
    height,
    text: str,
    fg: RGBColor,
    bg: RGBColor,
    font_size: int = 10,
    font_name: str = FONT,
):
    shp = add_rect(
        slide,
        left,
        top,
        width,
        height,
        fill_color=bg,
        border_color=fg,
        border_pt=1.0,
        radius=0.25,
    )
    tf = shp.text_frame
    tf.word_wrap = False
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = Inches(0.06)
    tf.margin_right = Inches(0.06)
    tf.margin_top = Inches(0.01)
    tf.margin_bottom = Inches(0.01)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = text
    r.font.name = font_name
    r.font.size = Pt(font_size)
    r.font.bold = True
    r.font.color.rgb = fg
    return shp


def add_header_and_footer(slide, eyebrow: str, title: str, slide_num: int, subtitle: str | None = None) -> None:
    set_slide_bg(slide)

    # Top accent line
    add_rect(slide, Inches(0), Inches(0), SLIDE_W, Inches(0.055), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    # Eyebrow
    add_textbox(slide, MARGIN_X, Inches(0.28), Inches(9.5), Inches(0.28), eyebrow.upper(), font_size=10, color=CYAN, bold=True)

    # Slide number pill
    add_badge(slide, SLIDE_W - MARGIN_X - Inches(0.85), Inches(0.27), Inches(0.85), Inches(0.30), f"{slide_num:02d} / 12", TEXT_MUTED, CARD_BG, font_size=9, font_name=MONO)

    # Title
    add_textbox(slide, MARGIN_X, Inches(0.54), Inches(11.3), Inches(0.52), title, font_size=26, color=TEXT_WHITE, bold=True)

    if subtitle:
        add_textbox(slide, MARGIN_X, Inches(1.06), Inches(11.8), Inches(0.34), subtitle, font_size=12, color=TEXT_MUTED)

    # Divider line
    div_y = Inches(1.42) if subtitle else Inches(1.16)
    add_rect(slide, MARGIN_X, div_y, CONTENT_W, Inches(0.018), fill_color=BORDER, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    # Footer
    add_rect(slide, MARGIN_X, Inches(6.98), CONTENT_W, Inches(0.014), fill_color=BORDER, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(
        slide,
        MARGIN_X,
        Inches(7.04),
        Inches(9.5),
        Inches(0.28),
        "SignalIQ RCA  •  Team Vibers  •  IIT Madras–FedEx SMART Centre Hackathon (Level 2: Complete Solution)",
        font_size=9,
        color=TEXT_MUTED,
    )
    add_textbox(
        slide,
        SLIDE_W - MARGIN_X - Inches(3.2),
        Inches(7.04),
        Inches(3.2),
        Inches(0.28),
        "github.com/Vishvasme/signaliq-rca",
        font_size=9,
        color=CYAN,
        align=PP_ALIGN.RIGHT,
        font_name=MONO,
    )


def add_placeholder_box(
    slide,
    left,
    top,
    width,
    height,
    label: str,
    hint: str = "Paste high-res PNG capture here during final review",
    accent: RGBColor = AMBER,
    image_path: Path | None = None,
) -> None:
    if image_path is not None and image_path.exists():
        add_rect(slide, left, top, width, height, fill_color=BLUE_DARK, border_color=BORDER, border_pt=1.2, radius=0.025)
        pad = Inches(0.08)
        avail_w = width - pad * 2
        avail_h = height - pad * 2
        with Image.open(image_path) as im:
            iw, ih = im.size
        scale = min(avail_w / iw, avail_h / ih)
        draw_w = int(iw * scale)
        draw_h = int(ih * scale)
        dx = left + pad + (avail_w - draw_w) // 2
        dy = top + pad + (avail_h - draw_h) // 2
        slide.shapes.add_picture(str(image_path), dx, dy, width=draw_w, height=draw_h)
        return

    box = add_rect(slide, left, top, width, height, fill_color=BLUE_DARK, border_color=accent, border_pt=1.6, radius=0.03)
    box.line.dash_style = 2  # dashed
    add_textbox(
        slide,
        left + Inches(0.24),
        top + height * 0.34,
        width - Inches(0.48),
        Inches(0.72),
        label,
        font_size=13,
        color=accent,
        bold=True,
        align=PP_ALIGN.CENTER,
        valign=MSO_ANCHOR.MIDDLE,
    )
    add_textbox(
        slide,
        left + Inches(0.24),
        top + height * 0.56,
        width - Inches(0.48),
        Inches(0.38),
        hint,
        font_size=10,
        color=TEXT_MUTED,
        italic=True,
        align=PP_ALIGN.CENTER,
    )


# ---------------------------------------------------------------------------
# Slide Builders
# ---------------------------------------------------------------------------
def build_slide_1(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(slide)

    add_rect(slide, Inches(0), Inches(0), SLIDE_W, Inches(0.08), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_rect(slide, Inches(0.6), Inches(1.42), Inches(0.09), Inches(4.32), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    # Right-side Live Safety Contract card
    add_rect(slide, Inches(8.62), Inches(1.55), Inches(4.11), Inches(4.20), fill_color=CARD_BG, border_color=BORDER, border_pt=1.2, radius=0.04)
    add_textbox(slide, Inches(8.92), Inches(1.80), Inches(3.50), Inches(0.28), "LIVE SAFETY CONTRACT", font_size=10, color=EMERALD, bold=True)
    add_rect(slide, Inches(8.92), Inches(2.14), Inches(3.50), Inches(0.015), fill_color=BORDER, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    contract_lines = [
        ("agent_tools", "GET / SELECT only", EMERALD),
        ("demo_fault_mode", "db-pool (7.5σ)", CYAN),
        ("root_cause", "Pool Exhaustion", TEXT_WHITE),
        ("confidence", "93% (0.9347)", EMERALD),
        ("approval_status", "AWAITING_HUMAN", AMBER),
        ("actions_applied", "false", RED),
        ("execution_blocked", "true", RED),
        ("audit_integrity", "Sealed JSONL", EMERALD),
    ]
    cy = Inches(2.34)
    for k, v, col in contract_lines:
        add_textbox(slide, Inches(8.92), cy, Inches(1.75), Inches(0.30), k, font_size=10.5, color=TEXT_MUTED, font_name=MONO)
        add_textbox(slide, Inches(10.62), cy, Inches(1.82), Inches(0.30), v, font_size=10.5, color=col, bold=True, align=PP_ALIGN.RIGHT, font_name=MONO)
        cy += Inches(0.40)

    # Event Eyebrow
    add_textbox(
        slide,
        Inches(0.95),
        Inches(1.50),
        Inches(7.4),
        Inches(0.35),
        "IITM–FEDEX SMART CENTRE  |  LEVEL 2: COMPLETE SOLUTION",
        font_size=12,
        color=CYAN,
        bold=True,
    )

    # Main Title
    add_textbox(
        slide,
        Inches(0.95),
        Inches(1.96),
        Inches(7.4),
        Inches(1.2),
        "SignalIQ RCA",
        font_size=58,
        color=TEXT_WHITE,
        bold=True,
    )

    # Tagline
    add_textbox(
        slide,
        Inches(0.95),
        Inches(3.20),
        Inches(7.4),
        Inches(0.60),
        "Detect. Investigate. Diagnose. Recommend. Gate.",
        font_size=22,
        color=EMERALD,
        bold=True,
    )

    # Subtitle
    add_textbox(
        slide,
        Inches(0.95),
        Inches(3.90),
        Inches(7.2),
        Inches(0.76),
        "Agentic Root Cause Analysis Platform — Read-only diagnosis paired with risk-assessed remediation packages, a hard human approval gate, and a sealed audit trail.",
        font_size=14,
        color=TEXT_LIGHT,
    )

    # Tags row
    tags = [
        ("Evidence-backed", CYAN, CYAN_BG, Inches(1.66)),
        ("Read-only", EMERALD, EMERALD_BG, Inches(1.26)),
        ("Human-Gated", AMBER, AMBER_BG, Inches(1.50)),
        ("Audit-Sealed", TEXT_WHITE, CARD_ALT, Inches(1.42)),
    ]
    tx = Inches(0.95)
    for label, fg, bg, w in tags:
        add_badge(slide, tx, Inches(4.92), w, Inches(0.38), label, fg, bg, font_size=11)
        tx += w + Inches(0.14)

    # Team & Stack footer bar (NO deadline)
    add_rect(slide, MARGIN_X, Inches(6.22), CONTENT_W, Inches(0.018), fill_color=BORDER, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(
        slide,
        MARGIN_X,
        Inches(6.38),
        Inches(8.5),
        Inches(0.34),
        "Team Vibers:  Vedant Thariyani  •  Purv Patel  •  Vishvas Mevada  •  Vedant Joshi",
        font_size=12,
        color=TEXT_WHITE,
        bold=True,
    )
    add_textbox(
        slide,
        MARGIN_X,
        Inches(6.73),
        Inches(8.8),
        Inches(0.30),
        "Stack:  React + TypeScript + Vite (AIBackground, ai-theme.css)  •  Python 3.12 + FastAPI  •  Prometheus (optional)",
        font_size=10,
        color=TEXT_MUTED,
    )
    add_textbox(
        slide,
        SLIDE_W - MARGIN_X - Inches(3.8),
        Inches(6.46),
        Inches(3.8),
        Inches(0.34),
        "github.com/Vishvasme/signaliq-rca",
        font_size=12,
        color=CYAN,
        bold=True,
        align=PP_ALIGN.RIGHT,
        font_name=MONO,
    )


def build_slide_2(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Problem Statement",
        "The Incident Diagnosis & Response Gap",
        2,
        "Modern microservices split observability across siloed tools — slowing triage and increasing risky manual changes.",
    )

    pillars = [
        (
            "METRICS",
            "Latency & error spikes",
            CYAN,
            [
                "Rolling p95 spikes fire noisy alerts without context.",
                "Engineers manually compute baselines and z-scores.",
                "Symptom metrics rarely reveal the true origin node.",
            ],
        ),
        (
            "LOGS",
            "Scattered error lines",
            EMERALD,
            [
                "Pool timeout and 504 errors hide in high-volume logs.",
                "Manual grep across services wastes key incident minutes.",
                "Correlation with metric onset timestamps is error-prone.",
            ],
        ),
        (
            "DATABASE",
            "Hidden saturation",
            AMBER,
            [
                "Connection pool exhaustion mimics network or CPU issues.",
                "pg_stat_activity shows active, idle_in_transaction, waiting.",
                "Runaway batch jobs often consume primary OLTP pools.",
            ],
        ),
        (
            "TOPOLOGY",
            "Unclear blast radius",
            RED,
            [
                "A single DB bottleneck cascades to orders, gateway, frontend.",
                "Without dependency mapping, teams patch symptoms first.",
                "Blind restarts or scaling risk worsening the outage.",
            ],
        ),
    ]

    card_w = Inches(2.82)
    gap = Inches(0.28)
    for idx, (tag, subtitle, accent, bullets) in enumerate(pillars):
        cx = MARGIN_X + idx * (card_w + gap)
        add_rect(slide, cx, Inches(1.75), card_w, Inches(3.35), fill_color=CARD_BG, border_color=BORDER, border_pt=1.1, radius=0.04)
        add_rect(slide, cx, Inches(1.75), card_w, Inches(0.08), fill_color=accent, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
        add_badge(slide, cx + Inches(0.22), Inches(2.02), Inches(1.18), Inches(0.30), tag, accent, CARD_ALT, font_size=10)
        add_textbox(slide, cx + Inches(0.22), Inches(2.44), card_w - Inches(0.44), Inches(0.38), subtitle, font_size=15, color=TEXT_WHITE, bold=True)
        add_bullets(slide, cx + Inches(0.20), Inches(2.92), card_w - Inches(0.40), Inches(1.98), bullets, font_size=11.5, color=TEXT_LIGHT, bullet_color=accent, space_after=8)

    add_rect(slide, MARGIN_X, Inches(5.45), CONTENT_W, Inches(1.18), fill_color=CYAN_BG, border_color=CYAN, border_pt=1.5, radius=0.04)
    add_textbox(slide, MARGIN_X + Inches(0.35), Inches(5.63), Inches(3.0), Inches(0.28), "CORE HACKATHON QUESTION", font_size=10, color=CYAN, bold=True)
    add_textbox(
        slide,
        MARGIN_X + Inches(0.35),
        Inches(5.93),
        CONTENT_W - Inches(0.70),
        Inches(0.54),
        "“WHAT broke, WHERE, WHY — and what SHOULD change safely without autonomous risk?”",
        font_size=19,
        color=TEXT_WHITE,
        bold=True,
    )


def build_slide_3(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Agentic Workflow",
        "End-to-End Level 1 + Level 2 Workflow",
        3,
        "Four read-only diagnostic stages (Level 1) feed directly into advisory packaging and a hard human approval gate (Level 2).",
    )

    steps = [
        ("01", "Observe & Detect", "4.0σ z-score", "Level 1", CYAN, "Scan rolling metric windows; flag statistically abnormal spikes vs baseline."),
        ("02", "Investigate", "GET / SELECT", "Level 1", EMERALD, "investigate.py queries metrics, logs, pg_stat_activity & topology read-only."),
        ("03", "Diagnose", "What / Where / Why", "Level 1", CYAN, "agent.py correlates evidence, builds causal chain & rules out rivals."),
        ("04", "Verify + Seal", "Conf. + JSONL", "Level 1", EMERALD, "Compute weighted confidence [0–1] & append sealed SHA-256 audit entry."),
        ("05", "Recommend", "packages.py", "Level 2", AMBER, "Build ordered actions, risks, impact, validation & rollback plan."),
        ("06", "Approval Gate", "HARD STOP", "Level 2", RED, "Halt at AWAITING_HUMAN_APPROVAL. actions_applied is always false."),
    ]

    box_w = Inches(1.86)
    gap = Inches(0.19)
    top_y = Inches(2.05)
    box_h = Inches(3.25)

    for idx, (num, title, pill, lvl, accent, desc) in enumerate(steps):
        bx = MARGIN_X + idx * (box_w + gap)
        add_rect(slide, bx, top_y, box_w, box_h, fill_color=CARD_BG, border_color=accent if idx == 5 else BORDER, border_pt=1.8 if idx == 5 else 1.1, radius=0.05)
        add_rect(slide, bx, top_y, box_w, Inches(0.08), fill_color=accent, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

        add_textbox(slide, bx + Inches(0.14), top_y + Inches(0.22), Inches(0.75), Inches(0.45), num, font_size=24, color=accent, bold=True, font_name=MONO)
        add_badge(slide, bx + Inches(0.95), top_y + Inches(0.28), Inches(0.78), Inches(0.26), lvl, accent, CARD_ALT, font_size=8.5)

        add_textbox(slide, bx + Inches(0.14), top_y + Inches(0.84), box_w - Inches(0.28), Inches(0.55), title, font_size=14, color=TEXT_WHITE, bold=True)
        add_badge(slide, bx + Inches(0.14), top_y + Inches(1.42), box_w - Inches(0.28), Inches(0.30), pill, accent, CARD_ALT, font_size=9, font_name=MONO)
        add_textbox(slide, bx + Inches(0.14), top_y + Inches(1.88), box_w - Inches(0.28), Inches(1.18), desc, font_size=11, color=TEXT_LIGHT, line_spacing=1.2)

        if idx < 5:
            ax = bx + box_w + Inches(0.025)
            arrow = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, ax, top_y + Inches(1.48), Inches(0.14), Inches(0.22))
            arrow.fill.solid()
            arrow.fill.fore_color.rgb = TEXT_MUTED
            arrow.line.fill.background()

    l1_w = 4 * box_w + 3 * gap
    add_rect(slide, MARGIN_X, Inches(5.60), l1_w, Inches(0.44), fill_color=EMERALD_BG, border_color=EMERALD, border_pt=1.0, radius=0.12)
    add_textbox(slide, MARGIN_X, Inches(5.67), l1_w, Inches(0.30), "LEVEL 1: STRICTLY READ-ONLY DETECTION & ROOT CAUSE DIAGNOSIS (0 WRITES)", font_size=10.5, color=EMERALD, bold=True, align=PP_ALIGN.CENTER)

    l2_x = MARGIN_X + 4 * (box_w + gap)
    l2_w = 2 * box_w + gap
    add_rect(slide, l2_x, Inches(5.60), l2_w, Inches(0.44), fill_color=AMBER_BG, border_color=AMBER, border_pt=1.0, radius=0.12)
    add_textbox(slide, l2_x, Inches(5.67), l2_w, Inches(0.30), "LEVEL 2: ADVISORY + HARD GATE", font_size=10.5, color=AMBER, bold=True, align=PP_ALIGN.CENTER)

    add_textbox(
        slide,
        MARGIN_X,
        Inches(6.24),
        CONTENT_W,
        Inches(0.38),
        "Every step is deterministic, replayable in the AI Investigation UI, and recorded in a sealed append-only backend/audit_log.jsonl.",
        font_size=11.5,
        color=TEXT_MUTED,
        align=PP_ALIGN.CENTER,
    )


def build_slide_4(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "System Architecture",
        "Modular 3-Column Architecture & Isolated Control Plane",
        4,
        "Clean separation between read-only data sources, modular FastAPI backend services, React + Vite UI, and sealed audit trail.",
    )

    # Column 1: Data Sources
    c1_w = Inches(3.15)
    add_rect(slide, MARGIN_X, Inches(1.75), c1_w, Inches(3.52), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_rect(slide, MARGIN_X, Inches(1.75), c1_w, Inches(0.07), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, MARGIN_X + Inches(0.20), Inches(1.94), c1_w - Inches(0.40), Inches(0.30), "1. DATA SOURCES (READ-ONLY)", font_size=10.5, color=CYAN, bold=True)
    for i, (lbl, sub) in enumerate([
        ("Prometheus (:9090)", "Optional + fallback history"),
        ("PostgreSQL Stats", "pg_stat_activity (SELECT)"),
        ("App Log Buffer", "Structured JSON error logs"),
        ("Service Topology", "Nodes & dependency edges"),
    ]):
        sy = Inches(2.38) + i * Inches(0.70)
        add_rect(slide, MARGIN_X + Inches(0.18), sy, c1_w - Inches(0.36), Inches(0.58), fill_color=CARD_ALT, border_color=BORDER, radius=0.08)
        add_textbox(slide, MARGIN_X + Inches(0.32), sy + Inches(0.07), c1_w - Inches(0.60), Inches(0.22), lbl, font_size=11, color=TEXT_WHITE, bold=True)
        add_textbox(slide, MARGIN_X + Inches(0.32), sy + Inches(0.30), c1_w - Inches(0.60), Inches(0.20), sub, font_size=9.2, color=TEXT_MUTED, font_name=MONO)

    # Arrow 1 -> 2
    a1 = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(3.86), Inches(3.40), Inches(0.28), Inches(0.24))
    a1.fill.solid(); a1.fill.fore_color.rgb = EMERALD; a1.line.fill.background()

    # Column 2: Backend Modules
    c2_x = Inches(4.24)
    c2_w = Inches(4.20)
    add_rect(slide, c2_x, Inches(1.75), c2_w, Inches(3.52), fill_color=CARD_BG, border_color=EMERALD, border_pt=1.3, radius=0.04)
    add_rect(slide, c2_x, Inches(1.75), c2_w, Inches(0.07), fill_color=EMERALD, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, c2_x + Inches(0.20), Inches(1.94), c2_w - Inches(0.40), Inches(0.30), "2. BACKEND MODULES  (backend/)", font_size=10.5, color=EMERALD, bold=True)
    for i, (mod, desc, col) in enumerate([
        ("guard.py", "Enforces read-only tool guardrails", EMERALD),
        ("investigate.py", "Adaptive investigation orchestration", CYAN),
        ("agent.py", "Root cause diagnosis & confidence", CYAN),
        ("packages.py", "Level 2 remediation package builder", AMBER),
        ("main.py", "FastAPI, approvals API & /health alias", TEXT_WHITE),
    ]):
        by = Inches(2.34) + i * Inches(0.57)
        add_rect(slide, c2_x + Inches(0.18), by, c2_w - Inches(0.36), Inches(0.48), fill_color=CARD_ALT, border_color=col, border_pt=0.9, radius=0.08)
        add_textbox(slide, c2_x + Inches(0.30), by + Inches(0.12), Inches(1.45), Inches(0.24), mod, font_size=10, color=col, bold=True, font_name=MONO)
        add_textbox(slide, c2_x + Inches(1.78), by + Inches(0.12), Inches(2.15), Inches(0.24), desc, font_size=9.5, color=TEXT_LIGHT)

    # Arrow 2 -> 3
    a2 = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(8.54), Inches(3.40), Inches(0.28), Inches(0.24))
    a2.fill.solid(); a2.fill.fore_color.rgb = CYAN; a2.line.fill.background()

    # Column 3: React + Vite UI
    c3_x = Inches(8.92)
    c3_w = Inches(3.81)
    add_rect(slide, c3_x, Inches(1.75), c3_w, Inches(3.52), fill_color=CARD_BG, border_color=CYAN, border_pt=1.3, radius=0.04)
    add_rect(slide, c3_x, Inches(1.75), c3_w, Inches(0.07), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, c3_x + Inches(0.20), Inches(1.94), c3_w - Inches(0.40), Inches(0.30), "3. REACT + VITE UI  (src/)", font_size=10.5, color=CYAN, bold=True)
    for i, (mod, desc, col) in enumerate([
        ("Level2Panel.tsx", "Remediation & gate panel", AMBER),
        ("LivePackage.tsx", "Live backend package viewer", CYAN),
        ("ApprovalsPage.tsx", "Approval Center workflow", AMBER),
        ("WhatIfSimulator.tsx", "Interactive risk simulator", CYAN),
        ("AuditPage.tsx", "Sealed log & guardrail tests", EMERALD),
    ]):
        uy = Inches(2.34) + i * Inches(0.57)
        add_rect(slide, c3_x + Inches(0.18), uy, c3_w - Inches(0.36), Inches(0.48), fill_color=CARD_ALT, border_color=col, border_pt=0.9, radius=0.08)
        add_textbox(slide, c3_x + Inches(0.30), uy + Inches(0.12), Inches(1.68), Inches(0.24), mod, font_size=9.4, color=col, bold=True, font_name=MONO)
        add_textbox(slide, c3_x + Inches(1.96), uy + Inches(0.12), Inches(1.60), Inches(0.24), desc, font_size=9.2, color=TEXT_LIGHT)

    # Bottom cards: target_service.py (isolated) + sealed audit_log.jsonl
    add_rect(slide, MARGIN_X, Inches(5.54), Inches(5.88), Inches(1.14), fill_color=RED_BG, border_color=RED, border_pt=1.2, radius=0.04)
    add_badge(slide, MARGIN_X + Inches(0.20), Inches(5.72), Inches(2.90), Inches(0.28), "target_service.py  •  DEMO HARNESS", RED, CARD_BG, font_size=8.8, font_name=MONO)
    add_textbox(slide, MARGIN_X + Inches(0.20), Inches(6.07), Inches(5.48), Inches(0.46), "Isolated fault injection control plane (POST /demo/inject/{mode}). Used only by presenter/judge to reproduce spikes — never callable by the agent.", font_size=10, color=TEXT_LIGHT)

    add_rect(slide, Inches(6.85), Inches(5.54), Inches(5.88), Inches(1.14), fill_color=EMERALD_BG, border_color=EMERALD, border_pt=1.2, radius=0.04)
    add_badge(slide, Inches(7.05), Inches(5.72), Inches(2.85), Inches(0.28), "audit_log.jsonl  •  SEALED TRAIL", EMERALD, CARD_BG, font_size=8.8, font_name=MONO)
    add_textbox(slide, Inches(7.05), Inches(6.07), Inches(5.48), Inches(0.46), "Append-only hash-chained JSONL trail recording every GET/SELECT tool call and human DECISION entry. Verified by tests/test_audit_seal.py.", font_size=10, color=TEXT_LIGHT)


def build_slide_5(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Live Demo Scenario",
        "PostgreSQL Connection-Pool Exhaustion (db-pool)",
        5,
        "End-to-end verified run: POST /demo/inject/db-pool → GET /api/agent/investigate?sigma=4.0.",
    )

    add_rect(slide, MARGIN_X, Inches(1.75), Inches(5.35), Inches(4.85), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_rect(slide, MARGIN_X, Inches(1.75), Inches(5.35), Inches(0.07), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    add_badge(slide, MARGIN_X + Inches(0.24), Inches(2.00), Inches(1.85), Inches(0.30), "ANOMALY: 7.5σ SPIKE", RED, RED_BG, font_size=9.5, font_name=MONO)
    add_badge(slide, MARGIN_X + Inches(2.22), Inches(2.00), Inches(1.90), Inches(0.30), "CONFIDENCE: 93%", EMERALD, EMERALD_BG, font_size=9.5, font_name=MONO)

    rows = [
        ("Detected Metric", "orders_p95_latency_ms"),
        ("Observed vs Baseline", "2878.7 ms vs 285.9 ms (7.5σ z-score)"),
        ("WHAT (Root Cause)", "Database connection pool exhaustion"),
        ("WHERE", "orders-db / PostgreSQL DB (prod)"),
        ("WHY", "PostgreSQL hit 100/100 max_connections; incoming order requests queued and timed out."),
        ("Tool Calls Executed", "GET / SELECT only (0 mutations)"),
        ("Level 2 Gate Status", "AWAITING_HUMAN_APPROVAL (actions_applied: false)"),
    ]
    ry = Inches(2.50)
    for label, val in rows:
        add_textbox(slide, MARGIN_X + Inches(0.24), ry, Inches(4.88), Inches(0.22), label.upper(), font_size=8.8, color=CYAN, bold=True)
        h = Inches(0.46) if len(val) > 52 else Inches(0.28)
        add_textbox(slide, MARGIN_X + Inches(0.24), ry + Inches(0.20), Inches(4.88), h, val, font_size=11.5, color=TEXT_WHITE if "WHAT" in label else TEXT_LIGHT, bold=("WHAT" in label))
        ry += Inches(0.56) if len(val) > 52 else Inches(0.50)

    shots_dir = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
    add_placeholder_box(
        slide,
        Inches(6.25),
        Inches(1.75),
        Inches(6.48),
        Inches(4.85),
        "[Insert Screenshot: Signal Analyzer / AI Investigation — db-pool 7.5σ, 93%]",
        "Capture the detected p95 spike, 4-stage timeline, and root cause summary",
        accent=AMBER,
        image_path=shots_dir / "01_diagnosis_db_pool.png",
    )


def build_slide_6(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Evidence & Attribution",
        "Supporting Evidence, Causal Chain & Alternatives Ruled Out",
        6,
        "Four independent read-only signals corroborate the diagnosis while eliminating competing hypotheses.",
    )

    ev_cards = [
        ("METRIC", CYAN, "p95 Order Latency", "orders_p95_latency_ms spiked to 2878.7 ms vs 285.9 ms baseline (7.5σ breach)."),
        ("DB STAT", AMBER, "pg_stat_activity", "100/100 active connections • idle_in_transaction: 58 • waiting: 37."),
        ("LOG", RED, "orders-app logs", "“timeout acquiring connection from pool (active=100/100, waiting=37)”."),
        ("TOPOLOGY", EMERALD, "Blast Radius Map", "PostgreSQL DB → Order Processing → API Gateway → Frontend Web."),
    ]
    cw = Inches(2.86)
    gap = Inches(0.23)
    for idx, (etag, col, title, body) in enumerate(ev_cards):
        cx = MARGIN_X + idx * (cw + gap)
        add_rect(slide, cx, Inches(1.78), cw, Inches(2.18), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
        add_rect(slide, cx, Inches(1.78), cw, Inches(0.07), fill_color=col, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
        add_badge(slide, cx + Inches(0.18), Inches(2.00), Inches(1.05), Inches(0.28), etag, col, CARD_ALT, font_size=9.5, font_name=MONO)
        add_textbox(slide, cx + Inches(0.18), Inches(2.40), cw - Inches(0.36), Inches(0.32), title, font_size=14, color=TEXT_WHITE, bold=True)
        add_textbox(slide, cx + Inches(0.18), Inches(2.78), cw - Inches(0.36), Inches(1.02), body, font_size=11.5, color=TEXT_LIGHT, line_spacing=1.22)

    add_textbox(slide, MARGIN_X, Inches(4.22), Inches(6.0), Inches(0.28), "CAUSAL CHAIN (CAUSE → EFFECT)", font_size=10, color=CYAN, bold=True)
    chain = [
        ("1", "scheduler /\nbatch-export-daily", "Opened 63 long-lived\nDB connections", RED),
        ("2", "PostgreSQL DB\n(orders-db)", "Pool reached\n100/100 max_connections", AMBER),
        ("3", "Order Processing\nService", "Requests blocked &\ntimed out on acquire", CYAN),
        ("4", "API Gateway\n& Frontend", "p95 latency & 5xx\nerror rate spiked", EMERALD),
    ]
    bw = Inches(2.78)
    bgap = Inches(0.33)
    for idx, (step, actor, effect, col) in enumerate(chain):
        bx = MARGIN_X + idx * (bw + bgap)
        add_rect(slide, bx, Inches(4.56), bw, Inches(1.22), fill_color=CARD_ALT, border_color=col, border_pt=1.2, radius=0.05)
        add_badge(slide, bx + Inches(0.14), Inches(4.70), Inches(0.38), Inches(0.26), step, col, CARD_BG, font_size=9.5, font_name=MONO)
        add_textbox(slide, bx + Inches(0.60), Inches(4.66), bw - Inches(0.72), Inches(0.48), actor, font_size=10.5, color=TEXT_WHITE, bold=True)
        add_textbox(slide, bx + Inches(0.14), Inches(5.20), bw - Inches(0.28), Inches(0.48), effect, font_size=10, color=TEXT_LIGHT)
        if idx < 3:
            ar = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, bx + bw + Inches(0.06), Inches(5.05), Inches(0.21), Inches(0.22))
            ar.fill.solid(); ar.fill.fore_color.rgb = TEXT_MUTED; ar.line.fill.background()

    add_rect(slide, MARGIN_X, Inches(6.06), CONTENT_W, Inches(0.64), fill_color=CARD_BG, border_color=BORDER, radius=0.06)
    add_textbox(slide, MARGIN_X + Inches(0.22), Inches(6.22), Inches(2.6), Inches(0.32), "ALTERNATIVES RULED OUT:", font_size=10, color=TEXT_MUTED, bold=True)
    add_badge(slide, Inches(3.25), Inches(6.20), Inches(3.95), Inches(0.34), "Network degradation: 4% (errors cite pool timeout)", TEXT_LIGHT, CARD_ALT, font_size=10)
    add_badge(slide, Inches(7.42), Inches(6.20), Inches(3.75), Inches(0.34), "CPU saturation: 2% (auth/app CPU normal)", TEXT_LIGHT, CARD_ALT, font_size=10)
    add_badge(slide, Inches(11.38), Inches(6.20), Inches(1.15), Inches(0.34), "Pool: 93%", EMERALD, EMERALD_BG, font_size=10, font_name=MONO)


def build_slide_7(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Explainable Scoring",
        "Confidence Methodology (Transparent & Deterministic)",
        7,
        "Confidence is computed explicitly in [0.0, 1.0] from four measurable signals — never hardcoded.",
    )

    add_rect(slide, MARGIN_X, Inches(1.75), CONTENT_W, Inches(0.95), fill_color=BLUE_DARK, border_color=CYAN, border_pt=1.3, radius=0.04)
    add_textbox(slide, MARGIN_X + Inches(0.28), Inches(1.88), Inches(4.6), Inches(0.24), "WEIGHTED CONFIDENCE FORMULA (CLAMPED TO [0, 1])", font_size=9.5, color=CYAN, bold=True)
    add_textbox(
        slide,
        MARGIN_X + Inches(0.28),
        Inches(2.16),
        CONTENT_W - Inches(0.56),
        Inches(0.42),
        "confidence = 0.30*anomaly_strength + 0.30*evidence_coverage + 0.25*causal_consistency + 0.15*agent_certainty",
        font_size=14,
        color=TEXT_WHITE,
        bold=True,
        font_name=MONO,
    )

    add_rect(slide, MARGIN_X, Inches(2.98), Inches(7.75), Inches(3.65), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_textbox(slide, MARGIN_X + Inches(0.26), Inches(3.18), Inches(5.0), Inches(0.30), "COMPONENT WEIGHTS", font_size=11, color=TEXT_WHITE, bold=True)

    bars = [
        ("anomaly_strength", 0.30, "30%", "Normalized peak z-score / deviation magnitude vs σ threshold", CYAN),
        ("evidence_coverage", 0.30, "30%", "Fraction of hypotheses backed by ≥ 1 read-only artifact", EMERALD),
        ("causal_consistency", 0.25, "25%", "Temporal cause-before-effect order & topology alignment", AMBER),
        ("agent_certainty", 0.15, "15%", "Deterministic rule-match certainty score", TEXT_WHITE),
    ]
    by = Inches(3.65)
    bar_max_w = Inches(5.95)
    for name, wt, pct, desc, col in bars:
        add_textbox(slide, MARGIN_X + Inches(0.26), by, Inches(2.6), Inches(0.26), name, font_size=11.5, color=TEXT_WHITE, bold=True, font_name=MONO)
        add_textbox(slide, MARGIN_X + Inches(6.50), by, Inches(0.95), Inches(0.26), pct, font_size=12, color=col, bold=True, align=PP_ALIGN.RIGHT, font_name=MONO)
        add_rect(slide, MARGIN_X + Inches(0.26), by + Inches(0.29), bar_max_w, Inches(0.20), fill_color=CARD_ALT, border_color=None, radius=0.35)
        fill_w = bar_max_w * (wt / 0.35)
        add_rect(slide, MARGIN_X + Inches(0.26), by + Inches(0.29), fill_w, Inches(0.20), fill_color=col, border_color=None, radius=0.35)
        add_textbox(slide, MARGIN_X + Inches(0.26), by + Inches(0.51), Inches(7.15), Inches(0.22), desc, font_size=9.5, color=TEXT_MUTED)
        by += Inches(0.74)

    add_rect(slide, Inches(8.62), Inches(2.98), Inches(4.11), Inches(3.65), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_textbox(slide, Inches(8.88), Inches(3.18), Inches(3.6), Inches(0.30), "CONFIDENCE BANDS", font_size=11, color=TEXT_WHITE, bold=True)

    bands = [
        ("< 50%", "Uncertain", "Flags missing telemetry instead of guessing.", AMBER, AMBER_BG),
        ("50 – 74%", "Moderate", "Partial correlation; gather more logs/traces.", CYAN, CYAN_BG),
        ("≥ 75%", "High Confidence", "Multi-source evidence aligns cleanly.", EMERALD, EMERALD_BG),
    ]
    bdy = Inches(3.65)
    for rng, lbl, note, col, bg in bands:
        add_rect(slide, Inches(8.88), bdy, Inches(3.59), Inches(0.68), fill_color=bg, border_color=col, border_pt=1.0, radius=0.08)
        add_textbox(slide, Inches(9.04), bdy + Inches(0.09), Inches(1.25), Inches(0.24), rng, font_size=12, color=col, bold=True, font_name=MONO)
        add_textbox(slide, Inches(10.25), bdy + Inches(0.09), Inches(2.1), Inches(0.24), lbl, font_size=11.5, color=TEXT_WHITE, bold=True)
        add_textbox(slide, Inches(9.04), bdy + Inches(0.35), Inches(3.3), Inches(0.24), note, font_size=9.2, color=TEXT_LIGHT)
        bdy += Inches(0.80)

    add_rect(slide, Inches(8.88), Inches(6.02), Inches(3.59), Inches(0.45), fill_color=EMERALD_BG, border_color=EMERALD, border_pt=1.5, radius=0.12)
    add_textbox(slide, Inches(8.88), Inches(6.10), Inches(3.59), Inches(0.28), "db-pool demo result:  93%  (0.9347)", font_size=12, color=EMERALD, bold=True, align=PP_ALIGN.CENTER, font_name=MONO)


def build_slide_8(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Level 2 Deliverable",
        "Remediation Package (db-pool — Advisory Only)",
        8,
        "Generated by backend/packages.py and surfaced in Level2Panel.tsx / LivePackage.tsx — never executed automatically.",
    )

    grid_w = Inches(3.82)
    grid_h = Inches(2.32)
    gx_gap = Inches(0.22)
    gy_gap = Inches(0.22)

    cards = [
        (0, 0, "RECOMMENDED ACTIONS", CYAN, [
            "Terminate/throttle idle_in_transaction PIDs from batch-export-daily.",
            "Cap export pool limits; route exports to a read replica.",
            "Add connection acquire timeout & statement_timeout guardrails.",
        ]),
        (1, 0, "RISKS & MITIGATION", RED, [
            "[HIGH] Aborts in-flight export job → verify idempotency & reschedule.",
            "[MEDIUM] Brief OLTP queueing → keep primary pool ≥ 60 & monitor.",
            "[LOW] Slow queries time out → start conservative at 5000ms.",
        ]),
        (0, 1, "IMPACT & BLAST RADIUS", EMERALD, [
            "Recovery: p95 latency returns near ~285ms baseline; 5xx < 0.5%.",
            "Affected: PostgreSQL DB, Order Processing, API Gateway, Frontend.",
            "Estimated downtime: 0s graceful recovery (batch export paused).",
        ]),
        (1, 1, "VALIDATION & ROLLBACK", AMBER, [
            "Check orders_p95_latency_ms & pg_stat_activity active < 70/100.",
            "Trigger: 5xx > 2% for 5 min after pool adjustment.",
            "Rollback (< 2 min): restore prior HikariPool-1 config & pause cron.",
        ]),
    ]
    for col_i, row_i, title, accent, bullets in cards:
        cx = MARGIN_X + col_i * (grid_w + gx_gap)
        cy = Inches(1.75) + row_i * (grid_h + gy_gap)
        add_rect(slide, cx, cy, grid_w, grid_h, fill_color=CARD_BG, border_color=BORDER, radius=0.04)
        add_rect(slide, cx, cy, grid_w, Inches(0.07), fill_color=accent, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
        add_textbox(slide, cx + Inches(0.20), cy + Inches(0.19), grid_w - Inches(0.40), Inches(0.28), title, font_size=10, color=accent, bold=True)
        add_bullets(slide, cx + Inches(0.18), cy + Inches(0.55), grid_w - Inches(0.36), Inches(1.68), bullets, font_size=10.5, color=TEXT_LIGHT, bullet_color=accent, space_after=6)

    shots_dir = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
    add_placeholder_box(
        slide,
        Inches(8.72),
        Inches(1.75),
        Inches(4.01),
        Inches(4.86),
        "[Insert Screenshot:\nLevel2Panel / LivePackage.tsx]",
        "Capture Actions, Risks, Impact, Validation, Rollback & What-If Simulator",
        accent=AMBER,
        image_path=shots_dir / "02_level2_remediation_package.png",
    )


def build_slide_9(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Safety & Human Control",
        "Hard Human Approval Gate (Zero Autonomous Execution)",
        9,
        "The agentic workflow terminates cleanly at a non-bypassable human approval gate.",
    )

    add_rect(slide, MARGIN_X, Inches(1.78), CONTENT_W, Inches(0.95), fill_color=AMBER_BG, border_color=AMBER, border_pt=2.0, radius=0.04)
    add_textbox(
        slide,
        MARGIN_X + Inches(0.30),
        Inches(2.00),
        CONTENT_W - Inches(0.60),
        Inches(0.50),
        "⚠  STOPPED AT HUMAN APPROVAL GATE — No Changes Applied",
        font_size=22,
        color=AMBER,
        bold=True,
        align=PP_ALIGN.CENTER,
    )

    contracts = [
        ('status: "AWAITING_HUMAN_APPROVAL"', AMBER, AMBER_BG),
        ("actions_applied: false", RED, RED_BG),
        ("execution_blocked: true", EMERALD, EMERALD_BG),
    ]
    cw = Inches(3.85)
    cgap = Inches(0.29)
    for idx, (txt, fg, bg) in enumerate(contracts):
        cx = MARGIN_X + idx * (cw + cgap)
        add_badge(slide, cx, Inches(3.04), cw, Inches(0.50), txt, fg, bg, font_size=11, font_name=MONO)

    flow = [
        ("1. approval.ts (UI REVIEW)", CYAN, "Reviewer inspects diagnosis, risks, impact, validation, rollback & What-If simulator in ApprovalsPage.tsx / Level2Panel.tsx."),
        ("2. POST /api/approvals/{id}/decision", AMBER, "Submits APPROVE or REJECT with reviewer name and optional comment. Backend never runs target-system commands."),
        ("3. backend/audit_log.jsonl", EMERALD, "Decision is sealed & appended with method=\"DECISION\" and SHA-256 hash. Zero target mutations occur."),
    ]
    fw = Inches(3.85)
    for idx, (ftitle, col, fdesc) in enumerate(flow):
        fx = MARGIN_X + idx * (fw + cgap)
        add_rect(slide, fx, Inches(3.92), fw, Inches(1.85), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
        add_rect(slide, fx, Inches(3.92), fw, Inches(0.07), fill_color=col, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
        add_textbox(slide, fx + Inches(0.20), Inches(4.18), fw - Inches(0.40), Inches(0.32), ftitle, font_size=11, color=col, bold=True, font_name=MONO)
        add_textbox(slide, fx + Inches(0.20), Inches(4.56), fw - Inches(0.40), Inches(1.00), fdesc, font_size=11.5, color=TEXT_LIGHT, line_spacing=1.22)
        if idx < 2:
            ar = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, fx + fw + Inches(0.05), Inches(4.72), Inches(0.19), Inches(0.22))
            ar.fill.solid(); ar.fill.fore_color.rgb = TEXT_MUTED; ar.line.fill.background()

    add_rect(slide, MARGIN_X, Inches(6.05), CONTENT_W, Inches(0.62), fill_color=BLUE_DARK, border_color=BORDER, radius=0.06)
    add_textbox(
        slide,
        MARGIN_X + Inches(0.24),
        Inches(6.21),
        CONTENT_W - Inches(0.48),
        Inches(0.32),
        'API response:  { "actions_applied": false, "execution_blocked": true, "message": "Decision logged to audit trail. No changes were applied to target systems." }',
        font_size=10.2,
        color=TEXT_LIGHT,
        font_name=MONO,
        align=PP_ALIGN.CENTER,
    )


def build_slide_10(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Trust & Compliance",
        "Read-Only Guarantee, Sealed Audit & 4-Suite Verification",
        10,
        "Enforced in backend/guard.py, sealed in audit_log.jsonl, and verified by four automated pytest suites.",
    )

    cols = [
        ("ALLOW  •  GET / SELECT", EMERALD, EMERALD_BG, [
            "Prometheus query_range (GET)",
            "Target metrics history (GET)",
            "Target structured logs (GET)",
            "pg_stat_activity (SELECT)",
            "Service topology map (GET)",
        ]),
        ("LOG ONLY  •  DECISION", AMBER, AMBER_BG, [
            "POST /api/approvals/{id}/decision",
            "Appends sealed entry to JSONL",
            "GET /api/approvals/{id} reads log",
            "actions_applied: false always",
        ]),
        ("BLOCK  •  MUTATIONS (guard.py)", RED, RED_BG, [
            "POST / PUT / PATCH / DELETE on target",
            "RESTART_SERVICE / ALTER_CONFIG",
            "DELETE_ROWS / schema edits",
            "/demo/inject excluded from agent",
        ]),
    ]
    cw = Inches(3.85)
    cgap = Inches(0.29)
    for idx, (heading, fg, bg, items) in enumerate(cols):
        cx = MARGIN_X + idx * (cw + cgap)
        add_rect(slide, cx, Inches(1.75), cw, Inches(1.92), fill_color=bg, border_color=fg, border_pt=1.3, radius=0.04)
        add_textbox(slide, cx + Inches(0.18), Inches(1.92), cw - Inches(0.36), Inches(0.28), heading, font_size=10.5, color=fg, bold=True, font_name=MONO)
        add_bullets(slide, cx + Inches(0.18), Inches(2.26), cw - Inches(0.36), Inches(1.32), items, font_size=10.3, color=TEXT_LIGHT, bullet_color=fg, space_after=4)

    shots_dir = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
    add_placeholder_box(
        slide,
        MARGIN_X,
        Inches(3.92),
        Inches(8.15),
        Inches(2.74),
        "[Insert Screenshot: Audit Log Page — GET calls + human_approval_gate]",
        "Show live read-only GET/SELECT entries, sealed hashes, and DECISION rows",
        accent=AMBER,
        image_path=shots_dir / "03_audit_log_approval_gate.png",
    )

    add_rect(slide, Inches(9.02), Inches(3.92), Inches(3.71), Inches(2.74), fill_color=CARD_BG, border_color=EMERALD, border_pt=1.2, radius=0.04)
    add_textbox(slide, Inches(9.24), Inches(4.12), Inches(3.25), Inches(0.28), "AUTOMATED PYTEST SUITE (4 FILES)", font_size=9.8, color=EMERALD, bold=True)
    tests = [
        "test_readonly_guard.py",
        "test_approval_gate.py",
        "test_audit_seal.py",
        "test_end_to_end.py",
    ]
    vy = Inches(4.50)
    for tfile in tests:
        add_rect(slide, Inches(9.22), vy, Inches(3.31), Inches(0.42), fill_color=CARD_ALT, border_color=BORDER, radius=0.10)
        add_textbox(slide, Inches(9.36), vy + Inches(0.09), Inches(2.35), Inches(0.24), tfile, font_size=9.8, color=TEXT_WHITE, bold=True, font_name=MONO)
        add_textbox(slide, Inches(11.65), vy + Inches(0.09), Inches(0.75), Inches(0.24), "PASS", font_size=9.2, color=EMERALD, bold=True, align=PP_ALIGN.RIGHT, font_name=MONO)
        vy += Inches(0.49)
    add_textbox(slide, Inches(9.24), Inches(6.44), Inches(3.25), Inches(0.20), "Plus frontend check: npx tsc --noEmit", font_size=8.8, color=TEXT_MUTED, font_name=MONO)


def build_slide_11(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    add_header_and_footer(
        slide,
        "Honest Engineering Scope",
        "Limitations, Supported Fault Modes & How to Run",
        11,
        "Clear disclosure of current demo boundaries alongside simple reproducible setup steps.",
    )

    add_rect(slide, MARGIN_X, Inches(1.78), Inches(4.35), Inches(4.82), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_rect(slide, MARGIN_X, Inches(1.78), Inches(4.35), Inches(0.07), fill_color=AMBER, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, MARGIN_X + Inches(0.22), Inches(2.00), Inches(3.9), Inches(0.30), "HONEST BOUNDARIES & SCOPE", font_size=11, color=AMBER, bold=True)
    add_bullets(slide, MARGIN_X + Inches(0.20), Inches(2.42), Inches(3.95), Inches(3.95), [
        "Prometheus (:9090) is optional — backend transparently falls back to live target history when unreachable.",
        "Unavailable telemetry (e.g., PostgreSQL slow-query stream) is explicitly disclosed in unavailableSource.",
        "Demo fault injection (target_service.py / /demo/inject) is strictly isolated from agent tools.",
        "Audit trail persists locally in sealed backend/audit_log.jsonl (no external SIEM connector yet).",
        "Deterministic z-score & rule-correlation today — no external LLM API key required to run.",
    ], font_size=11.5, color=TEXT_LIGHT, bullet_color=AMBER, space_after=11)

    add_rect(slide, Inches(5.22), Inches(1.78), Inches(3.55), Inches(4.82), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_rect(slide, Inches(5.22), Inches(1.78), Inches(3.55), Inches(0.07), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, Inches(5.44), Inches(2.00), Inches(3.1), Inches(0.30), "SUPPORTED FAULT MODES", font_size=11, color=CYAN, bold=True)
    modes = [
        ("db-pool", "PostgreSQL 100/100 pool exhaustion", RED),
        ("downstream-api", "External payment API timeout", AMBER),
        ("cpu-spike", "Auth service bcrypt login surge", CYAN),
        ("queue-backlog", "Uncertain case (exporter offline)", TEXT_MUTED),
        ("healthy / reset", "Restore clean baseline state", EMERALD),
    ]
    my = Inches(2.48)
    for m_id, m_desc, col in modes:
        add_rect(slide, Inches(5.42), my, Inches(3.15), Inches(0.68), fill_color=CARD_ALT, border_color=BORDER, radius=0.08)
        add_badge(slide, Inches(5.56), my + Inches(0.11), Inches(1.38), Inches(0.24), m_id, col, CARD_BG, font_size=9, font_name=MONO)
        add_textbox(slide, Inches(5.56), my + Inches(0.39), Inches(2.88), Inches(0.24), m_desc, font_size=9.5, color=TEXT_LIGHT)
        my += Inches(0.80)

    add_rect(slide, Inches(9.04), Inches(1.78), Inches(3.69), Inches(4.82), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_rect(slide, Inches(9.04), Inches(1.78), Inches(3.69), Inches(0.07), fill_color=EMERALD, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)
    add_textbox(slide, Inches(9.26), Inches(2.00), Inches(3.25), Inches(0.30), "RUN IN 3 STEPS", font_size=11, color=EMERALD, bold=True)
    qsteps = [
        ("STEP 1", "Clone Repository", "git clone https://github.com/\nVishvasme/signaliq-rca.git"),
        ("STEP 2", "Launch App + Backend", "start.bat  (Windows)\nbackend\\start-backend.bat"),
        ("STEP 3", "Open Console & Verify", "UI:   http://localhost:5173\nAPI:  http://127.0.0.1:8000/docs"),
    ]
    qy = Inches(2.50)
    for stag, stitle, scode in qsteps:
        add_badge(slide, Inches(9.26), qy, Inches(0.82), Inches(0.24), stag, EMERALD, EMERALD_BG, font_size=8.5, font_name=MONO)
        add_textbox(slide, Inches(10.18), qy - Inches(0.02), Inches(2.35), Inches(0.28), stitle, font_size=11.5, color=TEXT_WHITE, bold=True)
        add_rect(slide, Inches(9.26), qy + Inches(0.32), Inches(3.25), Inches(0.68), fill_color=BLUE_DARK, border_color=BORDER, radius=0.08)
        add_textbox(slide, Inches(9.40), qy + Inches(0.42), Inches(2.98), Inches(0.50), scode, font_size=9.5, color=CYAN, font_name=MONO)
        qy += Inches(1.24)

    add_textbox(slide, Inches(9.26), Inches(6.18), Inches(3.25), Inches(0.28), "Tests:  python -m pytest -q  •  npx tsc --noEmit", font_size=8.8, color=TEXT_MUTED, font_name=MONO)


def build_slide_12(prs: Presentation) -> None:
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    set_slide_bg(slide)

    add_rect(slide, Inches(0), Inches(0), SLIDE_W, Inches(0.08), fill_color=CYAN, border_color=None, shape_type=MSO_SHAPE.RECTANGLE)

    add_textbox(slide, MARGIN_X, Inches(1.00), CONTENT_W, Inches(0.32), "THANK YOU  •  IIT MADRAS–FEDEX SMART CENTRE HACKATHON (LEVEL 2)", font_size=11.5, color=CYAN, bold=True, align=PP_ALIGN.CENTER)

    add_textbox(
        slide,
        MARGIN_X + Inches(0.4),
        Inches(1.48),
        CONTENT_W - Inches(0.8),
        Inches(1.25),
        "Understand the problem.\nRecommend safely. Never act without approval.",
        font_size=34,
        color=TEXT_WHITE,
        bold=True,
        align=PP_ALIGN.CENTER,
        line_spacing=1.18,
    )

    # 6-step Live Demo Sequence pill flow
    add_rect(slide, MARGIN_X, Inches(3.22), CONTENT_W, Inches(1.56), fill_color=CARD_BG, border_color=BORDER, radius=0.04)
    add_textbox(slide, MARGIN_X, Inches(3.42), CONTENT_W, Inches(0.28), "LIVE DEMO SEQUENCE", font_size=10.5, color=EMERALD, bold=True, align=PP_ALIGN.CENTER)

    demo_nodes = [
        ("healthy", "Clean baseline", EMERALD),
        ("db-pool", "Inject fault", RED),
        ("Diagnosis (7.5σ)", "93% confidence", CYAN),
        ("Remediation Pkg", "Risks & rollback", AMBER),
        ("Approval Gate", "HARD STOP (false)", RED),
        ("Sealed Audit", "audit_log.jsonl", EMERALD),
    ]
    dw = Inches(1.78)
    dgap = Inches(0.22)
    start_x = MARGIN_X + Inches(0.18)
    for idx, (lbl, sub, col) in enumerate(demo_nodes):
        dx = start_x + idx * (dw + dgap)
        add_rect(slide, dx, Inches(3.84), dw, Inches(0.70), fill_color=CARD_ALT, border_color=col, border_pt=1.2, radius=0.10)
        add_textbox(slide, dx + Inches(0.06), Inches(3.95), dw - Inches(0.12), Inches(0.26), lbl, font_size=10.2, color=col, bold=True, align=PP_ALIGN.CENTER, font_name=MONO if idx < 2 else FONT)
        add_textbox(slide, dx + Inches(0.06), Inches(4.23), dw - Inches(0.12), Inches(0.22), sub, font_size=9.2, color=TEXT_LIGHT, align=PP_ALIGN.CENTER)
        if idx < 5:
            ar = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, dx + dw + Inches(0.04), Inches(4.09), Inches(0.14), Inches(0.19))
            ar.fill.solid(); ar.fill.fore_color.rgb = TEXT_MUTED; ar.line.fill.background()

    # Team + Repo card (NO deadline)
    add_rect(slide, Inches(2.05), Inches(5.18), Inches(9.23), Inches(1.22), fill_color=CARD_BG, border_color=CYAN, border_pt=1.1, radius=0.05)
    add_textbox(slide, Inches(2.25), Inches(5.36), Inches(8.83), Inches(0.30), "TEAM VIBERS", font_size=11, color=CYAN, bold=True, align=PP_ALIGN.CENTER)
    add_textbox(slide, Inches(2.25), Inches(5.68), Inches(8.83), Inches(0.32), "Vedant Thariyani   •   Purv Patel   •   Vishvas Mevada   •   Vedant Joshi", font_size=14, color=TEXT_WHITE, bold=True, align=PP_ALIGN.CENTER)
    add_textbox(slide, Inches(2.25), Inches(6.02), Inches(8.83), Inches(0.28), "github.com/Vishvasme/signaliq-rca", font_size=11, color=EMERALD, font_name=MONO, align=PP_ALIGN.CENTER)

    add_textbox(slide, MARGIN_X, Inches(6.88), CONTENT_W, Inches(0.30), "SignalIQ RCA — Evidence-backed  •  Read-only  •  Human-Gated  •  Audit-Sealed", font_size=9.5, color=TEXT_MUTED, align=PP_ALIGN.CENTER)


def main() -> None:
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    build_slide_1(prs)
    build_slide_2(prs)
    build_slide_3(prs)
    build_slide_4(prs)
    build_slide_5(prs)
    build_slide_6(prs)
    build_slide_7(prs)
    build_slide_8(prs)
    build_slide_9(prs)
    build_slide_10(prs)
    build_slide_11(prs)
    build_slide_12(prs)

    out_path = Path(__file__).resolve().parent.parent / "docs" / "SignalIQ_RCA_Level2_Final.pptx"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    prs.save(str(out_path))
    print(f"Saved {len(prs.slides)} slides to {out_path} ({out_path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
