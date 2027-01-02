import { BellRing } from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	fmtDate,
	fmtLeaveType,
	fullName,
	initials,
	isLowAttendance,
	LOW_ATTENDANCE_THRESHOLD,
	type MemberWithAttendance,
	type TeamLeavesResponse,
} from "./myTeam.types";

export type AttendancePeriod = "all" | "year" | "month" | "range";

export interface AttendanceFilterState {
	period: AttendancePeriod;
	year: number;
	month: number;
	from: string;
	to: string;
}

interface Props {
	teamLeaves: TeamLeavesResponse | null;
	attendanceData: MemberWithAttendance[];
	attendanceLoading: boolean;
	hasAttendance: boolean;
	attendanceFilter: AttendanceFilterState;
	availableYears: number[];
	onAttendanceFilterChange: (next: AttendanceFilterState) => void;
	lowAttendanceIds: number[];
	allLowSending: boolean;
	remindingUserIds: number[];
	onSendReminders: (memberIds: number[]) => void;
}

const MONTH_OPTIONS = [
	{ value: 1, label: "Styczeń" },
	{ value: 2, label: "Luty" },
	{ value: 3, label: "Marzec" },
	{ value: 4, label: "Kwiecień" },
	{ value: 5, label: "Maj" },
	{ value: 6, label: "Czerwiec" },
	{ value: 7, label: "Lipiec" },
	{ value: 8, label: "Sierpień" },
	{ value: 9, label: "Wrzesień" },
	{ value: 10, label: "Październik" },
	{ value: 11, label: "Listopad" },
	{ value: 12, label: "Grudzień" },
];

function pctClass(pct: number): string {
	if (pct >= 80) return styles.pctGood;
	if (pct >= 50) return styles.pctWarn;
	return styles.pctBad;
}

function formatFilterSummary(filter: AttendanceFilterState): string {
	if (filter.period === "year") return `Rok: ${filter.year}`;
	if (filter.period === "month") {
		const m = MONTH_OPTIONS.find((opt) => opt.value === filter.month)?.label;
		return `Miesiąc: ${m ?? filter.month} ${filter.year}`;
	}
	if (filter.period === "range") {
		return `Zakres: ${filter.from || "-"} – ${filter.to || "-"}`;
	}
	return "Cały okres";
}

