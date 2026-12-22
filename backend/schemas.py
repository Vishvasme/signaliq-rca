"""Pydantic v2 schemas for SignalIQ Level 1 structured RCA output and audit records."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

EvidenceType = Literal["metric", "log", "trace", "topology", "db_stat", "config"]


class ConfidenceWeights(BaseModel):
    anomaly_strength: float = Field(default=0.30, ge=0.0, le=1.0)
    evidence_coverage: float = Field(default=0.30, ge=0.0, le=1.0)
    causal_consistency: float = Field(default=0.25, ge=0.0, le=1.0)
    agent_certainty: float = Field(default=0.15, ge=0.0, le=1.0)


class ConfidenceBreakdown(BaseModel):
    anomaly_strength: float = Field(..., ge=0.0, le=1.0)
    evidence_coverage: float = Field(..., ge=0.0, le=1.0)
    causal_consistency: float = Field(..., ge=0.0, le=1.0)
    agent_certainty: float = Field(..., ge=0.0, le=1.0)
    weights: ConfidenceWeights = Field(default_factory=ConfidenceWeights)


class Evidence(BaseModel):
    id: str
    type: EvidenceType
    source: str
    query: str
    timestamp: str
    summary: str
    raw_ref: Optional[str] = None


class CausalStep(BaseModel):
    step: int = Field(..., ge=1)
    actor: str
    effect: str


class ToolCallRecord(BaseModel):
    tool: str
    method: Literal["GET"] = "GET"
    args: Dict[str, Any] = Field(default_factory=dict)
    ts: str


class Diagnosis(BaseModel):
    incident_id: str
    what: str
    where: str
    why: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    confidence_breakdown: ConfidenceBreakdown
    evidence: List[Evidence]
    causal_chain: List[CausalStep]
    read_only: Literal[True] = True
    tool_calls: List[ToolCallRecord]


class AuditLogEntry(BaseModel):
    ts: str
    incident_id: str
    tool: str
    method: Literal["GET"] = "GET"
    args: Dict[str, Any] = Field(default_factory=dict)
    result_hash_sha256: str
    ok: bool
