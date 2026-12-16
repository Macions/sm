import type { PrismaClient } from "@prisma/client";
import { renderTaskOverdueEmail } from "../emails/taskOverdue";

export interface SendMailPayload {
	to: string;
	subject: string;
	html: string;
}

export type SendMailFn = (payload: SendMailPayload) => Promise<unknown>;

interface AssigneeRecord {
	completed_at?: Date | string | null;
	user?: {
		id: number;
		first_name?: string | null;
		last_name?: string | null;
		email?: string | null;
	} | null;
}

export async function checkAndSendOverdueTaskEmails(
	prisma: PrismaClient,
	sendMail: SendMailFn,
	appBaseUrl = process.env.APP_URL || "https://panel.silamlodych.pl",
) {
	const now = new Date();
	const completedStatuses = ["done", "completed", "finished", "closed"];

	const overdueTasks = await prisma.task.findMany({
		where: {
			due_date: { lt: now },
			status: { notIn: completedStatuses },
		},
		include: {
			project: { select: { name: true } },
			assignedTo: {
				select: { id: true, first_name: true, last_name: true, email: true },
			},
			assignees: {
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			},
		},
	});

	for (const task of overdueTasks) {
		if (!task.due_date) continue;

		const dueDate = new Date(task.due_date);
		const overdueDays = Math.max(
			1,
			Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)),
		);

		const assigneesList = (task.assignees || []) as AssigneeRecord[];

		const recipients =
			assigneesList.length > 0
				? assigneesList
						.filter((a) => !a.completed_at && Boolean(a.user?.email))
						.map((a) => a.user!)
				: task.assignedTo?.email
					? [task.assignedTo]
					: [];

		for (const person of recipients) {
			if (!person.email) continue;

			const recipientName =
				`${person.first_name || ""} ${person.last_name || ""}`.trim() ||
				person.email;

			const html = renderTaskOverdueEmail({
				recipientName,
				taskTitle: task.title,
				projectName: task.project?.name || task.pillar || null,
				dueDateFormatted: dueDate.toLocaleDateString("pl-PL"),
				overdueDays,
				taskUrl: `${appBaseUrl}/tasks/${task.id}`,
			});

			await sendMail({
				to: person.email,
				subject: `Przekroczono termin zadania: ${task.title}`,
				html,
			});
		}
	}
}
