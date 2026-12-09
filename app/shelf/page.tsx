import type { Metadata } from "next";
import Shelf from "../../components/Shelf";

export const metadata: Metadata = {
  title: "What's left on the shelves · LaluanIQ",
  description: "Browse product counts by category and vendor. Sample market figures are clearly separated from LaluanIQ's simulated launch stock forecast.",
};

export default function ShelfPage() {
  return <Shelf />;
}
