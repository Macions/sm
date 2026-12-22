import {
	appendInfiniteChunk,
	createLevelBundle,
	GROUND_Y,
	pruneBehindCamera,
} from "./levelGenerator";
import { retroAudio } from "./audio";
import { awardActionPoints, resetComboOnHit, type ComboState } from "./scoring";
import type {
	ActiveBuffs,
	FloatingCallout,
	GameMode,
	GameSnapshot,
	GameStatus,
	Particle,
	PlayerState,
	Projectile,
	Rect,
	TrailPoint,
	WeatherType,
} from "./types";

export const VIRTUAL_W = 480;
export const VIRTUAL_H = 270;

const GRAVITY = 1350;
const MOVE_SPEED = 168;
const CROUCH_SPEED = 80;
const JUMP_VELOCITY = -455;
const COYOTE_TIME = 0.09;
export const JUMP_BUFFER_TIME = 0.11;

export function rectsOverlap(a: Rect, b: Rect): boolean {
	return (
		a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
	);
}

export class RiceMaksymEngine {
	status: GameStatus = "menu";
	mode: GameMode = "campaign";
	weather: WeatherType = "none";
	time = 0;
	elapsedSec = 0;
	cameraX = 0;
	shakeTimer = 0;
	slowMoTimer = 0;
	trailTimer = 0;

	score = 0;
	coins = 0;
	enemiesDefeated = 0;
	lives = 3;
	wave = 1;
	waveSpawnTimer = 4;
	chunkIndex = 0;
	comboState: ComboState = { combo: 0, streakTimer: 0, multiplier: 1 };

	buffs: ActiveBuffs = {
		shield: false,
		starTimer: 0,
		magnetTimer: 0,
		clockTimer: 0,
	};
	callout: string | null = null;
	calloutTimer = 0;

	player: PlayerState;
	level = createLevelBundle("campaign");
	projectiles: Projectile[] = [];
	particles: Particle[] = [];
	trails: TrailPoint[] = [];
	callouts: FloatingCallout[] = [];

	constructor() {
		this.player = this.createPlayer();
	}

	private createPlayer(): PlayerState {
		return {
			x: 48,
			y: GROUND_Y - 32,
			w: 20,
			h: 32,
			vx: 0,
			vy: 0,
			facing: 1,
			onGround: false,
			crouching: false,
			coyoteTimer: 0,
			jumpBufferTimer: 0,
			walkTimer: 0,
			walkFrame: 0,
			invulnTimer: 0,
			checkpointX: 48,
			checkpointY: GROUND_Y - 32,
		};
	}

	reset(mode: GameMode, status: GameStatus) {
		this.mode = mode;
		this.status = status;
		this.level = createLevelBundle(mode);
		this.player = this.createPlayer();
		this.cameraX = 0;
		this.elapsedSec = 0;
		this.score = 0;
		this.coins = 0;
		this.enemiesDefeated = 0;
		this.lives = 3;
		this.wave = 1;
		this.waveSpawnTimer = 3.5;
		this.chunkIndex = 0;
		this.shakeTimer = 0;
		this.slowMoTimer = 0;
		this.comboState = resetComboOnHit();
		this.buffs = { shield: false, starTimer: 0, magnetTimer: 0, clockTimer: 0 };
		this.projectiles = [];
		this.particles = [];
		this.trails = [];
		this.callouts = [];
		const weathers: WeatherType[] = ["none", "rain", "snow", "fog"];
		this.weather = weathers[Math.floor(Math.random() * weathers.length)];
	}

	private spawnParticles(x: number, y: number, color: string, count = 8) {
		for (let i = 0; i < count; i++) {
			const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
			const speed = 40 + Math.random() * 90;
			this.particles.push({
				x,
				y,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed - 35,
				life: 0.35 + Math.random() * 0.2,
				maxLife: 0.55,
				color,
				size: Math.random() > 0.5 ? 4 : 3,
			});
		}
	}

	private registerPoints(base: number, x: number, y: number) {
		const res = awardActionPoints(base, this.comboState);
		this.score += res.points;
		this.comboState = res.next;
		if (res.callout) {
			this.callout = res.callout;
			this.calloutTimer = 1.1;
			this.callouts.push({
				text: res.callout,
				x,
				y: y - 16,
				life: 0.9,
				color: "#f59e0b",
			});
		}
	}

