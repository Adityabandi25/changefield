
import { Shield, GitCommit, GitBranch, Zap, Activity, Clock, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { motion } from 'framer-motion';

// Import history and latest analysis
import historyData from '../../.changeshield-history.json';
// Using conditional require/import if possible, or assume it exists because we run the test command first.
import latestImpact from '../../.changeshield-latest.json';

const db = historyData as any;
const impact = latestImpact as any;

export default function App() {
  const tests = Object.values(db.tests || {}) as any[];

  const ciReduction = (100 - (impact?.impactPercentage || 0)).toFixed(1);

  return (
    <div className="container animate-fade-in">
      <header className="header">
        <div className="brand">
          <Shield />
          <h1 className="text-gradient">ChangeShield</h1>
        </div>
        <div className="text-muted" style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <GitBranch size={16} /> {impact?.changeSet?.branch || 'unknown'}
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <GitCommit size={16} /> {impact?.changeSet?.commit?.substring(0, 7) || 'HEAD'}
          </span>
        </div>
      </header>

      {impact && (
        <motion.div className="card" style={{ marginBottom: '2rem', border: '1px solid var(--border-glow)' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Zap size={20} color="var(--accent-purple)" />
            Last Change Impact
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
            <div>
              <div className="stat-label">Total Tests</div>
              <div className="stat-value">{impact.allTests?.length || 0}</div>
            </div>
            <div>
              <div className="stat-label">Tests Selected</div>
              <div className="stat-value text-gradient">{impact.affectedTests?.length || 0}</div>
            </div>
            <div>
              <div className="stat-label">Tests Skipped</div>
              <div className="stat-value" style={{ color: 'var(--text-muted)' }}>{impact.skippedTests?.length || 0}</div>
            </div>
            <div>
              <div className="stat-label">Reduction</div>
              <div className="stat-value" style={{ color: 'var(--accent-green)' }}>{ciReduction}%</div>
            </div>
            <div>
              <div className="stat-label">Risk Level</div>
              <div className="stat-value" style={{ color: impact.risk === 'LOW' ? 'var(--accent-green)' : impact.risk === 'HIGH' || impact.risk === 'CRITICAL' ? 'var(--accent-red)' : 'var(--accent-orange)' }}>
                {impact.risk}
              </div>
            </div>
          </div>

          <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>Why were these tests selected?</h3>
          <div className="test-list">
            {impact.affectedTests?.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No tests were affected by this change.</div>
            ) : (
              impact.affectedTests?.map((test: any, i: number) => (
                <div key={test.relativePath} className="test-item" style={{ animationDelay: `${0.1 + i * 0.05}s` }}>
                  <div className="test-info">
                    <div className="test-name" style={{ color: 'var(--text-primary)' }}>{test.relativePath}</div>
                    <div className="test-meta" style={{ color: 'var(--accent-purple)', fontWeight: 500 }}>
                      ↳ {test.reason}
                    </div>
                  </div>
                  <div className="badge badge-success">Selected</div>
                </div>
              ))
            )}
          </div>

          {(impact.risk === 'HIGH' || impact.risk === 'CRITICAL') && impact.breakdown && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }} 
              animate={{ opacity: 1, y: 0 }} 
              transition={{ delay: 0.3 }}
              style={{ marginTop: '2rem', padding: '1.5rem', background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '12px' }}
            >
              <h3 style={{ fontSize: '1.1rem', marginBottom: '1rem', color: 'var(--accent-red)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} />
                High Risk Mitigation Strategies
              </h3>
              <ul style={{ paddingLeft: '1.5rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {impact.breakdown.changeSizeScore > 15 && (
                  <li><strong>Break down the PR:</strong> This change is massive ({impact.breakdown.changeSizeScore}/30 penalty). Splitting it into smaller, focused PRs significantly reduces risk.</li>
                )}
                {impact.breakdown.fileCountScore > 10 && (
                  <li><strong>Reduce file scope:</strong> You touched many files ({impact.breakdown.fileCountScore}/20 penalty). Avoid combining unrelated changes.</li>
                )}
                {impact.breakdown.coverageScore > 0 && (
                  <li><strong>Add Missing Tests:</strong> You modified source files without any associated tests ({impact.breakdown.coverageScore}/10 penalty). Add unit tests to close the coverage gap.</li>
                )}
                {impact.breakdown.criticalPathScore > 0 && (
                  <li><strong>Isolate Critical Paths:</strong> You modified critical business logic. Ensure these changes are strictly necessary and highly reviewed.</li>
                )}
                {impact.breakdown.flakyScore > 0 && (
                  <li><strong>Fix Flaky Tests:</strong> Some affected tests are historically flaky ({impact.breakdown.flakyScore}/15 penalty). Fix them before merging so CI is reliable.</li>
                )}
              </ul>
            </motion.div>
          )}
        </motion.div>
      )}

      <div className="grid-main">
        <motion.div className="card" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 }}>
          <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Activity size={20} color="var(--accent-blue)" />
            Historical Flakiness
          </h2>
          <div className="test-list">
            {tests.filter(t => t.isFlaky).length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                No flaky tests detected! 🎉
              </div>
            ) : tests.filter(t => t.isFlaky).map((test, i) => (
              <div key={test.testPath} className="test-item" style={{ animationDelay: `${0.3 + i * 0.05}s` }}>
                <div className="test-info">
                  <div className="test-name">{test.testPath}</div>
                  <div className="test-meta">
                    <span>{test.totalRuns} runs</span>
                    <span>{test.failureRate.toFixed(1)}% failure rate</span>
                  </div>
                </div>
                <span className="badge badge-warning">Flaky</span>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div className="card" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 }}>
          <h2 style={{ marginBottom: '1.5rem', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={20} color="var(--accent-orange)" />
            Slowest Tests
          </h2>
          <div style={{ width: '100%', height: 250 }}>
            {tests.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...tests].sort((a, b) => b.averageDurationMs - a.averageDurationMs).slice(0,5).map(t => ({ name: t.testPath.split('/').pop()?.replace('.test.ts', ''), duration: t.averageDurationMs }))} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ backgroundColor: 'rgba(24, 24, 27, 0.9)', border: '1px solid var(--border-color)', borderRadius: '8px' }} itemStyle={{ color: 'var(--text-primary)' }} />
                  <Bar dataKey="duration" fill="var(--accent-blue)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>No data</div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
