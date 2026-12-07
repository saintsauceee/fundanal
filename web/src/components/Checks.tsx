import { AlertTriangle, CheckCircle2, Info, ShieldCheck } from "lucide-react";
import type { Check } from "../lib/types";
import { Panel } from "./Panel";

const ORDER = { warn: 0, info: 1, pass: 2 } as const;

/** Cross-checks the harness runs on the agents' figures (e.g. P/E vs price ÷ EPS). */
export function ChecksCard({ checks }: { checks: Check[] }) {
  if (!checks.length) return null;
  const counts = { pass: 0, warn: 0, info: 0 };
  checks.forEach((c) => counts[c.status]++);
  const sorted = [...checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return (
    <Panel
      id="checks"
      title="Data checks"
      icon={<ShieldCheck size={15} />}
      subtitle="fundanal's cross-checks on the agents' figures"
    >
      <div className="card-body">
        <div className="checks-summary">
          <span className="badge good">
            <CheckCircle2 size={12} /> {counts.pass} passed
          </span>
          {counts.warn > 0 && (
            <span className="badge warn">
              <AlertTriangle size={12} /> {counts.warn} to review
            </span>
          )}
          {counts.info > 0 && (
            <span className="badge">
              <Info size={12} /> {counts.info} note{counts.info === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <div className="checks-list">
          {sorted.map((c) => (
            <div className="check" key={c.id}>
              {c.status === "pass" ? (
                <CheckCircle2 size={15} className="pass" aria-label="Passed" />
              ) : c.status === "warn" ? (
                <AlertTriangle size={15} className="warn" aria-label="Review" />
              ) : (
                <Info size={15} className="info" aria-label="Note" />
              )}
              <div>
                <div>{c.title}</div>
                <div className="check-detail">{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
