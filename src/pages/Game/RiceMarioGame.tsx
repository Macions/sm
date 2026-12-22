import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { retroAudio } from "./engine/audio";
import {
	JUMP_BUFFER_TIME,
	RiceMaksymEngine,
	VIRTUAL_H,
	VIRTUAL_W,
} from "./engine/engine";
import {
	ACHIEVEMENTS,
	applyRunProgression,
	fetchLeaderboardFromBackend,
	loadProgression,
	SKINS,
	submitScoreToBackend,
} from "./engine/progression";
import { renderGameScene } from "./engine/renderer";
import type {
	ActiveTab,
	GameMode,
	GameSnapshot,
	ProgressionState,
	ScoreRecord,
	SkinId,
} from "./engine/types";
import "./RiceMarioGame.css";

const MODE_INFO: Array<{ id: GameMode; title: string; desc: string }> = [
	{ id: "campaign", title: "Campaign", desc: "Poziom, checkpointy i sekrety" },
	{ id: "infinite", title: "Infinite", desc: "Biomy, proceduralny generator" },
	{ id: "survival", title: "Survival", desc: "Rosnące fale przeciwników" },
	{ id: "speedrun", title: "Speedrun", desc: "Wyścig z czasem do mety" },
	{ id: "treasure", title: "Treasure Hunt", desc: "Ukryte skarby i miski" },
	{ id: "boss", title: "Boss Fight", desc: "Pojedynek z bossem" },
];

