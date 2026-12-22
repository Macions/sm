import { GROUND_Y } from "./levelGenerator";
import { SKINS } from "./progression";
import type {
	BiomeId,
	BlockObstacle,
	BossEntity,
	Checkpoint,
	CrumblePlatform,
	FallingRock,
	FloatingCallout,
	FlyerEnemy,
	MovingPlatform,
	Particle,
	PlayerState,
	PowerUpItem,
	Projectile,
	RiceBowl,
	SkinId,
	SpringPad,
	TrailPoint,
	WalkerEnemy,
	WeatherType,
} from "./types";

const BIOME_COLORS: Record<
	BiomeId,
	{
		skyTop: string;
		skyBottom: string;
		groundTop: string;
		groundBody: string;
		block: string;
	}
> = {
	forest: {
		skyTop: "#38bdf8",
		skyBottom: "#e0f2fe",
		groundTop: "#588157",
		groundBody: "#3a5a40",
		block: "#8d5b4c",
	},
	cave: {
		skyTop: "#334155",
		skyBottom: "#64748b",
		groundTop: "#475569",
		groundBody: "#1e293b",
		block: "#64748b",
	},
	city: {
		skyTop: "#1e1b4b",
		skyBottom: "#4338ca",
		groundTop: "#475569",
		groundBody: "#0f172a",
		block: "#334155",
	},
	lava: {
		skyTop: "#7f1d1d",
		skyBottom: "#f97316",
		groundTop: "#991b1b",
		groundBody: "#450a0a",
		block: "#5c3a30",
	},
};

