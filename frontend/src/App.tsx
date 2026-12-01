import { useEffect, useMemo, useState } from "react";

type Member = { id: string; reference: string; side: string; amount: number; currency: string; dateUtc: string; appliedAmount: number };
type Match = { matchId: string; matchType: string; status: string; internalTotal: number; externalTotal: number; difference: number; rule: string; explanation: string; members: Member[]; checks: string[] };
type Transaction = { id: string; reference: string; externalReference: string; dateUtc: string; amount: number; currency: string; side: string; description: string };
type Evidence = { runId: string; datasetLabel: string; generatedAtUtc: string; matches: Match[]; exceptions: Transaction[]; safetyNotice: string };
type Simulation = { matchedExact: number; matchedAggregate: number; nearMatches: number; amountMismatch: number; missingSettlement: number; unmatchedExternal: number; ambiguous: number; totalExceptions: number; amountAtRisk: number; previewMatched: number; matchRate: number; baselineMatchRate: number; summary: string; isSimulation: boolean };

type DatabaseRunResult = {
  runId: string;
  status: string;
  internalBatchId: string;
  externalBatchId: string;
  totalInternal: number;
  totalExternal: number;
  matchedCount: number;
  exactCount: number;
  aggregateCount: number;
  exceptionCount: number;
  exceptions: {
    amountMismatch: number;
    missingSettlement: number;
    unmatchedExternal: number;
  };
  ruleVersion: string;
};

type HistoryItem = {
  runId: string;
  internalBatchId: string;
  externalBatchId: string;
  status: string;
  totalInternal: number;
  totalExternal: number;
  matchedCount: number;
  exceptionCount: number;
  ruleVersion: string;
  startedAt: string;
  completedAt: string | null;
  startedBy: string;
};

type ApiRunMatch = {
  matchId: string;
  matchType: string;
  confidence: number | null;
  evidence: { [key: string]: unknown };
  createdAt: string;
  members: {
    transactionId: string;
    reference: string;
    externalReference: string | null;
    side: string;
    amount: number;
    currency: string;
    transactionDate: string;
  }[];
};

type ApiException = {
  exceptionId: string;
  exceptionType: string;
  severity: string;
  status: string;
  expectedAmount: number | null;
  actualAmount: number | null;
  discrepancyAmount: number | null;
  createdAt: string;
  resolutionCategory: string | null;
  resolutionExplanation: string | null;
  internalReference: string | null;
  internalDate: string | null;
  externalReference: string | null;
  externalDate: string | null;
};

type RunDetailsResponse = {
  run: HistoryItem & {
    failureCode: string | null;
    failureMessage: string | null;
  };
  matchCount: number;
  matches: ApiRunMatch[];
};

type ExceptionsResponse = {
  runId: string;
  count: number;
  items: ApiException[];
};

const internal: Transaction[] = [
  { id: "I-10001", reference: "TXN-10001", externalReference: "EXT-90001", dateUtc: "2026-11-17T09:00:00Z", amount: 10000, currency: "INR", side: "INTERNAL", description: "Repayment ledger entry" },
  { id: "I-10002", reference: "TXN-10002", externalReference: "EXT-90002", dateUtc: "2026-11-17T10:15:00Z", amount: 9500, currency: "INR", side: "INTERNAL", description: "Repayment ledger entry" },
  { id: "I-10003", reference: "TXN-10003", externalReference: "EXT-90003", dateUtc: "2026-11-17T11:30:00Z", amount: 7500, currency: "INR", side: "INTERNAL", description: "Repayment ledger entry" },
  { id: "I-10004", reference: "TXN-10004", externalReference: "EXT-90004", dateUtc: "2026-11-17T12:00:00Z", amount: 12000, currency: "INR", side: "INTERNAL", description: "Repayment ledger entry" },
];
const external: Transaction[] = [
  { id: "E-90001", reference: "TXN-10001", externalReference: "EXT-90001", dateUtc: "2026-11-17T09:02:00Z", amount: 10000, currency: "INR", side: "EXTERNAL", description: "Bank settlement" },
  { id: "E-90002", reference: "TXN-10002", externalReference: "EXT-90002", dateUtc: "2026-11-17T10:15:00Z", amount: 9000, currency: "INR", side: "EXTERNAL", description: "Bank settlement" },
  { id: "E-90003", reference: "TXN-10003", externalReference: "EXT-90003", dateUtc: "2026-11-17T11:31:00Z", amount: 4500, currency: "INR", side: "EXTERNAL", description: "Split settlement A" },
  { id: "E-90004", reference: "TXN-10003", externalReference: "EXT-90003", dateUtc: "2026-11-17T11:32:00Z", amount: 3000, currency: "INR", side: "EXTERNAL", description: "Split settlement B" },
  { id: "E-99999", reference: "TXN-99999", externalReference: "EXT-99999", dateUtc: "2026-11-17T12:30:00Z", amount: 5000, currency: "INR", side: "EXTERNAL", description: "Unlinked settlement" },
];
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
const date = (v: string) => new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const api = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:5080";

