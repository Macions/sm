import api from "@/api/axios";
import type { GameMode, ProgressionState, ScoreRecord, SkinId } from "./types";

const STORAGE_KEY = "rice_maksym_progression_v1";

export const ACHIEVEMENTS = [
	{
		id: "first_bowl",
		title: "Pierwsza miska",
		desc: "Zbierz łącznie 15 misek ryżu.",
		unlockSkin: "chef" as SkinId,
	},
	{
		id: "enemy_slayer",
		title: "Pogromca",
		desc: "Pokonaj łącznie 20 przeciwników.",
		unlockSkin: "shadow" as SkinId,
	},
	{
		id: "marathon",
		title: "Maratończyk",
		desc: "Przebiegnij łącznie 1.5 km w grze.",
		unlockSkin: "gold" as SkinId,
	},
	{
		id: "veteran",
		title: "Weteran",
		desc: "Rozegraj 5 rund.",
		unlockSkin: null,
	},
];

export const SKINS: Record<
	SkinId,
	{ label: string; hat: string; tunic: string }
> = {
	classic: { label: "Klasyczny", hat: "#d62828", tunic: "#2a6f97" },
	chef: { label: "Szef Ryżu", hat: "#ffffff", tunic: "#e63946" },
	shadow: { label: "Cień", hat: "#1e293b", tunic: "#475569" },
	gold: { label: "Złoty Maksym", hat: "#f59e0b", tunic: "#b45309" },
};

export function loadProgression(): ProgressionState {
	const fallback: ProgressionState = {
		totalBowls: 0,
		totalEnemies: 0,
		totalDistanceKm: 0,
		gamesPlayed: 0,
		bestScoreByMode: {
			campaign: 0,
			infinite: 0,
			survival: 0,
			speedrun: 0,
			treasure: 0,
			boss: 0,
		},
		bestDistanceInfinite: 0,
		bestSpeedrunSec: null,
		unlockedAchievements: [],
		unlockedSkins: ["classic"],
		selectedSkin: "classic",
		history: [],
	};
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return fallback;
		return { ...fallback, ...JSON.parse(raw) };
	} catch {
		return fallback;
	}
}

export function saveProgression(state: ProgressionState) {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
	} catch {
		// ignoruj błędy storage
	}
}

export function applyRunProgression(
	prev: ProgressionState,
	run: {
		mode: GameMode;
		score: number;
		bowls: number;
		enemies: number;
		distanceMeters: number;
		durationSec: number;
		victory: boolean;
	},
): { next: ProgressionState; newlyUnlocked: string[]; record: ScoreRecord } {
	const totalBowls = prev.totalBowls + run.bowls;
	const totalEnemies = prev.totalEnemies + run.enemies;
	const totalDistanceKm = Number(
		(prev.totalDistanceKm + run.distanceMeters / 1000).toFixed(2),
	);
	const gamesPlayed = prev.gamesPlayed + 1;

	const bestScoreByMode = {
		...prev.bestScoreByMode,
		[run.mode]: Math.max(prev.bestScoreByMode[run.mode] || 0, run.score),
	};

	const bestDistanceInfinite =
		run.mode === "infinite"
			? Math.max(prev.bestDistanceInfinite, run.distanceMeters)
			: prev.bestDistanceInfinite;

	const bestSpeedrunSec =
		run.mode === "speedrun" && run.victory
			? prev.bestSpeedrunSec === null
				? run.durationSec
				: Math.min(prev.bestSpeedrunSec, run.durationSec)
			: prev.bestSpeedrunSec;

	const unlockedAchievements = new Set(prev.unlockedAchievements);
	const unlockedSkins = new Set<SkinId>(prev.unlockedSkins);
	const newlyUnlocked: string[] = [];

	const checks: Array<[boolean, string, SkinId | null]> = [
		[totalBowls >= 15, "first_bowl", "chef"],
		[totalEnemies >= 20, "enemy_slayer", "shadow"],
		[totalDistanceKm >= 1.5, "marathon", "gold"],
		[gamesPlayed >= 5, "veteran", null],
	];

	for (const [ok, id, skin] of checks) {
		if (ok && !unlockedAchievements.has(id)) {
			unlockedAchievements.add(id);
			newlyUnlocked.push(id);
			if (skin) unlockedSkins.add(skin);
		}
	}

	let playerName = "Gracz";
	try {
		const u = JSON.parse(localStorage.getItem("user") || "{}");
		playerName = u?.name || u?.email || "Gracz";
	} catch {
		// ignoruj
	}

	const record: ScoreRecord = {
		id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
		player: playerName,
		mode: run.mode,
		score: run.score,
		distanceMeters: run.distanceMeters,
		durationSec: Number(run.durationSec.toFixed(1)),
		createdAt: new Date().toISOString().slice(0, 10),
		period: "weekly",
		verified: false,
	};

	const next: ProgressionState = {
		...prev,
		totalBowls,
		totalEnemies,
		totalDistanceKm,
		gamesPlayed,
		bestScoreByMode,
		bestDistanceInfinite,
		bestSpeedrunSec,
		unlockedAchievements: Array.from(unlockedAchievements),
		unlockedSkins: Array.from(unlockedSkins),
		history: [record, ...prev.history].slice(0, 30),
	};

	saveProgression(next);
	return { next, newlyUnlocked, record };
}

// Integracja z backendem MariaDB/MySQL + walidacja po stronie serwera
export async function submitScoreToBackend(payload: {
	mode: GameMode;
	score: number;
	distanceMeters: number;
	durationSec: number;
	bowls: number;
	enemies: number;
	nonce: string;
}): Promise<ScoreRecord | null> {
	try {
		const { data } = await api.post("/game/scores/submit", payload);
		return data?.record ?? null;
	} catch {
		return null;
	}
}

export async function fetchLeaderboardFromBackend(params: {
	mode?: GameMode | "all";
	period?: "all" | "weekly" | "monthly";
}): Promise<ScoreRecord[]> {
	try {
		const { data } = await api.get("/game/leaderboard", { params });
		return Array.isArray(data?.items) ? data.items : [];
	} catch {
		return [];
	}
}
