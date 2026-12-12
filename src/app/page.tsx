import Link from "next/link";
import { AuthNav } from "@/components/auth-nav";

const features = [
  ["Global visibility", "Present your brand to a broad, international audience."],
  ["Clear placements", "Explore homepage banners, featured cards, and sponsor placements."],
  ["Human review", "Every advertising inquiry enters a review workflow before publication."],
];

export default function Home() {
  return (
    <main>
      <nav className="nav wrap">
        <Link className="brand" href="/">LYM<span>GLOBAL</span></Link>
        <div className="navlinks">
          <a href="#platform">Platform</a>
          <a href="#advertise">Advertise</a>
          <AuthNav />
        </div>
      </nav>
      <section className="hero wrap">
        <div className="eyebrow">INDEPENDENT DIGITAL PLATFORM</div>
        <h1>Make your next move<br /><em>visible to the world.</em></h1>
        <p className="lead">A growing digital destination connecting ideas, communities, and brands through a clear, curated experience.</p>
        <div className="actions">
          <a className="button primary" href="#advertise">Explore advertising</a>
          <a className="button secondary" href="#platform">Discover LYM</a>
        </div>
        <div className="hero-foot"><span>LYM GLOBAL PLATFORM</span><span>BUILDING IN PUBLIC · 01</span></div>
      </section>
      <section id="platform" className="section wrap">
        <div className="section-head">
          <div><div className="eyebrow">THE PLATFORM</div><h2>Built for discovery.<br /><em>Designed for trust.</em></h2></div>
          <p>We are starting with a focused platform experience and a transparent advertising inquiry process. New capabilities will be introduced only after testing and review.</p>
        </div>
        <div className="feature-grid">
          {features.map(([title, description], index) => (
            <article className="feature" key={title}>
              <div className="number">0{index + 1}</div><h3>{title}</h3><p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section id="advertise" className="ad-section">
        <div className="wrap ad-inner">
          <div>
            <div className="eyebrow">PARTNER WITH LYM</div><h2>Your brand.<br /><em>A bigger stage.</em></h2>
            <p>Request a placement and our team will review your campaign details. Submission does not guarantee approval or publication.</p>
            <a className="button primary" href="/advertise">Request ad placement ↗</a>
          </div>
          <div className="ad-preview">
            <div className="preview-label">AVAILABLE INVENTORY</div>
            <div className="slot large"><span>01 / HOMEPAGE</span><strong>Banner placement</strong></div>
            <div className="slot-row">
              <div className="slot"><span>02 / DISCOVERY</span><strong>Featured card</strong></div>
              <div className="slot"><span>03 / PARTNERS</span><strong>Sponsor feature</strong></div>
            </div>
          </div>
        </div>
      </section>
      <footer className="footer wrap">
        <Link className="brand" href="/">LYM<span>GLOBAL</span></Link>
        <span>© {new Date().getFullYear()} LYM Global. All rights reserved.</span>
        <span>Advertising inquiries are subject to review.</span>
      </footer>
    </main>
  );
}
