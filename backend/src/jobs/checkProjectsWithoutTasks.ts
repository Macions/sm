import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger";

const prisma = new PrismaClient();

// Zgodne z CHECK constraint w notifications oraz NotificationType w Header.tsx
const ALERT_TYPE = "warning";
const ALERT_TITLE_PREFIX = "Projekty bez zadań";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
// 1 -> admin, 2 -> board (zgodnie z mapRoleId w server.ts)
const ADMIN_AND_BOARD_ROLE_IDS = [1, 2];

export async function checkProjectsWithoutTasks(options?: { force?: boolean }) {
	const force = options?.force === true;

	try {
		// 1. Pobierz projekty, które nie mają żadnych przydzielonych zadań
		// Dopasuj nazwę modelu (`prisma.project`) oraz relacji (`tasks: { none: {} }`) do schema.prisma
		const projectsWithoutTasks = await prisma.project.findMany({
			where: {
				tasks: {
					none: {},
				},
			},
			select: {
				id: true,
				name: true,
			},
			orderBy: {
				id: "asc",
			},
		});

		if (projectsWithoutTasks.length === 0) {
			logger.debug(
				"[ProjectsWithoutTasksJob] Wszystkie projekty mają przydzielone zadania.",
			);
			return;
		}

		// 2. Pobierz aktywnych użytkowników z administracji / zarządu
		const adminAndBoardUsers = await prisma.user.findMany({
			where: {
				is_active: true,
				role_id: {
					in: ADMIN_AND_BOARD_ROLE_IDS,
				},
			},
			select: {
				id: true,
			},
		});

		if (adminAndBoardUsers.length === 0) {
			logger.warn(
				"[ProjectsWithoutTasksJob] Brak aktywnych użytkowników z rolą admin/board.",
			);
			return;
		}

		const projectNames = projectsWithoutTasks
			.map((p: any) => p.name || p.title || `Projekt #${p.id}`)
			.join(", ");

		const title = `${ALERT_TITLE_PREFIX} (${projectsWithoutTasks.length})`;
		const message = `Projekty bez przydzielonych zadań (${projectsWithoutTasks.length}): ${projectNames}`;

		const now = Date.now();
		let createdCount = 0;

		// 3. Dla każdego admina / członka zarządu tworzymy alert (chyba że był w ciągu 7 dni i nie wymuszono `force: true`)
		for (const recipient of adminAndBoardUsers) {
			if (!force) {
				const lastAlert = await prisma.notification.findFirst({
					where: {
						user_id: recipient.id,
						type: ALERT_TYPE,
						title: {
							startsWith: ALERT_TITLE_PREFIX,
						},
					},
					orderBy: {
						created_at: "desc",
					},
				});

				const shouldCreate =
					!lastAlert ||
					now - new Date(lastAlert.created_at).getTime() >= SEVEN_DAYS_MS;

				if (!shouldCreate) {
					continue;
				}
			}

			await prisma.notification.create({
				data: {
					user_id: recipient.id,
					type: ALERT_TYPE,
					title,
					message,
					read: false,
				},
			});

			createdCount += 1;
		}

		logger.info(
			`[ProjectsWithoutTasksJob] Utworzono ${createdCount} alertów (projekty bez zadań: ${projectsWithoutTasks.length}, force=${force}).`,
		);
	} catch (error) {
		logger.error(
			"[ProjectsWithoutTasksJob] Błąd sprawdzania projektów bez zadań:",
			error,
		);
	}
}