import type { GrowthStage, YearConfig } from '../config/types';

export interface GrowthState {
  achieved: GrowthStage[];
  /** まだ出ていない演出のうち、一番近い目安 */
  next: { stage: GrowthStage; remaining: number } | null;
}

export function isAchieved(stage: GrowthStage, total: number, today: string): boolean {
  return (stage.threshold !== null && total >= stage.threshold) || today >= stage.guaranteeDate;
}

export function growthState(config: YearConfig, total: number, today: string): GrowthState {
  const achieved = config.growth.filter((s) => isAchieved(s, total, today));
  const pending = config.growth
    .filter((s) => s.threshold !== null && !isAchieved(s, total, today))
    .sort((a, b) => a.threshold! - b.threshold!);
  const n = pending[0];
  return { achieved, next: n ? { stage: n, remaining: n.threshold! - total } : null };
}
