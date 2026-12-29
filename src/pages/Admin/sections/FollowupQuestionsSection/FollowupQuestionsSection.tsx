import React, { useState, useEffect, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import {
	Plus,
	Edit,
	Trash2,
	RefreshCw,
	X,
	Save,
	Power,
	Eye,
	RotateCcw,
	Layers,
	ChevronDown,
	ChevronRight,
	Copy,
	ArrowUp,
	ArrowDown,
} from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type {
	AdminSectionProps,
	AvailableUser,
	FollowupAnswerType,
	FollowupAudienceType,
	FollowupQuestionAdmin,
	FollowupResponsesPayload,
	Team,
} from "../../types/admin.types";

type ResponseStatusFilter = "ALL" | "ANSWERED" | "SNOOZED" | "PENDING";

interface BatchDraftItem {
	id?: number; // gdy edytujemy istniejące pytanie z serii
	title: string;
	body: string;
	answer_type: FollowupAnswerType;
	optionsText: string;
	is_required: boolean;
	batch_order: number;
}

interface QuestionGroup {
	groupKey: string;
	batchKey: string | null;
	label: string;
	questions: FollowupQuestionAdmin[];
	audienceType: FollowupAudienceType;
	audienceValue: string | null;
	isActive: boolean;
	answeredSum: number;
	snoozedSum: number;
	audienceTotalMax: number;
}

interface GroupedUserResponse {
	userId: number;
	fullName: string;
	email: string;
	overallStatus: "ANSWERED" | "SNOOZED" | "PENDING";
	answeredCount: number;
	snoozedCount: number;
	pendingCount: number;
	totalQuestions: number;
	skipCountSum: number;
	perQuestion: Array<{
		question: FollowupQuestionAdmin;
		status: "ANSWERED" | "SNOOZED" | "PENDING";
		answerText?: string | null;
		skipCount: number;
	}>;
}

const createEmptyBatchItem = (order = 0): BatchDraftItem => ({
	title: "",
	body: "",
	answer_type: "TEXT",
	optionsText: "",
	is_required: true,
	batch_order: order,
});

const generateBatchKey = () => {
	const now = new Date();
	const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
		now.getDate(),
	).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(
		now.getMinutes(),
	).padStart(2, "0")}`;
	const rand = Math.random().toString(36).slice(2, 6);
	return `modal-${stamp}-${rand}`;
};

export function FollowupQuestionsSection({
	isOpen,
	onLoaded,
	canManage = false,
}: AdminSectionProps) {
	const [questions, setQuestions] = useState<FollowupQuestionAdmin[]>([]);
	const [users, setUsers] = useState<AvailableUser[]>([]);
	const [teams, setTeams] = useState<Team[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	// Zwinięte/rozwinięte grupy na liście
	const [collapsedGroups, setCollapsedGroups] = useState<
		Record<string, boolean>
	>({});

	// Modal tworzenia/edycji: tryb pojedynczego pytania lub całego modala (wielu pytań)
	const [editorOpen, setEditorOpen] = useState(false);
	const [editorMode, setEditorMode] = useState<"BATCH" | "SINGLE">("BATCH");
	const [editingQuestion, setEditingQuestion] =
		useState<FollowupQuestionAdmin | null>(null);
	const [savingQuestion, setSavingQuestion] = useState(false);

	const [sharedForm, setSharedForm] = useState({
		batch_key: "",
		audience_type: "ALL" as FollowupAudienceType,
		audience_value: "",
		is_active: true,
		snooze_minutes: 20,
		expires_at: "",
	});

	const [batchItems, setBatchItems] = useState<BatchDraftItem[]>([
		createEmptyBatchItem(0),
	]);

	// Modal odpowiedzi — grupowany po serii (lub pojedynczym pytaniu)
	const [responsesModalGroup, setResponsesModalGroup] =
		useState<QuestionGroup | null>(null);
	const [responsesLoading, setResponsesLoading] = useState(false);
	const [responsesStatus, setResponsesStatus] =
		useState<ResponseStatusFilter>("ALL");
	const [responsesSearch, setResponsesSearch] = useState("");
	const [responsesPage, setResponsesPage] = useState(1);
	const [groupResponsesMap, setGroupResponsesMap] = useState<
		Record<number, FollowupResponsesPayload>
	>({});
	const [expandedUsers, setExpandedUsers] = useState<Record<number, boolean>>(
		{},
	);

	const fetchFollowupData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const headers = { Authorization: `Bearer ${token}` };
			const [qRes, uRes, tRes] = await Promise.all([
				fetch("/api/followup-questions/admin", { headers }),
				fetch("/api/admin/available-users", { headers }),
				fetch("/api/admin/teams", { headers }),
			]);
			if (!qRes.ok) throw new Error("Błąd pobierania pytań uzupełniających");
			const qData = await qRes.json();
			setQuestions(Array.isArray(qData?.questions) ? qData.questions : []);
			if (uRes.ok) setUsers(await uRes.json());
			if (tRes.ok) setTeams(await tRes.json());
			setHasFetched(true);
			onLoaded();
		} catch (e: any) {
			logger.error(e);
			toast.error(e?.message || "Nie udało się pobrać pytań uzupełniających");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) fetchFollowupData();
	}, [isOpen, hasFetched, loading, fetchFollowupData]);

	const audienceLabelFor = useCallback(
		(
			audienceType: FollowupAudienceType,
			audienceValue: string | null | undefined,
		) => {
			if (audienceType === "ALL") return "Wszyscy";
			if (audienceType === "TEAM") {
				const t = teams.find(
					(item) => String(item.id) === String(audienceValue),
				);
				return `Zespół: ${t?.name || `#${audienceValue}`}`;
			}
			const u = users.find((item) => String(item.id) === String(audienceValue));
			return u
				? `Osoba: ${u.first_name} ${u.last_name}`
				: `Osoba #${audienceValue}`;
		},
		[teams, users],
	);

	// Grupowanie pytań po batch_key (pojedyncze pytania bez batch_key dostają własną grupę)
	const questionGroups = useMemo<QuestionGroup[]>(() => {
		const map = new Map<string, FollowupQuestionAdmin[]>();

		for (const q of questions) {
			const key = q.batch_key?.trim()
				? `batch:${q.batch_key.trim()}`
				: `single:${q.id}`;
			const arr = map.get(key) ?? [];
			arr.push(q);
			map.set(key, arr);
		}

		const groups: QuestionGroup[] = [];
		for (const [groupKey, list] of map.entries()) {
			const sorted = [...list].sort(
				(a, b) => (a.batch_order ?? 0) - (b.batch_order ?? 0) || a.id - b.id,
			);
			const first = sorted[0];
			const batchKey = first.batch_key?.trim() || null;

			const answeredSum = sorted.reduce(
				(acc, q) => acc + (q.stats?.answeredCount ?? 0),
				0,
			);
			const snoozedSum = sorted.reduce(
				(acc, q) => acc + (q.stats?.snoozedCount ?? 0),
				0,
			);
			const audienceTotalMax = sorted.reduce(
				(max, q) => Math.max(max, q.stats?.audienceTotal ?? 0),
				0,
			);

			groups.push({
				groupKey,
				batchKey,
				label: batchKey ? `Modal / seria: ${batchKey}` : first.title,
				questions: sorted,
				audienceType: first.audience_type,
				audienceValue: first.audience_value || null,
				isActive: sorted.some((q) => q.is_active),
				answeredSum,
				snoozedSum,
				audienceTotalMax,
			});
		}

		// Najnowsze grupy na górze (po najwyższym ID pytania w grupie)
		groups.sort((a, b) => {
			const maxA = Math.max(...a.questions.map((q) => q.id));
			const maxB = Math.max(...b.questions.map((q) => q.id));
			return maxB - maxA;
		});

		return groups;
	}, [questions]);

	const fetchGroupResponses = useCallback(
		async (group: QuestionGroup, search: string) => {
			try {
				setResponsesLoading(true);
				const token = localStorage.getItem("accessToken");
				const headers = { Authorization: `Bearer ${token}` };

				const results = await Promise.all(
					group.questions.map(async (q) => {
						const params = new URLSearchParams({
							page: "1",
							limit: "500",
							status: "ALL",
						});
						if (search.trim()) params.set("search", search.trim());
						const res = await fetch(
							`/api/followup-questions/admin/${q.id}/responses?${params.toString()}`,
							{ headers },
						);
						if (!res.ok)
							throw new Error(
								`Błąd pobierania odpowiedzi dla pytania #${q.id}`,
							);
						const payload = (await res.json()) as FollowupResponsesPayload;
						return [q.id, payload] as const;
					}),
				);

				setGroupResponsesMap(Object.fromEntries(results));
			} catch (e: any) {
				toast.error(e?.message || "Nie udało się pobrać odpowiedzi grupy");
			} finally {
				setResponsesLoading(false);
			}
		},
		[],
	);

	const openResponsesModalForGroup = (group: QuestionGroup) => {
		setResponsesModalGroup(group);
		setResponsesStatus("ALL");
		setResponsesSearch("");
		setResponsesPage(1);
		setExpandedUsers({});
		fetchGroupResponses(group, "");
	};

	useEffect(() => {
		if (!responsesModalGroup) return;
		const timer = setTimeout(() => {
			fetchGroupResponses(responsesModalGroup, responsesSearch);
			setResponsesPage(1);
		}, 250);
		return () => clearTimeout(timer);
	}, [responsesModalGroup, responsesSearch, fetchGroupResponses]);

	// Agregacja odpowiedzi po użytkowniku dla całej grupy (lub 1 pytania)
	const aggregatedUsers = useMemo<GroupedUserResponse[]>(() => {
		if (!responsesModalGroup) return [];
		const qList = responsesModalGroup.questions;
		const byUser = new Map<number, GroupedUserResponse>();

		for (const q of qList) {
			const payload = groupResponsesMap[q.id];
			const items = payload?.items ?? [];
			for (const item of items) {
				let entry = byUser.get(item.userId);
				if (!entry) {
					entry = {
						userId: item.userId,
						fullName: item.fullName,
						email: item.email,
						overallStatus: "PENDING",
						answeredCount: 0,
						snoozedCount: 0,
						pendingCount: 0,
						totalQuestions: qList.length,
						skipCountSum: 0,
						perQuestion: [],
					};
					byUser.set(item.userId, entry);
				}

				const st = item.status as "ANSWERED" | "SNOOZED" | "PENDING";
				if (st === "ANSWERED") entry.answeredCount += 1;
				else if (st === "SNOOZED") entry.snoozedCount += 1;
				else entry.pendingCount += 1;

				entry.skipCountSum += item.skipCount ?? 0;
				entry.perQuestion.push({
					question: q,
					status: st,
					answerText: item.answerText,
					skipCount: item.skipCount ?? 0,
				});
			}
		}

		const list = Array.from(byUser.values()).map((entry) => {
			// Uzupełnij brakujące pytania jako PENDING (gdyby któreś API nie zwróciło wpisu)
			if (entry.perQuestion.length < qList.length) {
				const presentIds = new Set(entry.perQuestion.map((p) => p.question.id));
				for (const q of qList) {
					if (!presentIds.has(q.id)) {
						entry.perQuestion.push({
							question: q,
							status: "PENDING",
							answerText: null,
							skipCount: 0,
						});
						entry.pendingCount += 1;
					}
				}
			}
			entry.perQuestion.sort(
				(a, b) =>
					(a.question.batch_order ?? 0) - (b.question.batch_order ?? 0) ||
					a.question.id - b.question.id,
			);

			let overallStatus: "ANSWERED" | "SNOOZED" | "PENDING" = "PENDING";
			if (entry.answeredCount === qList.length && qList.length > 0) {
				overallStatus = "ANSWERED";
			} else if (entry.snoozedCount > 0) {
				overallStatus = "SNOOZED";
			} else if (entry.answeredCount > 0) {
				overallStatus = "PENDING"; // częściowo odpowiedziany — nadal w toku
			}
			return { ...entry, overallStatus };
		});

		const filtered =
			responsesStatus === "ALL"
				? list
				: list.filter((u) => {
						if (responsesStatus === "ANSWERED")
							return u.overallStatus === "ANSWERED";
						if (responsesStatus === "SNOOZED") return u.snoozedCount > 0;
						return u.overallStatus === "PENDING";
					});

		filtered.sort((a, b) => a.fullName.localeCompare(b.fullName, "pl"));
		return filtered;
	}, [responsesModalGroup, groupResponsesMap, responsesStatus]);

	const PAGE_SIZE = 20;
	const totalPages = Math.max(1, Math.ceil(aggregatedUsers.length / PAGE_SIZE));
	const safePage = Math.min(responsesPage, totalPages);
	const pagedUsers = useMemo(
		() =>
			aggregatedUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
		[aggregatedUsers, safePage],
	);

	const groupSummary = useMemo(() => {
		if (!responsesModalGroup) return null;
		const qCount = responsesModalGroup.questions.length;
		const allUsers = new Set<number>();
		let fullAnsweredUsers = 0;
		let anySnoozedUsers = 0;
		let totalSlotsAnswered = 0;
		let totalSlots = 0;

		for (const q of responsesModalGroup.questions) {
			const payload = groupResponsesMap[q.id];
			for (const item of payload?.items ?? []) {
				allUsers.add(item.userId);
			}
		}

		const userStats = new Map<
			number,
			{ answered: number; snoozed: number; total: number }
		>();
		for (const uid of allUsers) {
			userStats.set(uid, { answered: 0, snoozed: 0, total: qCount });
		}
		for (const q of responsesModalGroup.questions) {
			const payload = groupResponsesMap[q.id];
			for (const item of payload?.items ?? []) {
				const s = userStats.get(item.userId);
				if (!s) continue;
				if (item.status === "ANSWERED") {
					s.answered += 1;
					totalSlotsAnswered += 1;
				} else if (item.status === "SNOOZED") {
					s.snoozed += 1;
				}
				totalSlots += 1;
			}
		}

		for (const s of userStats.values()) {
			if (s.answered === qCount && qCount > 0) fullAnsweredUsers += 1;
			if (s.snoozed > 0) anySnoozedUsers += 1;
		}

		const audienceTotal = allUsers.size;
		const pendingUsers = Math.max(0, audienceTotal - fullAnsweredUsers);

		return {
			audienceTotal,
			fullAnsweredUsers,
			anySnoozedUsers,
			pendingUsers,
			totalSlotsAnswered,
			totalSlots,
		};
	}, [responsesModalGroup, groupResponsesMap]);

	const openCreateBatchModal = (initialCount = 3) => {
		setEditingQuestion(null);
		setEditorMode("BATCH");
		setSharedForm({
			batch_key: generateBatchKey(),
			audience_type: "ALL",
			audience_value: "",
			is_active: true,
			snooze_minutes: 20,
			expires_at: "",
		});
		setBatchItems(
			Array.from({ length: initialCount }, (_, idx) =>
				createEmptyBatchItem(idx),
			),
		);
		setEditorOpen(true);
	};

	const openEditGroupModal = (group: QuestionGroup) => {
		setEditingQuestion(null);
		setEditorMode("BATCH");
		const first = group.questions[0];
		setSharedForm({
			batch_key: group.batchKey || generateBatchKey(),
			audience_type: first.audience_type,
			audience_value: first.audience_value || "",
			is_active: group.questions.some((q) => q.is_active),
			snooze_minutes: first.snooze_minutes || 20,
			expires_at: first.expires_at ? first.expires_at.slice(0, 16) : "",
		});
		setBatchItems(
			group.questions.map((q, idx) => ({
				id: q.id,
				title: q.title,
				body: q.body,
				answer_type: q.answer_type,
				optionsText: Array.isArray(q.options) ? q.options.join("\n") : "",
				is_required: q.is_required,
				batch_order: q.batch_order ?? idx,
			})),
		);
		setEditorOpen(true);
	};

	const openEditSingleModal = (q: FollowupQuestionAdmin) => {
		setEditingQuestion(q);
		setEditorMode("SINGLE");
		setSharedForm({
			batch_key: q.batch_key || "",
			audience_type: q.audience_type,
			audience_value: q.audience_value || "",
			is_active: q.is_active,
			snooze_minutes: q.snooze_minutes || 20,
			expires_at: q.expires_at ? q.expires_at.slice(0, 16) : "",
		});
		setBatchItems([
			{
				id: q.id,
				title: q.title,
				body: q.body,
				answer_type: q.answer_type,
				optionsText: Array.isArray(q.options) ? q.options.join("\n") : "",
				is_required: q.is_required,
				batch_order: q.batch_order ?? 0,
			},
		]);
		setEditorOpen(true);
	};

	const addBatchItem = () => {
		setBatchItems((prev) => [...prev, createEmptyBatchItem(prev.length)]);
	};

	const duplicateBatchItem = (index: number) => {
		setBatchItems((prev) => {
			const src = prev[index];
			if (!src) return prev;
			const copy: BatchDraftItem = {
				...src,
				id: undefined,
				title: `${src.title} (kopia)`.trim(),
				batch_order: prev.length,
			};
			const next = [...prev, copy];
			return next.map((item, i) => ({ ...item, batch_order: i }));
		});
	};

	const moveBatchItem = (index: number, delta: -1 | 1) => {
		setBatchItems((prev) => {
			const target = index + delta;
			if (target < 0 || target >= prev.length) return prev;
			const next = [...prev];
			[next[index], next[target]] = [next[target], next[index]];
			return next.map((item, i) => ({ ...item, batch_order: i }));
		});
	};

	const removeBatchItem = (index: number) => {
		setBatchItems((prev) => {
			if (prev.length <= 1) return prev;
			return prev
				.filter((_, i) => i !== index)
				.map((item, i) => ({ ...item, batch_order: i }));
		});
	};

	const handleSaveQuestions = async (e: React.FormEvent) => {
		e.preventDefault();

		if (
			sharedForm.audience_type !== "ALL" &&
			!sharedForm.audience_value.trim()
		) {
			return toast.error("Wybierz odbiorcę dla modala");
		}

		const normalizedBatchKey =
			editorMode === "BATCH"
				? sharedForm.batch_key.trim() || generateBatchKey()
				: sharedForm.batch_key.trim() || null;

		const payloads: Array<{ id?: number; body: Record<string, any> }> = [];

		for (let i = 0; i < batchItems.length; i += 1) {
			const item = batchItems[i];
			if (!item.title.trim() || !item.body.trim()) {
				return toast.error(`Pytanie #${i + 1}: podaj tytuł i treść`);
			}

			const options =
				item.answer_type === "SINGLE_CHOICE" ||
				item.answer_type === "MULTI_CHOICE"
					? item.optionsText
							.split(/\r?\n|,/)
							.map((s) => s.trim())
							.filter(Boolean)
					: [];

			if (
				(item.answer_type === "SINGLE_CHOICE" ||
					item.answer_type === "MULTI_CHOICE") &&
				options.length < 2
			) {
				return toast.error(
					`Pytanie #${i + 1}: dla pytania wyboru podaj co najmniej 2 opcje`,
				);
			}

			payloads.push({
				id: item.id,
				body: {
					title: item.title.trim(),
					body: item.body.trim(),
					answer_type: item.answer_type,
					options,
					audience_type: sharedForm.audience_type,
					audience_value:
						sharedForm.audience_type === "ALL"
							? null
							: sharedForm.audience_value.trim(),
					batch_key: normalizedBatchKey,
					batch_order: i,
					is_required: item.is_required,
					is_active: sharedForm.is_active,
					snooze_minutes: Number(sharedForm.snooze_minutes) || 20,
					expires_at: sharedForm.expires_at
						? new Date(sharedForm.expires_at).toISOString()
						: null,
				},
			});
		}

		try {
			setSavingQuestion(true);
			const token = localStorage.getItem("accessToken");
			const baseHeaders = {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			};

			for (const p of payloads) {
				const url = p.id
					? `/api/followup-questions/admin/${p.id}`
					: "/api/followup-questions/admin";
				const method = p.id ? "PATCH" : "POST";
				const res = await fetch(url, {
					method,
					headers: baseHeaders,
					body: JSON.stringify(p.body),
				});
				if (!res.ok) {
					const errJson = await res.json().catch(() => ({}));
					throw new Error(errJson.error || "Błąd zapisu pytania");
				}
			}

			toast.success(
				payloads.length > 1
					? `Zapisano modal z ${payloads.length} pytaniami`
					: editingQuestion
						? "Pytanie zaktualizowane"
						: "Pytanie dodane",
			);
			setEditorOpen(false);
			await fetchFollowupData();
		} catch (err: any) {
			toast.error(err?.message || "Nie udało się zapisać pytań");
		} finally {
			setSavingQuestion(false);
		}
	};

	const handleToggleGroupActive = async (group: QuestionGroup) => {
		const nextActive = !group.isActive;
		try {
			const token = localStorage.getItem("accessToken");
			await Promise.all(
				group.questions.map(async (q) => {
					const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
						method: "PATCH",
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
						body: JSON.stringify({ is_active: nextActive }),
					});
					if (!res.ok) throw new Error("Błąd zmiany statusu");
				}),
			);
			toast.success(
				nextActive ? "Grupa pytań włączona" : "Grupa pytań wyłączona",
			);
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zmienić statusu grupy");
		}
	};

	const handleDeleteGroup = async (group: QuestionGroup) => {
		const msg =
			group.questions.length > 1
				? `Usunąć cały modal "${group.label}" (${group.questions.length} pytań) wraz z odpowiedziami?`
				: `Usunąć pytanie "${group.questions[0].title}" wraz z odpowiedziami?`;
		if (!confirm(msg)) return;
		try {
			const token = localStorage.getItem("accessToken");
			await Promise.all(
				group.questions.map(async (q) => {
					const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					});
					if (!res.ok) throw new Error("Błąd usuwania pytania");
				}),
			);
			toast.success(
				group.questions.length > 1
					? "Grupa pytań usunięta"
					: "Pytanie usunięte",
			);
			if (responsesModalGroup?.groupKey === group.groupKey) {
				setResponsesModalGroup(null);
			}
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się usunąć pytań");
		}
	};

	const handleResetSnooze = async (questionId: number, userId: number) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				`/api/followup-questions/admin/${questionId}/responses/${userId}/reset-snooze`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			if (!res.ok) throw new Error("Błąd resetowania odłożenia");
			toast.success("Odłożenie zresetowane");
			if (responsesModalGroup) {
				await fetchGroupResponses(responsesModalGroup, responsesSearch);
			}
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zresetować odłożenia");
		}
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie pytań uzupełniających..." />;

	const activeCount = questions.filter((q) => q.is_active).length;
	const totalAnswered = questions.reduce(
		(acc, q) => acc + (q.stats?.answeredCount || 0),
		0,
	);
	const totalSnoozed = questions.reduce(
		(acc, q) => acc + (q.stats?.snoozedCount || 0),
		0,
	);

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Modali/grup: <strong>{questionGroups.length}</strong> • Pytań:{" "}
					<strong>{questions.length}</strong> • Aktywnych:{" "}
					<strong>{activeCount}</strong> • Odpowiedzi:{" "}
					<strong>{totalAnswered}</strong> • Odłożonych:{" "}
					<strong>{totalSnoozed}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchFollowupData}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={() => openCreateBatchModal(3)}
						>
							<Layers size={16} />
							Nowy modal (wiele pytań)
						</button>
					)}
				</div>
			</div>

			{questionGroups.length === 0 ? (
				<div className={styles.stateBox}>Brak pytań uzupełniających.</div>
			) : (
				<div className={styles.cardsGrid}>
					{questionGroups.map((group) => {
						const isCollapsed = !!collapsedGroups[group.groupKey];
						const isBatch = group.questions.length > 1 || !!group.batchKey;

						return (
							<div key={group.groupKey} className={styles.itemCard}>
								<div className={styles.itemCard__top}>
									<div style={{ minWidth: 0 }}>
										<div
											style={{
												display: "flex",
												alignItems: "center",
												gap: 8,
												flexWrap: "wrap",
											}}
										>
											{isBatch && (
												<button
													type="button"
													className={styles.iconBtn}
													onClick={() =>
														setCollapsedGroups((prev) => ({
															...prev,
															[group.groupKey]: !prev[group.groupKey],
														}))
													}
													title={
														isCollapsed ? "Rozwiń pytania" : "Zwiń pytania"
													}
												>
													{isCollapsed ? (
														<ChevronRight size={15} />
													) : (
														<ChevronDown size={15} />
													)}
												</button>
											)}
											<h3 className={styles.itemCard__title}>{group.label}</h3>
											<span
												className={`${styles.badge} ${
													group.isActive
														? styles["badge--success"]
														: styles["badge--danger"]
												}`}
											>
												{group.isActive ? "Aktywne" : "Wyłączone"}
											</span>
											<span className={styles.tag}>
												{group.questions.length}{" "}
												{group.questions.length === 1 ? "pytanie" : "pytań"}
											</span>
										</div>
										<p className={styles.itemCard__sub}>
											{audienceLabelFor(
												group.audienceType,
												group.audienceValue,
											)}
										</p>
									</div>

									{canManage && (
										<div style={{ display: "flex", gap: 6 }}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => openEditGroupModal(group)}
												title="Edytuj modal / serię pytań"
											>
												<Edit size={15} />
											</button>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => handleToggleGroupActive(group)}
												title={group.isActive ? "Wyłącz grupę" : "Włącz grupę"}
											>
												<Power size={15} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
												onClick={() => handleDeleteGroup(group)}
												title="Usuń grupę"
											>
												<Trash2 size={15} />
											</button>
										</div>
									)}
								</div>

								{!isCollapsed && (
									<div
										style={{
											display: "flex",
											flexDirection: "column",
											gap: 6,
											paddingLeft: isBatch ? 12 : 0,
											borderLeft: isBatch
												? "2px solid var(--border-color)"
												: "none",
										}}
									>
										{group.questions.map((q, idx) => {
											const stats = q.stats;
											const answered = stats?.answeredCount ?? 0;
											const total = stats?.audienceTotal ?? 0;
											return (
												<div
													key={q.id}
													style={{
														display: "flex",
														alignItems: "center",
														justifyContent: "space-between",
														gap: 10,
														fontSize: 13,
														padding: "6px 8px",
														borderRadius: 8,
														background: "var(--bg-subtle)",
													}}
												>
													<div style={{ minWidth: 0 }}>
														<strong>
															{idx + 1}. {q.title}
														</strong>{" "}
														<span className={styles.tag}>{q.answer_type}</span>
														<div
															style={{
																color: "var(--text-secondary)",
																fontSize: 12.5,
															}}
														>
															{q.body}
														</div>
													</div>
													<div
														style={{
															display: "flex",
															alignItems: "center",
															gap: 6,
															flexShrink: 0,
														}}
													>
														<span
															style={{
																fontSize: 12,
																color: "var(--text-muted)",
															}}
														>
															{total > 0 ? `${answered}/${total}` : answered}
														</span>
														{canManage && (
															<button
																type="button"
																className={styles.iconBtn}
																onClick={() => openEditSingleModal(q)}
																title="Edytuj pojedyncze pytanie"
															>
																<Edit size={13} />
															</button>
														)}
													</div>
												</div>
											);
										})}
									</div>
								)}

								<div
									style={{
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										gap: 10,
										flexWrap: "wrap",
										paddingTop: 6,
										borderTop: "1px solid var(--border-color)",
									}}
								>
									<span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
										Odpowiedzi (suma): <strong>{group.answeredSum}</strong>
										{group.audienceTotalMax > 0
											? ` (grupa ~${group.audienceTotalMax} os.)`
											: ""}{" "}
										• Odłożone: <strong>{group.snoozedSum}</strong>
									</span>
									<button
										type="button"
										className={`${styles.btn} ${styles["btn--secondary"]}`}
										onClick={() => openResponsesModalForGroup(group)}
									>
										<Eye size={14} />
										Odpowiedzi grupy
									</button>
								</div>
							</div>
						);
					})}
				</div>
			)}

			{/* MODAL TWORZENIA / EDYCJI MODALA Z WIELOMA PYTANIAMI */}
			{editorOpen && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setEditorOpen(false)}
				>
					<form
						className={styles.modalCard}
						style={{ maxWidth: 820 }}
						onSubmit={handleSaveQuestions}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<div>
								<h3 className={styles.modalCard__title}>
									{editorMode === "SINGLE" && editingQuestion
										? "Edytuj pytanie uzupełniające"
										: `Modal z pytaniami (${batchItems.length})`}
								</h3>
								<p className={styles.itemCard__sub} style={{ margin: 0 }}>
									Wspólne ustawienia modala + dowolna liczba pytań w jednej
									serii
								</p>
							</div>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setEditorOpen(false)}
							>
								<X size={16} />
							</button>
						</div>

						<div className={styles.modalCard__body}>
							{/* WSPÓLNE USTAWIENIA MODALA */}
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "2fr 1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Klucz modala / serii (batch_key)</label>
									<input
										className={styles.input}
										value={sharedForm.batch_key}
										onChange={(e) =>
											setSharedForm({
												...sharedForm,
												batch_key: e.target.value,
											})
										}
										placeholder="np. ankieta-grudzien"
									/>
								</div>
								<div className={styles.field}>
									<label>Odłożenie (min)</label>
									<input
										className={styles.input}
										type="number"
										min={1}
										value={sharedForm.snooze_minutes}
										onChange={(e) =>
											setSharedForm({
												...sharedForm,
												snooze_minutes: Number(e.target.value) || 20,
											})
										}
									/>
								</div>
								<div className={styles.field}>
									<label>Wygasa</label>
									<input
										className={styles.input}
										type="datetime-local"
										value={sharedForm.expires_at}
										onChange={(e) =>
											setSharedForm({
												...sharedForm,
												expires_at: e.target.value,
											})
										}
									/>
								</div>
							</div>

							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Odbiorcy</label>
									<select
										className={styles.select}
										value={sharedForm.audience_type}
										onChange={(e) =>
											setSharedForm({
												...sharedForm,
												audience_type: e.target.value as FollowupAudienceType,
												audience_value: "",
											})
										}
									>
										<option value="ALL">Wszyscy użytkownicy</option>
										<option value="TEAM">Wybrany zespół</option>
										<option value="USER">Konkretna osoba</option>
									</select>
								</div>
								{sharedForm.audience_type === "TEAM" && (
									<div className={styles.field}>
										<label>Zespół *</label>
										<select
											className={styles.select}
											value={sharedForm.audience_value}
											onChange={(e) =>
												setSharedForm({
													...sharedForm,
													audience_value: e.target.value,
												})
											}
										>
											<option value="">— wybierz zespół —</option>
											{teams.map((t) => (
												<option key={t.id} value={String(t.id)}>
													{t.name}
												</option>
											))}
										</select>
									</div>
								)}
								{sharedForm.audience_type === "USER" && (
									<div className={styles.field}>
										<label>Użytkownik *</label>
										<select
											className={styles.select}
											value={sharedForm.audience_value}
											onChange={(e) =>
												setSharedForm({
													...sharedForm,
													audience_value: e.target.value,
												})
											}
										>
											<option value="">— wybierz osobę —</option>
											{users.map((u) => (
												<option key={u.id} value={String(u.id)}>
													{u.first_name} {u.last_name} ({u.email})
												</option>
											))}
										</select>
									</div>
								)}
							</div>

							<label
								style={{
									display: "flex",
									gap: 8,
									alignItems: "center",
									fontSize: 13,
								}}
							>
								<input
									type="checkbox"
									checked={sharedForm.is_active}
									onChange={(e) =>
										setSharedForm({
											...sharedForm,
											is_active: e.target.checked,
										})
									}
								/>
								Aktywne od razu (dla całego modala)
							</label>

							{/* LISTA PYTAŃ W MODALU */}
							<div
								style={{
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									paddingTop: 8,
									borderTop: "1px solid var(--border-color)",
								}}
							>
								<strong>Pytania w tym modalu ({batchItems.length})</strong>
								{editorMode === "BATCH" && (
									<div style={{ display: "flex", gap: 6 }}>
										<button
											type="button"
											className={`${styles.btn} ${styles["btn--secondary"]}`}
											onClick={addBatchItem}
										>
											<Plus size={14} />
											Dodaj pytanie
										</button>
									</div>
								)}
							</div>

							<div
								style={{ display: "flex", flexDirection: "column", gap: 12 }}
							>
								{batchItems.map((item, idx) => (
									<div
										key={item.id ?? `draft-${idx}`}
										className={styles.itemCard}
										style={{ padding: 12 }}
									>
										<div className={styles.itemCard__top}>
											<strong>Pytanie #{idx + 1}</strong>
											{editorMode === "BATCH" && (
												<div style={{ display: "flex", gap: 4 }}>
													<button
														type="button"
														className={styles.iconBtn}
														disabled={idx === 0}
														onClick={() => moveBatchItem(idx, -1)}
														title="W górę"
													>
														<ArrowUp size={14} />
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														disabled={idx === batchItems.length - 1}
														onClick={() => moveBatchItem(idx, 1)}
														title="W dół"
													>
														<ArrowDown size={14} />
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() => duplicateBatchItem(idx)}
														title="Duplikuj pytanie"
													>
														<Copy size={14} />
													</button>
													<button
														type="button"
														className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
														disabled={batchItems.length <= 1}
														onClick={() => removeBatchItem(idx)}
														title="Usuń pytanie z modala"
													>
														<Trash2 size={14} />
													</button>
												</div>
											)}
										</div>

										<div className={styles.field}>
											<label>Tytuł *</label>
											<input
												className={styles.input}
												required
												value={item.title}
												onChange={(e) =>
													setBatchItems((prev) =>
														prev.map((it, i) =>
															i === idx ? { ...it, title: e.target.value } : it,
														),
													)
												}
											/>
										</div>

										<div className={styles.field}>
											<label>Treść pytania *</label>
											<textarea
												className={styles.textarea}
												required
												rows={2}
												value={item.body}
												onChange={(e) =>
													setBatchItems((prev) =>
														prev.map((it, i) =>
															i === idx ? { ...it, body: e.target.value } : it,
														),
													)
												}
											/>
										</div>

										<div
											style={{
												display: "grid",
												gridTemplateColumns: "1fr auto",
												gap: 10,
												alignItems: "center",
											}}
										>
											<div className={styles.field} style={{ margin: 0 }}>
												<label>Typ odpowiedzi</label>
												<select
													className={styles.select}
													value={item.answer_type}
													onChange={(e) =>
														setBatchItems((prev) =>
															prev.map((it, i) =>
																i === idx
																	? {
																			...it,
																			answer_type: e.target
																				.value as FollowupAnswerType,
																		}
																	: it,
															),
														)
													}
												>
													<option value="TEXT">Tekst</option>
													<option value="NUMBER">Liczba</option>
													<option value="SINGLE_CHOICE">
														Jednokrotny wybór
													</option>
													<option value="MULTI_CHOICE">
														Wielokrotny wybór
													</option>
												</select>
											</div>

											<label
												style={{
													display: "flex",
													gap: 6,
													alignItems: "center",
													fontSize: 13,
													paddingTop: 18,
												}}
											>
												<input
													type="checkbox"
													checked={item.is_required}
													onChange={(e) =>
														setBatchItems((prev) =>
															prev.map((it, i) =>
																i === idx
																	? { ...it, is_required: e.target.checked }
																	: it,
															),
														)
													}
												/>
												Wymagane
											</label>
										</div>

										{(item.answer_type === "SINGLE_CHOICE" ||
											item.answer_type === "MULTI_CHOICE") && (
											<div className={styles.field}>
												<label>
													Opcje (po jednej w linii lub po przecinku)
												</label>
												<textarea
													className={styles.textarea}
													rows={2}
													value={item.optionsText}
													onChange={(e) =>
														setBatchItems((prev) =>
															prev.map((it, i) =>
																i === idx
																	? { ...it, optionsText: e.target.value }
																	: it,
															),
														)
													}
												/>
											</div>
										)}
									</div>
								))}
							</div>
						</div>

						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setEditorOpen(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								disabled={savingQuestion}
							>
								<Save size={15} />
								{savingQuestion
									? "Zapisywanie..."
									: batchItems.length > 1
										? `Zapisz modal (${batchItems.length} pytań)`
										: "Zapisz"}
							</button>
						</div>
					</form>
				</div>
			)}

			{/* MODAL ODPOWIEDZI — GRUPOWANY PO UŻYTKOWNIKU W RAMACH SERII */}
			{responsesModalGroup && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setResponsesModalGroup(null)}
				>
					<div
						className={styles.modalCard}
						style={{ maxWidth: 840 }}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<div>
								<h3 className={styles.modalCard__title}>
									{responsesModalGroup.label}
								</h3>
								<p className={styles.itemCard__sub} style={{ margin: 0 }}>
									Odpowiedzi pogrupowane po osobach (
									{responsesModalGroup.questions.length}{" "}
									{responsesModalGroup.questions.length === 1
										? "pytanie"
										: "pytań"}
									)
								</p>
							</div>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setResponsesModalGroup(null)}
							>
								<X size={16} />
							</button>
						</div>

						<div className={styles.modalCard__body}>
							{groupSummary && (
								<div className={styles.kpiGrid}>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Osoby w grupie</div>
										<div className={styles.kpiCard__value}>
											{groupSummary.audienceTotal}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>
											Komplet odpowiedzi
										</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--success)" }}
										>
											{groupSummary.fullAnsweredUsers}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>
											Z odłożeniem (snooze)
										</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--warning)" }}
										>
											{groupSummary.anySnoozedUsers}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>
											Odpowiedzi (sloty)
										</div>
										<div className={styles.kpiCard__value}>
											{groupSummary.totalSlotsAnswered} /{" "}
											{groupSummary.totalSlots}
										</div>
									</div>
								</div>
							)}

							<div className={styles.filtersRow}>
								<div className={styles.filtersRow__search}>
									<input
										className={styles.input}
										placeholder="Szukaj konkretnej osoby lub e-maila..."
										value={responsesSearch}
										onChange={(e) => setResponsesSearch(e.target.value)}
									/>
								</div>
								<select
									className={styles.select}
									style={{ width: "auto" }}
									value={responsesStatus}
									onChange={(e) => {
										setResponsesStatus(e.target.value as ResponseStatusFilter);
										setResponsesPage(1);
									}}
								>
									<option value="ALL">Wszystkie statusy</option>
									<option value="ANSWERED">Komplet odpowiedzi</option>
									<option value="SNOOZED">Mają snooze</option>
									<option value="PENDING">W toku / czekają</option>
								</select>
							</div>

							{responsesLoading ? (
								<SectionLoader text="Ładowanie pogrupowanych odpowiedzi..." />
							) : pagedUsers.length === 0 ? (
								<div className={styles.stateBox}>
									Brak wpisów dla wybranego filtra.
								</div>
							) : (
								<>
									<div
										style={{ display: "flex", flexDirection: "column", gap: 8 }}
									>
										{pagedUsers.map((u) => {
											const isExpanded = !!expandedUsers[u.userId];
											return (
												<div key={u.userId} className={styles.itemCard}>
													<div className={styles.itemCard__top}>
														<div>
															<div
																style={{
																	display: "flex",
																	alignItems: "center",
																	gap: 8,
																	flexWrap: "wrap",
																}}
															>
																<button
																	type="button"
																	className={styles.iconBtn}
																	onClick={() =>
																		setExpandedUsers((prev) => ({
																			...prev,
																			[u.userId]: !prev[u.userId],
																		}))
																	}
																>
																	{isExpanded ? (
																		<ChevronDown size={14} />
																	) : (
																		<ChevronRight size={14} />
																	)}
																</button>
																<strong>{u.fullName}</strong>
																<span
																	className={`${styles.badge} ${
																		u.overallStatus === "ANSWERED"
																			? styles["badge--success"]
																			: u.overallStatus === "SNOOZED"
																				? styles["badge--warning"]
																				: styles["badge--danger"]
																	}`}
																>
																	{u.answeredCount}/{u.totalQuestions}{" "}
																	odpowiedzi
																</span>
																{u.snoozedCount > 0 && (
																	<span className={styles.tag}>
																		Snooze: {u.snoozedCount} (łącznie{" "}
																		{u.skipCountSum}x)
																	</span>
																)}
															</div>
															<div className={styles.itemCard__sub}>
																{u.email}
															</div>
														</div>
													</div>

													{isExpanded && (
														<div
															style={{
																display: "flex",
																flexDirection: "column",
																gap: 6,
																marginTop: 8,
																paddingTop: 8,
																borderTop: "1px solid var(--border-color)",
															}}
														>
															{u.perQuestion.map((pq) => (
																<div
																	key={pq.question.id}
																	style={{
																		display: "flex",
																		flexDirection: "column",
																		gap: 4,
																		padding: "8px 10px",
																		borderRadius: 8,
																		background: "var(--bg-subtle)",
																		fontSize: 13,
																	}}
																>
																	<div
																		style={{
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "space-between",
																			gap: 8,
																		}}
																	>
																		<div>
																			<strong>{pq.question.title}</strong>{" "}
																			<span
																				className={`${styles.badge} ${
																					pq.status === "ANSWERED"
																						? styles["badge--success"]
																						: pq.status === "SNOOZED"
																							? styles["badge--warning"]
																							: styles["badge--danger"]
																				}`}
																			>
																				{pq.status === "ANSWERED"
																					? "Odpowiedział"
																					: pq.status === "SNOOZED"
																						? `Odłożył (${pq.skipCount}x)`
																						: "Czeka"}
																			</span>
																		</div>
																		{canManage && pq.status === "SNOOZED" && (
																			<button
																				type="button"
																				className={`${styles.btn} ${styles["btn--secondary"]}`}
																				onClick={() =>
																					handleResetSnooze(
																						pq.question.id,
																						u.userId,
																					)
																				}
																			>
																				<RotateCcw size={13} />
																				Cofnij snooze
																			</button>
																		)}
																	</div>
																	{pq.answerText && (
																		<div
																			style={{
																				color: "var(--text-primary)",
																				whiteSpace: "pre-wrap",
																			}}
																		>
																			{pq.answerText}
																		</div>
																	)}
																</div>
															))}
														</div>
													)}
												</div>
											);
										})}
									</div>

									<div className={styles.pagination}>
										<span>
											Strona {safePage} z {totalPages} ({aggregatedUsers.length}{" "}
											osób)
										</span>
										<div className={styles.pagination__actions}>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={safePage <= 1}
												onClick={() => setResponsesPage((p) => p - 1)}
											>
												Poprzednia
											</button>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={safePage >= totalPages}
												onClick={() => setResponsesPage((p) => p + 1)}
											>
												Następna
											</button>
										</div>
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			)}
		</>
	);
}