	private damagePlayer() {
		const p = this.player;
		if (this.buffs.starTimer > 0 || p.invulnTimer > 0) return;

		if (this.buffs.shield) {
			this.buffs.shield = false;
			p.invulnTimer = 1.0;
			retroAudio.playTone(420, 0.14, "triangle", 0.06);
			this.spawnParticles(p.x + p.w / 2, p.y + p.h / 2, "#0ea5e9", 10);
			return;
		}

		this.lives -= 1;
		p.invulnTimer = 1.3;
		p.vy = -220;
		this.shakeTimer = 0.28;
		this.comboState = resetComboOnHit();
		retroAudio.playTone(140, 0.2, "sawtooth", 0.07);
		this.spawnParticles(p.x + p.w / 2, p.y + p.h / 2, "#d62828", 10);

		if (this.lives <= 0) {
			if (this.mode === "campaign" && p.checkpointX > 60) {
				this.lives = 2;
				p.x = p.checkpointX;
				p.y = p.checkpointY;
				p.vx = 0;
				p.vy = 0;
			} else {
				this.status = "gameover";
				retroAudio.stopBgm();
			}
		}
	}

	update(
		rawDt: number,
		keys: { left: boolean; right: boolean; jump: boolean; crouch: boolean },
	) {
		this.time += rawDt;
		if (this.status !== "playing") return;

		if (this.calloutTimer > 0) {
			this.calloutTimer = Math.max(0, this.calloutTimer - rawDt);
			if (this.calloutTimer === 0) this.callout = null;
		}
		if (this.shakeTimer > 0)
			this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);

		let dt = rawDt;
		if (this.slowMoTimer > 0) {
			this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
			dt *= 0.45;
		}

		this.elapsedSec += dt;

		// Buff timers
		this.buffs.starTimer = Math.max(0, this.buffs.starTimer - dt);
		this.buffs.magnetTimer = Math.max(0, this.buffs.magnetTimer - dt);
		this.buffs.clockTimer = Math.max(0, this.buffs.clockTimer - dt);

		if (this.comboState.streakTimer > 0) {
			this.comboState.streakTimer -= dt;
			if (this.comboState.streakTimer <= 0) {
				this.comboState = resetComboOnHit();
			}
		}

		const p = this.player;
		if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

		// Kucanie + ochrona pod niskim stropem
		const wantsCrouch = keys.crouch && p.onGround;
		if (wantsCrouch && !p.crouching) {
			const bottom = p.y + p.h;
			p.h = 22;
			p.y = bottom - p.h;
			p.crouching = true;
		} else if (!wantsCrouch && p.crouching) {
			const bottom = p.y + p.h;
			const proposed: Rect = { x: p.x, y: bottom - 32, w: p.w, h: 32 };
			const blocked = this.level.blocks.some(
				(b) => b.kind !== "secret-wall" && rectsOverlap(proposed, b),
			);
			if (!blocked) {
				p.h = 32;
				p.y = bottom - p.h;
				p.crouching = false;
			}
		}

		const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
		const speedBoost = this.buffs.starTimer > 0 ? 1.25 : 1;
		const speed = (p.crouching ? CROUCH_SPEED : MOVE_SPEED) * speedBoost;
		if (dir !== 0) {
			p.vx = dir * speed;
			p.facing = dir > 0 ? 1 : -1;
		} else {
			p.vx *= Math.pow(0.001, dt);
			if (Math.abs(p.vx) < 4) p.vx = 0;
		}

		if (p.onGround) p.coyoteTimer = COYOTE_TIME;
		else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
		if (p.jumpBufferTimer > 0)
			p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

