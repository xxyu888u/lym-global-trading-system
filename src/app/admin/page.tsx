import Link from "next/link";
import { hasAdminAccess } from "@/lib/admin-auth";

const modules = [
  { number: "01", title: "Member management", description: "Review member status and manage access. Every status change is recorded in the audit log.", state: "Server-side admin authorization" },
  { number: "02", title: "Advertising review", description: "Review incoming campaign inquiries and approve or reject submissions with an audit trail.", state: "Server-side admin authorization" },
  { number: "03", title: "Operations overview", description: "View member counts, advertising pipeline, and platform activity summaries.", state: "Protected endpoint" },
  { number: "04", title: "Revenue reporting", description: "Review reporting entries by currency and status. These records are not customer balances or withdrawable funds.", state: "Reporting only · payment verification required" },
];

export default async function Admin() {
  const authorized = await hasAdminAccess();
  if (!authorized) {
    return <main className="wrap form-wrap admin-wrap">
      <nav className="admin-nav"><Link className="brand" href="/">LYM<span>GLOBAL</span></Link><span className="admin-label">RESTRICTED AREA</span></nav>
      <div className="eyebrow" style={{ marginTop: 58 }}>ACCESS CONTROL</div>
      <h1>Administrator<br /><em>access required.</em></h1>
      <p className="admin-intro">This area is restricted to administrator accounts explicitly authorized by the server-side Clerk user-ID allowlist.</p>
      <div className="notice admin-warning"><strong>Access denied.</strong><span>Sign-in alone does not grant administrator privileges. Contact the platform owner if you require authorized access.</span></div>
      <p><Link href="/sign-in">Sign in</Link> · <Link href="/">Return to platform</Link></p>
    </main>;
  }
  return (
    <main className="wrap form-wrap admin-wrap">
      <nav className="admin-nav"><Link className="brand" href="/">LYM<span>GLOBAL</span></Link><span className="admin-label">ADMINISTRATION</span></nav>
      <div className="eyebrow" style={{ marginTop: 58 }}>CONTROL CENTER</div>
      <h1>Operations<br /><em>console.</em></h1>
      <p className="admin-intro">A central workspace for platform operations, member access, advertising review, and revenue reporting.</p>
      <div className="notice">Administrator identity verified by Clerk and the server-side allowlist.</div>
      <div className="admin-modules">{modules.map((item) => <article className="admin-module" key={item.number}><div className="admin-module-top"><span>{item.number}</span><small>{item.state}</small></div><h2>{item.title}</h2><p>{item.description}</p></article>)}</div>
      <div className="admin-footer"><span>LYM GLOBAL · INTERNAL OPERATIONS</span><Link href="/">← Return to platform</Link></div>
    </main>
  );
}
