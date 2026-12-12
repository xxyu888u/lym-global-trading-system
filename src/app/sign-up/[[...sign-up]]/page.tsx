import Link from "next/link";

export default function SignUpPage() {
  return <main className="wrap form-wrap">
    <div className="eyebrow">LYM GLOBAL / ACCOUNT</div>
    <h1>Create <em>account.</em></h1>
    <p className="admin-intro">New account registration will open after the authentication service passes verification.</p>
    <p><Link href="/">Return to LYM Global</Link></p>
  </main>;
}