		if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && !p.crouching) {
			p.vy = JUMP_VELOCITY;
			p.onGround = false;
			p.coyoteTimer = 0;
			p.jumpBufferTimer = 0;
			retroAudio.playTone(520, 0.09, "square", 0.05);
		}

		// Ślady postaci
		this.trailTimer += dt;
		if (Math.abs(p.vx) > 40 && this.trailTimer > 0.06) {
			this.trailTimer = 0;
			this.trails.push({ x: p.x, y: p.y, w: p.w, h: p.h, alpha: 1 });
		}

		// Ruchome platformy
		for (const mp of this.level.movingPlatforms) {
			const prevX = mp.x;
			const prevY = mp.y;
			const offset = Math.sin(this.time * mp.speed + mp.phase) * mp.range;
			mp.x = mp.axis === "x" ? mp.baseX + offset : mp.baseX;
			mp.y = mp.axis === "y" ? mp.baseY + offset : mp.baseY;
			mp.dx = mp.x - prevX;
			mp.dy = mp.y - prevY;
		}

		p.vy = Math.min(620, p.vy + GRAVITY * dt);

		// Kolizje X
		p.x += p.vx * dt;
		if (p.x < 0) p.x = 0;
		if (this.mode !== "infinite" && p.x + p.w > this.level.levelWidth) {
			p.x = this.level.levelWidth - p.w;
		}

		for (const b of this.level.blocks) {
			if (b.kind === "secret-wall" && b.revealed) continue;
			if (rectsOverlap(p, b)) {
				if (p.vx > 0) p.x = b.x - p.w;
				else if (p.vx < 0) p.x = b.x + b.w;
			}
		}

		// Kolizje Y
		p.y += p.vy * dt;
		p.onGround = false;

		for (const b of this.level.blocks) {
			if (b.kind === "secret-wall") {
				if (rectsOverlap(p, b)) b.revealed = true;
				continue;
			}
			if (rectsOverlap(p, b)) {
				if (p.vy > 0) {
					p.y = b.y - p.h;
					p.vy = 0;
					p.onGround = true;
				} else if (p.vy < 0) {
					p.y = b.y + b.h;
					p.vy = 0;
				}
			}
		}

		for (const mp of this.level.movingPlatforms) {
			const topHit =
				p.vy >= 0 && p.y + p.h <= mp.y + 12 && p.y + p.h + p.vy * dt >= mp.y;
			if (topHit && p.x + p.w > mp.x && p.x < mp.x + mp.w) {
				p.y = mp.y - p.h;
				p.vy = 0;
				p.onGround = true;
				p.x += mp.dx;
			}
		}

		for (const cp of this.level.crumbles) {
			if (
				cp.state !== "gone" &&
				p.vy >= 0 &&
				rectsOverlap({ x: p.x, y: p.y + p.h - 4, w: p.w, h: 6 }, cp)
			) {
				p.y = cp.y - p.h;
				p.vy = 0;
				p.onGround = true;
				if (cp.state === "idle") {
					cp.state = "shaking";
					cp.timer = 0.65;
				}
			}
			if (cp.state === "shaking") {
				cp.timer -= dt;
				if (cp.timer <= 0) {
					cp.state = "gone";
					cp.timer = 3.0;
				}
			} else if (cp.state === "gone") {
				cp.timer -= dt;
				if (cp.timer <= 0) cp.state = "idle";
			}
		}

		for (const sp of this.level.springs) {
			if (sp.animTimer > 0) sp.animTimer = Math.max(0, sp.animTimer - dt);
			if (rectsOverlap(p, sp)) {
				p.vy = sp.bounceVel;
				p.onGround = false;
				sp.animTimer = 0.25;
				retroAudio.playTone(760, 0.12, "square", 0.05);
			}
		}

		if (p.y + p.h >= GROUND_Y) {
			p.y = GROUND_Y - p.h;
			p.vy = 0;
			p.onGround = true;
		}

		// Checkpointy
		for (const cp of this.level.checkpoints) {
			if (!cp.reached && p.x >= cp.x) {
				cp.reached = true;
				p.checkpointX = cp.x;
				p.checkpointY = GROUND_Y - p.h;
				this.callout = "CHECKPOINT";
				this.calloutTimer = 1.0;
			}
		}

		// Spadające kamienie
		for (const r of this.level.rocks) {
			if (!r.active) continue;
			if (!r.triggered && Math.abs(p.x - r.x) < 120) {
				r.warnTimer -= dt;
				if (r.warnTimer <= 0) r.triggered = true;
			}
			if (r.triggered) {
				r.vy = Math.min(380, r.vy + 720 * dt);
				r.y += r.vy * dt;
				if (rectsOverlap(p, r)) {
					r.active = false;
					this.damagePlayer();
				} else if (r.y + r.h >= GROUND_Y) {
					r.active = false;
					this.spawnParticles(r.x + r.w / 2, GROUND_Y, "#64748b", 6);
				}
			}
		}

		// Miski ryżu + magnes
		const magnetRadius = this.buffs.magnetTimer > 0 ? 130 : 0;
		for (const bowl of this.level.bowls) {
			if (bowl.collected) continue;
			if (magnetRadius > 0) {
				const dx = p.x + p.w / 2 - bowl.x;
				const dy = p.y + p.h / 2 - bowl.y;
				const dist = Math.hypot(dx, dy);
				if (dist < magnetRadius && dist > 1) {
					bowl.x += (dx / dist) * 240 * dt;
					bowl.y += (dy / dist) * 240 * dt;
				}
			}
			if (
				rectsOverlap(
					{ x: p.x - 3, y: p.y - 3, w: p.w + 6, h: p.h + 6 },
					{ x: bowl.x - 9, y: bowl.y - 12, w: 18, h: 18 },
				)
			) {
				bowl.collected = true;
				this.registerPoints(100, bowl.x, bowl.y);
				retroAudio.playTone(880, 0.08, "triangle", 0.07);
				this.spawnParticles(bowl.x, bowl.y - 4, "#ffffff", 8);
			}
		}

		// Power-upy
		for (const item of this.level.powerUps) {
			if (item.collected) continue;
			if (rectsOverlap(p, { x: item.x - 10, y: item.y - 10, w: 20, h: 20 })) {
				item.collected = true;
				retroAudio.playTone(1040, 0.12, "triangle", 0.06);
				if (item.kind === "coin") {
					this.coins += 1;
					this.registerPoints(50, item.x, item.y);
				} else if (item.kind === "heart") {
					this.lives = Math.min(5, this.lives + 1);
				} else if (item.kind === "shield") {
					this.buffs.shield = true;
				} else if (item.kind === "star") {
					this.buffs.starTimer = 6;
				} else if (item.kind === "magnet") {
					this.buffs.magnetTimer = 8;
				} else if (item.kind === "clock") {
					this.buffs.clockTimer = 6;
					this.score += 200;
				}
			}
		}

		// Przeciwnicy chodzący + strzelający
		for (const e of this.level.walkers) {
			if (!e.alive) continue;
			e.x += e.vx * dt;
			if (e.x <= e.minX) {
				e.x = e.minX;
				e.vx = Math.abs(e.vx);
			} else if (e.x + e.w >= e.maxX) {
				e.x = e.maxX - e.w;
				e.vx = -Math.abs(e.vx);
			}
			if (e.shooter) {
				e.shootCooldown -= dt;
				if (e.shootCooldown <= 0 && Math.abs(e.x - p.x) < 280) {
					e.shootCooldown = 2.6;
					const dirX = p.x < e.x ? -170 : 170;
					this.projectiles.push({
						x: e.x + e.w / 2,
						y: e.y + 10,
						vx: dirX,
						vy: 0,
						life: 3,
					});
				}
			}
			if (rectsOverlap(p, e)) {
				const stomping = p.vy > 0 && p.y + p.h - p.vy * dt <= e.y + 8;
				if (stomping || this.buffs.starTimer > 0) {
					e.alive = false;
					p.vy = -290;
					this.enemiesDefeated += 1;
					this.slowMoTimer = 0.14;
					this.registerPoints(250, e.x, e.y);
					retroAudio.playTone(300, 0.12, "square", 0.06);
				} else {
					this.damagePlayer();
				}
			}
		}

		// Przeciwnicy latający (sinusoida)
		for (const f of this.level.flyers) {
			if (!f.alive) continue;
			f.x += f.vx * dt;
			f.y = f.baseY + Math.sin(this.time * f.freq + f.phase) * f.amp;
			if (rectsOverlap(p, f)) {
				if (p.vy > 0 || this.buffs.starTimer > 0) {
					f.alive = false;
					p.vy = -270;
					this.enemiesDefeated += 1;
					this.slowMoTimer = 0.12;
					this.registerPoints(250, f.x, f.y);
				} else {
					this.damagePlayer();
				}
			}
		}

		// Boss fight
		if (this.level.boss && this.level.boss.active) {
			const b = this.level.boss;
			b.x += b.vx * dt;
			if (b.x < 480) b.vx = Math.abs(b.vx);
			if (b.x + b.w > 880) b.vx = -Math.abs(b.vx);

			b.attackTimer -= dt;
			if (b.attackTimer <= 0) {
				b.attackTimer = 1.65;
				b.pattern = b.pattern === 0 ? 1 : 0;
				const angle = b.pattern === 0 ? Math.PI : Math.PI - 0.25;
				this.projectiles.push({
					x: b.x,
					y: b.y + 34,
					vx: Math.cos(angle) * 185,
					vy: Math.sin(angle) * 90,
					life: 4,
					fromBoss: true,
				});
			}

			if (rectsOverlap(p, b)) {
				if (p.vy > 0 && p.y + p.h - p.vy * dt <= b.y + 14) {
					b.hp -= 1;
					p.vy = -340;
					this.shakeTimer = 0.2;
					this.registerPoints(300, b.x, b.y);
					if (b.hp <= 0) {
						b.active = false;
						this.score += 1000;
						this.status = "victory";
						retroAudio.stopBgm();
					}
				} else {
					this.damagePlayer();
				}
			}
		}

		// Pociski
		this.projectiles = this.projectiles.filter((pr) => {
			pr.x += pr.vx * dt;
			pr.y += pr.vy * dt;
			pr.life -= dt;
			if (rectsOverlap(p, { x: pr.x - 4, y: pr.y - 4, w: 8, h: 8 })) {
				this.damagePlayer();
				return false;
			}
			return pr.life > 0;
		});

		// Survival: fale przeciwników
		if (this.mode === "survival") {
			this.waveSpawnTimer -= dt;
			if (this.waveSpawnTimer <= 0) {
				this.wave += 1;
				this.waveSpawnTimer = 5.5;
				const spawnX = Math.min(this.level.levelWidth - 60, p.x + 320);
				this.level.walkers.push({
					id: Date.now(),
					x: spawnX,
					y: GROUND_Y - 24,
					w: 22,
					h: 24,
					vx: -(65 + this.wave * 8),
					minX: p.x - 120,
					maxX: spawnX + 80,
					alive: true,
					animTimer: 0,
					frame: 0,
					shooter: this.wave % 2 === 0,
					shootCooldown: 1.5,
				});
			}
		}

		// Infinite Mode: proceduralne generowanie i czyszczenie
		if (this.mode === "infinite") {
			if (p.x + VIRTUAL_W * 1.4 > this.level.levelWidth) {
				this.chunkIndex += 1;
				appendInfiniteChunk(this.level, this.chunkIndex);
			}
			pruneBehindCamera(this.level, this.cameraX - 420);
		} else if (p.x >= this.level.levelWidth - 64) {
			this.score += 500;
			this.status = "victory";
			retroAudio.stopBgm();
		}

		// Cząsteczki, ślady, callouty
		this.particles = this.particles.filter((pt) => {
			pt.x += pt.vx * dt;
			pt.y += pt.vy * dt;
			pt.vy += 260 * dt;
			pt.life -= dt;
			return pt.life > 0;
		});
		this.trails = this.trails
			.map((tr) => ({ ...tr, alpha: tr.alpha - dt * 3.5 }))
			.filter((tr) => tr.alpha > 0);
		this.callouts = this.callouts
			.map((c) => ({ ...c, y: c.y - dt * 24, life: c.life - dt }))
			.filter((c) => c.life > 0);

		const targetCam = Math.max(
			0,
			this.mode === "infinite"
				? p.x - VIRTUAL_W * 0.35
				: Math.min(this.level.levelWidth - VIRTUAL_W, p.x - VIRTUAL_W * 0.35),
		);
		this.cameraX += (targetCam - this.cameraX) * Math.min(1, dt * 8);
	}

	getSnapshot(newlyUnlocked: string[] = []): GameSnapshot {
		const bowlsCollected = this.level.bowls.filter((b) => b.collected).length;
		return {
			status: this.status,
			mode: this.mode,
			biome: this.level.biome,
			weather: this.weather,
			score: this.score,
			combo: this.comboState.combo,
			multiplier: this.comboState.multiplier,
			bowlsCollected,
			totalBowls: this.level.bowls.length,
			coins: this.coins,
			enemiesDefeated: this.enemiesDefeated,
			lives: this.lives,
			distanceMeters: Math.floor(this.player.x / 10),
			elapsedSec: Number(this.elapsedSec.toFixed(1)),
			wave: this.wave,
			bossHp: this.level.boss?.hp ?? 0,
			bossMaxHp: this.level.boss?.maxHp ?? 0,
			buffs: { ...this.buffs },
			callout: this.callout,
			newlyUnlocked,
		};
	}
}