const fallbackEvidence: Evidence = {
  runId: "DEMO-RUN-001", datasetLabel: "Blueprint synthetic CSV sample", generatedAtUtc: new Date().toISOString(),
  matches: [
    { matchId: "MATCH-001", matchType: "EXACT", status: "MATCHED", internalTotal: 10000, externalTotal: 10000, difference: 0, rule: "REF + CURRENCY + AMOUNT + DATE", explanation: "Unique reference and currency; amount is equal; settlement occurred 2 minutes later.", members: [{ id: "I-10001", reference: "TXN-10001", side: "INTERNAL", amount: 10000, currency: "INR", dateUtc: internal[0].dateUtc, appliedAmount: 10000 }, { id: "E-90001", reference: "TXN-10001", side: "EXTERNAL", amount: 10000, currency: "INR", dateUtc: external[0].dateUtc, appliedAmount: 10000 }], checks: ["Reference matched", "Currency INR matched", "Amount variance ₹0.00", "Date delta 2 minutes"] },
    { matchId: "MATCH-002", matchType: "AGGREGATE · 1:2", status: "MATCHED", internalTotal: 7500, externalTotal: 7500, difference: 0, rule: "REF + CURRENCY + SUM(SETTLEMENTS)", explanation: "Two uniquely linked settlement rows total the internal amount. Both allocations are retained as evidence.", members: [{ id: "I-10003", reference: "TXN-10003", side: "INTERNAL", amount: 7500, currency: "INR", dateUtc: internal[2].dateUtc, appliedAmount: 7500 }, { id: "E-90003", reference: "TXN-10003", side: "EXTERNAL", amount: 4500, currency: "INR", dateUtc: external[2].dateUtc, appliedAmount: 4500 }, { id: "E-90004", reference: "TXN-10003", side: "EXTERNAL", amount: 3000, currency: "INR", dateUtc: external[3].dateUtc, appliedAmount: 3000 }], checks: ["Reference matched", "Currency INR matched", "2 external members", "Aggregate variance ₹0.00"] },
  ], exceptions: [internal[1], internal[3], external[1], external[4]], safetyNotice: "Demo data only. Evidence is deterministic and read-only; no payment, ledger or settlement record is modified."
};

function calculatePreview(days: number, tolerance: number, aggregateEnabled: boolean): Simulation {
  const used = new Set<string>(); let exact = 0, aggregate = 0, near = 0, mismatch = 0, missing = 0, ambiguous = 0, risk = 0;
  internal.forEach(row => {
    const candidates = external.filter(e => !used.has(e.id) && e.reference === row.reference && e.currency === row.currency && Math.abs(new Date(e.dateUtc).getTime() - new Date(row.dateUtc).getTime()) <= days * 86400000);
    if (!candidates.length) { missing++; risk += row.amount; return; }
    const sum = candidates.reduce((s, e) => s + e.amount, 0);
    if (candidates.length === 1) {
      const diff = Math.abs(row.amount - sum);
      if (diff === 0) { exact++; used.add(candidates[0].id); }
      else if (diff <= tolerance) { near++; used.add(candidates[0].id); risk += diff; }
      else { mismatch++; risk += diff; }
    } else if (aggregateEnabled && Math.abs(row.amount - sum) <= tolerance) {
      aggregate++; candidates.forEach(e => used.add(e.id)); risk += Math.abs(row.amount - sum);
    } else if (aggregateEnabled) { mismatch++; risk += Math.abs(row.amount - sum); }
    else { ambiguous++; risk += row.amount; }
  });
  const unmatched = external.filter(e => !used.has(e.id)).length;
  const matched = exact + aggregate + near;
  const exceptions = mismatch + missing + unmatched + ambiguous;
  return { matchedExact: exact, matchedAggregate: aggregate, nearMatches: near, amountMismatch: mismatch, missingSettlement: missing, unmatchedExternal: unmatched, ambiguous, totalExceptions: exceptions, amountAtRisk: risk, previewMatched: matched, matchRate: Math.round(matched / internal.length * 1000) / 10, baselineMatchRate: 50, summary: `Preview estimates ${matched} of ${internal.length} internal records matched (${(matched / internal.length * 100).toFixed(1)}%). ${exceptions} exception buckets remain. This is a simulation only.`, isSimulation: true };
}

