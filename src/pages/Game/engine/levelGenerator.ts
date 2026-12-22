import type {
	BiomeId,
	BlockObstacle,
	BossEntity,
	Checkpoint,
	CrumblePlatform,
	FallingRock,
	FlyerEnemy,
	GameMode,
	MovingPlatform,
	PowerUpItem,
	RiceBowl,
	SpringPad,
	WalkerEnemy,
} from "./types";

export const GROUND_Y = 224;

export interface LevelBundle {
	levelWidth: number;
	biome: BiomeId;
	blocks: BlockObstacle[];
	bowls: RiceBowl[];
	walkers: WalkerEnemy[];
	flyers: FlyerEnemy[];
	rocks: FallingRock[];
	movingPlatforms: MovingPlatform[];
	springs: SpringPad[];
	crumbles: CrumblePlatform[];
	powerUps: PowerUpItem[];
	checkpoints: Checkpoint[];
	boss: BossEntity | null;
}

export function createLevelBundle(mode: GameMode): LevelBundle {
	const biome: BiomeId =
		mode === "boss" ? "lava" : mode === "treasure" ? "city" : "forest";

	if (mode === "boss") {
		return {
			levelWidth: 960,
			biome,
			blocks: [{ x: 260, y: GROUND_Y - 56, w: 110, h: 16, kind: "wall" }],
			bowls: [
				{
					id: 1,
					x: 315,
					y: GROUND_Y - 76,
					baseY: GROUND_Y - 76,
					collected: false,
					phase: 0,
				},
			],
			walkers: [],
			flyers: [],
			rocks: [],
			movingPlatforms: [],
			springs: [
				{
					id: 1,
					x: 180,
					y: GROUND_Y - 12,
					w: 28,
					h: 12,
					bounceVel: -610,
					animTimer: 0,
				},
			],
			crumbles: [],
			powerUps: [
				{
					id: 1,
					x: 315,
					y: GROUND_Y - 110,
					baseY: GROUND_Y - 110,
					kind: "shield",
					collected: false,
					phase: 0,
				},
			],
			checkpoints: [],
			boss: {
				active: true,
				x: 680,
				y: GROUND_Y - 72,
				w: 68,
				h: 72,
				hp: 6,
				maxHp: 6,
				vx: -85,
				attackTimer: 1.8,
				pattern: 0,
			},
		};
	}

	const levelWidth = mode === "speedrun" ? 1850 : 2500;
	const blocks: BlockObstacle[] = [
		{ x: 430, y: GROUND_Y - 24, w: 72, h: 24, kind: "low-ceiling" },
		{ x: 960, y: GROUND_Y - 26, w: 96, h: 26, kind: "low-ceiling" },
		{ x: 1620, y: GROUND_Y - 24, w: 112, h: 24, kind: "low-ceiling" },
		{ x: 640, y: GROUND_Y - 36, w: 32, h: 36, kind: "wall" },
		{ x: 672, y: GROUND_Y - 64, w: 32, h: 64, kind: "wall" },
		{ x: 1240, y: GROUND_Y - 40, w: 48, h: 40, kind: "wall" },
		{ x: 1410, y: GROUND_Y - 56, w: 32, h: 56, kind: "wall" },
		{ x: 1930, y: GROUND_Y - 36, w: 36, h: 36, kind: "wall" },
		{ x: 1966, y: GROUND_Y - 72, w: 36, h: 72, kind: "wall" },
		// Sekretne pomieszczenie / ukryte przejście
		{
			x: 1320,
			y: GROUND_Y - 76,
			w: 80,
			h: 16,
			kind: "secret-wall",
			revealed: false,
		},
	];

	const bowls: RiceBowl[] = Array.from({ length: 15 }, (_, idx) => ({
		id: idx + 1,
		x: 240 + idx * 140,
		y: GROUND_Y - (idx % 3 === 0 ? 52 : 24),
		baseY: GROUND_Y - (idx % 3 === 0 ? 52 : 24),
		collected: false,
		phase: idx * 0.6,
		secret: mode === "treasure" && idx % 4 === 0,
	}));

	const walkers: WalkerEnemy[] = [
		{
			id: 1,
			x: 540,
			y: GROUND_Y - 24,
			w: 22,
			h: 24,
			vx: -50,
			minX: 515,
			maxX: 625,
			alive: true,
			animTimer: 0,
			frame: 0,
			shooter: false,
			shootCooldown: 2,
		},
		{
			id: 2,
			x: 880,
			y: GROUND_Y - 24,
			w: 22,
			h: 24,
			vx: 58,
			minX: 740,
			maxX: 945,
			alive: true,
			animTimer: 0,
			frame: 0,
			shooter: true,
			shootCooldown: 2.2,
		},
		{
			id: 3,
			x: 1180,
			y: GROUND_Y - 24,
			w: 22,
			h: 24,
			vx: -62,
			minX: 1070,
			maxX: 1225,
			alive: true,
			animTimer: 0,
			frame: 0,
			shooter: false,
			shootCooldown: 2,
		},
		{
			id: 4,
			x: 1520,
			y: GROUND_Y - 24,
			w: 22,
			h: 24,
			vx: 66,
			minX: 1455,
			maxX: 1605,
			alive: true,
			animTimer: 0,
			frame: 0,
			shooter: true,
			shootCooldown: 1.9,
		},
		{
			id: 5,
			x: 2110,
			y: GROUND_Y - 24,
			w: 22,
			h: 24,
			vx: 60,
			minX: 2020,
			maxX: 2230,
			alive: true,
			animTimer: 0,
			frame: 0,
			shooter: false,
			shootCooldown: 2,
		},
	];

	const flyers: FlyerEnemy[] = [
		{
			id: 1,
			x: 760,
			y: 140,
			baseY: 140,
			w: 24,
			h: 20,
			vx: -55,
			amp: 28,
			freq: 3.1,
			phase: 0,
			alive: true,
		},
		{
			id: 2,
			x: 1480,
			y: 120,
			baseY: 120,
			w: 24,
			h: 20,
			vx: -68,
			amp: 34,
			freq: 3.6,
			phase: 1.4,
			alive: true,
		},
		{
			id: 3,
			x: 2040,
			y: 130,
			baseY: 130,
			w: 24,
			h: 20,
			vx: -72,
			amp: 30,
			freq: 3.2,
			phase: 2.2,
			alive: true,
		},
	];

	const rocks: FallingRock[] = [
		{
			id: 1,
			x: 605,
			y: 0,
			w: 22,
			h: 22,
			vy: 0,
			warnTimer: 1.0,
			triggered: false,
			active: true,
		},
		{
			id: 2,
			x: 1295,
			y: 0,
			w: 22,
			h: 22,
			vy: 0,
			warnTimer: 1.0,
			triggered: false,
			active: true,
		},
		{
			id: 3,
			x: 1860,
			y: 0,
			w: 22,
			h: 22,
			vy: 0,
			warnTimer: 1.0,
			triggered: false,
			active: true,
		},
	];

	const movingPlatforms: MovingPlatform[] = [
		{
			id: 1,
			x: 1090,
			y: GROUND_Y - 58,
			baseX: 1090,
			baseY: GROUND_Y - 58,
			w: 72,
			h: 14,
			axis: "x",
			range: 44,
			speed: 1.6,
			phase: 0,
			dx: 0,
			dy: 0,
		},
		{
			id: 2,
			x: 1760,
			y: GROUND_Y - 70,
			baseX: 1760,
			baseY: GROUND_Y - 70,
			w: 72,
			h: 14,
			axis: "y",
			range: 36,
			speed: 1.9,
			phase: 1.1,
			dx: 0,
			dy: 0,
		},
	];

	const springs: SpringPad[] = [
		{
			id: 1,
			x: 375,
			y: GROUND_Y - 12,
			w: 26,
			h: 12,
			bounceVel: -640,
			animTimer: 0,
		},
		{
			id: 2,
			x: 1365,
			y: GROUND_Y - 12,
			w: 26,
			h: 12,
			bounceVel: -650,
			animTimer: 0,
		},
	];

	const crumbles: CrumblePlatform[] = [
		{ id: 1, x: 830, y: GROUND_Y - 62, w: 68, h: 14, state: "idle", timer: 0 },
		{ id: 2, x: 1560, y: GROUND_Y - 66, w: 68, h: 14, state: "idle", timer: 0 },
	];

	const powerUps: PowerUpItem[] = [
		{
			id: 1,
			x: 280,
			y: GROUND_Y - 38,
			baseY: GROUND_Y - 38,
			kind: "coin",
			collected: false,
			phase: 0.2,
		},
		{
			id: 2,
			x: 470,
			y: GROUND_Y - 66,
			baseY: GROUND_Y - 66,
			kind: "shield",
			collected: false,
			phase: 0.9,
		},
		{
			id: 3,
			x: 720,
			y: GROUND_Y - 40,
			baseY: GROUND_Y - 40,
			kind: "magnet",
			collected: false,
			phase: 1.4,
		},
		{
			id: 4,
			x: 1120,
			y: GROUND_Y - 96,
			baseY: GROUND_Y - 96,
			kind: "star",
			collected: false,
			phase: 2.0,
		},
		{
			id: 5,
			x: 1360,
			y: GROUND_Y - 110,
			baseY: GROUND_Y - 110,
			kind: "heart",
			collected: false,
			phase: 2.6,
		},
		{
			id: 6,
			x: 1790,
			y: GROUND_Y - 120,
			baseY: GROUND_Y - 120,
			kind: "clock",
			collected: false,
			phase: 3.1,
		},
	];

	const checkpoints: Checkpoint[] = [
		{ x: 1200, reached: false },
		{ x: 2050, reached: false },
	];

	return {
		levelWidth,
		biome,
		blocks,
		bowls,
		walkers,
		flyers,
		rocks,
		movingPlatforms,
		springs,
		crumbles,
		powerUps,
		checkpoints,
		boss: null,
	};
}

