import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';
import { DashboardSummary, DashboardTrends, ExceptionSummary } from '../../types';
import { StatusBadge, SeverityBadge } from '../../components/Badge';
import { LoadingSkeleton } from '../../components/LoadingSkeleton';
import { EmptyState } from '../../components/EmptyState';
import {
  Layers,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowUpRight,
  TrendingUp,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts';
import { SpotlightCard } from '../../components/reactbits/SpotlightCard';
import { AnimatedCounter } from '../../components/reactbits/AnimatedCounter';

export const DashboardPage: React.FC = () => {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [trends, setTrends] = useState<DashboardTrends | null>(null);
  const [recentExceptions, setRecentExceptions] = useState<ExceptionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const navigate = useNavigate();

  const loadData = async () => {
    try {
      setError(null);
      const [sumData, trendData, exData] = await Promise.all([
        api.getDashboardSummary(),
        api.getDashboardTrends('daily'),
        api.getExceptions({ page: 1, pageSize: 5 }),
      ]);
      setSummary(sumData);
      setTrends(trendData);
      setRecentExceptions(exData.items);
    } catch (err: any) {
      setError(err?.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    const onRealtime = () => loadData();
    window.addEventListener('lendguard:realtime', onRealtime);
    return () => window.removeEventListener('lendguard:realtime', onRealtime);
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  if (loading) {
    return (
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '28px' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="card" style={{ padding: '20px', height: '110px' }}>
              <LoadingSkeleton rows={2} height="20px" />
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: '24px', height: '350px', marginBottom: '24px' }}>
          <LoadingSkeleton rows={6} height="36px" />
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Real-time financial reconciliation overview and exception workload
          </span>
        </div>
        <button
          className="btn btn-secondary"
          onClick={handleRefresh}
          disabled={refreshing}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {error && (
        <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', color: '#DC2626', padding: '12px 16px', borderRadius: '8px', fontSize: '14px' }}>
          {error}
        </div>
      )}

      {/* KPI Cards with React Bits Spotlight & Smooth Animated Counters */}
      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '20px' }}>
          {/* Total Transactions */}
          <SpotlightCard
            spotlightColor="rgba(29, 78, 216, 0.12)"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '3px solid #1D4ED8' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total Transactions</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#EFF6FF', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Layers size={17} />
              </div>
            </div>
            <div className="mono-num" style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.03em' }}>
              <AnimatedCounter value={summary.totalTransactions} duration={800} />
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Internal & External records
            </div>
          </SpotlightCard>

          {/* Matched Transactions */}
          <SpotlightCard
            spotlightColor="rgba(21, 128, 61, 0.12)"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '3px solid #15803D' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Matched</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#F0FDF4', color: '#15803D', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle2 size={17} />
              </div>
            </div>
            <div className="mono-num" style={{ fontSize: '28px', fontWeight: 700, color: '#15803D', letterSpacing: '-0.03em' }}>
              <AnimatedCounter value={summary.matchedTransactions} duration={850} />
            </div>
            <div className="mono-num" style={{ fontSize: '12px', color: '#15803D', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
              <TrendingUp size={14} />
              <span>
                <AnimatedCounter value={summary.matchRate} decimals={1} duration={950} suffix="% Match Rate" />
              </span>
            </div>
          </SpotlightCard>

          {/* Open Exceptions */}
          <SpotlightCard
            spotlightColor="rgba(185, 28, 28, 0.12)"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '3px solid #B91C1C' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Open Exceptions</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#FEF2F2', color: '#B91C1C', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <AlertTriangle size={17} />
              </div>
            </div>
            <div className="mono-num" style={{ fontSize: '28px', fontWeight: 700, color: '#B91C1C', letterSpacing: '-0.03em' }}>
              <AnimatedCounter value={summary.openExceptions} duration={800} />
            </div>
            <div style={{ fontSize: '12px', color: '#B91C1C', fontWeight: 500 }}>
              Requiring investigation
            </div>
          </SpotlightCard>

          {/* Resolved Exceptions */}
          <SpotlightCard
            spotlightColor="rgba(100, 116, 139, 0.12)"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '3px solid #475569' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Resolved Discrepancies</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#F8FAFC', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Clock size={17} />
              </div>
            </div>
            <div className="mono-num" style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.03em' }}>
              <AnimatedCounter value={summary.resolvedExceptions} duration={850} />
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Human sign-off complete
            </div>
          </SpotlightCard>

          {/* Unmatched / Pending */}
          <SpotlightCard
            spotlightColor="rgba(180, 83, 9, 0.12)"
            style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '3px solid #B45309' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Unmatched &amp; Exception</span>
              <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: '#FFFBEB', color: '#B45309', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <ArrowUpRight size={17} />
              </div>
            </div>
            <div className="mono-num" style={{ fontSize: '28px', fontWeight: 700, color: '#B45309', letterSpacing: '-0.03em' }}>
              <AnimatedCounter value={summary.unmatchedTransactions} duration={800} />
            </div>
            <div style={{ fontSize: '12px', color: '#B45309', fontWeight: 500 }}>
              Pending or flagged ledger rows
            </div>
          </SpotlightCard>
        </div>
      )}

      {/* Analytics Charts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Trend Area Chart */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                Reconciliation Volume Trends
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                Daily matched volume vs detected discrepancy exceptions
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: '#15803D', backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '3px 9px', borderRadius: '9999px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#15803D' }} />
                Matched
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: '#B91C1C', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', padding: '3px 9px', borderRadius: '9999px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#B91C1C' }} />
                Exceptions
              </span>
            </div>
          </div>
          <div style={{ width: '100%', height: '280px' }}>
            {trends && trends.items && trends.items.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trends.items} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorMatched" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#15803D" stopOpacity={0.28}/>
                      <stop offset="95%" stopColor="#15803D" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorExceptions" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#B91C1C" stopOpacity={0.26}/>
                      <stop offset="95%" stopColor="#B91C1C" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAECF0" />
                  <XAxis dataKey="period" stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: '#0B0F19', color: '#FFFFFF', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)', fontSize: '12px', fontFamily: 'var(--font-mono)' }} />
                  <Area type="monotone" dataKey="matched" name="Matched" stroke="#15803D" strokeWidth={2.2} fillOpacity={1} fill="url(#colorMatched)" />
                  <Area type="monotone" dataKey="exceptions" name="Exceptions" stroke="#B91C1C" strokeWidth={2.2} fillOpacity={1} fill="url(#colorExceptions)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '13px' }}>
                No trend data recorded yet. Run reconciliation batches to view metrics.
              </div>
            )}
          </div>
        </div>

        {/* Operational Ratios Bar Chart */}
        <div className="card" style={{ padding: '24px' }}>
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
              Reconciliation Distribution
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Execution status composition
            </p>
          </div>
          <div style={{ width: '100%', height: '280px' }}>
            {summary && (summary.matchedTransactions > 0 || summary.openExceptions > 0) ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Matched', count: summary.matchedTransactions, fill: '#15803D' },
                    { name: 'Open Exceptions', count: summary.openExceptions, fill: '#B91C1C' },
                    { name: 'Resolved', count: summary.resolvedExceptions, fill: '#1D4ED8' },
                  ]}
                  layout="vertical"
                  margin={{ top: 10, right: 20, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#EAECF0" />
                  <XAxis type="number" stroke="#64748B" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis dataKey="name" type="category" stroke="#475569" fontSize={11} tickLine={false} axisLine={false} width={105} />
                  <Tooltip contentStyle={{ backgroundColor: '#0B0F19', color: '#FFFFFF', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.12)', fontSize: '12px', fontFamily: 'var(--font-mono)' }} />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8', fontSize: '13px', textAlign: 'center' }}>
                Run reconciliation to generate distribution ratios.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Exceptions Table */}
      <div className="card card-flush">
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
              Recent Discrepancy Exceptions
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              Discrepancies flagged by deterministic matching rules requiring analyst review
            </p>
          </div>
          <button
            className="btn btn-secondary"
            onClick={() => navigate('/exceptions')}
            style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <span>View All Exceptions</span>
            <ExternalLink size={14} />
          </button>
        </div>

        {recentExceptions.length === 0 ? (
          <EmptyState
            title="No Exceptions Detected"
            description="All processed transactions have either matched cleanly or no runs have been executed yet."
          />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th>Exception ID</th>
                  <th>Type</th>
                  <th>Severity</th>
                  <th>Discrepancy</th>
                  <th>Status</th>
                  <th>Assigned To</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentExceptions.map((ex) => (
                  <tr key={ex.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/exceptions/${ex.id}`)}>
                    <td className="mono-num" style={{ fontWeight: 600, color: 'var(--primary)', fontSize: '13px' }}>
                      {ex.id.slice(0, 8)}...
                    </td>
                    <td>
                      <span style={{ fontWeight: 600, fontSize: '13px' }}>{ex.exceptionType}</span>
                    </td>
                    <td>
                      <SeverityBadge severity={ex.severity} size="sm" />
                    </td>
                    <td className="mono-num" style={{ fontWeight: 600, fontSize: '13px' }}>
                      {ex.discrepancyAmount !== undefined && ex.discrepancyAmount !== null
                        ? `${ex.currency} ${Number(ex.discrepancyAmount).toFixed(2)}`
                        : 'N/A'}
                    </td>
                    <td>
                      <StatusBadge status={ex.status} size="sm" />
                    </td>
                    <td style={{ fontSize: '13px', color: '#64748B' }}>
                      {ex.assignedTo ? ex.assignedTo.fullName : 'Unassigned'}
                    </td>
                    <td className="mono-num" style={{ fontSize: '12px', color: '#64748B' }}>
                      {new Date(ex.createdAt).toLocaleString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: '12px', padding: '4px 10px' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/exceptions/${ex.id}`);
                        }}
                      >
                        Investigate
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
