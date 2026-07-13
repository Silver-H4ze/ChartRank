"use client";
import Game from "@/components/Game";
import { dailySeed, challengeId, challengeNum } from "@/lib/seed";

export default function DailyPage() {
  const id = challengeId();
  return <Game mode="daily" seed={dailySeed(id)} challengeId={id} challengeNum={challengeNum(id)} />;
}
