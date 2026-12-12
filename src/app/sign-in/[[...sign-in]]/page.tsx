import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return <main className="wrap form-wrap"><div className="eyebrow">LYM GLOBAL / ACCOUNT</div><h1>Sign <em>in.</em></h1><SignIn /></main>;
}