export const RiceMarioGame: React.FC = () => {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const engineRef = useRef<RiceMaksymEngine | null>(null);
	if (!engineRef.current) engineRef.current = new RiceMaksymEngine();

	const keysRef = useRef({
		left: false,
		right: false,
		jump: false,
		crouch: false,
	});
	const submittedRunRef = useRef(false);

	const [tab, setTab] = useState<ActiveTab>("game");
	const [selectedMode, setSelectedMode] = useState<GameMode>("campaign");
	const [progression, setProgression] = useState<ProgressionState>(() =>
		loadProgression(),
	);
	const [leaderboard, setLeaderboard] = useState<ScoreRecord[]>([]);
	const [boardMode, setBoardMode] = useState<GameMode | "all">("all");
	const [boardPeriod, setBoardPeriod] = useState<"all" | "weekly" | "monthly">(
		"all",
	);

	const [snap, setSnap] = useState<GameSnapshot>(() =>
		engineRef.current!.getSnapshot(),
	);

	const finalizeRunIfNeeded = useCallback((current: GameSnapshot) => {
		if (submittedRunRef.current) return;
		if (current.status !== "gameover" && current.status !== "victory") return;
		submittedRunRef.current = true;

		setProgression((prev) => {
			const { next, newlyUnlocked, record } = applyRunProgression(prev, {
				mode: current.mode,
				score: current.score,
				bowls: current.bowlsCollected,
				enemies: current.enemiesDefeated,
				distanceMeters: current.distanceMeters,
				durationSec: current.elapsedSec,
				victory: current.status === "victory",
			});

			const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
			submitScoreToBackend({
				mode: current.mode,
				score: current.score,
				distanceMeters: current.distanceMeters,
				durationSec: current.elapsedSec,
				bowls: current.bowlsCollected,
				enemies: current.enemiesDefeated,
				nonce,
			}).then((verified) => {
				if (verified) {
					setLeaderboard((rows) => [verified, ...rows]);
				}
			});

			setSnap((s) => ({ ...s, newlyUnlocked }));
			setLeaderboard((rows) => [record, ...rows]);
			return next;
		});
	}, []);

	const startMode = useCallback((mode: GameMode) => {
		submittedRunRef.current = false;
		setSelectedMode(mode);
		setTab("game");
		const eng = engineRef.current!;
		eng.reset(mode, "playing");
		retroAudio.startBgm();
		setSnap(eng.getSnapshot());
	}, []);

	const togglePause = useCallback(() => {
		const eng = engineRef.current!;
		if (eng.status === "playing") {
			eng.status = "paused";
			retroAudio.stopBgm();
		} else if (eng.status === "paused") {
			eng.status = "playing";
			retroAudio.startBgm();
		}
		setSnap(eng.getSnapshot());
	}, []);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (
				["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)
			) {
				e.preventDefault();
			}
			const k = e.key.toLowerCase();
			if (k === "arrowleft" || k === "a") keysRef.current.left = true;
			if (k === "arrowright" || k === "d") keysRef.current.right = true;
			if (k === "arrowdown" || k === "s") keysRef.current.crouch = true;
			if (k === "arrowup" || k === "w" || e.key === " ") {
				if (!keysRef.current.jump && engineRef.current) {
					engineRef.current.player.jumpBufferTimer = JUMP_BUFFER_TIME;
				}
				keysRef.current.jump = true;
			}
			if (k === "p" || k === "escape") togglePause();
		};
		const onKeyUp = (e: KeyboardEvent) => {
			const k = e.key.toLowerCase();
			if (k === "arrowleft" || k === "a") keysRef.current.left = false;
			if (k === "arrowright" || k === "d") keysRef.current.right = false;
			if (k === "arrowdown" || k === "s") keysRef.current.crouch = false;
			if (k === "arrowup" || k === "w" || e.key === " ")
				keysRef.current.jump = false;
		};
		window.addEventListener("keydown", onKeyDown, { passive: false });
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			retroAudio.stopBgm();
		};
	}, [togglePause]);

	useEffect(() => {
		if (tab !== "leaderboard") return;
		fetchLeaderboardFromBackend({ mode: boardMode, period: boardPeriod }).then(
			(remote) => {
				if (remote.length > 0) setLeaderboard(remote);
			},
		);
	}, [tab, boardMode, boardPeriod]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let rafId = 0;
		let last = performance.now();
		let hudSyncTimer = 0;

		const loop = (now: number) => {
			const rawDt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const eng = engineRef.current!;

			eng.update(rawDt, keysRef.current);
			renderGameScene(ctx, VIRTUAL_W, VIRTUAL_H, {
				time: eng.time,
				cameraX: eng.cameraX,
				levelWidth: eng.level.levelWidth,
				biome: eng.level.biome,
				weather: eng.weather,
				skin: progression.selectedSkin,
				starActive: eng.buffs.starTimer > 0,
				shieldActive: eng.buffs.shield,
				player: eng.player,
				blocks: eng.level.blocks,
				bowls: eng.level.bowls,
				walkers: eng.level.walkers,
				flyers: eng.level.flyers,
				projectiles: eng.projectiles,
				rocks: eng.level.rocks,
				movingPlatforms: eng.level.movingPlatforms,
				springs: eng.level.springs,
				crumbles: eng.level.crumbles,
				powerUps: eng.level.powerUps,
				checkpoints: eng.level.checkpoints,
				boss: eng.level.boss,
				trails: eng.trails,
				particles: eng.particles,
				callouts: eng.callouts,
			});

			hudSyncTimer += rawDt;
			if (hudSyncTimer >= 0.1) {
				hudSyncTimer = 0;
				const nextSnap = eng.getSnapshot();
				setSnap(nextSnap);
				if (nextSnap.status === "gameover" || nextSnap.status === "victory") {
					finalizeRunIfNeeded(nextSnap);
				}
			}

			rafId = requestAnimationFrame(loop);
		};

		rafId = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(rafId);
	}, [progression.selectedSkin, finalizeRunIfNeeded]);

	const filteredLeaderboard = useMemo(() => {
		const combined = [...leaderboard, ...progression.history];
		const unique = new Map<string, ScoreRecord>();
		for (const row of combined) unique.set(row.id, row);
		return Array.from(unique.values())
			.filter((r) => (boardMode === "all" ? true : r.mode === boardMode))
			.filter((r) => (boardPeriod === "all" ? true : r.period === boardPeriod))
			.sort((a, b) => b.score - a.score)
			.slice(0, 20);
	}, [leaderboard, progression.history, boardMode, boardPeriod]);

	const bindControl = (key: keyof typeof keysRef.current) => ({
		onPointerDown: () => {
			if (key === "jump" && engineRef.current) {
				engineRef.current.player.jumpBufferTimer = JUMP_BUFFER_TIME;
			}
			keysRef.current[key] = true;
		},
		onPointerUp: () => {
			keysRef.current[key] = false;
		},
		onPointerLeave: () => {
			keysRef.current[key] = false;
		},
	});

	const selectSkin = (skin: SkinId) => {
		if (!progression.unlockedSkins.includes(skin)) return;
		setProgression((prev) => ({ ...prev, selectedSkin: skin }));
	};

	return (
		<div className="rice-game-shell">
			<div className="rice-top-bar">
				<div className="rice-brand">RICE MAKSYM</div>
				<div className="rice-tabs">
					<button
						type="button"
						className={`pixel-btn small ${tab === "game" ? "active" : "secondary"}`}
						onClick={() => setTab("game")}
					>
						GRA
					</button>
					<button
						type="button"
						className={`pixel-btn small ${tab === "leaderboard" ? "active" : "secondary"}`}
						onClick={() => setTab("leaderboard")}
					>
						RANKING
					</button>
					<button
						type="button"
						className={`pixel-btn small ${tab === "achievements" ? "active" : "secondary"}`}
						onClick={() => setTab("achievements")}
					>
						OSIĄGNIĘCIA
					</button>
				</div>
			</div>

			{tab === "game" && (
				<>
					<div className="rice-hud">
						<div className="hud-group">
							<div className="hud-item">TRYB: {snap.mode.toUpperCase()}</div>
							<div className="hud-item">
								MISKI: {snap.bowlsCollected}/{snap.totalBowls}
							</div>
							<div className="hud-item">PUNKTY: {snap.score}</div>
							<div className="hud-item hud-combo">
								COMBO: {snap.combo} (x{snap.multiplier})
							</div>
							<div className="hud-item">DYSTANS: {snap.distanceMeters}m</div>
							<div className="hud-item">CZAS: {snap.elapsedSec}s</div>
							<div className="hud-item">
								ŻYCIA: {"♥".repeat(Math.max(0, snap.lives))}
							</div>
						</div>
						<div className="hud-group">
							<div className="hud-buffs">
								{snap.buffs.shield && <span className="buff-pill">TARCZA</span>}
								{snap.buffs.starTimer > 0 && (
									<span className="buff-pill">
										GWIAZDA {snap.buffs.starTimer.toFixed(1)}s
									</span>
								)}
								{snap.buffs.magnetTimer > 0 && (
									<span className="buff-pill">
										MAGNES {snap.buffs.magnetTimer.toFixed(1)}s
									</span>
								)}
								{snap.buffs.clockTimer > 0 && (
									<span className="buff-pill">
										ZEGAR {snap.buffs.clockTimer.toFixed(1)}s
									</span>
								)}
							</div>
							<button
								type="button"
								className="pixel-btn small"
								onClick={togglePause}
							>
								{snap.status === "paused" ? "WZNÓW" : "PAUZA"}
							</button>
						</div>
					</div>

					<div
						className={`canvas-frame ${engineRef.current.shakeTimer > 0 ? "shake" : ""}`}
					>
						<canvas
							ref={canvasRef}
							width={VIRTUAL_W}
							height={VIRTUAL_H}
							className="pixel-canvas"
						/>

						{snap.status === "menu" && (
							<div className="overlay-box">
								<h1>RICE MAKSYM</h1>
								<p>
									A/D lub ←/→: bieg · W/Spacja/↑: skok · S/↓: kucanie · P/Esc:
									pauza
								</p>
								<div className="mode-grid">
									{MODE_INFO.map((m) => (
										<button
											key={m.id}
											type="button"
											className={`mode-card ${selectedMode === m.id ? "active" : ""}`}
											onClick={() => setSelectedMode(m.id)}
										>
											<strong>{m.title}</strong>
											<span>{m.desc}</span>
										</button>
									))}
								</div>
								<div className="skin-row">
									{(Object.keys(SKINS) as SkinId[]).map((skinId) => {
										const unlocked = progression.unlockedSkins.includes(skinId);
										return (
											<button
												key={skinId}
												type="button"
												disabled={!unlocked}
												className={`pixel-btn small ${progression.selectedSkin === skinId ? "active" : "secondary"}`}
												onClick={() => selectSkin(skinId)}
											>
												{SKINS[skinId].label} {unlocked ? "" : "(ZABL.)"}
											</button>
										);
									})}
								</div>
								<button
									type="button"
									className="pixel-btn"
									onClick={() => startMode(selectedMode)}
								>
									START ({selectedMode.toUpperCase()})
								</button>
							</div>
						)}

						{snap.status === "paused" && (
							<div className="overlay-box">
								<h2>PAUZA</h2>
								<button
									type="button"
									className="pixel-btn"
									onClick={togglePause}
								>
									GRAJ DALEJ
								</button>
							</div>
						)}

						{(snap.status === "gameover" || snap.status === "victory") && (
							<div className="overlay-box">
								<h2>
									{snap.status === "victory" ? "UKOŃCZONO!" : "KONIEC GRY"}
								</h2>
								<p>
									Tryb: {snap.mode} · Punkty: {snap.score} · Dystans:{" "}
									{snap.distanceMeters}m · Czas: {snap.elapsedSec}s
								</p>
								<p>
									Miski: {snap.bowlsCollected}/{snap.totalBowls} · Monety:{" "}
									{snap.coins} · Pokonani: {snap.enemiesDefeated}
								</p>
								<div className="skin-row">
									<button
										type="button"
										className="pixel-btn"
										onClick={() => startMode(snap.mode)}
									>
										ZAGRAJ PONOWNIE
									</button>
									<button
										type="button"
										className="pixel-btn secondary"
										onClick={() => setTab("leaderboard")}
									>
										RANKING
									</button>
								</div>
							</div>
						)}
					</div>

					<div className="touch-controls">
						<div className="touch-group">
							<button
								type="button"
								className="pixel-btn pad"
								{...bindControl("left")}
							>
								←
							</button>
							<button
								type="button"
								className="pixel-btn pad"
								{...bindControl("right")}
							>
								→
							</button>
							<button
								type="button"
								className="pixel-btn pad"
								{...bindControl("crouch")}
							>
								KUCAJ
							</button>
						</div>
						<button
							type="button"
							className="pixel-btn pad jump"
							{...bindControl("jump")}
						>
							SKOK
						</button>
					</div>
				</>
			)}

			{tab === "leaderboard" && (
				<div className="panel-card">
					<h2>RANKING I STATYSTYKI</h2>
					<div className="stats-grid">
						<div className="stat-box">
							Rekord Infinite:{" "}
							<strong>{progression.bestDistanceInfinite}m</strong>
						</div>
						<div className="stat-box">
							Najlepszy Speedrun:{" "}
							<strong>
								{progression.bestSpeedrunSec
									? `${progression.bestSpeedrunSec}s`
									: "-"}
							</strong>
						</div>
						<div className="stat-box">
							Łącznie misek: <strong>{progression.totalBowls}</strong>
						</div>
						<div className="stat-box">
							Łącznie wrogów: <strong>{progression.totalEnemies}</strong>
						</div>
					</div>
					<div className="rice-tabs">
						{(["all", "campaign", "infinite", "speedrun"] as const).map((m) => (
							<button
								key={m}
								type="button"
								className={`pixel-btn small ${boardMode === m ? "active" : "secondary"}`}
								onClick={() => setBoardMode(m)}
							>
								{m.toUpperCase()}
							</button>
						))}
						{(["all", "weekly", "monthly"] as const).map((p) => (
							<button
								key={p}
								type="button"
								className={`pixel-btn small ${boardPeriod === p ? "active" : "secondary"}`}
								onClick={() => setBoardPeriod(p)}
							>
								{p.toUpperCase()}
							</button>
						))}
					</div>
					<table className="leaderboard-table">
						<thead>
							<tr>
								<th>Gracz</th>
								<th>Tryb</th>
								<th>Punkty</th>
								<th>Dystans</th>
								<th>Czas</th>
								<th>Data</th>
								<th>Weryfikacja</th>
							</tr>
						</thead>
						<tbody>
							{filteredLeaderboard.map((r) => (
								<tr key={r.id}>
									<td>{r.player}</td>
									<td>{r.mode}</td>
									<td>{r.score}</td>
									<td>{r.distanceMeters}m</td>
									<td>{r.durationSec}s</td>
									<td>{r.createdAt}</td>
									<td>{r.verified ? "Serwer OK" : "Lokalny"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{tab === "achievements" && (
				<div className="panel-card">
					<h2>OSIĄGNIĘCIA I PROGRESJA</h2>
					<div className="stats-grid">
						<div className="stat-box">
							Dystans łącznie: <strong>{progression.totalDistanceKm} km</strong>
						</div>
						<div className="stat-box">
							Rozegrane rundy: <strong>{progression.gamesPlayed}</strong>
						</div>
						<div className="stat-box">
							Odblokowane skórki:{" "}
							<strong>{progression.unlockedSkins.length}/4</strong>
						</div>
					</div>
					<div className="stats-grid">
						{ACHIEVEMENTS.map((a) => {
							const done = progression.unlockedAchievements.includes(a.id);
							return (
								<div key={a.id} className="stat-box">
									<strong>
										{done ? "★ " : "☆ "}
										{a.title}
									</strong>
									<p>{a.desc}</p>
									<span>{done ? "Odblokowane" : "W toku"}</span>
								</div>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);
};

export default RiceMarioGame;
