"use client";
import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

const Game = dynamic(() => import("@/components/Game"), { ssr: false });

function TrainingGame() {
  const params = useSearchParams();
  const seedNum = Number(params.get("seed"));
  const seed = Number.isInteger(seedNum) && seedNum > 0 ? seedNum : undefined;
  return <Game mode="training" seed={seed} />;
}

export default function TrainingPage() {
  return (
    <Suspense fallback={null}>
      <TrainingGame />
    </Suspense>
  );
}
