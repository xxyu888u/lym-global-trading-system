import type { Metadata } from "next";
import EnglishAdvertise from "./english-advertise";
export const metadata: Metadata = {
 title: "Advertising and Brand Partnership Inquiry",
 description: "Apply for LYM Global advertising placements. Standard listed price: US$200 per placement per month.",
 alternates: { canonical: "/en/advertise", languages: { "zh-CN": "/advertise", "en-US": "/en/advertise" } },
 robots: { index: true, follow: true }
};
export default function EnglishAdvertisePage(){return <EnglishAdvertise/>;}
