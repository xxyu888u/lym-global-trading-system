import Link from "next/link";

export default function SignInPage() {
  return <main className="wrap form-wrap">
    <div className="eyebrow">LYM GLOBAL / ACCOUNT</div>
    <h1>Sign <em>in.</em></h1>
    <p className="admin-intro">Account access is temporarily being configured. The public LYM platform remains available.</p>
    <p><Link href="/">Return to LYM Global</Link></p>
  </main>;
}
