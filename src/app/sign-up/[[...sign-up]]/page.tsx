import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return <main className="wrap form-wrap"><div className="eyebrow">LYM GLOBAL / ACCOUNT</div><h1>Create <em>account.</em></h1><SignUp /></main>;
}
