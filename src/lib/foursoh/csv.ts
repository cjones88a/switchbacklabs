import { csvCell } from "./format";
import { scoreSeries, type ScoreInput } from "./scoring";
import { STAGE_ORDER } from "./stages";

export function leaderboardCsv(rows: ScoreInput[]): string {
  const scored = scoreSeries(rows);
  const header = [
    "section",
    "rank",
    "display_name",
    "division",
    "stages_completed",
    "counted_seconds",
    "bonus_seconds",
    "total_seconds",
    "all_four",
    ...STAGE_ORDER.map((stage) => `${stage}_seconds`),
  ];
  const lines = [header.join(",")];
  const push = (section: string, rank: number | null, standing: (typeof scored.qualified)[number]) => {
    const byStage = new Map(standing.times.map((stage) => [stage.stageKey, stage.elapsedSeconds]));
    lines.push(
      [
        csvCell(section),
        rank == null ? "" : String(rank),
        csvCell(standing.displayName),
        csvCell(standing.division),
        String(standing.stageCount),
        String(standing.countedSeconds),
        String(standing.bonusSeconds),
        String(standing.totalSeconds),
        standing.allFour ? "yes" : "no",
        ...STAGE_ORDER.map((stage) => (byStage.has(stage) ? String(byStage.get(stage)) : "")),
      ].join(",")
    );
  };
  scored.qualified.forEach((standing, index) => push("qualified", index + 1, standing));
  scored.inProgress.forEach((standing) => push("in_progress", null, standing));
  return `${lines.join("\n")}\n`;
}
