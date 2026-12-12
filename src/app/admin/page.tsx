import Link from "next/link";

const modules = [
  { number: "01", title: "Member management", description: "Review member status and manage access. Every status change is recorded in the audit log.", state: "API ready · authentication pending" },
  { number: "02", title: "Advertising review", description: "Review incoming campaign inquiries and approve or reject submissions with an audit trail.", state: "API ready · authentication pending" },
  { number: "03", title: "Operations overview", description: "View member counts, advertising pipeline, and platform activity summaries.", state: "Protected endpoint · authentication pending" },
  { number: "04", title: "Revenue reporting", description: "Review reporting entries by currency and status. These records are not customer balances or withdrawable funds.", state: "Reporting schema ready · payment verification required" },
];

export default function Admin() {
  return (
    <main className="wrap form-wrap admin-wrap">
      <nav className="admin-nav">
        <Link className="brand" href="/">LYM<span>GLOBAL</span></Link>
        <span className="admin-label">ADMINISTRATION</span>
      </nav>
      <div className="eyebrow" style={{ marginTop: 58 }}>CONTROL CENTER / PREVIEW</div>
      <h1>Operations<br /><em>console.</em></h1>
      <p className="admin-intro">A central workspace for platform operations, member access, advertising review, and revenue reporting.</p>
      <div className="notice admin-warning">
        <strong>Restricted preview — administrator sign-in is not enabled.</strong>
        <span>Operational data and actions remain unavailable until a trusted identity provider, server-side sessions, role-based authorization, and multi-factor authentication are configured. No shared admin secret is stored or requested in this page.</span>
      </div>
      <section className="admin-modules" aria-label="Administration modules">
        {modules.map((item) => (
          <article className="admin-module" key={item.number}>
            <div className="admin-module-top"><span>{item.number}</span><small>{item.state}</small></div>
            <h2>{item.title}</h2>
            <p>{item.description}</p>
          </article>
        ))}
      </section>
      <div className="admin-footer"><span>LYM GLOBAL · INTERNAL OPERATIONS</span><Link href="/">← Return to platform</Link></div>
    </main>
  );
}
