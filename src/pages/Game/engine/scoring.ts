export interface ComboState {
	combo: number;
	streakTimer: number;
	multiplier: 1 | 2 | 3 | 4;
}

export function computeMultiplier(combo: number): 1 | 2 | 3 | 4 {
	if (combo >= 12) return 4;
	if (combo >= 7) return 3;
	if (combo >= 3) return 2;
	return 1;
}

export function awardActionPoints(
	basePoints: number,
	state: ComboState,
): { points: number; next: ComboState; callout: string | null } {
	const nextCombo = state.combo + 1;
	const nextMultiplier = computeMultiplier(nextCombo);
	const streakBonus = nextCombo % 5 === 0 ? 150 : 0;
	const points = basePoints * nextMultiplier + streakBonus;

	let callout: string | null = null;
	if (nextMultiplier === 4 || streakBonus > 0) callout = "PERFECT!";
	else if (nextMultiplier === 3) callout = "GREAT!";
	else if (nextMultiplier === 2) callout = "NICE!";

	return {
		points,
		next: { combo: nextCombo, streakTimer: 4.5, multiplier: nextMultiplier },
		callout,
	};
}

export function resetComboOnHit(): ComboState {
	return { combo: 0, streakTimer: 0, multiplier: 1 };
}
