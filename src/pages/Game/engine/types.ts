export type GameStatus = "menu" | "playing" | "paused" | "gameover" | "victory";
export type GameMode =
	| "campaign"
	| "infinite"
	| "survival"
	| "speedrun"
	| "treasure"
	| "boss";
export type ActiveTab = "game" | "leaderboard" | "achievements";
export type BiomeId = "forest" | "cave" | "city" | "lava";
export type WeatherType = "none" | "rain" | "snow" | "fog";
export type PowerUpKind =
	| "coin"
	| "heart"
	| "shield"
	| "star"
	| "magnet"
	| "clock";
export type SkinId = "classic" | "gold" | "shadow" | "chef";

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface RiceBowl {
	id: number;
	x: number;
	y: number;
	baseY: number;
	collected: boolean;
	phase: number;
	secret?: boolean;
}

export interface WalkerEnemy {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	vx: number;
	minX: number;
	maxX: number;
	alive: boolean;
	animTimer: number;
	frame: 0 | 1;
	shooter?: boolean;
	shootCooldown: number;
}

export interface FlyerEnemy {
	id: number;
	x: number;
	y: number;
	baseY: number;
	w: number;
	h: number;
	vx: number;
	amp: number;
	freq: number;
	phase: number;
	alive: boolean;
}

export interface Projectile {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	fromBoss?: boolean;
}

export interface FallingRock {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	vy: number;
	warnTimer: number;
	triggered: boolean;
	active: boolean;
}

export interface MovingPlatform {
	id: number;
	x: number;
	y: number;
	baseX: number;
	baseY: number;
	w: number;
	h: number;
	axis: "x" | "y";
	range: number;
	speed: number;
	phase: number;
	dx: number;
	dy: number;
}

export interface SpringPad {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	bounceVel: number;
	animTimer: number;
}

export interface CrumblePlatform {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	state: "idle" | "shaking" | "gone";
	timer: number;
}

export interface BlockObstacle {
	x: number;
	y: number;
	w: number;
	h: number;
	kind: "wall" | "low-ceiling" | "secret-wall";
	revealed?: boolean;
}

export interface PowerUpItem {
	id: number;
	x: number;
	y: number;
	baseY: number;
	kind: PowerUpKind;
	collected: boolean;
	phase: number;
}

export interface Checkpoint {
	x: number;
	reached: boolean;
}

export interface BossEntity {
	active: boolean;
	x: number;
	y: number;
	w: number;
	h: number;
	hp: number;
	maxHp: number;
	vx: number;
	attackTimer: number;
	pattern: 0 | 1;
}

export interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	maxLife: number;
	color: string;
	size: number;
}

export interface TrailPoint {
	x: number;
	y: number;
	w: number;
	h: number;
	alpha: number;
}

export interface FloatingCallout {
	text: string;
	x: number;
	y: number;
	life: number;
	color: string;
}

export interface ActiveBuffs {
	shield: boolean;
	starTimer: number;
	magnetTimer: number;
	clockTimer: number;
}

export interface PlayerState {
	x: number;
	y: number;
	w: number;
	h: number;
	vx: number;
	vy: number;
	facing: 1 | -1;
	onGround: boolean;
	crouching: boolean;
	coyoteTimer: number;
	jumpBufferTimer: number;
	walkTimer: number;
	walkFrame: 0 | 1;
	invulnTimer: number;
	checkpointX: number;
	checkpointY: number;
}

export interface GameSnapshot {
	status: GameStatus;
	mode: GameMode;
	biome: BiomeId;
	weather: WeatherType;
	score: number;
	combo: number;
	multiplier: 1 | 2 | 3 | 4;
	bowlsCollected: number;
	totalBowls: number;
	coins: number;
	enemiesDefeated: number;
	lives: number;
	distanceMeters: number;
	elapsedSec: number;
	wave: number;
	bossHp: number;
	bossMaxHp: number;
	buffs: ActiveBuffs;
	callout: string | null;
	newlyUnlocked: string[];
}

export interface ScoreRecord {
	id: string;
	player: string;
	mode: GameMode;
	score: number;
	distanceMeters: number;
	durationSec: number;
	createdAt: string;
	period?: "weekly" | "monthly";
	verified?: boolean;
}

export interface ProgressionState {
	totalBowls: number;
	totalEnemies: number;
	totalDistanceKm: number;
	gamesPlayed: number;
	bestScoreByMode: Record<GameMode, number>;
	bestDistanceInfinite: number;
	bestSpeedrunSec: number | null;
	unlockedAchievements: string[];
	unlockedSkins: SkinId[];
	selectedSkin: SkinId;
	history: ScoreRecord[];
}
