import type { Metadata } from "next";
import { Suspense } from "react";
import { CaptureView } from "@/features/capture/CaptureView";

export const metadata: Metadata = { title: "Capture" };

export default function CapturePage() {
  return <Suspense><CaptureView /></Suspense>;
}