export function renderGameScene(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	state: {
		time: number;
		cameraX: number;
		levelWidth: number;
		biome: BiomeId;
		weather: WeatherType;
		skin: SkinId;
		starActive: boolean;
		shieldActive: boolean;
		player: PlayerState;
		blocks: BlockObstacle[];
		bowls: RiceBowl[];
		walkers: WalkerEnemy[];
		flyers: FlyerEnemy[];
		projectiles: Projectile[];
		rocks: FallingRock[];
		movingPlatforms: MovingPlatform[];
		springs: SpringPad[];
		crumbles: CrumblePlatform[];
		powerUps: PowerUpItem[];
		checkpoints: Checkpoint[];
		boss: BossEntity | null;
		trails: TrailPoint[];
		particles: Particle[];
		callouts: FloatingCallout[];
	},
) {
	ctx.imageSmoothingEnabled = false;
	const colors = BIOME_COLORS[state.biome];

	// Cykl dnia i nocy nakładany na niebo
	const dayCycle = (Math.sin(state.time * 0.08) + 1) * 0.5;
	const skyGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
	skyGrad.addColorStop(0, colors.skyTop);
	skyGrad.addColorStop(1, colors.skyBottom);
	ctx.fillStyle = skyGrad;
	ctx.fillRect(0, 0, w, h);

	if (dayCycle > 0.65) {
		ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
		ctx.fillRect(0, 0, w, GROUND_Y);
	}

	ctx.save();
	ctx.translate(-Math.round(state.cameraX), 0);

	// Checkpointy i meta
	for (const cp of state.checkpoints) {
		ctx.fillStyle = "#e2e8f0";
		ctx.fillRect(cp.x, GROUND_Y - 54, 4, 54);
		ctx.fillStyle = cp.reached ? "#22c55e" : "#f59e0b";
		ctx.fillRect(cp.x + 4, GROUND_Y - 54, 18, 12);
	}

	if (!state.boss) {
		const goalX = state.levelWidth - 48;
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(goalX, GROUND_Y - 96, 5, 96);
		ctx.fillStyle = "#f59e0b";
		ctx.fillRect(goalX + 5, GROUND_Y - 96, 26, 18);
	}

	// Bloki i sekretne przejścia
	for (const b of state.blocks) {
		if (b.kind === "secret-wall" && b.revealed) {
			ctx.fillStyle = "rgba(255,255,255,0.22)";
			ctx.fillRect(b.x, b.y, b.w, b.h);
			continue;
		}
		ctx.fillStyle = colors.block;
		ctx.fillRect(b.x, b.y, b.w, b.h);
		ctx.fillStyle = "#e2e8f0";
		ctx.fillRect(b.x, b.y, b.w, 3);
		if (b.kind === "low-ceiling") {
			ctx.fillStyle = "#facc15";
			for (let sx = b.x + 4; sx < b.x + b.w - 4; sx += 16) {
				ctx.fillRect(sx, b.y + b.h - 5, 8, 3);
			}
		}
	}

	// Ruchome platformy
	for (const mp of state.movingPlatforms) {
		ctx.fillStyle = "#0284c7";
		ctx.fillRect(mp.x, mp.y, mp.w, mp.h);
		ctx.fillStyle = "#bae6fd";
		ctx.fillRect(mp.x, mp.y, mp.w, 3);
	}

	// Znikające platformy
	for (const cp of state.crumbles) {
		if (cp.state === "gone") continue;
		const jitter = cp.state === "shaking" ? (Math.random() - 0.5) * 4 : 0;
		ctx.fillStyle = cp.state === "shaking" ? "#ef4444" : "#d97706";
		ctx.fillRect(cp.x + jitter, cp.y, cp.w, cp.h);
	}

	// Sprężyny
	for (const sp of state.springs) {
		const compress = sp.animTimer > 0 ? 4 : 0;
		ctx.fillStyle = "#22c55e";
		ctx.fillRect(sp.x, sp.y + compress, sp.w, sp.h - compress);
		ctx.fillStyle = "#fef08a";
		ctx.fillRect(sp.x, sp.y + compress, sp.w, 3);
	}

	// Ostrzeżenia i spadające kamienie
	for (const r of state.rocks) {
		if (!r.active) continue;
		if (!r.triggered && Math.floor(state.time * 10) % 2 === 0) {
			ctx.fillStyle = "#ef4444";
			ctx.fillRect(r.x + 4, 18, 14, 14);
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(r.x + 9, 21, 4, 7);
		}
		ctx.fillStyle = "#475569";
		ctx.fillRect(r.x, r.y, r.w, r.h);
	}

	// Miski ryżu
	for (const bowl of state.bowls) {
		if (bowl.collected) continue;
		const py = Math.round(bowl.y + Math.sin(state.time * 4 + bowl.phase) * 3);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(bowl.x - 6, py - 10, 12, 6);
		ctx.fillStyle = bowl.secret ? "#f59e0b" : "#e63946";
		ctx.fillRect(bowl.x - 8, py - 4, 16, 8);
	}

	// Power-upy
	const buffColor: Record<PowerUpItem["kind"], string> = {
		coin: "#facc15",
		heart: "#ef4444",
		shield: "#0ea5e9",
		star: "#a855f7",
		magnet: "#ec4899",
		clock: "#10b981",
	};
	for (const item of state.powerUps) {
		if (item.collected) continue;
		const py = Math.round(item.y + Math.sin(state.time * 5 + item.phase) * 4);
		ctx.fillStyle = buffColor[item.kind];
		ctx.fillRect(item.x - 7, py - 7, 14, 14);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(item.x - 3, py - 3, 4, 4);
	}

	// Chodzący przeciwnicy
	for (const e of state.walkers) {
		if (!e.alive) continue;
		ctx.fillStyle = e.shooter ? "#be123c" : "#6d597a";
		ctx.fillRect(e.x, e.y + 4, e.w, e.h - 4);
		ctx.fillStyle = "#ffbe0b";
		ctx.fillRect(e.x + 4, e.y + 9, 4, 4);
		ctx.fillRect(e.x + 14, e.y + 9, 4, 4);
	}

	// Latający przeciwnicy (sinusoida)
	for (const f of state.flyers) {
		if (!f.alive) continue;
		ctx.fillStyle = "#9333ea";
		ctx.fillRect(f.x, f.y, f.w, f.h);
		ctx.fillStyle = "#fde047";
		ctx.fillRect(f.x + 2, f.y - 4, 6, 4);
		ctx.fillRect(f.x + 16, f.y - 4, 6, 4);
	}

	// Boss
	if (state.boss && state.boss.active) {
		const b = state.boss;
		ctx.fillStyle = "#991b1b";
		ctx.fillRect(b.x, b.y, b.w, b.h);
		ctx.fillStyle = "#facc15";
		ctx.fillRect(b.x + 10, b.y + 18, 12, 10);
		ctx.fillRect(b.x + 44, b.y + 18, 12, 10);
		// Pasek HP bossa
		ctx.fillStyle = "#0f172a";
		ctx.fillRect(b.x - 6, b.y - 14, b.w + 12, 8);
		ctx.fillStyle = "#ef4444";
		ctx.fillRect(
			b.x - 4,
			b.y - 12,
			((b.w + 8) * Math.max(0, b.hp)) / b.maxHp,
			4,
		);
	}

	// Pociski
	for (const pr of state.projectiles) {
		ctx.fillStyle = pr.fromBoss ? "#f97316" : "#fb7185";
		ctx.fillRect(pr.x - 4, pr.y - 4, 8, 8);
	}

	// Ślady postaci
	for (const tr of state.trails) {
		ctx.fillStyle = `rgba(255, 255, 255, ${tr.alpha * 0.35})`;
		ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
	}

	// Gracz
	const p = state.player;
	const skin = SKINS[state.skin];
	if (!(p.invulnTimer > 0 && Math.floor(p.invulnTimer * 16) % 2 === 0)) {
		ctx.fillStyle = state.starActive ? "#fde047" : skin.hat;
		ctx.fillRect(p.x + 2, p.y, p.w - 4, 6);
		ctx.fillStyle = "#f4c095";
		ctx.fillRect(p.x + 2, p.y + 6, p.w - 4, 8);
		ctx.fillStyle = skin.tunic;
		ctx.fillRect(p.x, p.y + 14, p.w, p.h - 14);

		if (state.shieldActive) {
			ctx.strokeStyle = "#0ea5e9";
			ctx.lineWidth = 2;
			ctx.strokeRect(p.x - 4, p.y - 4, p.w + 8, p.h + 8);
		}
	}

	// Cząsteczki
	for (const pt of state.particles) {
		ctx.fillStyle = pt.color;
		ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
	}

	// Komunikaty NICE! / GREAT! / PERFECT!
	for (const c of state.callouts) {
		ctx.font = "bold 12px monospace";
		ctx.fillStyle = "#0f172a";
		ctx.fillText(c.text, Math.round(c.x) + 1, Math.round(c.y) + 1);
		ctx.fillStyle = c.color;
		ctx.fillText(c.text, Math.round(c.x), Math.round(c.y));
	}

	ctx.restore();

	// Ziemia
	ctx.fillStyle = colors.groundTop;
	ctx.fillRect(0, GROUND_Y, w, 8);
	ctx.fillStyle = colors.groundBody;
	ctx.fillRect(0, GROUND_Y + 8, w, h - GROUND_Y - 8);

	// Pogoda
	if (state.weather === "rain") {
		ctx.fillStyle = "rgba(186, 230, 253, 0.55)";
		for (let i = 0; i < 45; i++) {
			const rx = (i * 37 + state.time * 260) % w;
			const ry = (i * 29 + state.time * 420) % GROUND_Y;
			ctx.fillRect(rx, ry, 2, 10);
		}
	} else if (state.weather === "snow") {
		ctx.fillStyle = "#ffffff";
		for (let i = 0; i < 35; i++) {
			const sx = (i * 43 + Math.sin(state.time + i) * 20) % w;
			const sy = (i * 23 + state.time * 75) % GROUND_Y;
			ctx.fillRect(sx, sy, 4, 4);
		}
	} else if (state.weather === "fog") {
		ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
		ctx.fillRect(0, GROUND_Y - 52, w, 52);
	}
}