export function TeamAttendanceTab({
	teamLeaves,
	attendanceData,
	attendanceLoading,
	hasAttendance,
	attendanceFilter,
	availableYears,
	onAttendanceFilterChange,
	lowAttendanceIds,
	allLowSending,
	remindingUserIds,
	onSendReminders,
}: Props) {
	const yearChoices = Array.from(
		new Set([
			...availableYears,
			attendanceFilter.year,
			new Date().getFullYear(),
		]),
	).sort((a, b) => b - a);

	const updateFilter = (patch: Partial<AttendanceFilterState>) => {
		onAttendanceFilterChange({ ...attendanceFilter, ...patch });
	};
	return (
		<div className={styles.overviewStack}>
			{teamLeaves &&
				(teamLeaves.active.length > 0 || teamLeaves.upcoming.length > 0) && (
					<section className={styles.panel}>
						<h2 className={styles.sectionTitle}>
							Urlopy zespołu
							{teamLeaves.active.length > 0 && (
								<span className={styles.sectionCount}>
									{teamLeaves.active.length} obecnie
								</span>
							)}
						</h2>

						{teamLeaves.active.length > 0 && (
							<div className={styles.subBlock}>
								<h3 className={styles.subTitle}>Aktualnie na urlopie</h3>
								<div className={styles.cardsGrid}>
									{teamLeaves.active.map((leave) => (
										<div key={leave.id} className={styles.infoCard}>
											<div className={styles.infoCardTop}>
												<span className={styles.infoCardTitle}>
													{leave.userName}
												</span>
												<span className={styles.tagDanger}>Na urlopie</span>
											</div>
											<div className={styles.infoCardMeta}>
												{fmtLeaveType(leave.type)} · {fmtDate(leave.startDate)}{" "}
												- {fmtDate(leave.endDate)}
											</div>
											{leave.reason && (
												<div className={styles.infoCardNote}>
													Powód: {leave.reason}
												</div>
											)}
										</div>
									))}
								</div>
							</div>
						)}

						{teamLeaves.upcoming.length > 0 && (
							<div className={styles.subBlock}>
								<h3 className={styles.subTitle}>Nadchodzące (30 dni)</h3>
								<div className={styles.cardsGrid}>
									{teamLeaves.upcoming.map((leave) => (
										<div key={leave.id} className={styles.infoCard}>
											<div className={styles.infoCardTop}>
												<span className={styles.infoCardTitle}>
													{leave.userName}
												</span>
												<span className={styles.tagWarn}>Wkrótce</span>
											</div>
											<div className={styles.infoCardMeta}>
												{fmtLeaveType(leave.type)} · {fmtDate(leave.startDate)}{" "}
												- {fmtDate(leave.endDate)}
											</div>
										</div>
									))}
								</div>
							</div>
						)}
					</section>
				)}

			<section className={styles.panel}>
				<div className={styles.sectionHeaderRow}>
					<h2 className={styles.sectionTitle}>
						Frekwencja zespołu
						<span className={styles.sectionCount}>{attendanceData.length}</span>
						{hasAttendance && (
							<span className={styles.sectionCount}>
								{formatFilterSummary(attendanceFilter)}
							</span>
						)}
					</h2>

					{lowAttendanceIds.length > 0 && (
						<button
							type="button"
							className={styles.primaryBtn}
							disabled={allLowSending}
							onClick={() => onSendReminders(lowAttendanceIds)}
						>
							<BellRing size={15} aria-hidden="true" />
							{allLowSending
								? "Wysyłanie…"
								: `Upomnij wszystkich < ${LOW_ATTENDANCE_THRESHOLD}% (${lowAttendanceIds.length})`}
						</button>
					)}
				</div>

				{hasAttendance && (
					<div
						className={styles.filterBar}
						aria-label="Filtr okresu frekwencji"
					>
						<label className={styles.filterField}>
							<span>Okres</span>
							<select
								value={attendanceFilter.period}
								onChange={(e) =>
									updateFilter({ period: e.target.value as AttendancePeriod })
								}
							>
								<option value="all">Cały okres</option>
								<option value="year">Rok</option>
								<option value="month">Miesiąc</option>
								<option value="range">Zakres dat</option>
							</select>
						</label>

						{(attendanceFilter.period === "year" ||
							attendanceFilter.period === "month") && (
							<label className={styles.filterField}>
								<span>Rok</span>
								<select
									value={attendanceFilter.year}
									onChange={(e) =>
										updateFilter({ year: Number(e.target.value) })
									}
								>
									{yearChoices.map((yr) => (
										<option key={yr} value={yr}>
											{yr}
										</option>
									))}
								</select>
							</label>
						)}

						{attendanceFilter.period === "month" && (
							<label className={styles.filterField}>
								<span>Miesiąc</span>
								<select
									value={attendanceFilter.month}
									onChange={(e) =>
										updateFilter({ month: Number(e.target.value) })
									}
								>
									{MONTH_OPTIONS.map((m) => (
										<option key={m.value} value={m.value}>
											{m.label}
										</option>
									))}
								</select>
							</label>
						)}

						{attendanceFilter.period === "range" && (
							<>
								<label className={styles.filterField}>
									<span>Od</span>
									<input
										type="date"
										value={attendanceFilter.from}
										onChange={(e) => updateFilter({ from: e.target.value })}
									/>
								</label>
								<label className={styles.filterField}>
									<span>Do</span>
									<input
										type="date"
										value={attendanceFilter.to}
										onChange={(e) => updateFilter({ to: e.target.value })}
									/>
								</label>
							</>
						)}

						{attendanceFilter.period !== "all" && (
							<button
								type="button"
								className={styles.secondaryBtn}
								onClick={() => updateFilter({ period: "all" })}
							>
								Wyczyść filtr
							</button>
						)}
					</div>
				)}

				{attendanceLoading ? (
					<div className={styles.stateBox}>Ładowanie frekwencji…</div>
				) : !hasAttendance || attendanceData.length === 0 ? (
					<div className={styles.stateBox}>
						{hasAttendance
							? `Brak danych frekwencji dla wybranego okresu (${formatFilterSummary(attendanceFilter)}).`
							: "Brak danych frekwencji dla tego zespołu."}
					</div>
				) : (
					<div className={styles.tableWrapper}>
						<div className={styles.attendanceHeader}>
							<div />
							<div>Imię i nazwisko</div>
							<div>Telefon</div>
							<div>Województwo</div>
							<div>Spotkania</div>
							<div>Obecny</div>
							<div>Nieobecny</div>
							<div>Uspraw.</div>
							<div>Frekwencja</div>
							<div>Upomnienia</div>
							<div>Akcje</div>
						</div>

						{attendanceData.map((m) => {
							const a = m.attendance;
							const pct = a?.attendance_percentage ?? 0;
							const low = isLowAttendance(m);
							const remindersCount = a?.reminders_count ?? 0;
							const lastReminded = a?.last_reminded_at;
							const sending = remindingUserIds.includes(m.id);

							return (
								<div
									key={m.id}
									className={`${styles.attendanceRow} ${
										low ? styles.attendanceRowAlert : ""
									}`}
								>
									<div>
										<div className={styles.avatarSmall} aria-hidden="true">
											{initials(m.first_name, m.last_name)}
										</div>
									</div>
									<div>
										<div className={styles.memberName}>
											{fullName(m)}
											{m.is_leader && (
												<span className={styles.leaderBadge}>Lider</span>
											)}
											{low && (
												<span className={styles.tagDanger}>
													{"<"} {LOW_ATTENDANCE_THRESHOLD}%
												</span>
											)}
										</div>
										<div className={styles.memberEmail}>{m.email || "-"}</div>
									</div>
									<div className={styles.mutedCell}>{m.phone || "-"}</div>
									<div className={styles.mutedCell}>{m.province || "-"}</div>
									<div>{a?.total_meetings ?? "-"}</div>
									<div className={styles.presentCell}>
										{a?.present_count ?? "-"}
									</div>
									<div className={styles.absentCell}>
										{a?.absent_count ?? "-"}
									</div>
									<div className={styles.excusedCell}>
										{a?.excused_count ?? "-"}
									</div>
									<div
										className={`${styles.pctCell} ${
											a ? pctClass(pct) : styles.mutedCell
										}`}
									>
										{a ? `${pct.toFixed(1)}%` : "-"}
									</div>
									<div className={styles.mutedCell}>
										<strong>{remindersCount}</strong>
										{lastReminded && (
											<div className={styles.memberEmail}>
												ost. {fmtDate(lastReminded)}
											</div>
										)}
									</div>
									<div className={styles.rowActions}>
										{a && a.total_meetings > 0 ? (
											<button
												type="button"
												className={
													low ? styles.primaryBtn : styles.secondaryBtn
												}
												disabled={sending}
												onClick={() => onSendReminders([m.id])}
											>
												<BellRing size={14} aria-hidden="true" />
												{sending ? "Wysyłanie…" : "Upomnij"}
											</button>
										) : (
											"-"
										)}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</section>
		</div>
	);
}