export function appendInfiniteChunk(bundle: LevelBundle, chunkIndex: number) {
	const startX = bundle.levelWidth;
	const chunkWidth = 680;
	const biomes: BiomeId[] = ["forest", "cave", "city", "lava"];
	const nextBiome = biomes[chunkIndex % biomes.length];
	const difficulty = 1 + chunkIndex * 0.14;

	bundle.blocks.push({
		x: startX + 120,
		y: GROUND_Y - 24,
		w: 84,
		h: 24,
		kind: "low-ceiling",
	});
	bundle.blocks.push({
		x: startX + 340,
		y: GROUND_Y - 44,
		w: 44,
		h: 44,
		kind: "wall",
	});

	bundle.springs.push({
		id: Date.now() + chunkIndex,
		x: startX + 250,
		y: GROUND_Y - 12,
		w: 26,
		h: 12,
		bounceVel: -640,
		animTimer: 0,
	});

	bundle.movingPlatforms.push({
		id: Date.now() + chunkIndex + 10,
		x: startX + 460,
		y: GROUND_Y - 64,
		baseX: startX + 460,
		baseY: GROUND_Y - 64,
		w: 72,
		h: 14,
		axis: chunkIndex % 2 === 0 ? "x" : "y",
		range: 36,
		speed: 1.7 * Math.min(1.6, difficulty),
		phase: chunkIndex,
		dx: 0,
		dy: 0,
	});

	bundle.walkers.push({
		id: Date.now() + chunkIndex + 20,
		x: startX + 540,
		y: GROUND_Y - 24,
		w: 22,
		h: 24,
		vx: -58 * Math.min(1.8, difficulty),
		minX: startX + 430,
		maxX: startX + 640,
		alive: true,
		animTimer: 0,
		frame: 0,
		shooter: chunkIndex % 2 === 1,
		shootCooldown: 2.1,
	});

	bundle.flyers.push({
		id: Date.now() + chunkIndex + 30,
		x: startX + 390,
		y: 132,
		baseY: 132,
		w: 24,
		h: 20,
		vx: -62 * Math.min(1.7, difficulty),
		amp: 28,
		freq: 3.4,
		phase: chunkIndex * 0.8,
		alive: true,
	});

	bundle.rocks.push({
		id: Date.now() + chunkIndex + 40,
		x: startX + 200,
		y: 0,
		w: 22,
		h: 22,
		vy: 0,
		warnTimer: 1.0,
		triggered: false,
		active: true,
	});

	bundle.bowls.push({
		id: Date.now() + chunkIndex + 50,
		x: startX + 160,
		y: GROUND_Y - 48,
		baseY: GROUND_Y - 48,
		collected: false,
		phase: chunkIndex,
	});

	const kinds: PowerUpItem["kind"][] = [
		"coin",
		"magnet",
		"shield",
		"clock",
		"star",
		"heart",
	];
	bundle.powerUps.push({
		id: Date.now() + chunkIndex + 60,
		x: startX + 490,
		y: GROUND_Y - 102,
		baseY: GROUND_Y - 102,
		kind: kinds[chunkIndex % kinds.length],
		collected: false,
		phase: chunkIndex * 0.5,
	});

	bundle.levelWidth += chunkWidth;
	bundle.biome = nextBiome;
}

export function pruneBehindCamera(bundle: LevelBundle, cutoffX: number) {
	if (cutoffX <= 0) return;
	bundle.blocks = bundle.blocks.filter((b) => b.x + b.w > cutoffX);
	bundle.bowls = bundle.bowls.filter((b) => !b.collected && b.x > cutoffX);
	bundle.walkers = bundle.walkers.filter((e) => e.alive && e.maxX > cutoffX);
	bundle.flyers = bundle.flyers.filter((e) => e.alive && e.x > cutoffX);
	bundle.rocks = bundle.rocks.filter((r) => r.active && r.x > cutoffX);
	bundle.movingPlatforms = bundle.movingPlatforms.filter(
		(m) => m.baseX + m.range + m.w > cutoffX,
	);
	bundle.springs = bundle.springs.filter((s) => s.x > cutoffX);
	bundle.crumbles = bundle.crumbles.filter((c) => c.x + c.w > cutoffX);
	bundle.powerUps = bundle.powerUps.filter(
		(p) => !p.collected && p.x > cutoffX,
	);
}