export default function App() {
  const [page, setPage] = useState<"evidence" | "sandbox">("evidence");
  const [evidence, setEvidence] = useState<Evidence>(fallbackEvidence);
  const [apiConnected, setApiConnected] = useState(false);
  const [databaseRun, setDatabaseRun] = useState<DatabaseRunResult | null>(null);
  const [databaseRunBusy, setDatabaseRunBusy] = useState(false);
  const [databaseRunError, setDatabaseRunError] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [selectedHistoryId, setSelectedHistoryId] = useState("");
  const [runDetails, setRunDetails] = useState<RunDetailsResponse | null>(null);
  const [runExceptions, setRunExceptions] = useState<ApiException[]>([]);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [exceptionBusyId, setExceptionBusyId] = useState<string | null>(null);
  const [exceptionActionError, setExceptionActionError] = useState("");
  const [resolutionCategory, setResolutionCategory] = useState("DATA_CORRECTION");
  const [resolutionExplanation, setResolutionExplanation] = useState("");
  const [selected, setSelected] = useState("MATCH-001");
  const [days, setDays] = useState(1);
  const [tolerance, setTolerance] = useState(0);
  const [aggregateEnabled, setAggregateEnabled] = useState(true);
  const [preview, setPreview] = useState<Simulation>(() => calculatePreview(1, 0, true));
  const [previewBusy, setPreviewBusy] = useState(false);
  const activeMatch = evidence.matches.find(m => m.matchId === selected) ?? evidence.matches[0];
  const initialPreview = useMemo(() => calculatePreview(days, tolerance, aggregateEnabled), [days, tolerance, aggregateEnabled]);

  useEffect(() => { fetch(`${api}/api/v1/demo/reconciliation/evidence`).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then((d: Evidence) => { setEvidence(d); setApiConnected(true); }).catch(() => setApiConnected(false)); }, []);

  async function loadHistory() {
    setHistoryBusy(true);
    setHistoryError("");
    try {
      const response = await fetch(`${api}/api/v1/reconciliation/runs?limit=50`);
      if (!response.ok) throw new Error(`History API returned ${response.status}`);
      const data: { count: number; items: HistoryItem[] } = await response.json();
      setHistory(data.items ?? []);
      setApiConnected(true);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to load reconciliation history.");
    } finally {
      setHistoryBusy(false);
    }
  }

  async function loadRunDetails(runId: string) {
    setSelectedHistoryId(runId);
    setRunDetails(null);
    setRunExceptions([]);
    setDetailsBusy(true);
    setHistoryError("");
    try {
      const [detailsResponse, exceptionsResponse] = await Promise.all([
        fetch(`${api}/api/v1/reconciliation/runs/${runId}`),
        fetch(`${api}/api/v1/reconciliation/runs/${runId}/exceptions`)
      ]);
      if (!detailsResponse.ok) throw new Error(`Run details API returned ${detailsResponse.status}`);
      if (!exceptionsResponse.ok) throw new Error(`Exceptions API returned ${exceptionsResponse.status}`);
      const details: RunDetailsResponse = await detailsResponse.json();
      const exceptions: ExceptionsResponse = await exceptionsResponse.json();
      setRunDetails(details);
      setRunExceptions(exceptions.items ?? []);
      setApiConnected(true);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : "Unable to load selected run.");
    } finally {
      setDetailsBusy(false);
    }
  }

  async function updateExceptionStatus(
    exceptionId: string,
    status: "OPEN" | "IN_REVIEW" | "RESOLVED"
  ) {
    setExceptionBusyId(exceptionId);
    setExceptionActionError("");
    try {
      const payload: {
        status: string;
        updatedBy: string;
        resolutionCategory?: string;
        resolutionExplanation?: string;
      } = {
        status,
        updatedBy: "495e9c43-5919-4207-9075-7208f022f466"
      };

      if (status === "RESOLVED") {
        if (!resolutionExplanation.trim()) {
          throw new Error("Enter a resolution explanation before resolving this exception.");
        }
        payload.resolutionCategory = resolutionCategory;
        payload.resolutionExplanation = resolutionExplanation.trim();
      }

      const response = await fetch(
        `${api}/api/v1/reconciliation/exceptions/${exceptionId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message ?? `Exception update failed (${response.status}).`);
      }

      if (selectedHistoryId) await loadRunDetails(selectedHistoryId);
      if (status === "RESOLVED") setResolutionExplanation("");
    } catch (error) {
      setExceptionActionError(error instanceof Error ? error.message : "Unable to update exception.");
    } finally {
      setExceptionBusyId(null);
    }
  }

  useEffect(() => {
    void loadHistory();
  }, []);
  async function runPreview() {
    setPreviewBusy(true);
    try {
      const response = await fetch(`${api}/api/v1/demo/reconciliation/simulate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dateToleranceDays: days, amountTolerance: tolerance, aggregateMatching: aggregateEnabled }) });
      if (!response.ok) throw new Error("API unavailable");
      setPreview(await response.json()); setApiConnected(true);
    } catch { setPreview(initialPreview); setApiConnected(false); }
    finally { setPreviewBusy(false); }
  }

  async function runDatabaseReconciliation() {
    setDatabaseRunBusy(true);
    setDatabaseRunError("");
    setDatabaseRun(null);

    try {
      const response = await fetch(`${api}/api/v1/reconciliation/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          internalBatchId: "ac982a11-2732-4c04-815b-68accf1923a3",
          externalBatchId: "0e12bd66-d536-45f5-9ee5-1debc5dae93d",
          startedBy: "495e9c43-5919-4207-9075-7208f022f466",
          dateToleranceMinutes: 1440,
          amountTolerance: 0
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `API returned ${response.status}`);
      }

      const result: DatabaseRunResult = await response.json();
      setDatabaseRun(result);
      setApiConnected(true);
      await loadHistory();
      await loadRunDetails(result.runId);
    } catch (error) {
      setDatabaseRunError(
        error instanceof Error ? error.message : "Unable to run database reconciliation."
      );
      setApiConnected(false);
    } finally {
      setDatabaseRunBusy(false);
    }
  }

  return <div className="app-shell">
    <aside className="sidebar"><div className="brand-mark">LG<span>AI</span></div><div className="brand-name">LENDGUARD <b>AI</b></div><p className="side-caption">FINANCIAL OPERATIONS</p>
      <button className={`nav-link ${page === "evidence" ? "selected" : ""}`} onClick={() => setPage("evidence")}><span>⌕</span> Evidence Explorer</button>
      <button className={`nav-link ${page === "sandbox" ? "selected" : ""}`} onClick={() => setPage("sandbox")}><span>◈</span> What-if Sandbox</button>
      <div className="side-bottom"><span className={`connection-dot ${apiConnected ? "online" : "demo"}`}></span>{apiConnected ? "API connected" : "Local sample mode"}<small>Prototype · synthetic data</small></div>
    </aside>
    <main className="workspace"><header className="topbar"><div><span className="eyebrow">LENDGUARD / RECONCILIATION</span><h1>{page === "evidence" ? "Evidence Explorer" : "What-if Sandbox"}</h1></div><div className="user-chip"><div className="avatar">OA</div><div><strong>Operations Analyst</strong><small>Demo workspace</small></div></div></header>
      {page === "evidence" ? <>
        <section className="page-intro"><div><span className="pill blue">FEATURE 01 · MATCH TRACEABILITY</span><h2>See exactly why records matched.</h2><p>Inspect the rule, every transaction member, and the arithmetic behind each reconciliation result.</p></div><div className="run-meta"><small>RUN ID</small><strong>{evidence.runId}</strong><span>{evidence.datasetLabel}</span></div></section>
        <section className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-title">
            <div>
              <h3>Database reconciliation</h3>
              <p>Run reconciliation against the two confirmed imported batches stored in PostgreSQL.</p>
            </div>
            <span className="pill green">DATABASE · PERSISTED</span>
          </div>
          <button
            className="primary-button"
            onClick={runDatabaseReconciliation}
            disabled={databaseRunBusy}
          >
            {databaseRunBusy ? "Running database reconciliation…" : "Run Database Reconciliation →"}
          </button>

          {databaseRunError && (
            <p role="alert" style={{ color: "#b42318", marginTop: 12, whiteSpace: "pre-wrap" }}>
              {databaseRunError}
            </p>
          )}

          {databaseRun && (
            <div style={{ marginTop: 18 }}>
              <div className="stats-row">
                <div className="stat-card">
                  <span>Run status</span>
                  <strong>{databaseRun.status}</strong>
                  <small>Rule {databaseRun.ruleVersion}</small>
                </div>
                <div className="stat-card">
                  <span>Source records</span>
                  <strong>{databaseRun.totalInternal} / {databaseRun.totalExternal}</strong>
                  <small>Internal / external</small>
                </div>
                <div className="stat-card">
                  <span>Matched groups</span>
                  <strong>{databaseRun.matchedCount}</strong>
                  <small>{databaseRun.exactCount} exact · {databaseRun.aggregateCount} aggregate</small>
                </div>
                <div className="stat-card">
                  <span>Exceptions</span>
                  <strong>{databaseRun.exceptionCount}</strong>
                  <small>Persisted for review</small>
                </div>
              </div>

              <div className="exception-breakdown" style={{ marginTop: 14 }}>
                <h4>Database exception breakdown</h4>
                <div><span>Amount mismatch</span><strong>{databaseRun.exceptions.amountMismatch}</strong></div>
                <div><span>Missing settlement</span><strong>{databaseRun.exceptions.missingSettlement}</strong></div>
                <div><span>Unmatched external</span><strong>{databaseRun.exceptions.unmatchedExternal}</strong></div>
              </div>

              <p className="footnote" style={{ overflowWrap: "anywhere" }}>
                Database run ID: {databaseRun.runId}
              </p>
            </div>
          )}
        </section>
        <section className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-title">
            <div>
              <h3>Reconciliation history</h3>
              <p>Previously saved runs loaded from PostgreSQL. Select a run to inspect its matches and exceptions.</p>
            </div>
            <button className="reset-button" onClick={() => void loadHistory()} disabled={historyBusy}>
              {historyBusy ? "Refreshing…" : "Refresh history"}
            </button>
          </div>

          {historyError && (
            <p role="alert" style={{ color: "#b42318", whiteSpace: "pre-wrap" }}>{historyError}</p>
          )}

          {history.length === 0 && !historyBusy ? (
            <p className="help-text">No persisted reconciliation runs were returned.</p>
          ) : (
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              {history.map(item => (
                <button
                  key={item.runId}
                  onClick={() => void loadRunDetails(item.runId)}
                  style={{
                    textAlign: "left",
                    width: "100%",
                    border: selectedHistoryId === item.runId ? "1px solid #6366f1" : "1px solid #e5e7eb",
                    borderRadius: 12,
                    padding: 14,
                    background: selectedHistoryId === item.runId ? "#f5f3ff" : "#fff",
                    cursor: "pointer",
                    color: "inherit"
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between" }}>
                    <strong>{item.runId}</strong>
                    <span className="pill green">{item.status}</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 8 }}>
                    <span><small>Records: </small>{item.totalInternal} internal / {item.totalExternal} external</span>
                    <span><small>Matched: </small>{item.matchedCount}</span>
                    <span><small>Exceptions: </small>{item.exceptionCount}</span>
                    <span><small>Started: </small>{date(item.startedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {detailsBusy && <p className="help-text" style={{ marginTop: 14 }}>Loading run details and exception records…</p>}

          {runDetails && !detailsBusy && (
            <div style={{ marginTop: 20 }}>
              <div className="members-heading">
                <h4>Selected run · {runDetails.run.status}</h4>
                <span>{runDetails.matchCount} saved match groups</span>
              </div>
              <p className="footnote" style={{ overflowWrap: "anywhere" }}>
                {runDetails.run.runId} · Rule {runDetails.run.ruleVersion}
              </p>

              {runDetails.matches.length === 0 ? (
                <p className="help-text">No match groups were saved for this run.</p>
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {runDetails.matches.map(match => (
                    <div key={match.matchId} style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                        <strong>{match.matchType} · {match.matchId}</strong>
                        <span>{match.confidence === null ? "Confidence unavailable" : `${match.confidence}% confidence`}</span>
                      </div>
                      <div style={{ overflowX: "auto", marginTop: 10 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                          <thead>
                            <tr>
                              <th style={{ padding: 8 }}>Reference</th>
                              <th style={{ padding: 8 }}>Side</th>
                              <th style={{ padding: 8 }}>Amount</th>
                              <th style={{ padding: 8 }}>Currency</th>
                              <th style={{ padding: 8 }}>Transaction date</th>
                            </tr>
                          </thead>
                          <tbody>
                            {match.members.map(member => (
                              <tr key={member.transactionId}>
                                <td style={{ padding: 8 }}>{member.reference}</td>
                                <td style={{ padding: 8 }}>{member.side}</td>
                                <td style={{ padding: 8 }}>{money(member.amount)}</td>
                                <td style={{ padding: 8 }}>{member.currency}</td>
                                <td style={{ padding: 8 }}>{date(member.transactionDate)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="members-heading" style={{ marginTop: 22 }}>
                <h4>Exception explorer</h4>
                <span>{runExceptions.length} exceptions</span>
              </div>
              {exceptionActionError && <p role="alert" style={{ color: "#b91c1c", margin: "8px 0" }}>{exceptionActionError}</p>}
              {runExceptions.length === 0 ? (
                <p className="help-text">This run has no exception records.</p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {runExceptions.map(exception => (
                    <div key={exception.exceptionId} style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 14, display: "grid", gap: 12 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
                        <strong>{exception.exceptionType.replace(/_/g, " ")}</strong>
                        <span className="pill">{exception.severity} · {exception.status}</span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                        <span><small>Expected: </small>{exception.expectedAmount === null ? "—" : money(exception.expectedAmount)}</span>
                        <span><small>Actual: </small>{exception.actualAmount === null ? "—" : money(exception.actualAmount)}</span>
                        <span><small>Difference: </small>{exception.discrepancyAmount === null ? "—" : money(exception.discrepancyAmount)}</span>
                      </div>
                      <p className="footnote" style={{ margin: 0 }}>
                        Internal: {exception.internalReference ?? "—"} · External: {exception.externalReference ?? "—"}
                      </p>
                      {exception.resolutionCategory && (
                        <div style={{ background: "#f8fafc", borderRadius: 8, padding: 10 }}>
                          <strong>Resolution: {exception.resolutionCategory.replace(/_/g, " ")}</strong>
                          {exception.resolutionExplanation && <p style={{ margin: "6px 0 0" }}>{exception.resolutionExplanation}</p>}
                        </div>
                      )}
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <button className="reset-button" disabled={exceptionBusyId === exception.exceptionId || exception.status === "OPEN"} onClick={() => void updateExceptionStatus(exception.exceptionId, "OPEN")}>Reopen</button>
                        <button className="reset-button" disabled={exceptionBusyId === exception.exceptionId || exception.status === "IN_REVIEW" || exception.status === "RESOLVED"} onClick={() => void updateExceptionStatus(exception.exceptionId, "IN_REVIEW")}>Mark in review</button>
                      </div>
                      {exception.status !== "RESOLVED" && (
                        <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 12, display: "grid", gap: 8 }}>
                          <strong>Resolve exception</strong>
                          <label style={{ display: "grid", gap: 5 }}>
                            <small>Resolution category</small>
                            <select value={resolutionCategory} onChange={event => setResolutionCategory(event.target.value)} style={{ padding: 9, border: "1px solid #d1d5db", borderRadius: 8 }}>
                              <option value="DATA_CORRECTION">Data correction</option>
                              <option value="TIMING_DIFFERENCE">Timing difference</option>
                              <option value="DUPLICATE_CONFIRMED">Duplicate confirmed</option>
                              <option value="SOURCE_CONFIRMED">Source confirmed</option>
                              <option value="OTHER">Other</option>
                            </select>
                          </label>
                          <label style={{ display: "grid", gap: 5 }}>
                            <small>Resolution explanation (required)</small>
                            <textarea value={resolutionExplanation} onChange={event => setResolutionExplanation(event.target.value)} rows={2} maxLength={4000} placeholder="Describe the investigation and why this exception can be closed." style={{ padding: 9, border: "1px solid #d1d5db", borderRadius: 8, resize: "vertical" }} />
                          </label>
                          <div>
                            <button className="primary-button" disabled={exceptionBusyId === exception.exceptionId || !resolutionExplanation.trim()} onClick={() => void updateExceptionStatus(exception.exceptionId, "RESOLVED")}>
                              {exceptionBusyId === exception.exceptionId ? "Saving…" : "Mark resolved"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <div className="stats-row"><div className="stat-card"><span>Confirmed match groups</span><strong>{evidence.matches.length}</strong><small>Evidence retained</small></div><div className="stat-card"><span>Exact match</span><strong>01</strong><small>One-to-one comparison</small></div><div className="stat-card"><span>Aggregate match</span><strong>01</strong><small>One internal · two settlements</small></div><div className="stat-card"><span>Exception records</span><strong>{evidence.exceptions.length}</strong><small>Review required</small></div></div>
        <section className="content-grid"><div className="panel match-list"><div className="panel-title"><div><h3>Matched evidence</h3><p>Select a match group to inspect its proof.</p></div><span className="count-badge">{evidence.matches.length} groups</span></div>{evidence.matches.map(m => <button className={`match-row ${selected === m.matchId ? "active" : ""}`} key={m.matchId} onClick={() => setSelected(m.matchId)}><div className="match-icon">{m.matchType.startsWith("AGGREGATE") ? "1:n" : "✓"}</div><div className="match-row-info"><strong>{m.matchId}</strong><span>{m.matchType}</span><small>{m.members.length} source records</small></div><div className="match-amount"><strong>{money(m.internalTotal)}</strong><span className="success-label">Balanced</span></div></button>)}<div className="exception-mini"><span className="warning-dot"></span><div><strong>Unmatched / mismatch records</strong><small>Sample exceptions are visible in the dataset.</small></div></div></div>
          {activeMatch && <div className="panel evidence-detail"><div className="panel-title"><div><span className="pill green">DETERMINISTIC RESULT</span><h3>{activeMatch.matchId} <span className="type-chip">{activeMatch.matchType}</span></h3><p>{activeMatch.explanation}</p></div><span className="status-pill">{activeMatch.status}</span></div><div className="amount-equation"><div><small>INTERNAL TOTAL</small><strong>{money(activeMatch.internalTotal)}</strong></div><span className="equation">=</span><div><small>EXTERNAL TOTAL</small><strong>{money(activeMatch.externalTotal)}</strong></div><div className="variance"><small>VARIANCE</small><strong>{money(activeMatch.difference)}</strong></div></div><div className="rule-block"><small>MATCH RULE</small><code>{activeMatch.rule}</code></div><div className="members-heading"><h4>Transaction members</h4><span>{activeMatch.members.length} rows</span></div><div className="member-table"><div className="member-head"><span>Reference / ID</span><span>Side</span><span>Original amount</span><span>Applied amount</span></div>{activeMatch.members.map(m => <div className="member-line" key={m.id}><div><strong>{m.reference}</strong><small>{m.id} · {date(m.dateUtc)}</small></div><span className={`side-tag ${m.side.toLowerCase()}`}>{m.side}</span><strong>{money(m.amount)}</strong><strong>{money(m.appliedAmount)}</strong></div>)}</div><div className="checks"><h4>Evidence checks</h4>{activeMatch.checks.map(c => <div className="check-line" key={c}><span>✓</span>{c}</div>)}</div><div className="safety-note"><span>ⓘ</span>{evidence.safetyNotice}</div></div>}
        </section>
        <p className="footnote">This screen uses the synthetic records shipped in the project. Replace the demo data provider with persisted reconciliation results when EF Core is connected.</p>
      </> : <>
        <section className="page-intro"><div><span className="pill purple">FEATURE 02 · SAFE RULE EXPERIMENT</span><h2>Test the rule. Don't touch the ledger.</h2><p>Adjust matching tolerances and preview the expected outcome before any future controlled reconciliation run.</p></div><div className="run-meta"><small>MODE</small><strong>READ-ONLY PREVIEW</strong><span>Nothing is saved or posted</span></div></section>
        <section className="sandbox-grid"><div className="panel controls-panel"><div className="panel-title"><div><h3>Rule configuration</h3><p>Change one or more parameters, then run the preview.</p></div><span className="pill purple">WHAT-IF</span></div><div className="control-item"><div className="control-label"><label htmlFor="dateTolerance">Date tolerance</label><strong>{days} {days === 1 ? "day" : "days"}</strong></div><input id="dateTolerance" type="range" min="0" max="5" step="1" value={days} onChange={e => setDays(Number(e.target.value))}/><div className="range-scale"><span>Exact date</span><span>±5 days</span></div><p className="help-text">Accept a candidate only when its configured reference and currency agree and the date difference falls inside this window.</p></div><div className="control-item"><div className="control-label"><label htmlFor="amountTolerance">Amount tolerance</label><strong>{money(tolerance)}</strong></div><input id="amountTolerance" type="range" min="0" max="1000" step="50" value={tolerance} onChange={e => setTolerance(Number(e.target.value))}/><div className="range-scale"><span>₹0</span><span>₹1,000</span></div><p className="help-text">A near match is flagged in the preview separately. A tolerance is not permission to silently alter an amount.</p></div><div className="toggle-row"><div><strong>Aggregate matching (1:n)</strong><p>Group uniquely referenced settlement rows and compare their sum.</p></div><button role="switch" aria-checked={aggregateEnabled} className={`switch ${aggregateEnabled ? "on" : ""}`} onClick={() => setAggregateEnabled(v => !v)}><span/></button></div><button className="primary-button full" onClick={runPreview} disabled={previewBusy}>{previewBusy ? "Calculating preview…" : "Run what-if preview →"}</button><button className="reset-button" onClick={() => { setDays(1); setTolerance(0); setAggregateEnabled(true); }}>Reset to baseline rules</button></div>
          <div className="panel preview-panel"><div className="panel-title"><div><h3>Simulation outcome</h3><p>Estimated impact against the included sample dataset.</p></div><span className="preview-label">NOT COMMITTED</span></div><div className="match-rate"><div><small>Preview match rate</small><strong>{preview.matchRate.toFixed(1)}<em>%</em></strong><span className="delta">Baseline: {preview.baselineMatchRate.toFixed(1)}%</span></div><div className="rate-ring" style={{background:`conic-gradient(#4f46e5 ${preview.matchRate * 3.6}deg, #e9eaf4 0deg)`}}><div>{preview.matchRate.toFixed(0)}%</div></div></div><div className="preview-bars"><div className="bar-line"><span>Exact matches</span><strong>{preview.matchedExact}</strong><div className="bar-track"><i style={{width:`${preview.matchedExact / internal.length * 100}%`}}/></div></div><div className="bar-line"><span>Aggregate matches</span><strong>{preview.matchedAggregate}</strong><div className="bar-track purple-bar"><i style={{width:`${preview.matchedAggregate / internal.length * 100}%`}}/></div></div><div className="bar-line"><span>Near matches (tolerance)</span><strong>{preview.nearMatches}</strong><div className="bar-track amber-bar"><i style={{width:`${preview.nearMatches / internal.length * 100}%`}}/></div></div></div><div className="outcome-cards"><div><small>Exception buckets</small><strong>{preview.totalExceptions}</strong></div><div><small>Gross exception amount*</small><strong>{money(preview.amountAtRisk)}</strong></div></div><div className="exception-breakdown"><h4>Preview exception breakdown</h4>{[["Amount mismatch",preview.amountMismatch],["Missing settlement",preview.missingSettlement],["Unmatched external",preview.unmatchedExternal],["Ambiguous candidates",preview.ambiguous]].map(([label,value])=><div key={label as string}><span>{label}</span><strong>{value}</strong></div>)}</div><div className="preview-summary">{preview.summary}</div><div className="safety-note"><span>ⓘ</span>Simulation runs on synthetic records and returns a preview only. It does not persist a reconciliation run, change matching status, or update any financial transaction.</div></div></section><p className="footnote">*Gross exception amount is a preview indicator, not a financial loss estimate. Rule tolerance and matching policy must be approved before production use.</p>
      </>}
    </main>
  </div>;
}
