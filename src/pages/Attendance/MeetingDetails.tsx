import { useCallback, useEffect, useMemo, useState } from "react";
import {
	ArrowLeft,
	Check,
	X,
	Minus,
	Pencil,
	Clock,
	AlertTriangle,
	CheckCircle2,
	Circle,
	Search,
} from "lucide-react";
import { attendanceApi } from "../../api/attendance.api";
import type { AttendanceRecord, Meeting } from "../../api/attendance.api";
import styles from "./Attendance.module.css";

interface Props {
	meetingId: number;
	onBack: () => void;
}

type EditStatus = "present" | "absent" | "excused" | null;

type LocalRecord = AttendanceRecord & {
	dirty?: boolean;
	editStatus?: EditStatus;
};

function getApiError(err: unknown, fallback: string): string {
	const axiosErr = err as { response?: { data?: { error?: string } } };
	return axiosErr?.response?.data?.error || fallback;
}

function recordKey(r: AttendanceRecord, index: number): string {
	if (r.member_id && r.member_id > 0) return `member-${r.member_id}`;
	if (r.id && r.id > 0) return `rec-${r.id}`;
	return `row-${index}`;
}

export default function MeetingDetails({ meetingId, onBack }: Props) {
	const [meeting, setMeeting] = useState<Meeting | null>(null);
	const [records, setRecords] = useState<LocalRecord[]>([]);
	const [searchQuery, setSearchQuery] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [successMsg, setSuccessMsg] = useState<string | null>(null);
	const [isEditing, setIsEditing] = useState(false);

	const loadMeeting = useCallback(() => {
		setLoading(true);
		setError(null);
		setIsEditing(false);
		setSearchQuery("");
		attendanceApi
			.getMeeting(meetingId)
			.then((data) => {
				setMeeting(data.meeting);
				setRecords(
					(data.records || []).map((r: AttendanceRecord) => ({
						...r,
						dirty: false,
						editStatus: undefined,
					})),
				);
			})
			.catch((err) => setError(getApiError(err, "Błąd ładowania")))
			.finally(() => setLoading(false));
	}, [meetingId]);

	useEffect(() => {
		loadMeeting();
	}, [loadMeeting]);

	const startEditing = () => {
		const alreadyChecked = meeting?.attendance_checked === true;

		setRecords((prev) =>
			prev.map((r) => ({
				...r,
				editStatus: alreadyChecked ? r.status : null,
				dirty: false,
				is_late: alreadyChecked ? r.is_late : false,
				note: alreadyChecked ? r.note : "",
			})),
		);
		setIsEditing(true);
		setSuccessMsg(null);
		setError(null);
	};

	const updateRecordByKey = (key: string, patch: Partial<LocalRecord>) => {
		setRecords((prev) =>
			prev.map((r, idx) =>
				recordKey(r, idx) === key ? { ...r, ...patch, dirty: true } : r,
			),
		);
		setSuccessMsg(null);
	};

	const setAll = (status: EditStatus) => {
		setRecords((prev) =>
			prev.map((r) => ({ ...r, editStatus: status, dirty: true })),
		);
		setSuccessMsg(null);
	};

	const handleSave = async () => {
		setSaving(true);
		setError(null);
		try {
			const toSend = records
				.filter((r) => r.editStatus !== null && r.editStatus !== undefined)
				.map((r) => ({
					id: r.id,
					member_id: r.member_id,
					status: r.editStatus as "present" | "absent" | "excused",
					is_late: r.is_late,
					note: r.note,
				}));

			if (toSend.length === 0) {
				setError("Nie zaznaczono żadnego statusu do zapisania");
				setSaving(false);
				return;
			}

			await attendanceApi.updateRecords(meetingId, toSend as any);

			setMeeting((prev) =>
				prev ? { ...prev, attendance_checked: true } : prev,
			);

			setRecords((prev) =>
				prev.map((r) => ({
					...r,
					status: (r.editStatus ?? r.status) as AttendanceRecord["status"],
					dirty: false,
					editStatus: undefined,
				})),
			);

			setSuccessMsg(
				`Zapisano zmiany (${toSend.length} ${
					toSend.length === 1 ? "osoba" : "osób"
				})`,
			);
			setTimeout(() => setSuccessMsg(null), 3000);
			setIsEditing(false);
		} catch (err) {
			setError(getApiError(err, "Nie udało się zapisać"));
		} finally {
			setSaving(false);
		}
	};

	const keyedRecords = useMemo(
		() => records.map((r, idx) => ({ record: r, key: recordKey(r, idx) })),
		[records],
	);

	const visibleRecords = useMemo(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return keyedRecords;
		return keyedRecords.filter(({ record: r }) => {
			const full1 = `${r.last_name || ""} ${r.first_name || ""}`.toLowerCase();
			const full2 = `${r.first_name || ""} ${r.last_name || ""}`.toLowerCase();
			return full1.includes(q) || full2.includes(q);
		});
	}, [keyedRecords, searchQuery]);

	if (loading) {
		return (
			<p className={styles.loading} role="status" aria-live="polite">
				Ładowanie spotkania…
			</p>
		);
	}
	if (error && !meeting) {
		return (
			<p className={styles.error} role="alert">
				Błąd: {error}
			</p>
		);
	}
	if (!meeting) return null;

	const alreadyChecked = meeting.attendance_checked === true;

	const presentCount = records.filter((r) => r.status === "present").length;
	const absentCount = records.filter((r) => r.status === "absent").length;
	const excusedCount = records.filter((r) => r.status === "excused").length;

	const selectedCount = records.filter(
		(r) => r.editStatus !== null && r.editStatus !== undefined,
	).length;

	const dirtyCount = records.filter((r) => r.dirty).length;

	const searchBar = (
		<label className={styles.mySearch}>
			<Search size={15} aria-hidden="true" />
			<input
				type="search"
				value={searchQuery}
				onChange={(e) => setSearchQuery(e.target.value)}
				placeholder="Szukaj po imieniu lub nazwisku…"
				aria-label="Szukaj członka po imieniu lub nazwisku"
			/>
			{searchQuery && (
				<button
					type="button"
					className={styles.iconClear}
					onClick={() => setSearchQuery("")}
					aria-label="Wyczyść wyszukiwanie"
				>
					<X size={14} aria-hidden="true" />
				</button>
			)}
		</label>
	);

	return (
		<div className={styles.details}>
			<button type="button" className={styles.backBtn} onClick={onBack}>
				<ArrowLeft size={16} aria-hidden="true" />
				<span>Wróć do listy</span>
			</button>

			<div className={styles.detailsHeader}>
				<div>
					<h2 className={styles.detailsTitle}>{meeting.title}</h2>
					<div className={styles.detailsMeta}>
						<span>{meeting.pillar_label}</span>
						{meeting.subteam_name && (
							<>
								<span aria-hidden="true">•</span>
								<span className={styles.subteamBadge}>
									{meeting.subteam_name}
								</span>
							</>
						)}
						<span aria-hidden="true">•</span>
						<span>
							{new Date(meeting.meeting_date).toLocaleDateString("pl-PL", {
								day: "2-digit",
								month: "long",
								year: "numeric",
							})}
						</span>
					</div>
				</div>

				<div className={styles.detailsSummary}>
					{alreadyChecked ? (
						<>
							<span className={styles.statPresent}>
								<Check size={16} aria-hidden="true" /> {presentCount}
							</span>
							<span className={styles.statAbsent}>
								<X size={16} aria-hidden="true" /> {absentCount}
							</span>
							<span className={styles.statExcused}>
								<Minus size={16} aria-hidden="true" /> {excusedCount}
							</span>
						</>
					) : (
						<span className={styles.statNotChecked}>
							<Clock size={16} aria-hidden="true" />
							<span>Frekwencja nie została jeszcze sprawdzona</span>
						</span>
					)}
				</div>
			</div>

			{!isEditing ? (
				<>
					<div className={styles.previewActions}>
						<button
							type="button"
							className={styles.actionBtnPrimary}
							onClick={startEditing}
						>
							{alreadyChecked ? (
								<>
									<Pencil size={16} aria-hidden="true" />
									<span>Edytuj frekwencję</span>
								</>
							) : (
								<>
									<CheckCircle2 size={16} aria-hidden="true" />
									<span>Sprawdź frekwencję</span>
								</>
							)}
						</button>
						{searchBar}
					</div>

					<div className={styles.recordsScroll}>
						<div className={styles.recordsHeader}>
							<span>Członek</span>
							<span>Status</span>
							<span>Spóźnienie</span>
							<span>Uwaga</span>
						</div>

						<div className={styles.recordsList}>
							{visibleRecords.length === 0 ? (
								<p className={styles.empty}>Brak pasujących osób.</p>
							) : (
								visibleRecords.map(({ record: r, key }) => (
									<div key={key} className={styles.recordRow}>
										<div className={styles.recordName}>
											{r.last_name} {r.first_name}
										</div>

										<div className={styles.recordStatus}>
											{alreadyChecked ? (
												<span
													className={
														r.status === "present"
															? styles.statusBadgePresent
															: r.status === "absent"
																? styles.statusBadgeAbsent
																: styles.statusBadgeExcused
													}
												>
													{r.status === "present" ? (
														<>
															<Check size={14} aria-hidden="true" /> Obecny
														</>
													) : r.status === "absent" ? (
														<>
															<X size={14} aria-hidden="true" /> Nieobecny
														</>
													) : (
														<>
															<Minus size={14} aria-hidden="true" />{" "}
															Usprawiedliwiony
														</>
													)}
												</span>
											) : (
												<span className={styles.statusNotChecked}>
													<Circle size={12} aria-hidden="true" /> nie sprawdzono
												</span>
											)}
										</div>

										<div className={styles.recordLate}>
											{alreadyChecked && r.is_late ? (
												<>
													<AlertTriangle size={14} aria-hidden="true" />{" "}
													Spóźniony
												</>
											) : (
												"—"
											)}
										</div>

										<div className={styles.recordNoteReadonly}>
											{alreadyChecked ? r.note || "—" : "—"}
										</div>
									</div>
								))
							)}
						</div>
					</div>

					{successMsg && (
						<div className={styles.success} role="status">
							{successMsg}
						</div>
					)}
					{error && (
						<div className={styles.error} role="alert">
							{error}
						</div>
					)}
				</>
			) : (
				<>
					<div className={styles.bulkActions}>
						<button
							type="button"
							className={styles.bulkBtn}
							onClick={() => setAll("present")}
						>
							<Check size={14} aria-hidden="true" /> Wszyscy obecni
						</button>
						<button
							type="button"
							className={styles.bulkBtn}
							onClick={() => setAll("absent")}
						>
							<X size={14} aria-hidden="true" /> Wszyscy nieobecni
						</button>
						<button
							type="button"
							className={styles.bulkBtn}
							onClick={() => setAll("excused")}
						>
							<Minus size={14} aria-hidden="true" /> Wszyscy usprawiedliwieni
						</button>
						<button
							type="button"
							className={styles.bulkBtnClear}
							onClick={() => setAll(null)}
						>
							<X size={14} aria-hidden="true" /> Wyczyść
						</button>
						{searchBar}
					</div>

					<div className={styles.recordsScroll}>
						<div className={styles.recordsHeader}>
							<span>Członek</span>
							<span>Status</span>
							<span>Spóźnienie</span>
							<span>Uwaga</span>
						</div>

						<div className={styles.recordsList}>
							{visibleRecords.length === 0 ? (
								<p className={styles.empty}>Brak pasujących osób.</p>
							) : (
								visibleRecords.map(({ record: r, key }) => (
									<div
										key={key}
										className={`${styles.recordRow} ${
											r.dirty ? styles.recordDirty : ""
										}`}
									>
										<div className={styles.recordName}>
											{r.last_name} {r.first_name}
											{r.dirty && (
												<span className={styles.dirtyDot} aria-hidden="true">
													●
												</span>
											)}
										</div>

										<div className={styles.recordStatus}>
											{(["present", "absent", "excused"] as const).map((s) => (
												<label
													key={s}
													className={
														r.editStatus === s
															? styles.statusActive
															: styles.statusLabel
													}
												>
													<input
														type="radio"
														name={`status-${key}`}
														value={s}
														checked={r.editStatus === s}
														onChange={() =>
															updateRecordByKey(key, { editStatus: s })
														}
													/>
													{s === "present"
														? "Obecny"
														: s === "absent"
															? "Nieobecny"
															: "Uspraw."}
												</label>
											))}

											{(r.editStatus === null ||
												r.editStatus === undefined) && (
												<span className={styles.statusEmpty}>
													<Circle size={12} aria-hidden="true" /> nie wybrano
												</span>
											)}
										</div>

										<label className={styles.recordLate}>
											<input
												type="checkbox"
												checked={r.is_late}
												onChange={(e) =>
													updateRecordByKey(key, { is_late: e.target.checked })
												}
												disabled={r.editStatus !== "present"}
											/>
											Spóźniony
										</label>

										<input
											type="text"
											className={styles.recordNote}
											placeholder="Notatka…"
											aria-label={`Notatka dla ${r.last_name} ${r.first_name}`}
											value={r.note}
											onChange={(e) =>
												updateRecordByKey(key, { note: e.target.value })
											}
										/>
									</div>
								))
							)}
						</div>
					</div>

					{error && (
						<div className={styles.error} role="alert">
							{error}
						</div>
					)}

					<div className={styles.actions}>
						<div className={styles.actionsInfo}>
							Wybrano: <strong>{selectedCount}</strong> / {records.length}
							{searchQuery.trim() && (
								<>
									{" "}
									· widoczne: <strong>{visibleRecords.length}</strong>
								</>
							)}
							{dirtyCount > 0 && (
								<span className={styles.dirtyInfo}>
									{" "}
									- zmieniono: {dirtyCount}
								</span>
							)}
						</div>
						<button
							type="button"
							className={styles.cancelBtn}
							onClick={loadMeeting}
							disabled={saving}
						>
							Anuluj
						</button>
						<button
							type="button"
							className={styles.saveBtn}
							onClick={handleSave}
							disabled={saving || selectedCount === 0}
						>
							{saving
								? "Zapisywanie…"
								: selectedCount > 0
									? `Zapisz zmiany (${selectedCount})`
									: "Zapisz zmiany"}
						</button>
					</div>
				</>
			)}
		</div>
	);
}
